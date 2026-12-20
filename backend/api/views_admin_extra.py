"""Admin extra endpoints: orders, platform settings, categories, admins (Part 3 items 36-39)."""
import re
from datetime import timedelta

from django.db.models import Q, Sum
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import (
    AuditLog, CheckIn, Event, EventCategory, Order, OrganizerProfile,
    PlatformSetting, Ticket, TicketType, User,
)
from core.utils.audit import log_audit
from .permissions import IsAdmin, is_admin_user


def _lagos_day_start(days_ago=0):
    try:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo('Africa/Lagos')
    except Exception:
        tz = timezone.get_current_timezone()
    now = timezone.now().astimezone(tz)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days_ago)
    return start.astimezone(timezone.utc)


def _order_number(order):
    return f"CP-{str(order.id).zfill(8)}"


def _serialize_order(order, detail=False):
    buyer_email = (order.guest_email or '') or (
        order.attendee.user.email if order.attendee_id and order.attendee.user_id else ''
    )
    buyer_name = (order.guest_name or '').strip() or (
        order.attendee.user.get_full_name() if order.attendee_id and order.attendee.user_id else ''
    )
    buyer_phone = (order.guest_phone or '') or ''
    if not buyer_phone and order.attendee_id:
        try:
            buyer_phone = order.attendee.phone_number or ''
        except Exception:
            buyer_phone = ''
    tickets = list(order.tickets.select_related('ticket_type').order_by('id'))
    items = list(order.items.select_related('ticket_type').order_by('id'))
    data = {
        'id': order.id,
        'order_number': _order_number(order),
        'buyer_name': buyer_name,
        'buyer_email': buyer_email,
        'buyer_phone': buyer_phone,
        'event': {'id': order.event_id, 'title': order.event.title if order.event_id else ''},
        'subtotal': order.subtotal,
        'discount_amount': order.discount_amount,
        'fee_amount': order.fee_amount,
        'total_amount': order.total_amount,
        'status': order.status,
        'created_at': order.created_at,
        'ticket_count': len(tickets),
        'checked_in_count': sum(1 for t in tickets if t.status == 'USED'),
        'items': [
            {
                'id': it.id,
                'ticket_type_id': it.ticket_type_id,
                'ticket_type_name': it.ticket_type.name if it.ticket_type_id else '',
                'quantity': it.quantity,
                'unit_price': it.unit_price,
                'line_total': it.line_total,
            }
            for it in items
        ],
        'tickets': [
            {
                'id': t.id,
                'attendee_name': t.attendee_name,
                'attendee_email': t.attendee_email,
                'status': t.status,
                'ticket_type_name': t.ticket_type.name if t.ticket_type_id else '',
                'qr_token': t.qr_token if detail else None,
            }
            for t in tickets
        ],
        'payment': None,
    }
    try:
        pay = order.payment
        data['payment'] = {
            'reference': pay.reference,
            'status': pay.status,
            'provider': pay.provider,
            'amount': pay.amount,
            'channel': pay.channel,
            'paid_at': pay.paid_at,
        }
    except Exception:
        pass
    if detail:
        data['attendees'] = order.attendees or []
        data['custom_field_responses'] = order.custom_field_responses or {}
        data['referral_code'] = order.referral_code or ''
        data['first_source'] = order.first_source or ''
        data['last_source'] = order.last_source or ''
    return data


class AdminOrderListView(APIView):
    """GET /api/admin/orders/?q=&status=&event=&page=&page_size="""
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        if role not in ('SUPER_ADMIN', 'SUPPORT', 'FINANCE'):
            return Response({'detail': 'Your admin role cannot view orders.'}, status=403)

        qs = Order.objects.select_related('event', 'attendee__user', 'payment').prefetch_related('tickets', 'items__ticket_type').order_by('-created_at', '-id')
        q = (request.query_params.get('q') or '').strip()
        if q:
            query = Q()
            digits = re.sub(r'\D', '', q)
            if q.isdigit() or (q.upper().startswith('CP-') and digits.isdigit()):
                try:
                    query |= Q(id=int(digits))
                except Exception:
                    pass
            query |= Q(guest_email__icontains=q) | Q(guest_name__icontains=q) | Q(guest_phone__icontains=q)
            query |= Q(attendee__user__email__icontains=q) | Q(attendee__user__first_name__icontains=q)
            query |= Q(attendee__user__last_name__icontains=q) | Q(event__title__icontains=q)
            query |= Q(tickets__attendee_email__icontains=q) | Q(tickets__attendee_name__icontains=q)
            qs = qs.filter(query).distinct()
        status_filter = (request.query_params.get('status') or '').strip().upper()
        if status_filter and status_filter in ('PENDING', 'COMPLETED', 'FAILED', 'CANCELLED'):
            qs = qs.filter(status=status_filter)
        event_filter = (request.query_params.get('event') or '').strip()
        if event_filter.isdigit():
            qs = qs.filter(event_id=int(event_filter))

        try:
            page = max(1, int(request.query_params.get('page') or 1))
        except Exception:
            page = 1
        try:
            page_size = min(100, max(1, int(request.query_params.get('page_size') or 20)))
        except Exception:
            page_size = 20
        total = qs.count()
        start = (page - 1) * page_size
        rows = [_serialize_order(o) for o in qs[start:start + page_size]]
        return Response({
            'count': total,
            'page': page,
            'page_size': page_size,
            'pages': (total + page_size - 1) // page_size if total else 1,
            'results': rows,
        })


class AdminOrderDetailView(APIView):
    """GET /api/admin/orders/<pk>/ and POST actions: resend, change_email, mark_checked_in, refund."""
    permission_classes = [IsAdmin]

    def _get_order(self, pk):
        return Order.objects.select_related(
            'event', 'attendee__user', 'payment'
        ).prefetch_related('tickets__ticket_type', 'items__ticket_type').filter(pk=pk).first()

    def get(self, request, pk):
        order = self._get_order(pk)
        if not order:
            return Response({'detail': 'Order not found.'}, status=404)
        return Response(_serialize_order(order, detail=True))

    def post(self, request, pk):
        order = self._get_order(pk)
        if not order:
            return Response({'detail': 'Order not found.'}, status=404)
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        action = (request.data.get('action') or '').strip().lower()

        if action == 'resend':
            if role not in ('SUPER_ADMIN', 'SUPPORT'):
                return Response({'detail': 'Your admin role cannot resend tickets.'}, status=403)
            if order.status != 'COMPLETED':
                return Response({'detail': f'Order is {order.status.lower()}; only completed orders can be emailed.'}, status=400)
            from api.views_find_ticket import resend_order_tickets
            sent, failed, recipients = resend_order_tickets(order)
            log_audit(request.user, action='order.resend', entity_type='Order', entity_id=order.id,
                      summary=f'Resent tickets for order {_order_number(order)}', request=request)
            if not recipients:
                return Response({'detail': 'No delivery address on file for this order.'}, status=400)
            if sent == 0:
                return Response({'detail': 'The email provider rejected the message. Try again in a minute.', 'sent': sent, 'failed': failed}, status=502)
            return Response({'detail': 'Ticket email resent.', 'sent': sent, 'failed': failed})

        if action == 'change_email':
            if role not in ('SUPER_ADMIN', 'SUPPORT'):
                return Response({'detail': 'Your admin role cannot change ticket emails.'}, status=403)
            new_email = (request.data.get('email') or '').strip().lower()
            if not new_email or '@' not in new_email or '.' not in new_email.split('@')[-1]:
                return Response({'detail': 'Enter a valid email address.'}, status=400)
            before = {'email': order.guest_email or (order.attendee.user.email if order.attendee_id else '')}
            if order.attendee_id and order.attendee.user_id:
                user = order.attendee.user
                if User.objects.filter(email__iexact=new_email).exclude(pk=user.pk).exists():
                    return Response({'detail': 'Another account already uses that email.'}, status=400)
                old_email = user.email
                user.email = new_email
                if (user.username or '').lower() == (old_email or '').lower():
                    user.username = new_email
                user.save(update_fields=['email', 'username'])
            else:
                order.guest_email = new_email
                order.save(update_fields=['guest_email'])
            for ticket in order.tickets.all():
                if (ticket.attendee_email or '').lower() in ('', before['email'].lower()):
                    ticket.attendee_email = new_email
                    ticket.save(update_fields=['attendee_email'])
            log_audit(request.user, action='order.change_email', entity_type='Order', entity_id=order.id,
                      summary=f'Changed ticket email for {_order_number(order)} to {new_email}',
                      before=before, after={'email': new_email}, request=request)
            return Response({'detail': 'Ticket email updated.', 'email': new_email})

        if action == 'mark_checked_in':
            if role not in ('SUPER_ADMIN', 'SUPPORT'):
                return Response({'detail': 'Your admin role cannot check in tickets.'}, status=403)
            updated = 0
            for ticket in order.tickets.all():
                if ticket.status in ('ISSUED', 'ACTIVE', 'USED'):
                    if ticket.status != 'USED':
                        ticket.status = 'USED'
                        ticket.save(update_fields=['status'])
                    if not CheckIn.objects.filter(ticket=ticket, status='Valid').exists():
                        CheckIn.objects.create(ticket=ticket, status='Valid', method='MANUAL', scanned_by=request.user)
                    updated += 1
            log_audit(request.user, action='order.mark_checked_in', entity_type='Order', entity_id=order.id,
                      summary=f'Marked {updated} ticket(s) checked in for {_order_number(order)}', request=request)
            return Response({'detail': f'{updated} ticket(s) marked as checked in.', 'updated': updated})

        if action == 'refund':
            if role not in ('SUPER_ADMIN', 'FINANCE'):
                return Response({'detail': 'Your admin role cannot log refunds.'}, status=403)
            reason = (request.data.get('reason') or '').strip()
            if not reason:
                return Response({'detail': 'Enter a reason for the refund.'}, status=400)
            before = {'order_status': order.status, 'tickets': [t.status for t in order.tickets.all()]}
            order.status = 'CANCELLED'
            order.save(update_fields=['status'])
            order.tickets.exclude(status='USED').update(status='INVALIDATED')
            log_audit(request.user, action='order.refund', entity_type='Order', entity_id=order.id,
                      summary=f'Refund logged for {_order_number(order)}: {reason}',
                      before=before, after={'order_status': 'CANCELLED'}, request=request)
            return Response({'detail': 'Refund logged.', 'order': _serialize_order(self._get_order(pk), detail=True)})

        return Response({'detail': 'Unknown action.'}, status=400)


class AdminPlatformSettingsView(APIView):
    """GET/PATCH /api/admin/settings/ - platform fees, limits, contacts, socials, tags."""
    permission_classes = [IsAdmin]

    FIELDS = (
        'fee_percent', 'max_tickets_per_order', 'support_email',
        'support_phone_attendee', 'support_phone_organiser', 'whatsapp_support',
        'x_url', 'instagram_url', 'facebook_url', 'tiktok_url', 'event_tags',
    )

    def _payload(self, setting):
        return {
            'payment_gateway': setting.payment_gateway,
            'updated_at': setting.updated_at,
            **{field: getattr(setting, field) for field in self.FIELDS},
        }

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        return Response(self._payload(PlatformSetting.get_solo()))

    def patch(self, request):
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        if not is_admin_user(request.user) or role != 'SUPER_ADMIN':
            return Response({'detail': 'Only Super admins can change platform settings.'}, status=403)
        setting = PlatformSetting.get_solo()
        before = self._payload(setting)
        changed = []
        for field in self.FIELDS:
            if field not in request.data:
                continue
            value = request.data.get(field)
            if field == 'fee_percent':
                try:
                    value = int(value)
                except Exception:
                    return Response({'detail': 'Fee percent must be a whole number.'}, status=400)
                if value < 0 or value > 20:
                    return Response({'detail': 'Fee percent must be between 0 and 20.'}, status=400)
            elif field == 'max_tickets_per_order':
                try:
                    value = int(value)
                except Exception:
                    return Response({'detail': 'Ticket limit must be a whole number.'}, status=400)
                if value < 1 or value > 100:
                    return Response({'detail': 'Ticket limit must be between 1 and 100.'}, status=400)
            elif field == 'event_tags':
                if isinstance(value, str):
                    value = [t.strip() for t in value.split(',') if t.strip()]
                if not isinstance(value, list):
                    return Response({'detail': 'Event tags must be a list.'}, status=400)
                value = list(dict.fromkeys([str(t).strip()[:40] for t in value if str(t).strip()]))[:100]
            else:
                value = str(value or '').strip()[:300]
            setattr(setting, field, value)
            changed.append(field)
        if not changed:
            return Response(self._payload(setting))
        setting.updated_by = request.user
        setting.save()
        log_audit(request.user, action='settings.update', entity_type='PlatformSetting', entity_id=setting.pk,
                  summary='Updated platform settings: ' + ', '.join(changed),
                  before=before, after=self._payload(setting), request=request)
        return Response(self._payload(setting))


class AdminCategoryListCreateView(APIView):
    """GET/POST /api/admin/categories/"""
    permission_classes = [IsAdmin]

    def get(self, request):
        cats = EventCategory.objects.all().order_by('name')
        return Response([
            {'id': c.id, 'name': c.name, 'slug': c.slug, 'event_count': Event.objects.filter(category=c).count()}
            for c in cats
        ])

    def post(self, request):
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        if role not in ('SUPER_ADMIN', 'CONTENT'):
            return Response({'detail': 'Your admin role cannot manage categories.'}, status=403)
        name = ' '.join((request.data.get('name') or '').split()).strip()
        if not name:
            return Response({'detail': 'Enter a category name.'}, status=400)
        slug = slugify(name) or re.sub(r'[^a-z0-9]', '', name.lower())
        if EventCategory.objects.filter(slug=slug).exists():
            return Response({'detail': 'That category already exists.'}, status=400)
        cat = EventCategory.objects.create(name=name[:100], slug=slug[:100])
        log_audit(request.user, action='category.create', entity_type='EventCategory', entity_id=cat.id,
                  summary=f'Created category {cat.name}', after={'name': cat.name, 'slug': cat.slug}, request=request)
        return Response({'id': cat.id, 'name': cat.name, 'slug': cat.slug, 'event_count': 0}, status=201)


class AdminCategoryDetailView(APIView):
    """PATCH/DELETE /api/admin/categories/<pk>/"""
    permission_classes = [IsAdmin]

    def patch(self, request, pk):
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        if role not in ('SUPER_ADMIN', 'CONTENT'):
            return Response({'detail': 'Your admin role cannot manage categories.'}, status=403)
        cat = EventCategory.objects.filter(pk=pk).first()
        if not cat:
            return Response({'detail': 'Category not found.'}, status=404)
        before = {'name': cat.name, 'slug': cat.slug}
        name = ' '.join((request.data.get('name') or cat.name).split()).strip()
        slug = slugify(request.data.get('slug') or name) or cat.slug
        if EventCategory.objects.filter(slug=slug).exclude(pk=cat.pk).exists():
            return Response({'detail': 'That category slug is taken.'}, status=400)
        cat.name = name[:100]
        cat.slug = slug[:100]
        cat.save()
        log_audit(request.user, action='category.update', entity_type='EventCategory', entity_id=cat.id,
                  summary=f'Updated category {cat.name}', before=before, after={'name': cat.name, 'slug': cat.slug}, request=request)
        return Response({'id': cat.id, 'name': cat.name, 'slug': cat.slug, 'event_count': Event.objects.filter(category=cat).count()})

    def delete(self, request, pk):
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        if role not in ('SUPER_ADMIN', 'CONTENT'):
            return Response({'detail': 'Your admin role cannot manage categories.'}, status=403)
        cat = EventCategory.objects.filter(pk=pk).first()
        if not cat:
            return Response({'detail': 'Category not found.'}, status=404)
        before = {'name': cat.name, 'slug': cat.slug}
        cat.delete()
        log_audit(request.user, action='category.delete', entity_type='EventCategory', entity_id=pk,
                  summary=f'Deleted category {before["name"]}', before=before, request=request)
        return Response({'deleted': True})


class AdminAdminsView(APIView):
    """GET/POST /api/admin/admins/ - list and create admin accounts (Super admin only)."""
    permission_classes = [IsAdmin]

    def _can_manage(self, user):
        return is_admin_user(user) and (getattr(user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN') == 'SUPER_ADMIN'

    def get(self, request):
        if not self._can_manage(request.user):
            return Response({'detail': 'Only Super admins can view admin accounts.'}, status=403)
        admins = User.objects.filter(Q(role='ADMIN') | Q(is_staff=True)).order_by('email')
        return Response([
            {
                'id': u.id,
                'email': u.email,
                'full_name': (u.get_full_name() or '').strip(),
                'admin_role': getattr(u, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN',
                'is_active': u.is_active,
                'is_suspended': bool(getattr(u, 'is_suspended', False)),
                'is_superuser': u.is_superuser,
                'date_joined': u.date_joined,
            }
            for u in admins
        ])

    def post(self, request):
        if not self._can_manage(request.user):
            return Response({'detail': 'Only Super admins can add admin accounts.'}, status=403)
        email = (request.data.get('email') or '').strip().lower()
        password = request.data.get('password') or ''
        role = (request.data.get('admin_role') or 'SUPPORT').upper()
        full_name = ' '.join((request.data.get('full_name') or '').split()).strip()
        if not email or '@' not in email:
            return Response({'detail': 'Enter a valid email address.'}, status=400)
        if len(password) < 8:
            return Response({'detail': 'Password must be at least 8 characters.'}, status=400)
        if role not in ('SUPER_ADMIN', 'FINANCE', 'SUPPORT', 'CONTENT'):
            return Response({'detail': 'Choose Super admin, Finance, Support or Content.'}, status=400)
        if User.objects.filter(email__iexact=email).exists():
            return Response({'detail': 'An account with that email already exists.'}, status=400)
        parts = full_name.split(None, 1)
        user = User.objects.create_user(
            username=email, email=email, password=password,
            first_name=parts[0] if parts else '', last_name=parts[1] if len(parts) > 1 else '',
            role='ADMIN', is_staff=True, admin_role=role,
        )
        log_audit(request.user, action='admin.create', entity_type='User', entity_id=user.id,
                  summary=f'Created admin {email} ({role})', after={'email': email, 'admin_role': role}, request=request)
        return Response({'id': user.id, 'email': user.email, 'admin_role': role}, status=201)


class AdminAdminDetailView(APIView):
    """PATCH/DELETE /api/admin/admins/<pk>/ - change role, suspend or remove admin access."""
    permission_classes = [IsAdmin]

    def _can_manage(self, user):
        return is_admin_user(user) and (getattr(user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN') == 'SUPER_ADMIN'

    def _get(self, pk):
        return User.objects.filter(Q(pk=pk) & (Q(role='ADMIN') | Q(is_staff=True))).first()

    def patch(self, request, pk):
        if not self._can_manage(request.user):
            return Response({'detail': 'Only Super admins can change admin accounts.'}, status=403)
        admin = self._get(pk)
        if not admin:
            return Response({'detail': 'Admin account not found.'}, status=404)
        before = {
            'admin_role': admin.admin_role, 'is_active': admin.is_active,
            'is_suspended': admin.is_suspended,
        }
        if 'admin_role' in request.data:
            role = str(request.data.get('admin_role') or '').upper()
            if role not in ('SUPER_ADMIN', 'FINANCE', 'SUPPORT', 'CONTENT'):
                return Response({'detail': 'Choose Super admin, Finance, Support or Content.'}, status=400)
            if admin.pk == request.user.pk and role != 'SUPER_ADMIN':
                return Response({'detail': 'You cannot remove your own Super admin role.'}, status=400)
            admin.admin_role = role
        if 'is_suspended' in request.data:
            suspended = bool(request.data.get('is_suspended'))
            if admin.pk == request.user.pk and suspended:
                return Response({'detail': 'You cannot suspend your own account.'}, status=400)
            admin.is_suspended = suspended
        if 'is_active' in request.data:
            admin.is_active = bool(request.data.get('is_active'))
        admin.save(update_fields=['admin_role', 'is_suspended', 'is_active'])
        log_audit(request.user, action='admin.update', entity_type='User', entity_id=admin.id,
                  summary=f'Updated admin {admin.email}', before=before,
                  after={'admin_role': admin.admin_role, 'is_active': admin.is_active, 'is_suspended': admin.is_suspended}, request=request)
        return Response({'id': admin.id, 'admin_role': admin.admin_role, 'is_active': admin.is_active, 'is_suspended': admin.is_suspended})

    def delete(self, request, pk):
        if not self._can_manage(request.user):
            return Response({'detail': 'Only Super admins can remove admin accounts.'}, status=403)
        admin = self._get(pk)
        if not admin:
            return Response({'detail': 'Admin account not found.'}, status=404)
        if admin.pk == request.user.pk:
            return Response({'detail': 'You cannot remove your own admin access.'}, status=400)
        before = {'role': admin.role, 'is_staff': admin.is_staff, 'admin_role': admin.admin_role}
        admin.role = 'ATTENDEE'
        admin.is_staff = False
        admin.is_superuser = False
        admin.save(update_fields=['role', 'is_staff', 'is_superuser'])
        log_audit(request.user, action='admin.remove', entity_type='User', entity_id=admin.id,
                  summary=f'Removed admin access for {admin.email}', before=before,
                  after={'role': admin.role, 'is_staff': admin.is_staff}, request=request)
        return Response({'removed': True})
