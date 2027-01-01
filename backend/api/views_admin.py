from rest_framework import viewsets, status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.decorators import action
from django.db import transaction
from django.db.models import Sum, Count, Q
from django.utils import timezone
from datetime import datetime, time, timedelta, timezone as dt_timezone
from zoneinfo import ZoneInfo
from core.models import (
    User, OrganizerProfile, Event, Payout, Order, OrderItem, OrganizerVerification, Ticket,
    OrganizerWallet, WalletTransaction,
)
from .permissions import IsAdmin, is_admin_user
from core.utils.notifications import send_event_status_update, send_organizer_verification_update
from rest_framework import serializers

# Simple serializers for Admin
class AdminUserSerializer(serializers.ModelSerializer):
    organizer_id = serializers.SerializerMethodField()
    company_name = serializers.SerializerMethodField()
    full_name = serializers.SerializerMethodField()
    phone_number = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'role', 'date_joined', 'organizer_id', 'company_name', 'full_name', 'phone_number', 'first_name', 'last_name', 'is_suspended', 'is_active', 'admin_role')
        read_only_fields = ('id', 'date_joined', 'organizer_id', 'company_name', 'full_name', 'phone_number', 'is_suspended', 'admin_role')

    def get_organizer_id(self, obj):
        try:
            return obj.organizerprofile.id
        except Exception:
            return None

    def get_company_name(self, obj):
        try:
            return obj.organizerprofile.company_name
        except Exception:
            return None

    def get_full_name(self, obj):
        return (obj.get_full_name() or '').strip()

    def get_phone_number(self, obj):
        # Organizer WhatsApp number lives on the organizer profile; attendees
        # keep theirs on the attendee profile. Admins need either to reach out.
        try:
            return obj.organizerprofile.phone_number or ''
        except Exception:
            pass
        try:
            return obj.attendeeprofile.phone_number or ''
        except Exception:
            return ''

class AdminOrganizerVerificationSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source='organizer.company_name', read_only=True)
    user_email = serializers.CharField(source='organizer.user.email', read_only=True)
    bio = serializers.CharField(source='organizer.bio', read_only=True)
    website = serializers.CharField(source='organizer.website', read_only=True)
    instagram_handle = serializers.CharField(source='organizer.instagram_handle', read_only=True)
    
    class Meta:
        model = OrganizerVerification
        fields = ('id', 'organizer', 'company_name', 'user_email', 'bio', 'website', 'instagram_handle', 'status', 'cac_document', 'id_document', 'address', 'address_document')

class AdminEventSerializer(serializers.ModelSerializer):
    organizer_name = serializers.CharField(source='organizer.company_name', read_only=True)
    venue_name = serializers.CharField(source='venue.name', read_only=True)
    tickets_sold = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = ('id', 'title', 'slug', 'description', 'cover_image', 'capacity', 'event_type', 'is_online', 'venue_name', 'country', 'state', 'city', 'status', 'is_hidden', 'organizer_name', 'start_time', 'end_time', 'organizer_contact', 'notification_email', 'emergency_contact', 'age_restriction', 'dress_code', 'page_views', 'tickets_sold')

    def get_tickets_sold(self, obj):
        return Ticket.objects.filter(order__event=obj, order__status='COMPLETED').count()

class AdminPayoutSerializer(serializers.ModelSerializer):
    organizer_name = serializers.CharField(source='wallet.organizer.company_name', read_only=True)
    
    class Meta:
        model = Payout
        fields = ('id', 'wallet', 'organizer_name', 'amount', 'status')

# Views

# CirclePass charges a 5% ticketing fee on paid tickets. Nomba keeps 1.4% of
# the money it collects for processing; the remaining 3.6% is CirclePass's.
CIRCLEPASS_FEE_PERCENT = 5
NOMBA_FEE_PERCENT = 1.4
CIRCLEPASS_NET_FEE_PERCENT = CIRCLEPASS_FEE_PERCENT - NOMBA_FEE_PERCENT

# Reports are read in Nigerian time, even though timestamps are stored in UTC.
REPORTING_TZ = ZoneInfo('Africa/Lagos')

REVENUE_PERIODS = ('daily', 'weekly', 'monthly', 'yearly', 'custom', 'all')


def _period_window(period, start_param=None, end_param=None):
    """Return (start, end, label) UTC datetimes for a reporting period.

    ``start`` is inclusive, ``end`` exclusive. Calendar periods follow Lagos
    time; "all" returns (None, None) so callers skip the date filter.
    Raises ValueError for an unparseable custom range.
    """
    if period in (None, '', 'all'):
        return None, None, 'All time'

    now = timezone.now().astimezone(REPORTING_TZ)

    if period == 'daily':
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        label = 'Today'
    elif period == 'weekly':
        start = (now - timedelta(days=now.weekday())).replace(
            hour=0, minute=0, second=0, microsecond=0,
        )
        label = 'This week'
    elif period == 'monthly':
        start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        label = 'This month'
    elif period == 'yearly':
        start = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
        label = 'This year'
    elif period == 'custom':
        try:
            start_date = datetime.strptime(start_param, '%Y-%m-%d').date()
            end_date = datetime.strptime(end_param, '%Y-%m-%d').date()
        except (TypeError, ValueError):
            raise ValueError('A custom range needs start and end dates as YYYY-MM-DD.')
        if end_date < start_date:
            raise ValueError('The end date cannot be before the start date.')
        start = datetime.combine(start_date, time.min, tzinfo=REPORTING_TZ)
        end = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=REPORTING_TZ)
        return start.astimezone(dt_timezone.utc), end.astimezone(dt_timezone.utc), (
            f"{start_date.strftime('%d %b %Y')} - {end_date.strftime('%d %b %Y')}"
        )
    else:
        raise ValueError('Unknown reporting period.')

    return start.astimezone(dt_timezone.utc), None, label


def _revenue_in_window(start=None, end=None):
    """Platform fees earned on completed paid orders, split with Nomba.

    ``fee_amount`` is only set when the buyer pays the service fee. When the
    organizer absorbs it, CirclePass still keeps 5% of what was collected but
    nothing is recorded on the order, so it is derived from the gross amount.
    Free tickets carry no fee and no Nomba charge.
    """
    orders = Order.objects.filter(status='COMPLETED')
    if start is not None:
        orders = orders.filter(created_at__gte=start)
    if end is not None:
        orders = orders.filter(created_at__lt=end)
    rows = orders.values('fee_amount', 'total_amount', 'payment__amount')

    platform_fees = 0
    gross_sales = 0
    paid_orders = 0

    for row in rows:
        gross = row['payment__amount'] or row['total_amount'] or 0
        if gross <= 0:
            continue
        paid_orders += 1
        gross_sales += gross
        if row['fee_amount'] and row['fee_amount'] > 0:
            platform_fees += row['fee_amount']
        else:
            platform_fees += int(gross * CIRCLEPASS_FEE_PERCENT / 100)

    # The 5% fee splits 1.4 / 3.6 between Nomba and CirclePass.
    nomba_fees = int(platform_fees * NOMBA_FEE_PERCENT / CIRCLEPASS_FEE_PERCENT)

    return {
        'total_fees': platform_fees,
        'nomba_fees': nomba_fees,
        'circlepass_fees': platform_fees - nomba_fees,
        'gross_sales': gross_sales,
        'paid_orders': paid_orders,
    }


def _revenue_payload(period, start_param=None, end_param=None):
    start, end, label = _period_window(period, start_param, end_param)
    data = _revenue_in_window(start, end)
    data.update({
        'period': period or 'all',
        'label': label,
        'start': start.isoformat() if start else None,
        'end': end.isoformat() if end else None,
        'fee_percent': CIRCLEPASS_FEE_PERCENT,
        'nomba_percent': NOMBA_FEE_PERCENT,
        'circlepass_percent': CIRCLEPASS_NET_FEE_PERCENT,
    })
    return data


class AdminOverviewView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request, *args, **kwargs):
        total_users = User.objects.count()
        active_events = Event.objects.filter(status__in=['PUBLISHED', 'LIVE']).count()
        now = timezone.now()
        live_events_count = Event.objects.filter(
            status__in=['PUBLISHED', 'LIVE'], start_time__lte=now, end_time__gte=now
        ).count()
        upcoming_events_count = Event.objects.filter(
            status__in=['PUBLISHED', 'LIVE'], start_time__gt=now
        ).count()
        events_awaiting_review = Event.objects.filter(
            status__in=['SUBMITTED', 'UNDER_REVIEW']
        ).count()

        # Real admin queues that power the Home action list and Needs a look.
        from core.models import (
            AmbassadorApplication, EventGalleryItem, OrganizerVerification, SupportTicket,
        )
        pending_verifications_count = OrganizerVerification.objects.exclude(
            status__in=['Verified', 'Rejected', 'Unverified']
        ).count()
        pending_ambassadors_count = AmbassadorApplication.objects.filter(status='PENDING').count()
        reported_gallery_count = EventGalleryItem.objects.filter(is_reported=True).count()
        open_support_tickets_count = SupportTicket.objects.filter(
            status__in=['OPEN', 'IN_PROGRESS']
        ).count()

        pending_payouts_count = Payout.objects.filter(status__in=['Pending', 'PROCESSING']).count()
        failed_payouts_count = Payout.objects.filter(
            status__in=['Failed', 'FAILED'], admin_resolved=False
        ).count()
        
        total_tickets_sold = Ticket.objects.filter(status__in=['ISSUED', 'ACTIVE', 'USED']).count()
        total_ticket_scans = Ticket.objects.filter(status='USED').count()
        
        platform_revenue = _revenue_in_window()['total_fees']
        total_event_visits = Event.objects.aggregate(total=Sum('page_views'))['total'] or 0

        # Period windows for the admin dashboard (Part 3 item 36).
        from api.views_admin_extra import _lagos_day_start
        from core.models import Payment
        windows = {}
        for label, days_ago in (('today', 0), ('7d', 6), ('30d', 29)):
            since = _lagos_day_start(days_ago)
            completed = Order.objects.filter(status='COMPLETED', created_at__gte=since)
            tickets_sold = OrderItem.objects.filter(order__in=completed).aggregate(q=Sum('quantity'))['q'] or 0
            gross = completed.aggregate(s=Sum('total_amount'))['s'] or 0
            fees = completed.aggregate(s=Sum('fee_amount'))['s'] or 0
            windows[label] = {
                'tickets_sold': int(tickets_sold),
                'gross_revenue': int(gross),
                'circlepass_fees': int(fees),
                'new_users': User.objects.filter(date_joined__gte=since).count(),
                'new_organisers': OrganizerProfile.objects.filter(user__date_joined__gte=since).count(),
                'live_events': live_events_count,
                'pending_payouts': pending_payouts_count,
                'failed_payments': Payment.objects.filter(status='FAILED', created_at__gte=since).count(),
            }

        # Payouts feed for the admin dashboard (every request, success, failure).
        recent_payouts = [{
            'id': p.id,
            'reference': p.reference,
            'organizer_name': p.wallet.organizer.company_name,
            'organizer_email': p.wallet.organizer.user.email,
            'amount': p.amount,
            'status': p.status,
            'failure_reason': p.failure_reason,
            'admin_resolved': p.admin_resolved,
            'requested_at': p.requested_at,
        } for p in Payout.objects.select_related(
            'wallet__organizer__user'
        ).order_by('-requested_at')[:10]]

        # Visits next to sales, per event.
        events_summary = []
        for ev in Event.objects.select_related('organizer').order_by('-page_views', '-id')[:50]:
            sold = Ticket.objects.filter(order__event=ev, order__status='COMPLETED').count()
            visits = ev.page_views or 0
            events_summary.append({
                'id': ev.id,
                'title': ev.title,
                'status': ev.status,
                'page_views': visits,
                'tickets_sold': sold,
                'conversion_percent': round((sold / visits) * 100, 1) if visits else 0,
            })
        
        return Response({
            'total_users': total_users,
            'active_events': active_events,
            'live_events_count': live_events_count,
            'upcoming_events_count': upcoming_events_count,
            'events_awaiting_review': events_awaiting_review,
            'pending_verifications_count': pending_verifications_count,
            'pending_ambassadors_count': pending_ambassadors_count,
            'reported_gallery_count': reported_gallery_count,
            'open_support_tickets_count': open_support_tickets_count,
            'pending_payouts_count': pending_payouts_count,
            'failed_payouts_count': failed_payouts_count,
            'total_tickets_sold': total_tickets_sold,
            'total_ticket_scans': total_ticket_scans,
            'platform_revenue': platform_revenue,
            'total_event_visits': total_event_visits,
            'windows': windows,
            'recent_payouts': recent_payouts,
            'events_summary': events_summary,
        })


class AdminRevenueView(APIView):
    """GET /api/admin/revenue/?period=daily|weekly|monthly|yearly|custom|all

    Custom ranges also need ``start`` and ``end`` (YYYY-MM-DD, inclusive).
    Returns the fee total for the period plus the Nomba/CirclePass split.
    """
    permission_classes = [IsAdmin]

    def get(self, request):
        period = request.query_params.get('period', 'all')
        if period not in REVENUE_PERIODS:
            return Response(
                {'detail': 'period must be one of: ' + ', '.join(REVENUE_PERIODS)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            payload = _revenue_payload(
                period,
                request.query_params.get('start'),
                request.query_params.get('end'),
            )
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(payload)



class AdminUserViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdmin]
    queryset = User.objects.all().order_by('-date_joined')
    serializer_class = AdminUserSerializer

    def _role_ok(self, request):
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        return is_admin_user(request.user) and role in ('SUPER_ADMIN', 'SUPPORT')

    def partial_update(self, request, *args, **kwargs):
        if not self._role_ok(request):
            return Response({'detail': 'Your admin role cannot edit users.'}, status=403)
        return super().partial_update(request, *args, **kwargs)

    @action(detail=True, methods=['post'])
    def suspend(self, request, pk=None):
        if not self._role_ok(request):
            return Response({'detail': 'Your admin role cannot suspend users.'}, status=403)
        from core.utils.audit import log_audit
        user = self.get_object()
        if user.pk == request.user.pk:
            return Response({'detail': 'You cannot suspend your own account.'}, status=400)
        before = {'is_suspended': user.is_suspended}
        user.is_suspended = True
        user.save(update_fields=['is_suspended'])
        log_audit(request.user, action='user.suspend', entity_type='User', entity_id=user.id,
                  summary=f'Suspended {user.email}', before=before, after={'is_suspended': True}, request=request)
        return Response({'is_suspended': True})

    @action(detail=True, methods=['post'])
    def unsuspend(self, request, pk=None):
        if not self._role_ok(request):
            return Response({'detail': 'Your admin role cannot unsuspend users.'}, status=403)
        from core.utils.audit import log_audit
        user = self.get_object()
        before = {'is_suspended': user.is_suspended}
        user.is_suspended = False
        user.is_active = True
        user.save(update_fields=['is_suspended', 'is_active'])
        log_audit(request.user, action='user.unsuspend', entity_type='User', entity_id=user.id,
                  summary=f'Unsuspended {user.email}', before=before, after={'is_suspended': False}, request=request)
        return Response({'is_suspended': False})

    @action(detail=True, methods=['post'])
    def reset_password(self, request, pk=None):
        if not self._role_ok(request):
            return Response({'detail': 'Your admin role cannot reset passwords.'}, status=403)
        import secrets
        from core.utils.audit import log_audit
        user = self.get_object()
        new_password = (request.data.get('password') or '').strip() or secrets.token_urlsafe(9)
        if len(new_password) < 8:
            return Response({'detail': 'Password must be at least 8 characters.'}, status=400)
        user.set_password(new_password)
        user.save(update_fields=['password'])
        log_audit(request.user, action='user.reset_password', entity_type='User', entity_id=user.id,
                  summary=f'Reset password for {user.email}', request=request)
        return Response({'detail': 'Password reset.', 'temporary_password': None if request.data.get('password') else new_password})

class AdminOrganizerVerificationViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdmin]
    queryset = OrganizerVerification.objects.all()
    serializer_class = AdminOrganizerVerificationSerializer

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        verif = self.get_object()
        verif.status = 'Verified'
        verif.save()
        
        # Mark profile as verified
        verif.organizer.is_verified = True
        verif.organizer.save()
        
        send_organizer_verification_update(verif)
        return Response({"status": "Verified"})

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        verif = self.get_object()
        verif.status = 'Rejected'
        verif.save()
        
        verif.organizer.is_verified = False
        verif.organizer.save()
        
        send_organizer_verification_update(verif)
        return Response({"status": "Rejected"})

class AdminEventViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdmin]
    queryset = Event.objects.all().order_by('-id')
    serializer_class = AdminEventSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        status_filter = self.request.query_params.get('status', None)
        if status_filter:
            qs = qs.filter(status=status_filter)
        return qs

    @action(detail=True, methods=['post'])
    def toggle_hidden(self, request, pk=None):
        from core.utils.audit import log_audit
        event = self.get_object()
        before = {'is_hidden': event.is_hidden}
        event.is_hidden = not event.is_hidden
        event.save(update_fields=['is_hidden'])
        log_audit(
            request.user, action='event.hide' if event.is_hidden else 'event.unhide',
            entity_type='Event', entity_id=event.id,
            summary=('Hidden' if event.is_hidden else 'Unhidden') + f' {event.title}',
            before=before, after={'is_hidden': event.is_hidden}, request=request,
        )
        return Response({'is_hidden': event.is_hidden})

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        event = self.get_object()
        previous = event.status
        event.status = 'PUBLISHED'
        event.save()
        send_event_status_update(event)
        if previous != 'PUBLISHED':
            try:
                from core.utils.notifications import notify_followers_new_event
                notify_followers_new_event(event)
            except Exception:
                pass
        return Response({"status": "PUBLISHED"})

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        event = self.get_object()
        event.status = 'REJECTED'
        event.save()
        send_event_status_update(event)
        return Response({"status": "REJECTED"})

class AdminPayoutViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdmin]
    queryset = Payout.objects.all().order_by('-id')
    serializer_class = AdminPayoutSerializer

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        payout = self.get_object()
        if payout.status in ['Pending', 'PROCESSING']:
            payout.status = 'SUCCESSFUL'
            payout.save()
            
            # Deduct from wallet's pending balance
            wallet = payout.wallet
            wallet.pending_balance -= payout.amount
            if wallet.pending_balance < 0:
                wallet.pending_balance = 0
            wallet.save()
            try:
                from core.utils.notifications import notify_admins_payout
                notify_admins_payout(payout, 'completed')
            except Exception:
                pass
            
            return Response({"status": "Completed"})
        return Response({"detail": "Payout is not pending"}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        payout = self.get_object()
        if payout.status in ['Pending', 'PROCESSING']:
            payout.status = 'FAILED'
            payout.save()
            try:
                from core.utils.notifications import notify_admins_payout
                notify_admins_payout(payout, 'failed')
            except Exception:
                pass
            return Response({"status": "Rejected"})
        return Response({"detail": "Payout is not pending"}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """Mark an old failed payout as checked/resolved so Needs Attention stays accurate."""
        payout = self.get_object()
        payout.admin_resolved = True
        payout.save(update_fields=['admin_resolved', 'updated_at'])
        return Response({"status": "resolved", "admin_resolved": True})


class AdminReconcilePaymentsView(APIView):
    """
    POST /api/admin/reconcile-payments/

    Admin-only endpoint. Scans ALL PENDING and CANCELLED orders that have a
    Paystack payment reference, verifies each one against Paystack, and
    auto-fulfills any confirmed payments that never got tickets issued.

    Optional body param:
      { "hours": 72 }   (default: 72 hours look-back window)

    Returns a detailed list of every recovered order + attendee info.
    """
    permission_classes = [IsAdmin]

    def post(self, request):
        from core.models import Payment
        from core.utils.paystack import verify_transaction
        from core.utils.fulfillment import fulfill_order
        from django.utils import timezone
        from datetime import timedelta
        import logging

        logger = logging.getLogger(__name__)

        hours = int(request.data.get('hours', 72))
        cutoff = timezone.now() - timedelta(hours=hours)

        pending_payments = Payment.objects.filter(
            created_at__gte=cutoff,
            status__in=['PENDING', 'FAILED'],
            order__status__in=['PENDING', 'CANCELLED'],
        ).select_related('order', 'order__event', 'order__attendee__user').exclude(provider='FREE')

        total_checked = pending_payments.count()
        recovered = []
        already_paid = []
        failed_check = []

        for payment in pending_payments:
            if not payment.reference:
                continue
            try:
                res = verify_transaction(payment.reference)
                v_status = res.get('data', {}).get('status')

                if v_status == 'success':
                    # Already fulfilled check (idempotent)
                    if payment.order.status == 'COMPLETED':
                        already_paid.append(payment.reference)
                        continue

                    payment.status = 'SUCCESS'
                    payment.paid_at = timezone.now()
                    payment.channel = res['data'].get('channel', '')
                    payment.provider_data = res['data']
                    payment.save(update_fields=['status', 'paid_at', 'channel', 'provider_data', 'updated_at'])

                    tickets = fulfill_order(payment.order, payment=payment)
                    payment.order.refresh_from_db()

                    attendee_email = payment.order.guest_email or (
                        payment.order.attendee.user.email if payment.order.attendee else 'N/A'
                    )
                    attendee_name = payment.order.guest_name or (
                        payment.order.attendee.user.get_full_name() if payment.order.attendee else 'N/A'
                    )

                    recovered.append({
                        'order_id': payment.order_id,
                        'reference': payment.reference,
                        'attendee_name': attendee_name,
                        'attendee_email': attendee_email,
                        'event': payment.order.event.title if payment.order.event else 'N/A',
                        'amount_naira': payment.amount / 100,
                        'tickets_issued': len(tickets),
                        'ticket_qr_tokens': [t.qr_token for t in tickets],
                    })
                    logger.info(f"[Reconcile] Recovered order #{payment.order_id} ({attendee_email})")

            except Exception as e:
                failed_check.append({'reference': payment.reference, 'error': str(e)})
                logger.warning(f"[Reconcile] Error checking {payment.reference}: {e}")

        return Response({
            'look_back_hours': hours,
            'total_payments_checked': total_checked,
            'recovered_count': len(recovered),
            'recovered_orders': recovered,
            'already_paid_count': len(already_paid),
            'failed_checks': failed_check,
        })


def _organizer_by_ref(pk):
    """Resolve an organizer dashboard from an OrganizerProfile id or a user id.

    The admin UI links with the OrganizerProfile id, and only falls back to a
    user id when a profile is missing. Those two id spaces overlap (profile 27
    and user 27 are different people), so the old
    ``filter(Q(id=pk) | Q(user_id=pk)).first()`` could open a different
    organizer's dashboard. Exact profile id wins; user id is a last resort.
    """
    return (
        OrganizerProfile.objects.select_related('user').filter(pk=pk).first()
        or OrganizerProfile.objects.select_related('user').filter(user_id=pk).first()
    )


class AdminOrganizerDetailView(APIView):
    """
    GET /api/admin/organizers/<pk>/
    Returns full dashboard view for a specific organizer:
    wallet balance, all events with tickets sold, capacity, revenue, ticket tiers, and recent orders.
    Accessible only by ADMIN.
    """
    permission_classes = [IsAdmin]

    def get(self, request, pk):
        organizer = _organizer_by_ref(pk)
        if not organizer:
            return Response({"detail": "Organiser not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            from core.utils.audit import log_audit
            log_audit(
                request.user, action='admin.view_as_organizer', entity_type='OrganizerProfile',
                entity_id=organizer.id,
                summary=f'Viewed organiser dashboard for {organizer.company_name} (read-only)',
                request=request,
            )
        except Exception:
            pass

        # 1. Wallet & Bank Info
        try:
            from core.models import OrganizerWallet
            wallet = OrganizerWallet.objects.get(organizer=organizer)
            wallet_data = {
                "available_balance": wallet.available_balance,
                "total_earnings": wallet.total_earnings,
                "pending_balance": wallet.pending_balance,
                "total_payouts": wallet.total_payouts,
                "bank_name": wallet.bank_name,
                "account_number": wallet.account_number,
                "account_name": wallet.account_name,
            }
        except Exception:
            wallet_data = {
                "available_balance": 0,
                "total_earnings": 0,
                "pending_balance": 0,
                "total_payouts": 0,
                "bank_name": "",
                "account_number": "",
                "account_name": "",
            }

        if not (wallet_data.get("bank_name") or wallet_data.get("account_number")):
            try:
                from core.models import OrganizerBankAccount
                acct = OrganizerBankAccount.objects.filter(organizer=organizer).order_by('-is_default', '-id').first()
                if acct:
                    wallet_data["bank_name"] = acct.bank_name or ''
                    wallet_data["account_number"] = acct.account_number or ''
                    wallet_data["account_name"] = acct.account_name or ''
            except Exception:
                pass

        # 2. Events & Metrics
        events_qs = Event.objects.filter(organizer=organizer).order_by('-id')
        total_tickets_sold = 0
        total_used_tickets = 0
        total_organizer_revenue = 0
        events_data = []

        for ev in events_qs:
            ev_tickets_sold = Ticket.objects.filter(order__event=ev, order__status='COMPLETED', status='ACTIVE').count()
            tt_sold = sum(tt.quantity_sold for tt in ev.ticket_types.all())
            ev_tickets_sold = max(ev_tickets_sold, tt_sold)
            ev_tickets_used = Ticket.objects.filter(order__event=ev, order__status='COMPLETED', status='USED').count()
            total_tickets_sold += ev_tickets_sold
            total_used_tickets += ev_tickets_used

            rev_aggr = Order.objects.filter(event=ev, status='COMPLETED').aggregate(
                subtotal_sum=Sum('subtotal'),
                discount_sum=Sum('discount_amount')
            )
            subtotal = rev_aggr['subtotal_sum'] or 0
            discount = rev_aggr['discount_sum'] or 0
            if getattr(ev, 'absorb_fees', False):
                ev_revenue = int((subtotal - discount) * 0.95)
            else:
                ev_revenue = subtotal - discount

            total_organizer_revenue += ev_revenue

            ticket_types_data = []
            for tt in ev.ticket_types.all():
                ticket_types_data.append({
                    "id": tt.id,
                    "name": tt.name,
                    "tier": tt.tier,
                    "price": tt.price,
                    "quantity": tt.quantity,
                    "quantity_sold": tt.quantity_sold,
                    "quantity_remaining": tt.quantity_remaining,
                    "is_sold_out": tt.is_sold_out,
                })

            events_data.append({
                "id": ev.id,
                "title": ev.title,
                "slug": ev.slug,
                "status": ev.status,
                "event_type": ev.event_type,
                "start_time": ev.start_time,
                "end_time": ev.end_time,
                "city": ev.city,
                "country": ev.country,
                "location_name": ev.location_name,
                "venue_name": ev.venue.name if ev.venue else (ev.location_name or "TBA"),
                "cover_image": ev.cover_image,
                "capacity": ev.capacity,
                "tickets_sold": ev_tickets_sold,
                "tickets_used": ev_tickets_used,
                "revenue": ev_revenue,
                "net_revenue": ev_revenue,
                "ticket_types": ticket_types_data,
                "ticket_tiers": ticket_types_data,
            })

        # 3. Recent Orders
        recent_orders_qs = Order.objects.filter(event__organizer=organizer, status='COMPLETED').order_by('-id')[:30]
        recent_orders_data = []
        for o in recent_orders_qs:
            ref = ""
            channel = "paystack"
            if hasattr(o, 'payment'):
                ref = o.payment.reference
                channel = o.payment.channel or "paystack"
            else:
                ref = f"ORD-{o.id}"

            customer_name = o.guest_name or (o.attendee.user.get_full_name() if o.attendee else "Customer")
            customer_email = o.guest_email or (o.attendee.user.email if o.attendee else "")

            order_tickets = list(o.tickets.select_related('ticket_type').all())
            buyer_phone = o.guest_phone or (
                o.attendee.user.phone if o.attendee and hasattr(o.attendee.user, 'phone') else ''
            ) or (getattr(o.attendee, 'phone_number', '') if o.attendee else '')
            tiers = sorted({
                (t.ticket_type.name or t.ticket_type.tier).replace('_', ' ').upper()
                for t in order_tickets if t.ticket_type_id
            })
            checked_in = bool(order_tickets) and all(t.status == 'USED' for t in order_tickets)

            recent_orders_data.append({
                "id": o.id,
                "order_number": f"ORD-{o.id}",
                "event_id": o.event_id,
                "event_title": o.event.title if o.event else "N/A",
                "customer_name": customer_name,
                "attendee_name": customer_name,
                "customer_email": customer_email,
                "attendee_email": customer_email,
                "buyer_phone": buyer_phone or "",
                "tiers": ", ".join(tiers),
                "tier": ", ".join(tiers),
                "checked_in": checked_in,
                "checkin_status": "Checked in" if checked_in else "Not checked in",
                "amount": o.total_amount,
                "total_amount": o.total_amount,
                "tickets_count": len(order_tickets) or o.tickets.count(),
                "ticket_count": len(order_tickets) or o.tickets.count(),
                "created_at": o.created_at,
                "reference": ref,
                "paystack_reference": ref,
                "channel": channel,
                "status": o.status,
            })

        checkin_rate = round((total_used_tickets / total_tickets_sold * 100)) if total_tickets_sold > 0 else 0

        # Verification info
        try:
            verif = OrganizerVerification.objects.filter(organizer=organizer).first()
            verif_status = verif.status if verif else ("Verified" if organizer.is_verified else "Unverified")
            cac_doc = verif.cac_document.url if (verif and verif.cac_document) else None
            id_doc = verif.id_document.url if (verif and verif.id_document) else None
            verif_address = verif.address if verif else ""
            address_doc = verif.address_document.url if (verif and verif.address_document) else None
        except Exception:
            verif_status = "Verified" if organizer.is_verified else "Unverified"
            cac_doc = None
            id_doc = None
            verif_address = ""
            address_doc = None

        summary_data = {
            "total_events": events_qs.count(),
            "total_tickets_sold": total_tickets_sold,
            "total_tickets_used": total_used_tickets,
            "total_revenue": total_organizer_revenue,
            "checkin_rate": checkin_rate,
            "active_events": sum(1 for e in events_data if e["status"] in ["PUBLISHED", "LIVE"]),
            "available_balance": wallet_data["available_balance"],
        }

        return Response({
            "organizer": {
                "id": organizer.id,
                "company_name": organizer.company_name,
                "contact_email": organizer.contact_email or organizer.user.email,
                "email": organizer.user.email,
                "username": organizer.user.username,
                "first_name": organizer.user.first_name,
                "last_name": organizer.user.last_name,
                "phone": organizer.phone_number or getattr(organizer.user, "phone", "") or "",
                "bio": organizer.bio,
                "website": organizer.website,
                "instagram_handle": organizer.instagram_handle,
                "logo": organizer.logo,
                "is_verified": organizer.is_verified,
                "verification_status": verif_status,
                "cac_document": cac_doc,
                "id_document": id_doc,
                "address": verif_address,
                "address_document": address_doc,
                "created_at": organizer.user.date_joined,
                "user": {
                    "id": organizer.user.id,
                    "username": organizer.user.username,
                    "email": organizer.user.email,
                    "date_joined": organizer.user.date_joined,
                }
            },
            "wallet": wallet_data,
            "summary": summary_data,
            "metrics": summary_data,
            "events": events_data,
            "recent_orders": recent_orders_data,
        })



# ─────────────────────────────────────────────────────────────────────────────
# ADMIN EDIT VIEWS
# ─────────────────────────────────────────────────────────────────────────────

from core.models import TicketType


class AdminOrganizerEditView(APIView):
    """PATCH /admin/organizers/<pk>/edit/ - update User + OrganizerProfile fields."""
    permission_classes = [IsAdmin]

    def patch(self, request, pk):
        try:
            organizer = OrganizerProfile.objects.select_related('user').get(pk=pk)
        except OrganizerProfile.DoesNotExist:
            return Response({'error': 'Organiser not found'}, status=status.HTTP_404_NOT_FOUND)

        data = request.data
        user = organizer.user

        # ── User fields ───────────────────────────────────────────────────────
        user_changed = False
        for field in ('first_name', 'last_name', 'email'):
            if field in data:
                setattr(user, field, data[field])
                user_changed = True
        if 'role' in data and data['role'] in ('ATTENDEE', 'ORGANIZER', 'ADMIN'):
            user.role = data['role']
            user_changed = True
        if user_changed:
            user.save()

        # ── OrganizerProfile fields ───────────────────────────────────────────
        org_changed = False
        for field in ('company_name', 'contact_email', 'bio', 'website', 'instagram_handle'):
            if field in data:
                setattr(organizer, field, data[field])
                org_changed = True
        # The contact number lives on the organizer profile now (it used to be
        # written to a non-existent User.phone attribute and silently lost).
        if 'phone' in data or 'phone_number' in data:
            organizer.phone_number = (data.get('phone_number') or data.get('phone') or '').strip()
            org_changed = True
        if 'is_verified' in data:
            organizer.is_verified = bool(data['is_verified'])
            org_changed = True
        if org_changed:
            organizer.save()

        return Response({'success': True, 'message': 'Organiser updated successfully'})


class AdminOrganizerWalletView(APIView):
    """PATCH /api/admin/organizers/<pk>/wallet/ - set an organizer's balance.

    Super admins occasionally have to put a wallet right: money sent outside
    CirclePass, a balance restored from a backup, or a correction after a
    failed payout. Only the fields sent are touched, and every change leaves a
    ledger entry so the organizer's own transaction history explains the new
    figure.

    Amounts are in kobo, matching every other money field in the API.
    """
    permission_classes = [IsAdmin]

    # ₦10bn ceiling: catches someone typing naira into a kobo field, or a
    # stray keypress adding zeros.
    MAX_KOBO = 10 ** 12
    EDITABLE = ('available_balance', 'pending_balance')

    @staticmethod
    def _wallet_payload(wallet):
        wallet.refresh_from_db()
        return {
            'available_balance': wallet.available_balance,
            'pending_balance': wallet.pending_balance,
            'total_earnings': wallet.total_earnings,
            'total_payouts': wallet.total_payouts,
        }

    def patch(self, request, pk):
        organizer = _organizer_by_ref(pk)
        if not organizer:
            return Response({'detail': 'Organizer not found.'}, status=status.HTTP_404_NOT_FOUND)

        wallet, _ = OrganizerWallet.objects.get_or_create(organizer=organizer)

        body = request.data or {}
        wanted = {}
        for field in self.EDITABLE:
            if field not in body or body[field] in (None, ''):
                continue
            try:
                value = int(str(body[field]).strip())
            except (TypeError, ValueError):
                return Response(
                    {'detail': f'{field} must be a whole number of kobo.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if value < 0:
                return Response(
                    {'detail': f'{field} cannot be negative.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if value > self.MAX_KOBO:
                return Response(
                    {'detail': f'{field} is too large. Amounts are in kobo (₦1 = 100).'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            wanted[field] = value

        if not wanted:
            return Response(
                {'detail': 'Send available_balance (and optionally pending_balance), in kobo.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reason = (body.get('reason') or '').strip()
        changes = []

        with transaction.atomic():
            locked = OrganizerWallet.objects.select_for_update().get(pk=wallet.pk)
            for field, value in wanted.items():
                old = getattr(locked, field)
                if old != value:
                    changes.append((field, old, value))
                    setattr(locked, field, value)

            if changes:
                locked.save(update_fields=[f for f, _, _ in changes] + ['updated_at'])

                stamp = timezone.now()
                for index, (field, old, value) in enumerate(changes):
                    delta = value - old
                    WalletTransaction.objects.create(
                        wallet=locked,
                        type='REVERSAL',
                        amount=abs(delta),
                        balance_after=locked.available_balance,
                        reference=f'ADMIN-{request.user.id}-{stamp.strftime("%Y%m%d%H%M%S")}-{index + 1}',
                        description=(
                            f'{field.replace("_", " ").capitalize()} adjusted by CirclePass '
                            f'support ({request.user.email}): ₦{old / 100:,.2f} → '
                            f'₦{value / 100:,.2f}'
                            + (f'. Reason: {reason}' if reason else '')
                        ),
                    )

        return Response({
            'success': True,
            'organizer_id': organizer.id,
            'wallet': self._wallet_payload(wallet),
            'changes': [
                {'field': field, 'from': old, 'to': value}
                for field, old, value in changes
            ],
            'message': (
                'Balance updated.' if changes
                else 'No change - the balance was already that value.'
            ),
        })


class AdminEventDetailView2(APIView):
    """GET /admin/events/<pk>/detail/ - full event data for the edit form."""
    permission_classes = [IsAdmin]

    def get(self, request, pk):
        try:
            event = Event.objects.select_related('organizer', 'organizer__user', 'category', 'venue').get(pk=pk)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=status.HTTP_404_NOT_FOUND)

        ticket_types = TicketType.objects.filter(event=event).order_by('sort_order', 'price')
        tts = []
        for tt in ticket_types:
            tts.append({
                'id': tt.id,
                'name': tt.name,
                'tier': tt.tier,
                'description': tt.description,
                'price': tt.price,           # kobo
                'price_naira': tt.price / 100,
                'quantity': tt.quantity,
                'quantity_sold': tt.quantity_sold,
                'sale_start': tt.sale_start,
                'sale_end': tt.sale_end,
                'is_active': tt.is_active,
                'sort_order': tt.sort_order,
            })

        # All organizers for reassign dropdown
        all_organizers = OrganizerProfile.objects.select_related('user').order_by('company_name')
        organizers_list = [
            {'id': o.id, 'company_name': o.company_name, 'email': o.user.email}
            for o in all_organizers
        ]

        return Response({
            'event': {
                'id': event.id,
                'title': event.title,
                'slug': event.slug,
                'description': event.description,
                'cover_image': event.cover_image,
                'event_type': event.event_type,
                'status': event.status,
                'country': event.country,
                'state': event.state,
                'city': event.city,
                'location_name': event.location_name,
                'start_time': event.start_time,
                'end_time': event.end_time,
                'capacity': event.capacity,
                'organizer_contact': event.organizer_contact,
                'notification_email': event.notification_email,
                'instagram_handle': event.instagram_handle,
                'tiktok_handle': event.tiktok_handle,
                'emergency_contact': event.emergency_contact,
                'age_restriction': event.age_restriction,
                'dress_code': event.dress_code,
                'lineup': event.lineup,
                'absorb_fees': event.absorb_fees,
                'sales_paused': event.sales_paused,
                'waitlist_enabled': event.waitlist_enabled,
                'organizer_id': event.organizer.id,
                'organizer_name': event.organizer.company_name,
                'category_id': event.category_id,
            },
            'ticket_types': tts,
            'all_organizers': organizers_list,
        })


class AdminEventEditView(APIView):
    """PATCH /admin/events/<pk>/edit/ - update event fields + reassign organizer."""
    permission_classes = [IsAdmin]

    EDITABLE_FIELDS = [
        'title', 'description', 'cover_image', 'event_type', 'status',
        'country', 'state', 'city', 'location_name',
        'start_time', 'end_time', 'capacity',
        'organizer_contact', 'notification_email', 'instagram_handle', 'tiktok_handle',
        'emergency_contact', 'age_restriction', 'dress_code', 'lineup',
        'absorb_fees', 'sales_paused', 'waitlist_enabled',
    ]

    def patch(self, request, pk):
        try:
            event = Event.objects.get(pk=pk)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=status.HTTP_404_NOT_FOUND)

        data = request.data

        for field in self.EDITABLE_FIELDS:
            if field in data:
                val = data[field]
                if field in ('start_time', 'end_time'):
                    val = val if val else None
                elif field == 'capacity':
                    try:
                        val = int(val) if val is not None and val != '' else 0
                    except (ValueError, TypeError):
                        val = 0
                elif field in ('absorb_fees', 'sales_paused', 'waitlist_enabled'):
                    val = bool(val)
                setattr(event, field, val)

        if 'organizer_id' in data and data['organizer_id']:
            try:
                org = OrganizerProfile.objects.get(pk=data['organizer_id'])
                event.organizer = org
            except OrganizerProfile.DoesNotExist:
                return Response({'error': 'Organizer not found'}, status=status.HTTP_400_BAD_REQUEST)

        event.save()
        return Response({'success': True, 'message': 'Event updated successfully'})


class AdminTicketTypeListCreateView(APIView):
    """
    GET  /admin/events/<event_pk>/ticket-types/  - list ticket types
    POST /admin/events/<event_pk>/ticket-types/  - create new ticket type
    """
    permission_classes = [IsAdmin]

    def get(self, request, event_pk):
        try:
            event = Event.objects.get(pk=event_pk)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        tts = TicketType.objects.filter(event=event).order_by('sort_order', 'price')
        data = [{
            'id': tt.id,
            'name': tt.name,
            'tier': tt.tier,
            'description': tt.description,
            'price': tt.price,
            'price_naira': tt.price / 100,
            'quantity': tt.quantity,
            'quantity_sold': tt.quantity_sold,
            'sale_start': tt.sale_start,
            'sale_end': tt.sale_end,
            'is_active': tt.is_active,
            'sort_order': tt.sort_order,
        } for tt in tts]
        return Response(data)

    def post(self, request, event_pk):
        try:
            event = Event.objects.get(pk=event_pk)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)

        d = request.data
        try:
            price_naira = float(d.get('price_naira', 0)) if d.get('price_naira') not in (None, '') else 0
        except (ValueError, TypeError):
            price_naira = 0
        price_kobo = int(round(price_naira * 100))

        try:
            qty = int(d.get('quantity', 0)) if d.get('quantity') not in (None, '') else 0
        except (ValueError, TypeError):
            qty = 0

        try:
            s_order = int(d.get('sort_order', 0)) if d.get('sort_order') not in (None, '') else 0
        except (ValueError, TypeError):
            s_order = 0

        tt = TicketType.objects.create(
            event=event,
            name=d.get('name', 'New Ticket'),
            tier=d.get('tier', 'REGULAR'),
            description=d.get('description', ''),
            price=price_kobo,
            quantity=qty,
            sale_start=d.get('sale_start') or None,
            sale_end=d.get('sale_end') or None,
            is_active=bool(d.get('is_active', True)),
            sort_order=s_order,
        )
        return Response({
            'id': tt.id,
            'name': tt.name,
            'tier': tt.tier,
            'description': tt.description,
            'price': tt.price,
            'price_naira': tt.price / 100,
            'quantity': tt.quantity,
            'quantity_sold': tt.quantity_sold,
            'is_active': tt.is_active,
            'sort_order': tt.sort_order,
        }, status=201)


class AdminTicketTypeDetailView(APIView):
    """
    PATCH  /admin/ticket-types/<pk>/  - update ticket type
    DELETE /admin/ticket-types/<pk>/  - delete (only if no sales)
    """
    permission_classes = [IsAdmin]

    def _get_tt(self, pk):
        try:
            return TicketType.objects.get(pk=pk)
        except TicketType.DoesNotExist:
            return None

    def patch(self, request, pk):
        tt = self._get_tt(pk)
        if not tt:
            return Response({'error': 'Ticket type not found'}, status=404)

        d = request.data
        if 'name' in d:
            tt.name = d['name']
        if 'tier' in d:
            tt.tier = d['tier']
        if 'description' in d:
            tt.description = d['description']
        if 'price_naira' in d:
            try:
                tt.price = int(round(float(d['price_naira']) * 100))
            except (ValueError, TypeError):
                pass
        if 'price' in d:   # allow raw kobo too
            try:
                tt.price = int(d['price'])
            except (ValueError, TypeError):
                pass
        if 'quantity' in d:
            try:
                new_qty = int(d['quantity'])
                if new_qty < tt.quantity_sold:
                    return Response(
                        {'error': f'Cannot set quantity below tickets already sold ({tt.quantity_sold})'},
                        status=400
                    )
                tt.quantity = new_qty
            except (ValueError, TypeError):
                pass
        if 'quantity_sold' in d:
            try:
                tt.quantity_sold = max(0, int(d['quantity_sold']))
            except (ValueError, TypeError):
                pass
        if 'sale_start' in d:
            tt.sale_start = d['sale_start'] or None
        if 'sale_end' in d:
            tt.sale_end = d['sale_end'] or None
        if 'is_active' in d:
            tt.is_active = bool(d['is_active'])
        if 'sort_order' in d:
            try:
                tt.sort_order = int(d['sort_order'])
            except (ValueError, TypeError):
                pass

        tt.save()
        return Response({
            'id': tt.id,
            'name': tt.name,
            'tier': tt.tier,
            'price': tt.price,
            'price_naira': tt.price / 100,
            'quantity': tt.quantity,
            'quantity_sold': tt.quantity_sold,
            'is_active': tt.is_active,
        })

    def delete(self, request, pk):
        tt = self._get_tt(pk)
        if not tt:
            return Response({'error': 'Ticket type not found'}, status=404)
        if tt.quantity_sold > 0:
            return Response(
                {'error': f'Cannot delete: {tt.quantity_sold} ticket(s) already sold. Deactivate instead.'},
                status=400
            )
        tt.delete()
        return Response({'success': True, 'message': 'Ticket type deleted'})



class AdminTicketListView(APIView):
    """GET /admin/tickets/ - list and search all attendee tickets across all events."""
    permission_classes = [IsAdmin]

    def get(self, request):
        import re

        q = request.query_params.get('q', '').strip()
        status_filter = request.query_params.get('status', '').strip()
        event_filter = request.query_params.get('event_id', '').strip()

        qs = Ticket.objects.select_related(
            'order', 'order__event', 'order__payment', 'ticket_type'
        ).prefetch_related('order__tickets').order_by('-created_at')

        if q:
            # `order_number` is a display string, not a database column, so the
            # old lookup raised FieldError and broke every search. Match the
            # real fields and pull digits out of CP-xxxx / order references.
            q_filter = (
                Q(attendee_name__icontains=q) |
                Q(attendee_email__icontains=q) |
                Q(qr_token__icontains=q) |
                Q(order__guest_name__icontains=q) |
                Q(order__guest_email__icontains=q) |
                Q(order__event__title__icontains=q) |
                Q(order__payment__reference__icontains=q)
            )
            digits = re.sub(r'\D', '', q)
            if digits:
                try:
                    q_filter |= Q(order_id=int(digits))
                except ValueError:
                    pass
            qs = qs.filter(q_filter)

        if status_filter and status_filter != 'ALL':
            qs = qs.filter(status=status_filter)

        if event_filter:
            try:
                qs = qs.filter(order__event_id=int(event_filter))
            except (ValueError, TypeError):
                pass

        tickets_data = []
        for t in qs[:200]:
            # Amount the buyer actually paid, per ticket: the order's charged
            # total (subtotal - discount + fee) split across its tickets.
            order_total = t.order.total_amount if t.order else 0
            order_ticket_count = t.order.tickets.count() if t.order else 0
            amount_paid = (
                int(round(order_total / order_ticket_count))
                if order_ticket_count else 0
            )

            tickets_data.append({
                'id': t.id,
                'qr_token': t.qr_token,
                'status': t.status,
                'attendee_name': t.attendee_name or (t.order.guest_name if t.order else ''),
                'attendee_email': t.attendee_email or (t.order.guest_email if t.order else ''),
                'ticket_type_id': t.ticket_type_id,
                'ticket_type_name': (t.ticket_type.name or '').upper() if t.ticket_type else 'UNKNOWN',
                'ticket_tier': t.ticket_type.tier if t.ticket_type else '',
                'price': t.ticket_type.price if t.ticket_type else 0,
                'price_naira': (t.ticket_type.price / 100) if t.ticket_type else 0,
                'ticket_price_naira': ((t.ticket_type.price / 100) if t.ticket_type else 0),
                'quantity': 1,
                'amount_paid': amount_paid,
                'amount_paid_naira': amount_paid / 100,
                'order_total_naira': (order_total / 100) if order_total else 0,
                'order_ticket_count': order_ticket_count,
                'order_id': t.order_id,
                'buyer_name': (t.order.guest_name or '') if t.order else '',
                'buyer_phone': (t.order.guest_phone or '') if t.order else '',
                'order_number': t.order.order_number if (t.order and hasattr(t.order, 'order_number')) else f"ORD-{t.order_id}",
                'event_id': t.order.event_id if t.order else None,
                'event_title': t.order.event.title if (t.order and t.order.event) else 'Unknown',
                'created_at': t.created_at,
            })

        events = Event.objects.order_by('-id').values('id', 'title')[:100]

        return Response({
            'tickets': tickets_data,
            'total': qs.count(),
            'events': list(events),
        })


class AdminTicketExportView(APIView):
    """GET /admin/tickets/export/ - CSV of tickets plus totals for reconciliation.

    Filters mirror the admin ticket list (``q``, ``status``, ``event_id``) and add
    ``ticket_type_id`` so a single ticket tier can be downloaded on its own. The
    file starts with a summary block (tickets, gross value, amount actually paid,
    status split) and then one row per ticket, which is what makes it easy to
    confirm the numbers against the dashboard.
    """
    permission_classes = [IsAdmin]

    def get(self, request):
        import csv
        import io
        import re

        from django.http import HttpResponse
        from django.utils import timezone

        q = request.query_params.get('q', '').strip()
        status_filter = request.query_params.get('status', '').strip()
        event_filter = request.query_params.get('event_id', '').strip()
        tier_filter = request.query_params.get('ticket_type_id', '').strip()

        qs = Ticket.objects.select_related(
            'order', 'order__event', 'ticket_type'
        ).prefetch_related('order__tickets').order_by('order_id', 'id')

        if q:
            q_filter = (
                Q(attendee_name__icontains=q) |
                Q(attendee_email__icontains=q) |
                Q(qr_token__icontains=q) |
                Q(order__guest_name__icontains=q) |
                Q(order__guest_email__icontains=q) |
                Q(order__event__title__icontains=q)
            )
            digits = re.sub(r'\D', '', q)
            if digits:
                try:
                    q_filter |= Q(order_id=int(digits))
                except ValueError:
                    pass
            qs = qs.filter(q_filter)

        if status_filter and status_filter != 'ALL':
            qs = qs.filter(status=status_filter)

        if event_filter:
            try:
                qs = qs.filter(order__event_id=int(event_filter))
            except (ValueError, TypeError):
                pass

        tier = None
        if tier_filter:
            try:
                tier_id = int(tier_filter)
            except (ValueError, TypeError):
                tier_id = None
            if tier_id:
                qs = qs.filter(ticket_type_id=tier_id)
                tier = TicketType.objects.filter(pk=tier_id).first()

        tickets = list(qs[:5000])

        gross_kobo = 0
        paid_kobo = 0
        order_ids = set()
        order_totals = {}
        status_counts = {}
        tier_names = set()

        rows = []
        for t in tickets:
            order = t.order
            order_total = order.total_amount if order else 0
            order_count = order.tickets.count() if order else 0
            price = t.ticket_type.price if t.ticket_type else 0

            gross_kobo += price
            if order:
                order_ids.add(order.id)
                order_totals[order.id] = order_total
            status_counts[t.status] = status_counts.get(t.status, 0) + 1
            if t.ticket_type:
                tier_names.add((t.ticket_type.name or '').upper())

            rows.append([
                order.order_number if (order and hasattr(order, 'order_number')) else f"ORD-{t.order_id}",
                order.created_at.astimezone(__import__('zoneinfo').ZoneInfo('Africa/Lagos')).strftime('%d %b %Y, %I:%M %p') if order else '',
                order.event.title if (order and order.event) else '',
                (t.ticket_type.name or '').upper() if t.ticket_type else 'UNKNOWN',
                t.attendee_name or (order.guest_name if order else ''),
                t.attendee_email or (order.guest_email if order else ''),
                t.status,
                1,
                f"{price / 100:.2f}",
                f"{price / 100:.2f}",
                f"{order_total / 100:.2f}",
                t.qr_token,
            ])

        buffer = io.StringIO()
        writer = csv.writer(buffer)

        writer.writerow(['CirclePass ticket export'])
        writer.writerow(['Generated', timezone.localtime(timezone.now()).strftime('%d %b %Y, %I:%M %p')])
        if tier:
            writer.writerow(['Ticket tier', tier.name])
            if tier.event_id:
                writer.writerow(['Event', tier.event.title])
        elif event_filter:
            event = Event.objects.filter(pk=event_filter).first()
            if event:
                writer.writerow(['Event', event.title])
        writer.writerow(['Tickets', len(tickets)])
        writer.writerow(['Distinct orders', len(order_ids)])
        writer.writerow(['Gross at tier price (NGN)', f"{gross_kobo / 100:.2f}"])
        writer.writerow(['Amount paid by buyers (NGN)', f"{sum(order_totals.values()) / 100:.2f}"])
        if status_counts:
            writer.writerow([
                'Status breakdown',
                ', '.join(f"{key} {value}" for key, value in sorted(status_counts.items())),
            ])
        writer.writerow([])
        writer.writerow([
            'Order Number', 'Order Date', 'Event', 'Ticket Tier', 'Attendee',
            'Email', 'Ticket Status', 'Quantity', 'Ticket Price (NGN)',
            'Amount Paid (NGN)', 'Order Total (NGN)', 'Pass Code',
        ])
        writer.writerows(rows)

        label = 'all-tickets'
        if tier:
            label = f"{tier.event.title if tier.event_id else 'event'}-{tier.name}"
        elif event_filter:
            event = Event.objects.filter(pk=event_filter).first()
            label = event.title if event else f'event-{event_filter}'
        safe_label = re.sub(r'[^A-Za-z0-9._-]+', '-', label).strip('-') or 'tickets'

        filename = f"circlepass-{safe_label}-{timezone.now():%Y%m%d-%H%M}.csv"
        response = HttpResponse(
            buffer.getvalue().encode('utf-8-sig'),
            content_type='text/csv; charset=utf-8',
        )
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


class AdminTicketDetailView(APIView):
    """GET / PATCH / DELETE /api/admin/tickets/<pk>/"""
    permission_classes = [IsAdmin]

    def get(self, request, pk):
        try:
            t = Ticket.objects.select_related('order', 'order__event', 'ticket_type').get(pk=pk)
        except Ticket.DoesNotExist:
            return Response({'error': 'Ticket not found'}, status=404)

        available_types = []
        if t.order and t.order.event:
            available_types = list(TicketType.objects.filter(event=t.order.event).values('id', 'name', 'tier', 'price'))

        return Response({
            'ticket': {
                'id': t.id,
                'qr_token': t.qr_token,
                'status': t.status,
                'attendee_name': t.attendee_name or (t.order.guest_name if t.order else ''),
                'attendee_email': t.attendee_email or (t.order.guest_email if t.order else ''),
                'ticket_type_id': t.ticket_type_id,
                'ticket_type_name': (t.ticket_type.name or '').upper() if t.ticket_type else '',
                'price': t.ticket_type.price if t.ticket_type else 0,
                'price_naira': (t.ticket_type.price / 100) if t.ticket_type else 0,
                'order_id': t.order_id,
                'order_number': t.order.order_number if (t.order and hasattr(t.order, 'order_number')) else f"ORD-{t.order_id}",
                'event_id': t.order.event_id if t.order else None,
                'event_title': t.order.event.title if (t.order and t.order.event) else '',
                'created_at': t.created_at,
            },
            'available_types': available_types,
        })

    def patch(self, request, pk):
        try:
            t = Ticket.objects.get(pk=pk)
        except Ticket.DoesNotExist:
            return Response({'error': 'Ticket not found'}, status=404)

        d = request.data
        if 'attendee_name' in d:
            t.attendee_name = d['attendee_name']
        if 'attendee_email' in d:
            t.attendee_email = d['attendee_email']
        if 'status' in d and d['status'] in ('PENDING', 'ISSUED', 'ACTIVE', 'USED', 'EXPIRED', 'INVALIDATED'):
            t.status = d['status']
        if 'ticket_type_id' in d and d['ticket_type_id']:
            try:
                tt = TicketType.objects.get(pk=d['ticket_type_id'])
                t.ticket_type = tt
            except TicketType.DoesNotExist:
                return Response({'error': 'Invalid ticket type'}, status=400)

        t.save()
        return Response({'success': True, 'message': 'Ticket updated successfully'})

    def post(self, request, pk):
        """Re-send this pass's order email - used when an attendee says it never arrived.

        Delivery is the same call the purchase flow makes, so the mail is
        identical to the original and only goes to the address the ticket was
        issued to.
        """
        from api.views_find_ticket import mask_email, resend_order_tickets

        try:
            t = Ticket.objects.select_related('order', 'order__event').get(pk=pk)
        except Ticket.DoesNotExist:
            return Response({'error': 'Ticket not found'}, status=404)

        if not t.order:
            return Response({'error': 'This pass has no order attached.'}, status=400)

        if t.order.status != 'COMPLETED':
            return Response(
                {'error': f'Order is {t.order.status.lower()}; only completed orders can be emailed.'},
                status=400,
            )

        sent, failed, recipients = resend_order_tickets(t.order)

        if not recipients:
            return Response({'error': 'No delivery address on file for this order.'}, status=400)

        masked = ', '.join(mask_email(address) for address in recipients[:5])

        if sent == 0:
            return Response(
                {
                    'error': 'The email provider rejected the message. Try again in a minute.',
                    'sent': 0,
                    'failed': failed,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({
            'success': True,
            'message': f'Ticket email sent to {masked}',
            'sent': sent,
            'failed': failed,
            'recipients': [mask_email(address) for address in recipients],
        })

    def delete(self, request, pk):
        try:
            t = Ticket.objects.get(pk=pk)
        except Ticket.DoesNotExist:
            return Response({'error': 'Ticket not found'}, status=404)

        t.delete()
        return Response({'success': True, 'message': 'Ticket deleted'})



class AdminEventTransferView(APIView):
    """POST /api/admin/events/<pk>/transfer/ - transfer event to another organizer by ID or email."""
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        try:
            event = Event.objects.select_related('organizer').get(pk=pk)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=status.HTTP_404_NOT_FOUND)

        target_org_id = request.data.get('organizer_id')
        target_email = request.data.get('email', '').strip()

        target_org = None

        if target_org_id:
            try:
                target_org = OrganizerProfile.objects.select_related('user').get(pk=target_org_id)
            except OrganizerProfile.DoesNotExist:
                return Response({'error': 'Organiser profile not found'}, status=400)
        elif target_email:
            try:
                user = User.objects.get(email__iexact=target_email)
            except User.DoesNotExist:
                return Response({'error': f'No user found with email "{target_email}"'}, status=404)

            if user.role != 'ORGANIZER' and user.role != 'ADMIN':
                user.role = 'ORGANIZER'
                user.save(update_fields=['role'])

            target_org, _ = OrganizerProfile.objects.get_or_create(
                user=user,
                defaults={
                    'company_name': user.get_full_name() or user.username or user.email,
                    'is_verified': True,
                    'contact_email': user.email,
                }
            )
        else:
            return Response({'error': 'Please provide either an organizer_id or an email'}, status=400)

        old_org_name = event.organizer.company_name if event.organizer else 'None'
        event.organizer = target_org
        event.save(update_fields=['organizer'])

        return Response({
            'success': True,
            'message': f'Event successfully transferred from "{old_org_name}" to "{target_org.company_name}" ({target_org.user.email})',
            'event_id': event.id,
            'event_title': event.title,
            'new_organizer': {
                'id': target_org.id,
                'company_name': target_org.company_name,
                'email': target_org.user.email,
            }
        })
