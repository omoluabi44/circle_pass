from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from datetime import timedelta
from zoneinfo import ZoneInfo

from api.permissions import user_can_view_ticket
from core.models import Order, Payment, Ticket
from core.utils.qr import generate_secure_qr_token
from .serializers import TicketSerializer


class TicketViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Retrieves the digital tickets for the authenticated attendee.
    Applies lazy evaluation to activate tickets within 3 hours of the event start time.
    """
    serializer_class = TicketSerializer
    permission_classes = [permissions.IsAuthenticated]
    lookup_value_regex = '[^/]+'

    def get_queryset(self):
        user = self.request.user
        # Tickets bought with an account, plus guest purchases made with the
        # same email address (verified at sign-up), so guests who later
        # register can manage their passes too.
        conditions = Q(order__attendee__user=user)
        email = (user.email or '').strip()
        if email:
            conditions |= Q(order__guest_email__iexact=email)
            conditions |= Q(attendee_email__iexact=email)
        qs = Ticket.objects.filter(conditions)

        # 7-day Pre-Event Activation Logic (Lazy Evaluation)
        activation_threshold = timezone.now() + timedelta(days=7)

        # Atomically bulk update tickets that have crossed the threshold
        qs_to_activate = qs.filter(
            status='ISSUED',
            order__event__start_time__lte=activation_threshold
        )
        if qs_to_activate.exists():
            qs_to_activate.update(status='ACTIVE')

        # Order by newest first
        return qs.order_by('-created_at')

    def get_object(self):
        queryset = self.filter_queryset(self.get_queryset())
        lookup = self.kwargs.get(self.lookup_field)

        # Try to look up by qr_token first, then fallback to pk
        obj = get_object_or_404(queryset, Q(qr_token=lookup) | Q(pk=lookup) if lookup.isdigit() else Q(qr_token=lookup))
        self.check_object_permissions(self.request, obj)
        return obj


class PublicTicketView(APIView):
    """
    GET /api/tickets/public/<qr_token>/

    The shareable pass link. Requires authentication, and only the ticket
    owner (the account behind the buyer's email), the organizer of that
    event, or an admin may read it.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, qr_token):
        ticket = get_object_or_404(
            Ticket.objects.select_related(
                'order__event__organizer__user',
                'order__attendee__user',
                'ticket_type',
            ),
            qr_token=qr_token,
        )

        if not user_can_view_ticket(request.user, ticket):
            return Response(
                {'detail': 'You do not have access to this ticket.'},
                status=403,
            )

        # 3-hour Pre-Event Activation Logic (Lazy Evaluation)
        activation_threshold = timezone.now() + timedelta(hours=3)
        if ticket.status == 'ISSUED' and ticket.order.event.start_time <= activation_threshold:
            ticket.status = 'ACTIVE'
            ticket.save(update_fields=['status'])

        serializer = TicketSerializer(ticket, context={'request': request})
        return Response(serializer.data)


class TicketAccessView(APIView):
    """
    POST /api/tickets/access/

    Turns the details someone searched with on "Find My Ticket" into pass
    links, but only for tickets the caller is allowed to view. The public
    find-ticket response never carries QR tokens, so the frontend asks this
    authenticated endpoint for them after the user signs in.

    Body: { "order_reference": "...", "email": "...", "phone_number": "..." }
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        reference = (request.data.get('order_reference') or request.data.get('reference') or '').strip()
        email = (request.data.get('email') or '').strip()
        phone = (request.data.get('phone_number') or request.data.get('phone') or '').strip()

        if not any([reference, email, phone]):
            return Response(
                {'detail': 'Provide an order reference, email address or phone number.'},
                status=400,
            )

        orders = Order.objects.filter(status='COMPLETED')

        criteria = Q()
        if reference:
            criteria |= Q(payment__reference__iexact=reference)
        if email:
            criteria |= Q(guest_email__iexact=email)
            criteria |= Q(attendee__user__email__iexact=email)
            criteria |= Q(tickets__attendee_email__iexact=email)
        if phone:
            criteria |= Q(guest_phone__icontains=phone)
            criteria |= Q(attendee__phone_number__icontains=phone)

        matched_orders = list(
            orders.filter(criteria).select_related('event').distinct()[:20]
        )

        if not matched_orders:
            return Response({'detail': 'No tickets found for those details.'}, status=404)

        ticket_filter = Q(order__in=matched_orders)
        if email:
            ticket_filter |= Q(attendee_email__iexact=email)

        tickets = Ticket.objects.filter(
            ticket_filter
        ).select_related(
            'order__event__organizer__user',
            'order__attendee__user',
            'order__payment',
            'ticket_type',
        ).order_by('id')

        visible = [t for t in tickets if user_can_view_ticket(request.user, t)]

        if not visible:
            return Response(
                {'detail': 'You do not have access to these tickets. Sign in with the email address used to buy them.'},
                status=403,
            )

        def order_reference(order):
            try:
                return order.payment.reference
            except Payment.DoesNotExist:
                return ''

        return Response({
            'tickets': [
                {
                    'id': t.id,
                    'qr_token': t.qr_token,
                    'order_reference': order_reference(t.order),
                    'event_title': t.order.event.title,
                    'ticket_type_name': t.ticket_type.name,
                    'attendee_name': t.attendee_name,
                    'status': t.status,
                }
                for t in visible
            ]
        })


class SendTicketToFriendView(APIView):
    """POST /api/tickets/<pk>/send-to-friend/

    Gives one unused ticket to a friend. The holder must own at least two
    unused tickets; the ticket gets a brand-new QR token (so the old code
    stops working) and the friend receives the ticket email.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        import re
        from django.core.exceptions import ValidationError as DjangoValidationError
        from django.core.validators import validate_email

        name = ' '.join((request.data.get('name') or '').split()).strip()
        email = (request.data.get('email') or '').strip().lower()
        if not name:
            return Response({'detail': 'Enter your friend\u2019s full name.'}, status=status.HTTP_400_BAD_REQUEST)
        if not email:
            return Response({'detail': 'Enter your friend\u2019s email address.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_email(email)
        except DjangoValidationError:
            return Response({'detail': 'Enter a valid email address.'}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        user_email = (getattr(user, 'email', '') or '').strip().lower()
        unused_statuses = ('ISSUED', 'ACTIVE')

        with transaction.atomic():
            ticket = get_object_or_404(
                Ticket.objects.select_for_update().select_related('order__attendee__user', 'order__event__organizer__user'),
                pk=pk,
            )
            order = ticket.order
            if order.status != 'COMPLETED':
                return Response({'detail': 'Only a paid or confirmed ticket can be sent.'}, status=status.HTTP_400_BAD_REQUEST)
            if ticket.status not in unused_statuses:
                return Response({'detail': 'Only an unused ticket can be sent to a friend.'}, status=status.HTTP_400_BAD_REQUEST)

            buyer_account_id = order.attendee.user_id if order.attendee_id and order.attendee.user_id else None
            guest_email = (order.guest_email or '').strip().lower()
            is_buyer = (buyer_account_id and buyer_account_id == user.id) or (bool(user_email) and guest_email == user_email)
            if not is_buyer and not (user_email and (ticket.attendee_email or '').strip().lower() == user_email):
                return Response({'detail': 'You can only send your own ticket.'}, status=status.HTTP_403_FORBIDDEN)

            locked_tickets = list(Ticket.objects.select_for_update().filter(order=order))
            if is_buyer:
                owned = [
                    t for t in locked_tickets
                    if t.status in unused_statuses and (
                        not (t.attendee_email or '').strip()
                        or (t.attendee_email or '').strip().lower() in {user_email, guest_email}
                    )
                ]
            else:
                owned = [
                    t for t in locked_tickets
                    if t.status in unused_statuses and (t.attendee_email or '').strip().lower() == user_email
                ]
            owned_ids = {t.id for t in owned}
            if ticket.id not in owned_ids:
                return Response({'detail': 'This ticket has already been sent to somebody else.'}, status=status.HTTP_400_BAD_REQUEST)
            if len(owned_ids) < 2:
                return Response({'detail': 'You need two or more unused tickets to send one to a friend.'}, status=status.HTTP_400_BAD_REQUEST)
            if email in {user_email, guest_email}:
                return Response({'detail': 'Enter your friend\u2019s email, not your own.'}, status=status.HTTP_400_BAD_REQUEST)

            ticket.attendee_name = name
            ticket.attendee_email = email
            ticket.qr_token = generate_secure_qr_token()
            ticket.save(update_fields=['attendee_name', 'attendee_email', 'qr_token'])

        sent_message = 'Ticket sent.'
        try:
            from core.utils.notifications import send_purchase_receipt
            send_purchase_receipt(order, [ticket])
        except Exception:
            sent_message = 'Ticket updated, but the email may still be on its way.'

        return Response({
            'detail': sent_message,
            'ticket': TicketSerializer(ticket, context={'request': request}).data,
        })


class MyOrderReceiptView(APIView):
    """GET /api/orders/<pk>/receipt/ — the signed-in buyer's or attendee's receipt."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        order = get_object_or_404(
            Order.objects.select_related('event', 'attendee__user', 'payment').prefetch_related('items__ticket_type', 'tickets__ticket_type'),
            pk=pk,
        )
        user = request.user
        user_email = (getattr(user, 'email', '') or '').strip().lower()
        is_buyer = (
            (order.attendee_id and order.attendee.user_id == user.id)
            or (bool(user_email) and (order.guest_email or '').strip().lower() == user_email)
        )
        is_ticket_holder = bool(user_email) and order.tickets.filter(attendee_email__iexact=user_email).exists()
        if not (is_buyer or is_ticket_holder):
            return Response({'detail': 'You do not have access to this receipt.'}, status=status.HTTP_403_FORBIDDEN)

        lagos = ZoneInfo('Africa/Lagos')
        event = order.event
        try:
            payment = order.payment
        except Payment.DoesNotExist:
            payment = None

        last4 = ''
        channel = ''
        if payment:
            channel = (payment.channel or '').lower()
            data = payment.provider_data if isinstance(payment.provider_data, dict) else {}
            authz = data.get('authorization') if isinstance(data.get('authorization'), dict) else {}
            if not authz:
                inner = data.get('data') if isinstance(data.get('data'), dict) else {}
                authz = inner.get('authorization') if isinstance(inner.get('authorization'), dict) else {}
            last4 = str(authz.get('last4') or data.get('last4') or '')[-4:]

        cover = None
        if event.cover_image:
            cover = str(event.cover_image)
            if not cover.startswith(('http://', 'https://')):
                if not cover.startswith('/'):
                    cover = '/media/' + cover
                cover = request.build_absolute_uri(cover)

        start = event.start_time.astimezone(lagos) if event.start_time else None
        items = []
        for item in order.items.all():
            items.append({
                'name': item.ticket_type.name or item.ticket_type.tier,
                'quantity': item.quantity,
                'unit_price': item.unit_price,
                'line_total': item.line_total,
            })
        tickets = [
            {
                'id': t.id,
                'qr_token': t.qr_token,
                'tier': t.ticket_type.name or t.ticket_type.tier,
                'attendee_name': t.attendee_name,
                'status': t.status,
            }
            for t in order.tickets.all()
        ]

        return Response({
            'id': order.id,
            'reference': payment.reference if payment else f'ORD-{order.id}',
            'status': order.status,
            'created_at': order.created_at.astimezone(lagos).isoformat() if order.created_at else None,
            'date_label': start.strftime('%b %d, %Y - %I:%M %p') if start else '',
            'event': {
                'id': event.id,
                'title': event.title,
                'slug': event.slug,
                'date': start.strftime('%a, %b %d, %Y') if start else '',
                'time': start.strftime('%I:%M %p') if start else '',
                'venue': 'Online event' if event.is_online else (
                    getattr(getattr(event, 'venue', None), 'name', '') or event.location_name or 'Venue to be announced'
                ),
                'image': cover,
            },
            'items': items,
            'subtotal': order.subtotal,
            'discount_amount': order.discount_amount,
            'fee_amount': order.fee_amount,
            'total_amount': order.total_amount,
            'buyer_email': order.guest_email or (order.attendee.user.email if order.attendee and order.attendee.user else ''),
            'payment': {
                'provider': (payment.provider or '').title() if payment else '',
                'status': payment.status if payment else '',
                'channel': channel,
                'last4': last4,
                'reference': payment.reference if payment else '',
                'paid_at': payment.paid_at.astimezone(lagos).isoformat() if payment and payment.paid_at else None,
            },
            'tickets': tickets,
        })
