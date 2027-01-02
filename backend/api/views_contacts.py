from django.db.models import Count, Max, Q
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import IsOrganizerOrAdmin, is_admin_user
from core.models import Event, EventCustomField, FollowedOrganizer, Order, Ticket, TicketType, User, Venue
from core.utils.score import score_badge_for


def organizer_events_for(user, all_events=False):
    """Events the user can see on the contacts screen.

    Mirrors the organizer workspace: events you own plus events you actively
    help run as a team member, so the event count matches the Events page.
    Admins only see every event when they explicitly request it.
    """
    if all_events and is_admin_user(user):
        return Event.objects.all()
    return Event.objects.filter(
        Q(organizer__user=user) |
        Q(event_team_members__user=user, event_team_members__status='ACTIVE')
    ).distinct()


class OrganizerContactEventsView(APIView):
    """
    GET /api/organizer/contacts/events/

    Every event this organizer has ever created, with ticket totals, so the
    Audience screen can offer an event picker even for events with no sales.
    """

    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrAdmin]

    def get(self, request):
        all_events = request.query_params.get("all_events") == "true" and is_admin_user(request.user)
        events = organizer_events_for(request.user, all_events=all_events).prefetch_related(
            'ticket_types'
        ).annotate(
            tickets_sold=Count(
                'orders__tickets',
                filter=Q(orders__status='COMPLETED'),
                distinct=True,
            ),
            checked_in=Count(
                'orders__tickets',
                filter=Q(orders__status='COMPLETED', orders__tickets__status='USED'),
                distinct=True,
            ),
        ).order_by('-start_time', '-id')

        return Response([
            {
                'id': event.id,
                'title': event.title,
                'slug': event.slug,
                'status': event.status,
                'start_time': event.start_time,
                'tickets_sold': event.tickets_sold,
                'checked_in': event.checked_in,
                'tiers': [
                    {'id': tt.id, 'name': tt.name, 'tier': tt.tier}
                    for tt in event.ticket_types.all()
                ],
            }
            for event in events
        ])


class OrganizerContactsView(generics.ListAPIView):
    """
    GET /api/organizer/contacts/
    Returns every ticket sold across the organizer's events.

    Optional query params:
      event_id  - restrict to one event (used by the per-event Attendees page)
      status    - USED for checked in, NOT_USED for everyone else
      code      - only tickets from orders that used this discount/referral code
      search    - name, email, phone, order id/reference, QR token or event title

    Admins are not limited to events they own - they can browse any event by
    passing ?event_id=<id>, or every event at once.
    """
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrAdmin]

    def get_queryset(self):
        user = self.request.user
        qs = Ticket.objects.filter(order__status='COMPLETED')

        # Organizers only see tickets for events they created.
        # An admin only sees all platform events if explicitly requesting all_events=true.
        all_events = (self.request.query_params.get("all_events") == "true") and is_admin_user(user)
        if not all_events:
            qs = qs.filter(order__event__organizer__user=user)

        # Optional filtering by event_id
        event_id = self.request.query_params.get('event_id')
        if event_id:
            qs = qs.filter(order__event_id=event_id)

        # Optional filter: only orders that used a discount/referral code
        code = (self.request.query_params.get('code') or '').strip()
        if code:
            qs = qs.filter(
                Q(order__discount_redemptions__discount__code__iexact=code)
                | Q(order__referral_code__iexact=code)
            ).distinct()

        # Optional check-in status filter
        ticket_status = (self.request.query_params.get('status') or '').strip().upper()
        if ticket_status == 'USED':
            qs = qs.filter(status='USED')
        elif ticket_status in ('NOT_USED', 'UNUSED'):
            qs = qs.exclude(status='USED')
        elif ticket_status:
            qs = qs.filter(status=ticket_status)

        # Optional search across the details captured at checkout
        search = (self.request.query_params.get('search') or '').strip()
        if search:
            search_filter = (
                Q(attendee_name__icontains=search)
                | Q(attendee_email__icontains=search)
                | Q(qr_token__icontains=search)
                | Q(order__guest_name__icontains=search)
                | Q(order__guest_email__icontains=search)
                | Q(order__guest_phone__icontains=search)
                | Q(order__attendee__user__email__icontains=search)
                | Q(order__attendee__phone_number__icontains=search)
                | Q(order__event__title__icontains=search)
                | Q(order__payment__reference__icontains=search)
            )
            if search.isdigit():
                search_filter |= Q(order_id=int(search))
            qs = qs.filter(search_filter)

        return qs.select_related(
            'order__event', 'order__attendee__user', 'order__payment', 'ticket_type'
        ).annotate(
            checked_in_at=Max('checkins__scanned_at')
        ).order_by('-order__created_at')

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)

        # Cache custom-field label maps per event: {"<field id>": label, "label": label}
        label_cache = {}

        def labels_for(event_id):
            if event_id not in label_cache:
                mapping = {}
                for field in EventCustomField.objects.filter(event_id=event_id):
                    mapping[str(field.id)] = field.label
                    mapping[field.label] = field.label
                label_cache[event_id] = mapping
            return label_cache[event_id]

        def resolve_custom_fields(order):
            """Turn {field_id: value} into {label: value} for display/export."""
            raw = order.custom_field_responses or {}
            if not isinstance(raw, dict):
                return {}
            mapping = labels_for(order.event_id)
            resolved = {}
            for key, value in raw.items():
                if value is None or value == '':
                    continue
                resolved[mapping.get(str(key), str(key))] = value
            return resolved

        def serialize_ticket(t):
            order = t.order
            attendee = order.attendee
            attendee_user = attendee.user if attendee and attendee.user_id else None

            name = (
                t.attendee_name
                or order.guest_name
                or (attendee_user.get_full_name() if attendee_user else '')
                or ''
            ).strip()
            email = (
                t.attendee_email
                or order.guest_email
                or (attendee_user.email if attendee_user else '')
                or ''
            ).strip()
            phone = (
                order.guest_phone
                or (attendee.phone_number if attendee else '')
                or ''
            ).strip()

            payment = getattr(order, 'payment', None)
            badge_user = attendee_user or (User.objects.filter(email__iexact=email).first() if email else None)
            badge = score_badge_for(badge_user, respect_hide=False) if badge_user else None

            return {
                "id": t.id,
                "name": name,
                "email": email,
                "phone": phone,
                "event_id": order.event_id,
                "event_title": order.event.title,
                "event_slug": order.event.slug,
                "event_status": order.event.status,
                "order_id": order.id,
                "order_reference": payment.reference if payment else "",
                "ticket_type": (t.ticket_type.name or '').upper() if t.ticket_type_id else '',
                "purchase_date": order.created_at,
                "status": t.status,
                "checked_in_at": getattr(t, 'checked_in_at', None),
                "custom_field_responses": resolve_custom_fields(order),
                "circle_level": (badge or {}).get('level') or '',
                "circle_points": (badge or {}).get('points'),
                "circle_hidden": bool(badge and badge.get('hidden')),
            }

        if page is not None:
            data = [serialize_ticket(t) for t in page]
            return self.get_paginated_response(data)

        data = [serialize_ticket(t) for t in queryset]
        return Response(data)


class OrganizerFollowersView(generics.ListAPIView):
    """
    GET /api/organizer/followers/
    Returns a list of users following this organizer.
    """
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrAdmin]

    def get_queryset(self):
        user = self.request.user
        qs = FollowedOrganizer.objects.filter(organizer__user=user)
        
        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(user__first_name__icontains=search) | qs.filter(user__last_name__icontains=search) | qs.filter(user__email__icontains=search)
            
        return qs.select_related('user').order_by('-created_at')

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        
        def serialize_follower(f):
            return {
                "id": f.id,
                "name": f"{f.user.first_name} {f.user.last_name}".strip() or f.user.username or "Anonymous",
                "email": f.user.email,
                "followed_at": f.created_at,
            }

        if page is not None:
            data = [serialize_follower(f) for f in page]
            return self.get_paginated_response(data)

        data = [serialize_follower(f) for f in queryset]
        return Response(data)


class OrganizerVenuesView(APIView):
    """GET /api/organizer/venues/ - venues this organiser has used before."""

    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrAdmin]

    def get(self, request):
        events = organizer_events_for(request.user).select_related('venue').exclude(venue__isnull=True).order_by('-id')
        seen = {}
        for ev in events:
            v = ev.venue
            if not v or v.id in seen:
                continue
            seen[v.id] = {
                'id': v.id,
                'name': v.name,
                'address': v.location or '',
                'city': ev.city or '',
                'state': ev.state or '',
                'country': ev.country or 'Nigeria',
                'latitude': float(v.latitude) if v.latitude is not None else None,
                'longitude': float(v.longitude) if v.longitude is not None else None,
            }
        return Response(list(seen.values()))


class OrganizerOrdersView(APIView):
    """GET /api/organizer/orders/ - every completed order for the organiser.

    Query params: event_id, tier (ticket type id), search, page (10 per page),
    export=csv (returns every matching order).
    """

    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrAdmin]

    def get(self, request):
        from django.core.paginator import Paginator
        from django.http import HttpResponse
        from django.db.models import Prefetch, Q, Sum
        from core.models import OrderItem
        import csv, io as _io

        qs = Order.objects.filter(
            status='COMPLETED',
            event__in=organizer_events_for(request.user),
        ).select_related(
            'event', 'attendee__user', 'payment'
        ).prefetch_related(
            'items__ticket_type',
            'tickets__ticket_type',
            'discount_redemptions__discount',
        ).order_by('-created_at', '-id')

        event_id = (request.query_params.get('event_id') or '').strip()
        if event_id:
            try:
                qs = qs.filter(event_id=int(event_id))
            except ValueError:
                pass

        tier = (request.query_params.get('tier') or '').strip()
        if tier:
            try:
                qs = qs.filter(items__ticket_type_id=int(tier)).distinct()
            except ValueError:
                pass

        search = (request.query_params.get('search') or '').strip()
        if search:
            f = (
                Q(guest_name__icontains=search) |
                Q(guest_email__icontains=search) |
                Q(guest_phone__icontains=search) |
                Q(attendee__user__first_name__icontains=search) |
                Q(attendee__user__last_name__icontains=search) |
                Q(attendee__user__email__icontains=search) |
                Q(attendee__phone_number__icontains=search) |
                Q(payment__reference__icontains=search) |
                Q(referral_code__icontains=search) |
                Q(discount_redemptions__discount__code__icontains=search)
            )
            if search.isdigit():
                f |= Q(id=int(search))
            qs = qs.filter(f).distinct()

        def serialize_order(o):
            user = o.attendee.user if o.attendee and o.attendee.user_id else None
            name = (o.guest_name or (user.get_full_name() if user else '') or '').strip() or 'Guest'
            email = (o.guest_email or (user.email if user else '') or '').strip()
            phone = (o.guest_phone or (getattr(o.attendee, 'phone_number', '') if o.attendee else '') or '').strip()
            items = []
            for it in o.items.all():
                items.append({
                    'ticket_type_id': it.ticket_type_id,
                    'ticket_type': (it.ticket_type.name or '').upper() if it.ticket_type_id else '',
                    'quantity': it.quantity,
                    'unit_price': it.unit_price,
                    'line_total': it.line_total,
                })
            qty = sum(i['quantity'] for i in items)
            if qty == 0:
                qty = o.tickets.count()
            codes = [r.discount.code for r in o.discount_redemptions.all() if r.discount_id]
            promo = ', '.join(dict.fromkeys(codes))
            if not promo and o.referral_code:
                promo = o.referral_code
            tickets = list(o.tickets.all())
            used = sum(1 for t in tickets if t.status == 'USED')
            total = len(tickets)
            if total and used == total:
                checkin = 'Checked in'
            elif used > 0:
                checkin = f'{used} of {total} checked in'
            else:
                checkin = 'Not checked in'
            ref = o.payment.reference if hasattr(o, 'payment') and o.payment else f'ORD-{o.id}'
            return {
                'id': o.id,
                'order_number': f'ORD-{o.id}',
                'reference': ref,
                'event_id': o.event_id,
                'event_title': o.event.title if o.event else '',
                'buyer_name': name,
                'buyer_email': email,
                'buyer_phone': phone,
                'tier': ', '.join(dict.fromkeys(i['ticket_type'] for i in items)),
                'tiers': items,
                'quantity': qty,
                'subtotal': o.subtotal,
                'discount_amount': o.discount_amount,
                'fee_amount': o.fee_amount,
                'total_amount': o.total_amount,
                'promo_code': promo,
                'created_at': o.created_at,
                'checked_in': used == total and total > 0,
                'checkin_status': checkin,
            }

        if request.query_params.get('export') == 'csv':
            buf = _io.StringIO()
            writer = csv.writer(buf)
            writer.writerow([
                'Order', 'Reference', 'Date', 'Event', 'Buyer', 'Email', 'Phone',
                'Tier', 'Quantity', 'Subtotal (NGN)', 'Discount (NGN)',
                'CirclePass Fee (NGN)', 'Total Paid (NGN)', 'Promo Code', 'Check-in Status',
            ])
            for o in qs:
                d = serialize_order(o)
                writer.writerow([
                    d['order_number'], d['reference'],
                    o.created_at.strftime('%d %b %Y, %I:%M %p') if o.created_at else '',
                    d['event_title'], d['buyer_name'], d['buyer_email'], d['buyer_phone'],
                    d['tier'], d['quantity'],
                    f"{d['subtotal'] / 100:.0f}", f"{d['discount_amount'] / 100:.0f}",
                    f"{d['fee_amount'] / 100:.0f}", f"{d['total_amount'] / 100:.0f}",
                    d['promo_code'], d['checkin_status'],
                ])
            response = HttpResponse(buf.getvalue().encode('utf-8-sig'), content_type='text/csv; charset=utf-8')
            response['Content-Disposition'] = 'attachment; filename="circlepass-orders.csv"'
            return response

        try:
            page_num = max(1, int(request.query_params.get('page') or 1))
        except ValueError:
            page_num = 1
        paginator = Paginator(qs, 10)
        page = paginator.get_page(page_num)
        return Response({
            'count': paginator.count,
            'page': page.number,
            'has_more': page.has_next(),
            'results': [serialize_order(o) for o in page.object_list],
        })
