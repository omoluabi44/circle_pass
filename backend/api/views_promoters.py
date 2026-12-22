"""Promoters system (Part 4 item 49, Attachment D).

Invitation-only promoter partnerships built on top of the existing referral
attribution, order fulfillment, organiser wallet and payout infrastructure.
Promoters remain normal attendee accounts and only gain the Promoter Hub once
an invitation is accepted on the invited email.
"""
import re
import secrets
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import is_admin_user, user_can_manage_event
from core.models import (
    Event, Order, OrganizerProfile, OrganizerWallet, PromoterClick,
    PromoterCommission, PromoterInvitation, PromoterPartnership, PromoterPayout,
    PromoterProfile, PromoterProgramme, Referral, Ticket, TicketType,
    WalletTransaction,
)
from core.utils.audit import log_audit


def _frontend_url():
    return getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')


def _clean_email(value):
    return (value or '').strip().lower()


def _money(kobo):
    return f'₦{int(kobo or 0) / 100:,.2f}'


def _require_promoter(user):
    """Backend enforcement: no accepted partnership means no Promoter Hub."""
    if not PromoterPartnership.objects.filter(promoter_user=user).exists():
        return Response(
            {'error': 'Promoter access required. Accept a promoter invitation first.'},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


def _serialize_programme(programme, event=None):
    event = event or programme.event
    return {
        'id': programme.id,
        'event': event.id,
        'event_title': event.title,
        'enabled': programme.enabled,
        'default_type': programme.default_type,
        'default_value': programme.default_value,
        'tier_config': programme.tier_config or {},
        'allow_complimentary': programme.allow_complimentary,
        'campaign_start': programme.campaign_start,
        'campaign_end': programme.campaign_end,
        'max_budget_kobo': programme.max_budget_kobo,
        'terms_text': programme.terms_text,
        'tiers': list(event.ticket_types.values('id', 'name', 'price')),
    }


def _serialize_invitation(invitation):
    return {
        'id': invitation.id,
        'name': invitation.name,
        'email': invitation.email,
        'status': invitation.status,
        'token': invitation.token,
        'invite_url': f'{_frontend_url()}/promoter-invite/{invitation.token}',
        'created_at': invitation.created_at,
        'responded_at': invitation.responded_at,
        'terms': invitation.terms_snapshot or {},
    }


def _serialize_partnership(partnership):
    referral = partnership.referral
    terms = partnership.terms or {}
    return {
        'id': partnership.id,
        'event': partnership.event_id,
        'event_title': partnership.event.title,
        'event_slug': partnership.event.slug,
        'event_start_time': partnership.event.start_time,
        'event_status': partnership.event.status,
        'promoter_name': partnership.promoter_user.get_full_name() or partnership.promoter_user.username,
        'promoter_email': partnership.promoter_user.email,
        'status': partnership.status,
        'terms': terms,
        'terms_pending': bool(terms.get('pending_terms')),
        'pending_terms': terms.get('pending_terms'),
        'code': referral.code if referral else '',
        'link': referral.referral_link() if referral else '',
        'accepted_at': partnership.accepted_at,
    }


def _send_email(subject, title, html_body, to_email):
    from api.tasks import send_html_email

    if not to_email:
        return
    try:
        send_html_email(subject, html_body, [to_email], title_for_html=title)
    except Exception:
        pass


def _unique_code(event, name):
    base = re.sub(r'[^A-Za-z0-9]', '', name or '').upper()[:12] or 'PROMO'
    for _ in range(30):
        candidate = f'{base}{secrets.randbelow(9000) + 1000}'
        exists = Referral.objects.filter(event=event, code__iexact=candidate).exists()
        if not exists:
            return candidate
    return f'P{secrets.token_hex(4).upper()}'


def _programme_terms(programme):
    terms = programme.terms_snapshot()
    if not terms.get('terms_text'):
        if programme.default_type == 'PERCENTAGE':
            terms['terms_text'] = (
                f'Earn {programme.default_value}% commission on every eligible ticket sold '
                f'through your link for {programme.event.title}.'
            )
        else:
            terms['terms_text'] = (
                f'Earn ₦{programme.default_value / 100:,.0f} commission on every eligible ticket sold '
                f'through your link for {programme.event.title}.'
            )
    return terms


def _accepted_terms(partnership):
    terms = dict(partnership.terms or {})
    terms.pop('pending_terms', None)
    return terms


def _terms_for_programme(programme, partnership=None):
    if partnership is not None:
        accepted = _accepted_terms(partnership)
        if accepted:
            return accepted
    return _programme_terms(programme)


def create_invitation(event, organizer, name, email, invited_by=None):
    programme, _ = PromoterProgramme.objects.get_or_create(event=event)
    email = _clean_email(email)
    invitation = PromoterInvitation.objects.create(
        event=event,
        organizer=organizer,
        name=name.strip()[:255],
        email=email,
        token=secrets.token_urlsafe(32),
        invited_by=invited_by if getattr(invited_by, 'is_authenticated', False) else None,
        terms_snapshot=_programme_terms(programme),
    )
    _send_invitation_email(invitation)
    return invitation


def _send_invitation_email(invitation):
    event = invitation.event
    organizer = invitation.organizer
    url = f'{_frontend_url()}/promoter-invite/{invitation.token}'
    terms = invitation.terms_snapshot or {}
    html = (
        f'<p>Hello {invitation.name or "there"},</p>'
        f'<p><strong>{organizer.company_name or "An organiser"}</strong> invited you to promote '
        f'<strong>{event.title}</strong> on CirclePass.</p>'
        f'<p>{terms.get("terms_text", "")}</p>'
        f'<p style="margin:24px 0;"><a href="{url}" '
        f'style="background:#6366f1;color:#ffffff;padding:12px 24px;border-radius:8px;'
        f'text-decoration:none;font-weight:bold;">Review and accept invitation</a></p>'
        f'<p style="font-size:13px;color:#6b7280;">You can accept or decline using your normal '
        f'CirclePass account with this email address.</p>'
    )
    _send_email(
        f'Promoter invitation: {event.title}',
        f'You are invited to promote {event.title}',
        html,
        invitation.email,
    )


def accept_invitation(invitation, user):
    """Turn an accepted invitation into an active partnership + referral code."""
    with transaction.atomic():
        invitation = PromoterInvitation.objects.select_for_update().select_related(
            'event', 'event__organizer', 'organizer',
        ).get(pk=invitation.pk)
        if invitation.status == 'ACCEPTED':
            partnership = PromoterPartnership.objects.filter(invitation=invitation).first()
            if partnership:
                return partnership
        if invitation.status not in ('PENDING', 'EXPIRED'):
            raise ValueError(f'This invitation is {invitation.status.lower()}.')

        event = invitation.event
        partnership = PromoterPartnership.objects.filter(
            event=event, promoter_user=user,
        ).first()
        if partnership:
            invitation.status = 'ACCEPTED'
            invitation.responded_at = timezone.now()
            invitation.save(update_fields=['status', 'responded_at'])
            if partnership.status == 'REVOKED':
                partnership.status = 'ACTIVE'
                partnership.save(update_fields=['status', 'updated_at'])
            referral = partnership.referral
            if referral:
                Referral.objects.filter(pk=referral.pk).update(is_active=True)
            return partnership

        display = invitation.name or user.get_full_name() or user.email
        code = _unique_code(event, display)
        referral = Referral.objects.create(
            event=event,
            name=display[:120],
            code=code,
            role='PROMOTER',
            user=user,
            is_active=True,
        )
        partnership, _created = PromoterPartnership.objects.update_or_create(
            event=event,
            promoter_user=user,
            defaults={
                'invitation': invitation,
                'referral': referral,
                'status': 'ACTIVE',
                'terms': invitation.terms_snapshot or {},
            },
        )
        invitation.status = 'ACCEPTED'
        invitation.responded_at = timezone.now()
        invitation.save(update_fields=['status', 'responded_at'])

    organiser_email = (
        invitation.organizer.contact_email
        or (event.organizer.user.email if event.organizer and event.organizer.user else '')
    )
    _send_email(
        f'{invitation.name or user.email} accepted your promoter invitation',
        f'Promoter accepted: {event.title}',
        (
            f'<p>{invitation.name or user.email} ({user.email}) accepted your invitation to promote '
            f'<strong>{event.title}</strong>.</p>'
            f'<p>Their code is <strong>{referral.code}</strong>.</p>'
        ),
        organiser_email,
    )
    _send_email(
        f'You are now a promoter for {event.title}',
        'Promoter partnership active',
        (
            f'<p>Hello {invitation.name or "there"},</p>'
            f'<p>Your promoter partnership for <strong>{event.title}</strong> is active.</p>'
            f'<p>Your code is <strong>{referral.code}</strong> and your link is '
            f'<a href="{referral.referral_link()}">{referral.referral_link()}</a>.</p>'
            f'<p>Open your Promoter Hub in your CirclePass dashboard to track sales and earnings.</p>'
        ),
        user.email,
    )
    return partnership


def _parse_dt(value):
    if not value:
        return None
    if hasattr(value, 'tzinfo'):
        return value
    try:
        from django.utils.dateparse import parse_datetime
        parsed = parse_datetime(str(value))
        if parsed and timezone.is_naive(parsed):
            parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
        return parsed
    except Exception:
        return None


def _programme_enabled_now(programme, terms=None, now=None):
    now = now or timezone.now()
    if not programme.enabled:
        return False
    if terms:
        start = _parse_dt(terms.get('campaign_start'))
        end = _parse_dt(terms.get('campaign_end'))
    else:
        start = programme.campaign_start
        end = programme.campaign_end
    if start and now < start:
        return False
    if end and now > end:
        return False
    return True


def _tier_terms(terms, programme, ticket_type_id):
    config = (terms.get('tier_config') or {}).get(str(ticket_type_id))
    default_type = terms.get('default_type') or programme.default_type
    default_value = terms.get('default_value')
    if default_value is None:
        default_value = programme.default_value
    if isinstance(config, dict):
        if config.get('enabled') is False:
            return None
        return (
            (config.get('type') or default_type),
            int(config.get('value') if config.get('value') is not None else default_value),
        )
    return (default_type, int(default_value or 0))


def record_promoter_commissions(order, tickets):
    """Create PENDING commission rows and reserve them against event proceeds.

    Called inside fulfill_order right after the organiser wallet is credited.
    Idempotent per ticket thanks to the unique constraint on PromoterCommission.
    """
    code = (getattr(order, 'referral_code', '') or '').strip()
    if not code:
        return 0
    event = order.event
    referral = Referral.objects.filter(
        event=event, code__iexact=code, is_active=True,
    ).select_related('user').first()
    if not referral or (referral.role or '').upper() != 'PROMOTER':
        return 0
    partnership = PromoterPartnership.objects.filter(
        event=event, referral=referral,
    ).select_related('promoter_user').first()
    if not partnership or partnership.status != 'ACTIVE':
        return 0
    programme = PromoterProgramme.objects.filter(event=event).first()
    if not programme:
        return 0
    terms = _terms_for_programme(programme, partnership)
    if not _programme_enabled_now(programme, terms):
        return 0

    promoter = partnership.promoter_user
    # Self-referral protection: promoter cannot earn on their own purchase.
    buyer_emails = set()
    if order.attendee_id and order.attendee and order.attendee.user_id:
        if order.attendee.user_id == promoter.id:
            return 0
        buyer_emails.add(_clean_email(order.attendee.user.email))
    if order.guest_email:
        buyer_emails.add(_clean_email(order.guest_email))
    if _clean_email(promoter.email) in buyer_emails:
        return 0

    # Reserve against remaining campaign budget if a cap is set.
    existing_total = PromoterCommission.objects.filter(
        event=event, status__in=['PENDING', 'AVAILABLE', 'PROCESSING', 'PAID'],
    ).aggregate(n=Sum('amount_kobo'))['n'] or 0
    remaining_budget = None
    if programme.max_budget_kobo:
        remaining_budget = max(0, int(programme.max_budget_kobo) - int(existing_total))
        if remaining_budget <= 0:
            return 0

    unit_prices = {item.ticket_type_id: int(item.unit_price or 0) for item in order.items.all()}
    subtotal = int(order.subtotal or 0)
    discount = int(order.discount_amount or 0)
    payment = getattr(order, 'payment', None)
    payment_ref = getattr(payment, 'reference', '') if payment else ''
    profile, _ = PromoterProfile.objects.get_or_create(user=promoter)
    total_commission = 0

    for ticket in tickets or []:
        tier_id = ticket.ticket_type_id
        tier_terms = _tier_terms(terms, programme, tier_id)
        if not tier_terms:
            continue
        commission_type, value = tier_terms
        if value <= 0:
            continue
        unit_price = unit_prices.get(tier_id, 0)
        allow_complimentary = bool(terms.get('allow_complimentary', programme.allow_complimentary))
        if unit_price <= 0 and not allow_complimentary:
            continue
        # Commission uses the ticket price after discounts (no fees or taxes).
        if subtotal > 0 and discount > 0:
            net = Decimal(unit_price) * Decimal(max(0, subtotal - discount)) / Decimal(subtotal)
            price = int(net.quantize(Decimal('1'), rounding=ROUND_HALF_UP))
        else:
            price = unit_price
        if price <= 0:
            if not allow_complimentary:
                continue
            price = 0
        if commission_type == 'PERCENTAGE':
            amount = int((Decimal(price) * Decimal(value) / Decimal(100)).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
        else:
            amount = int(value)
        if amount <= 0:
            continue
        if remaining_budget is not None:
            if remaining_budget <= 0:
                break
            amount = min(amount, remaining_budget)

        note = f'Order #{order.id} - {ticket.ticket_type.name if ticket.ticket_type_id else "ticket"}'
        # Offset any recovery owed from previously paid, then reversed commissions.
        profile.refresh_from_db()
        offset = 0
        if profile.recovery_owed_kobo > 0:
            offset = min(amount, profile.recovery_owed_kobo)
            amount -= offset
            profile.recovery_owed_kobo -= offset
            profile.save(update_fields=['recovery_owed_kobo', 'updated_at'])
            note += f' | Recovery offset {_money(offset)}'
        if amount <= 0:
            continue

        try:
            PromoterCommission.objects.create(
                partnership=partnership,
                event=event,
                order=order,
                ticket=ticket,
                ticket_type_id=tier_id,
                promoter_user=promoter,
                amount_kobo=amount,
                status='PENDING',
                terms=terms,
                payment_reference=payment_ref,
                note=note,
            )
        except IntegrityError:
            continue
        total_commission += amount
        if remaining_budget is not None:
            remaining_budget -= amount

    if total_commission > 0:
        # Reserve the obligation from the organiser's proceeds so the same
        # funds cannot be paid out to the organiser as well.
        wallet = OrganizerWallet.objects.filter(organizer=event.organizer).first()
        if wallet:
            OrganizerWallet.objects.filter(pk=wallet.pk).update(
                available_balance=wallet.available_balance - total_commission,
            )
            wallet.refresh_from_db()
            WalletTransaction.objects.create(
                wallet=wallet,
                type='REVERSAL',
                amount=total_commission,
                balance_after=wallet.available_balance,
                reference=f'Promoter commission order #{order.id}',
                description=(
                    f'Reserved for promoter {promoter.email} on {event.title} '
                    f'(order #{order.id})'
                ),
            )
        try:
            from core.models import Notification
            Notification.objects.create(
                user=promoter,
                type='SYSTEM',
                title='Commission earned',
                message=(
                    f'You earned {_money(total_commission)} in pending commission from '
                    f'{event.title} (order #{order.id}). It becomes available after the event completes.'
                ),
            )
        except Exception:
            pass
    return total_commission


def release_due_promoter_commissions():
    """Move PENDING commissions to AVAILABLE once the event is done."""
    now = timezone.now()
    due = PromoterCommission.objects.filter(status='PENDING').filter(
        Q(event__status='COMPLETED') | Q(event__end_time__lt=now)
    )
    count = 0
    for commission in due.select_related('promoter_user', 'event'):
        commission.status = 'AVAILABLE'
        commission.available_at = now
        commission.save(update_fields=['status', 'available_at'])
        count += 1
        try:
            from core.models import Notification
            Notification.objects.create(
                user=commission.promoter_user,
                type='SYSTEM',
                title='Commission available',
                message=(
                    f'{_money(commission.amount_kobo)} from {commission.event.title} '
                    f'is now available in your Promoter Hub.'
                ),
            )
            _send_email(
                'Your promoter commission is available',
                'Commission available',
                f'<p>Your commission of <strong>{_money(commission.amount_kobo)}</strong> '
                f'for <strong>{commission.event.title}</strong> is now available to withdraw.</p>',
                commission.promoter_user.email,
            )
        except Exception:
            pass
    return count


def reverse_promoter_commissions_for_order(order, note='Order cancelled or refunded'):
    """Reverse unpaid commissions and record recovery for paid ones."""
    commissions = PromoterCommission.objects.filter(order=order).exclude(status='REVERSED')
    reversed_total = 0
    for commission in commissions:
        if commission.status in ('PENDING', 'AVAILABLE'):
            commission.status = 'REVERSED'
            commission.note = (commission.note + ' | ' + note).strip(' |')
            commission.save(update_fields=['status', 'note'])
            reversed_total += commission.amount_kobo
            # Release the reserved commission back to the organiser wallet.
            try:
                wallet = OrganizerWallet.objects.filter(organizer=order.event.organizer).first()
                if wallet:
                    OrganizerWallet.objects.filter(pk=wallet.pk).update(
                        available_balance=wallet.available_balance + commission.amount_kobo,
                    )
                    wallet.refresh_from_db()
                    WalletTransaction.objects.create(
                        wallet=wallet,
                        type='REVERSAL',
                        amount=commission.amount_kobo,
                        balance_after=wallet.available_balance,
                        reference=f'Promoter commission reversed order #{order.id}',
                        description=f'Promoter commission reversed for order #{order.id}: {note}',
                    )
            except Exception:
                pass
        elif commission.status == 'PAID':
            # Keep the paid record; record the recovery obligation.
            commission.note = (
                (commission.note + ' | ' + note).strip(' |')
                + f' | Recovery owed: {_money(commission.amount_kobo)}'
            )
            commission.save(update_fields=['note'])
            profile, _ = PromoterProfile.objects.get_or_create(user=commission.promoter_user)
            profile.recovery_owed_kobo = int(profile.recovery_owed_kobo or 0) + commission.amount_kobo
            profile.save(update_fields=['recovery_owed_kobo', 'updated_at'])
    return reversed_total


def _promoter_totals(user):
    commissions = PromoterCommission.objects.filter(promoter_user=user)
    totals = {
        'total_earnings_kobo': 0,
        'pending_kobo': 0,
        'available_kobo': 0,
        'processing_kobo': 0,
        'paid_kobo': 0,
        'reversed_kobo': 0,
    }
    for c in commissions.values('status', 'amount_kobo'):
        amount = int(c['amount_kobo'] or 0)
        status = c['status']
        if status == 'PENDING':
            totals['pending_kobo'] += amount
            totals['total_earnings_kobo'] += amount
        elif status == 'AVAILABLE':
            totals['available_kobo'] += amount
            totals['total_earnings_kobo'] += amount
        elif status == 'PROCESSING':
            totals['processing_kobo'] += amount
            totals['total_earnings_kobo'] += amount
        elif status == 'PAID':
            totals['paid_kobo'] += amount
            totals['total_earnings_kobo'] += amount
        elif status == 'REVERSED':
            totals['reversed_kobo'] += amount
    return totals


def _restore_failed_payout(payout, reason=''):
    """Mark a payout failed and release its reserved commissions safely."""
    with transaction.atomic():
        p = PromoterPayout.objects.select_for_update().get(pk=payout.pk)
        if p.status in ('COMPLETED', 'FAILED', 'REJECTED'):
            return p
        p.status = 'FAILED'
        p.failure_reason = reason
        p.processed_at = timezone.now()
        p.save(update_fields=['status', 'failure_reason', 'processed_at', 'updated_at'])
        PromoterCommission.objects.filter(payout=p, status='PROCESSING').update(status='AVAILABLE')
    return p


def apply_promoter_payout_outcome(payout, success, note='', raw=None):
    """Apply a verified transfer outcome (webhook or admin reconciliation)."""
    from core.models import Notification

    with transaction.atomic():
        p = PromoterPayout.objects.select_for_update().get(pk=payout.pk)
        if success:
            if p.status == 'COMPLETED':
                return p
            p.status = 'COMPLETED'
            p.processed_at = timezone.now()
            p.failure_reason = ''
            if note:
                p.note = (p.note + ' | ' + note).strip(' |')
            p.save(update_fields=['status', 'processed_at', 'failure_reason', 'note', 'updated_at'])
            PromoterCommission.objects.filter(payout=p, status='PROCESSING').update(
                status='PAID', paid_at=timezone.now(),
            )
            Notification.objects.create(
                user=p.promoter_user,
                type='SYSTEM',
                title='Payout completed',
                message=f'Your payout of {_money(p.amount_kobo)} (reference {p.reference}) has been completed.',
            )
            _send_email(
                'Promoter payout completed',
                'Payout completed',
                f'<p>Your payout of <strong>{_money(p.amount_kobo)}</strong> '
                f'(reference {p.reference}) has been completed.</p>',
                p.promoter_user.email,
            )
        else:
            if p.status in ('COMPLETED', 'FAILED', 'REJECTED'):
                return p
            p.status = 'FAILED'
            p.processed_at = timezone.now()
            p.failure_reason = note or 'Transfer failed'
            p.save(update_fields=['status', 'failure_reason', 'processed_at', 'updated_at'])
            PromoterCommission.objects.filter(payout=p, status='PROCESSING').update(status='AVAILABLE')
            Notification.objects.create(
                user=p.promoter_user,
                type='SYSTEM',
                title='Payout failed',
                message=(
                    f'Your payout of {_money(p.amount_kobo)} (reference {p.reference}) could not be completed. '
                    'The amount is back in your available balance.'
                ),
            )
            _send_email(
                'Promoter payout failed',
                'Payout could not be completed',
                f'<p>Your payout of <strong>{_money(p.amount_kobo)}</strong> '
                f'(reference {p.reference}) could not be completed. The amount is back in '
                f'your available balance.</p>',
                p.promoter_user.email,
            )
    return p


def execute_promoter_payout(payout):
    """Send a promoter payout through the Nomba Transfer API.

    A submitted transfer is never marked successful here: it remains
    PROCESSING until a verified Nomba webhook or admin reconciliation confirms
    the outcome. If initiation itself fails, commissions are returned safely.
    """
    from core.utils import nomba

    with transaction.atomic():
        p = PromoterPayout.objects.select_for_update().get(pk=payout.pk)
        if p.status not in ('PENDING', 'PROCESSING'):
            return p, ''
        p.status = 'PROCESSING'
        p.attempts = int(p.attempts or 0) + 1
        p.failure_reason = ''
        p.save(update_fields=['status', 'attempts', 'failure_reason', 'updated_at'])

    try:
        if not nomba.is_configured():
            raise nomba.NombaError('Nomba payouts are not configured on this environment yet.')
        result = nomba.initiate_bank_transfer(
            amount_kobo=p.amount_kobo,
            account_number=p.account_number,
            account_name=p.account_name,
            bank_code=p.bank_code,
            bank_name=p.bank_name,
            reference=p.reference,
            sender_name='CirclePass',
            narration=f'CirclePass promoter payout {p.reference}',
        )
        p.transfer_code = result.get('transfer_code', '') or ''
        p.save(update_fields=['transfer_code', 'updated_at'])
        return p, ''
    except Exception as exc:
        reason = str(exc)
        p = _restore_failed_payout(p, reason)
        return p, reason


def process_due_promoter_payouts():
    """Automated scheduled payouts for promoters who opted in."""
    now = timezone.now()
    count = 0
    profiles = PromoterProfile.objects.filter(
        auto_payout_enabled=True, bank_verified=True, payouts_suspended=False,
    ).select_related('user')
    for profile in profiles:
        user = profile.user
        if PromoterPayout.objects.filter(promoter_user=user, status__in=['PENDING', 'PROCESSING']).exists():
            continue
        frequency = (profile.payout_frequency or 'WEEKLY').upper()
        days = {'DAILY': 1, 'WEEKLY': 7, 'BIWEEKLY': 14, 'MONTHLY': 30}.get(frequency, 7)
        if profile.last_auto_payout_at and (now - profile.last_auto_payout_at) < timedelta(days=days):
            continue
        available = list(PromoterCommission.objects.filter(
            promoter_user=user, status='AVAILABLE',
        ).order_by('available_at', 'id'))
        available_total = sum(c.amount_kobo for c in available)
        if available_total <= 0 or available_total < int(profile.min_payout_kobo or 0):
            continue
        try:
            with transaction.atomic():
                payout = PromoterPayout.objects.create(
                    promoter_user=user,
                    amount_kobo=available_total,
                    status='PENDING',
                    bank_name=profile.bank_name,
                    bank_code=profile.bank_code,
                    account_name=profile.account_name,
                    account_number=profile.account_number,
                    reference=f'PP-{secrets.token_hex(6).upper()}',
                    note=f'Automated {frequency.lower()} payout',
                )
                ids = [c.id for c in available]
                PromoterCommission.objects.select_for_update().filter(
                    id__in=ids, status='AVAILABLE',
                ).update(status='PROCESSING', payout=payout)
                profile.last_auto_payout_at = now
                profile.save(update_fields=['last_auto_payout_at', 'updated_at'])
            execute_promoter_payout(payout)
            count += 1
        except Exception:
            continue
    return count


class OrganizerPromoterProgrammeView(APIView):
    permission_classes = [IsAuthenticated]

    def _event(self, request, event_id):
        try:
            event = Event.objects.select_related('organizer').get(pk=event_id)
        except Event.DoesNotExist:
            return None, Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, Response({'error': 'You do not have permission to manage promoters for this event.'}, status=403)
        return event, None

    def get(self, request, event_id):
        event, error = self._event(request, event_id)
        if error:
            return error
        programme, _ = PromoterProgramme.objects.get_or_create(event=event)
        return Response(_serialize_programme(programme, event))

    def put(self, request, event_id):
        event, error = self._event(request, event_id)
        if error:
            return error
        programme, _ = PromoterProgramme.objects.get_or_create(event=event)
        previous_terms = _programme_terms(programme)
        data = request.data
        if 'enabled' in data:
            programme.enabled = bool(data.get('enabled'))
        if 'default_type' in data:
            programme.default_type = 'FIXED' if str(data.get('default_type')).upper() == 'FIXED' else 'PERCENTAGE'
        if 'default_value' in data:
            try:
                programme.default_value = max(0, int(data.get('default_value') or 0))
            except (TypeError, ValueError):
                return Response({'error': 'Commission value must be a number.'}, status=400)
        if programme.default_type == 'PERCENTAGE' and programme.default_value > 100:
            return Response({'error': 'Percentage commission cannot be more than 100%.'}, status=400)
        if 'allow_complimentary' in data:
            programme.allow_complimentary = bool(data.get('allow_complimentary'))
        if 'max_budget_kobo' in data:
            try:
                programme.max_budget_kobo = max(0, int(data.get('max_budget_kobo') or 0))
            except (TypeError, ValueError):
                return Response({'error': 'Budget must be a number.'}, status=400)
        if 'terms_text' in data:
            programme.terms_text = str(data.get('terms_text') or '').strip()
        for field in ('campaign_start', 'campaign_end'):
            if field in data:
                raw = data.get(field)
                if not raw:
                    setattr(programme, field, None)
                else:
                    from django.utils.dateparse import parse_datetime
                    parsed = parse_datetime(str(raw))
                    if parsed is None:
                        return Response({'error': f'Enter a valid {field.replace("_", " ")}.'}, status=400)
                    if timezone.is_naive(parsed):
                        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
                    setattr(programme, field, parsed)
        if 'tier_config' in data:
            raw_config = data.get('tier_config')
            if not isinstance(raw_config, dict):
                return Response({'error': 'Tier commission settings must be an object.'}, status=400)
            event_tier_ids = {str(t.id) for t in event.ticket_types.all()}
            cleaned = {}
            for tier_id, cfg in raw_config.items():
                if str(tier_id) not in event_tier_ids or not isinstance(cfg, dict):
                    continue
                ctype = 'FIXED' if str(cfg.get('type') or programme.default_type).upper() == 'FIXED' else 'PERCENTAGE'
                try:
                    cvalue = max(0, int(cfg.get('value') if cfg.get('value') is not None else programme.default_value))
                except (TypeError, ValueError):
                    cvalue = programme.default_value
                if ctype == 'PERCENTAGE' and cvalue > 100:
                    cvalue = 100
                cleaned[str(tier_id)] = {
                    'enabled': bool(cfg.get('enabled', True)),
                    'type': ctype,
                    'value': cvalue,
                }
            programme.tier_config = cleaned
        if programme.campaign_start and programme.campaign_end and programme.campaign_end <= programme.campaign_start:
            return Response({'error': 'Campaign end must be after the start.'}, status=400)
        programme.save()
        new_terms = _programme_terms(programme)
        if new_terms != previous_terms:
            # Preserve accepted terms on existing partnerships; require the
            # promoter to accept the updated terms before they apply.
            changed = 0
            for partnership in PromoterPartnership.objects.filter(event=event, status='ACTIVE').select_related('promoter_user'):
                accepted = _accepted_terms(partnership)
                if accepted == new_terms:
                    continue
                terms = dict(accepted or {})
                terms['pending_terms'] = new_terms
                partnership.terms = terms
                partnership.save(update_fields=['terms', 'updated_at'])
                changed += 1
                _send_email(
                    f'Commission terms updated for {event.title}',
                    'Updated promoter commission terms',
                    (
                        f'<p>Hello {partnership.promoter_user.get_full_name() or "there"},</p>'
                        f'<p>The organiser updated the commission terms for <strong>{event.title}</strong>. '
                        f'Your current agreed terms stay in place until you review and accept the update in '
                        f'your Promoter Hub.</p>'
                    ),
                    partnership.promoter_user.email,
                )
            if changed:
                return Response({
                    **_serialize_programme(programme, event),
                    'terms_update_pending_for': changed,
                })
        return Response(_serialize_programme(programme, event))


class OrganizerPromoterInvitationsView(APIView):
    permission_classes = [IsAuthenticated]

    def _event(self, request, event_id):
        try:
            event = Event.objects.select_related('organizer', 'organizer__user').get(pk=event_id)
        except Event.DoesNotExist:
            return None, Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, Response({'error': 'You do not have permission to manage promoters for this event.'}, status=403)
        return event, None

    def get(self, request, event_id):
        event, error = self._event(request, event_id)
        if error:
            return error
        invitations = PromoterInvitation.objects.filter(event=event)
        return Response([_serialize_invitation(i) for i in invitations])

    def post(self, request, event_id):
        event, error = self._event(request, event_id)
        if error:
            return error
        programme, _ = PromoterProgramme.objects.get_or_create(event=event)
        if not programme.enabled:
            return Response({'error': 'Turn on the promoter programme for this event first.'}, status=400)
        name = str(request.data.get('name') or '').strip()
        email = _clean_email(request.data.get('email'))
        if not name:
            return Response({'error': 'Promoter name is required.'}, status=400)
        if not email or '@' not in email:
            return Response({'error': 'Enter a valid email address.'}, status=400)
        if PromoterPartnership.objects.filter(event=event, promoter_user__email__iexact=email).exists():
            return Response({'error': 'This person is already an active promoter for this event.'}, status=400)
        existing = PromoterInvitation.objects.filter(event=event, email__iexact=email).first()
        if existing and existing.status == 'PENDING':
            return Response({'error': 'An invitation is already pending for this email.'}, status=400)
        if existing:
            existing.name = name[:255]
            existing.status = 'PENDING'
            existing.token = secrets.token_urlsafe(32)
            existing.terms_snapshot = _programme_terms(programme)
            existing.responded_at = None
            existing.invited_by = request.user
            existing.save()
            invitation = existing
            _send_invitation_email(invitation)
        else:
            invitation = create_invitation(event, event.organizer, name, email, request.user)
        return Response(_serialize_invitation(invitation), status=201)


class OrganizerPromoterInvitationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, event_id, invitation_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return None, Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, Response({'error': 'You do not have permission to manage promoters for this event.'}, status=403)
        invitation = PromoterInvitation.objects.filter(pk=invitation_id, event=event).first()
        if not invitation:
            return None, Response({'error': 'Invitation not found.'}, status=404)
        return invitation, None

    def post(self, request, event_id, invitation_id):
        invitation, error = self._get(request, event_id, invitation_id)
        if error:
            return error
        action = str(request.data.get('action') or '').lower()
        if action == 'resend':
            if invitation.status != 'PENDING':
                return Response({'error': 'Only pending invitations can be resent.'}, status=400)
            _send_invitation_email(invitation)
            return Response(_serialize_invitation(invitation))
        if action == 'revoke':
            invitation.status = 'REVOKED'
            invitation.responded_at = timezone.now()
            invitation.save(update_fields=['status', 'responded_at'])
            return Response(_serialize_invitation(invitation))
        return Response({'error': 'Unknown action.'}, status=400)


class OrganizerPromoterPartnershipDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id, partnership_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage promoters for this event.'}, status=403)
        partnership = PromoterPartnership.objects.filter(
            pk=partnership_id, event=event,
        ).select_related('event', 'promoter_user', 'referral').first()
        if not partnership:
            return Response({'error': 'Promoter not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'pause':
            partnership.status = 'PAUSED'
        elif action == 'resume':
            partnership.status = 'ACTIVE'
        elif action == 'revoke':
            partnership.status = 'REVOKED'
            if partnership.referral:
                Referral.objects.filter(pk=partnership.referral.pk).update(is_active=False)
        else:
            return Response({'error': 'Unknown action.'}, status=400)
        partnership.save(update_fields=['status', 'updated_at'])
        if partnership.status == 'ACTIVE' and partnership.referral:
            Referral.objects.filter(pk=partnership.referral.pk).update(is_active=True)
        _send_email(
            f'Your promoter partnership for {event.title} is now {partnership.status.lower()}',
            f'Promoter partnership {partnership.status.lower()}',
            f'<p>Hello {partnership.promoter_user.get_full_name() or "there"},</p>'
            f'<p>Your promoter partnership for <strong>{event.title}</strong> has been '
            f'{partnership.status.lower()} by the organiser. Historical sales and earned '
            f'commissions remain in your Promoter Hub.</p>',
            partnership.promoter_user.email,
        )
        return Response(_serialize_partnership(partnership))


class OrganizerPromotersOverviewView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, event_id):
        try:
            event = Event.objects.select_related('organizer').get(pk=event_id)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to view promoters for this event.'}, status=403)
        programme, _ = PromoterProgramme.objects.get_or_create(event=event)
        invitations = PromoterInvitation.objects.filter(event=event)
        partnerships = list(PromoterPartnership.objects.filter(event=event).select_related(
            'promoter_user', 'referral',
        ))
        commissions = list(PromoterCommission.objects.filter(event=event).select_related(
            'order', 'ticket_type', 'promoter_user', 'partnership', 'payout',
        )[:1000])

        promoter_rows = []
        for p in partnerships:
            p_commissions = [c for c in commissions if c.partnership_id == p.id]
            order_ids = {c.order_id for c in p_commissions if c.order_id}
            orders = Order.objects.filter(id__in=order_ids).only('id', 'total_amount')
            sales_value = sum(int(o.total_amount or 0) for o in orders)
            promoter_rows.append({
                **_serialize_partnership(p),
                'clicks': PromoterClick.objects.filter(partnership=p).count(),
                'tickets_sold': len(p_commissions),
                'sales_count': len(order_ids),
                'sales_value_kobo': sales_value,
                'pending_kobo': sum(c.amount_kobo for c in p_commissions if c.status == 'PENDING'),
                'available_kobo': sum(c.amount_kobo for c in p_commissions if c.status == 'AVAILABLE'),
                'processing_kobo': sum(c.amount_kobo for c in p_commissions if c.status == 'PROCESSING'),
                'paid_kobo': sum(c.amount_kobo for c in p_commissions if c.status == 'PAID'),
                'reversed_kobo': sum(c.amount_kobo for c in p_commissions if c.status == 'REVERSED'),
            })

        commission_rows = [{
            'id': c.id,
            'promoter_name': c.promoter_user.get_full_name() or c.promoter_user.username,
            'promoter_email': c.promoter_user.email,
            'order_id': c.order_id,
            'tier': c.ticket_type.name if c.ticket_type_id and c.ticket_type else '',
            'sale_value_kobo': c.order.total_amount if c.order_id else 0,
            'amount_kobo': c.amount_kobo,
            'status': c.status,
            'note': c.note,
            'payment_reference': c.payment_reference,
            'payout_reference': c.payout.reference if c.payout_id and c.payout else '',
            'created_at': c.created_at,
            'available_at': c.available_at,
            'paid_at': c.paid_at,
        } for c in commissions]

        payout_ids = {c.payout_id for c in commissions if c.payout_id}
        payouts = PromoterPayout.objects.filter(id__in=payout_ids).select_related('promoter_user').order_by('-requested_at')

        totals = {
            'pending_kobo': sum(r['pending_kobo'] for r in promoter_rows),
            'available_kobo': sum(r['available_kobo'] for r in promoter_rows),
            'processing_kobo': sum(r['processing_kobo'] for r in promoter_rows),
            'paid_kobo': sum(r['paid_kobo'] for r in promoter_rows),
            'reversed_kobo': sum(r['reversed_kobo'] for r in promoter_rows),
            'tickets_sold': sum(r['tickets_sold'] for r in promoter_rows),
            'sales_value_kobo': sum(r['sales_value_kobo'] for r in promoter_rows),
            'clicks': sum(r['clicks'] for r in promoter_rows),
        }
        return Response({
            'programme': _serialize_programme(programme, event),
            'invitations': [_serialize_invitation(i) for i in invitations],
            'promoters': promoter_rows,
            'commissions': commission_rows,
            'payouts': [{
                'id': p.id,
                'promoter_email': p.promoter_user.email,
                'amount_kobo': p.amount_kobo,
                'status': p.status,
                'reference': p.reference,
                'transfer_code': p.transfer_code,
                'failure_reason': p.failure_reason,
                'bank_name': p.bank_name,
                'account_number': p.account_number,
                'requested_at': p.requested_at,
                'processed_at': p.processed_at,
                'note': p.note,
            } for p in payouts[:500]],
            'totals': totals,
        })


class OrganizerPromotersAllView(APIView):
    """GET /api/organizer/promoters/ - promoter activity across all events."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        events = Event.objects.filter(organizer__user=user) if not is_admin_user(user) else Event.objects.all()
        partnerships = PromoterPartnership.objects.filter(event__in=events).select_related(
            'event', 'promoter_user', 'referral',
        )
        return Response([_serialize_partnership(p) for p in partnerships[:500]])


class PromoterInvitationPublicView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        invitation = PromoterInvitation.objects.filter(token=token).select_related(
            'event', 'organizer', 'event__organizer',
        ).first()
        if not invitation:
            return Response({'error': 'Invitation not found.'}, status=404)
        if invitation.status == 'PENDING' and (timezone.now() - invitation.created_at) > timedelta(days=30):
            invitation.status = 'EXPIRED'
            invitation.save(update_fields=['status'])
        event = invitation.event
        return Response({
            'id': invitation.id,
            'name': invitation.name,
            'email': invitation.email,
            'status': invitation.status,
            'event_title': event.title,
            'event_slug': event.slug,
            'event_start_time': event.start_time,
            'event_cover_image': event.cover_image,
            'organizer_name': invitation.organizer.company_name,
            'terms': invitation.terms_snapshot or {},
            'event_page_url': f'{_frontend_url()}/e/{event.slug}',
        })


class PromoterInvitationRespondView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, token):
        invitation = PromoterInvitation.objects.filter(token=token).select_related('event').first()
        if not invitation:
            return Response({'error': 'Invitation not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'decline':
            if invitation.status != 'PENDING':
                return Response({'error': 'This invitation has already been answered.'}, status=400)
            invitation.status = 'DECLINED'
            invitation.responded_at = timezone.now()
            invitation.save(update_fields=['status', 'responded_at'])
            return Response({'success': True, 'status': 'DECLINED'})
        if action != 'accept':
            return Response({'error': 'Unknown action.'}, status=400)
        if invitation.status == 'PENDING' and (timezone.now() - invitation.created_at) > timedelta(days=30):
            invitation.status = 'EXPIRED'
            invitation.save(update_fields=['status'])
        if invitation.status not in ('PENDING', 'ACCEPTED'):
            return Response({'error': f'This invitation is {invitation.status.lower()}.'}, status=400)
        if _clean_email(request.user.email) != _clean_email(invitation.email):
            return Response(
                {'error': f'Sign in with the invited email address ({invitation.email}) to accept.'},
                status=400,
            )
        try:
            partnership = accept_invitation(invitation, request.user)
        except ValueError as exc:
            return Response({'error': str(exc)}, status=400)
        return Response({
            'success': True,
            'status': 'ACCEPTED',
            'partnership': _serialize_partnership(partnership),
        })


class PromoterHubOverviewView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        release_due_promoter_commissions()
        partnerships = PromoterPartnership.objects.filter(promoter_user=request.user)
        totals = _promoter_totals(request.user)
        profile = PromoterProfile.objects.filter(user=request.user).first()
        commissions = PromoterCommission.objects.filter(promoter_user=request.user)
        order_ids = set(commissions.values_list('order_id', flat=True))
        sales_value = Order.objects.filter(id__in=order_ids).aggregate(n=Sum('total_amount'))['n'] or 0
        pending_terms = [
            _serialize_partnership(p) for p in partnerships.select_related('event', 'promoter_user', 'referral')
            if (p.terms or {}).get('pending_terms')
        ]
        return Response({
            'is_promoter': True,
            'totals': totals,
            'partnerships_count': partnerships.filter(status='ACTIVE').count(),
            'tickets_sold': commissions.count(),
            'sales_value_kobo': int(sales_value or 0),
            'pending_terms': pending_terms,
            'recovery_owed_kobo': int(profile.recovery_owed_kobo or 0) if profile else 0,
            'bank': {
                'bank_name': profile.bank_name if profile else '',
                'bank_code': profile.bank_code if profile else '',
                'account_name': profile.account_name if profile else '',
                'account_number': profile.account_number if profile else '',
                'bank_verified': bool(profile and profile.bank_verified),
                'payouts_suspended': bool(profile and profile.payouts_suspended),
            } if profile else None,
        })


class PromoterHubEventsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        release_due_promoter_commissions()
        partnerships = PromoterPartnership.objects.filter(
            promoter_user=request.user,
        ).select_related('event', 'referral', 'promoter_user').order_by('-accepted_at')
        rows = []
        for p in partnerships:
            commissions = PromoterCommission.objects.filter(partnership=p)
            order_ids = set(commissions.values_list('order_id', flat=True))
            sales_value = Order.objects.filter(id__in=order_ids).aggregate(n=Sum('total_amount'))['n'] or 0
            totals = {key: 0 for key in ('pending_kobo', 'available_kobo', 'processing_kobo', 'paid_kobo', 'reversed_kobo')}
            for c in commissions.values('status', 'amount_kobo'):
                key = c['status'].lower() + '_kobo'
                if key in totals:
                    totals[key] += int(c['amount_kobo'] or 0)
            rows.append({
                **_serialize_partnership(p),
                'sales_count': len(order_ids),
                'tickets_sold': commissions.count(),
                'sales_value_kobo': int(sales_value or 0),
                **totals,
            })
        return Response(rows)


class PromoterHubLinksView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        partnerships = PromoterPartnership.objects.filter(
            promoter_user=request.user,
        ).select_related('event', 'referral', 'promoter_user')
        return Response([{
            'id': p.id,
            'event': p.event_id,
            'event_title': p.event.title,
            'event_slug': p.event.slug,
            'event_status': p.event.status,
            'status': p.status,
            'code': p.referral.code if p.referral else '',
            'link': p.referral.referral_link() if p.referral else '',
            'clicks': PromoterClick.objects.filter(partnership=p).count(),
        } for p in partnerships])


class PromoterHubSalesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        release_due_promoter_commissions()
        commissions = PromoterCommission.objects.filter(
            promoter_user=request.user,
        ).select_related('event', 'order', 'ticket_type', 'payout').order_by('-created_at')[:500]
        return Response([{
            'id': c.id,
            'event_title': c.event.title,
            'event_slug': c.event.slug,
            'tier': c.ticket_type.name if c.ticket_type_id and c.ticket_type else '',
            'order_id': c.order_id,
            'purchase_date': c.order.created_at if c.order_id else None,
            'sale_status': c.order.status if c.order_id else '',
            'sale_value_kobo': c.order.total_amount if c.order_id else 0,
            'amount_kobo': c.amount_kobo,
            'status': c.status,
            'terms': c.terms or {},
            'payment_reference': c.payment_reference,
            'payout_reference': c.payout.reference if c.payout_id and c.payout else '',
            'note': c.note,
            'created_at': c.created_at,
            'available_at': c.available_at,
            'paid_at': c.paid_at,
        } for c in commissions])


class PromoterHubBankView(APIView):
    permission_classes = [IsAuthenticated]

    def _payload(self, profile):
        return {
            'bank_name': profile.bank_name,
            'bank_code': profile.bank_code,
            'account_name': profile.account_name,
            'account_number': profile.account_number,
            'bank_verified': profile.bank_verified,
            'payouts_suspended': profile.payouts_suspended,
            'auto_payout_enabled': profile.auto_payout_enabled,
            'payout_frequency': profile.payout_frequency,
            'min_payout_kobo': profile.min_payout_kobo,
            'recovery_owed_kobo': profile.recovery_owed_kobo,
        }

    def get(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        profile, _ = PromoterProfile.objects.get_or_create(user=request.user)
        return Response(self._payload(profile))

    def put(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        profile, _ = PromoterProfile.objects.get_or_create(user=request.user)
        if 'auto_payout_enabled' in request.data or 'payout_frequency' in request.data or 'min_payout_kobo' in request.data:
            if 'auto_payout_enabled' in request.data:
                profile.auto_payout_enabled = bool(request.data.get('auto_payout_enabled'))
            if 'payout_frequency' in request.data:
                freq = str(request.data.get('payout_frequency') or 'WEEKLY').upper()
                if freq not in ('DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'):
                    return Response({'error': 'Payout frequency must be daily, weekly, biweekly or monthly.'}, status=400)
                profile.payout_frequency = freq
            if 'min_payout_kobo' in request.data:
                try:
                    profile.min_payout_kobo = max(0, int(request.data.get('min_payout_kobo') or 0))
                except (TypeError, ValueError):
                    return Response({'error': 'Minimum payout must be a number.'}, status=400)
            profile.save()
            return Response(self._payload(profile))

        bank_name = str(request.data.get('bank_name') or '').strip()
        bank_code = str(request.data.get('bank_code') or '').strip()
        account_name = str(request.data.get('account_name') or '').strip()
        account_number = str(request.data.get('account_number') or '').strip()
        if not bank_name or not account_name or not account_number or not bank_code:
            return Response({'error': 'Bank name, bank code, account name and account number are required.'}, status=400)
        if not account_number.isdigit() or len(account_number) < 10:
            return Response({'error': 'Enter a valid Nigerian account number.'}, status=400)
        profile.bank_name = bank_name[:100]
        profile.bank_code = bank_code[:20]
        profile.account_name = account_name[:255]
        profile.account_number = account_number[:20]
        profile.bank_verified = False
        profile.save()
        return Response(self._payload(profile))


class PromoterHubBankResolveView(APIView):
    """Resolve and verify the promoter's Nigerian bank account."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        bank_name = str(request.data.get('bank_name') or '').strip()
        bank_code = str(request.data.get('bank_code') or '').strip()
        account_number = str(request.data.get('account_number') or '').strip()
        if not bank_name or not bank_code or not account_number:
            return Response({'error': 'Bank, bank code and account number are required.'}, status=400)
        if not account_number.isdigit() or len(account_number) < 10:
            return Response({'error': 'Enter a valid Nigerian account number.'}, status=400)
        try:
            from core.utils.transfers import resolve_account_number
            resolved = resolve_account_number(bank_code, account_number)
            resolved_name = (resolved.get('account_name') or '').strip()
            if not resolved_name:
                raise ValueError('Could not verify this account name.')
        except Exception as exc:
            return Response({'error': f'Bank verification failed: {exc}'}, status=400)
        profile, _ = PromoterProfile.objects.get_or_create(user=request.user)
        profile.bank_name = bank_name[:100]
        profile.bank_code = bank_code[:20]
        profile.account_name = resolved_name[:255]
        profile.account_number = account_number[:20]
        profile.bank_verified = True
        profile.save()
        return Response({
            'bank_name': profile.bank_name,
            'bank_code': profile.bank_code,
            'account_name': profile.account_name,
            'account_number': profile.account_number,
            'bank_verified': profile.bank_verified,
            'payouts_suspended': profile.payouts_suspended,
            'auto_payout_enabled': profile.auto_payout_enabled,
            'payout_frequency': profile.payout_frequency,
            'min_payout_kobo': profile.min_payout_kobo,
            'recovery_owed_kobo': profile.recovery_owed_kobo,
        })


class PromoterHubPayoutsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        release_due_promoter_commissions()
        profile = PromoterProfile.objects.filter(user=request.user).first()
        totals = _promoter_totals(request.user)
        payouts = PromoterPayout.objects.filter(promoter_user=request.user)
        return Response({
            'available_kobo': totals['available_kobo'],
            'pending_kobo': totals['pending_kobo'],
            'processing_kobo': totals['processing_kobo'],
            'paid_kobo': totals['paid_kobo'],
            'recovery_owed_kobo': int(profile.recovery_owed_kobo or 0) if profile else 0,
            'bank': {
                'bank_name': profile.bank_name if profile else '',
                'bank_code': profile.bank_code if profile else '',
                'account_name': profile.account_name if profile else '',
                'account_number': profile.account_number if profile else '',
                'bank_verified': bool(profile and profile.bank_verified),
                'payouts_suspended': bool(profile and profile.payouts_suspended),
                'auto_payout_enabled': bool(profile and profile.auto_payout_enabled),
                'payout_frequency': profile.payout_frequency if profile else 'WEEKLY',
                'min_payout_kobo': profile.min_payout_kobo if profile else 500000,
            } if profile else None,
            'payouts': [{
                'id': p.id,
                'amount_kobo': p.amount_kobo,
                'status': p.status,
                'reference': p.reference,
                'transfer_code': p.transfer_code,
                'failure_reason': p.failure_reason,
                'bank_name': p.bank_name,
                'account_number': p.account_number,
                'requested_at': p.requested_at,
                'processed_at': p.processed_at,
                'note': p.note,
            } for p in payouts[:200]],
        })

    def post(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        release_due_promoter_commissions()
        profile = PromoterProfile.objects.filter(user=request.user).first()
        if not profile or not profile.bank_name or not profile.account_number:
            return Response({'error': 'Add and verify your bank account before requesting a payout.'}, status=400)
        if not profile.bank_verified:
            return Response({'error': 'Verify your bank account before requesting a payout.'}, status=400)
        if profile.payouts_suspended:
            return Response({'error': 'Your payouts are currently on hold. Contact support.'}, status=400)
        if PromoterPayout.objects.filter(promoter_user=request.user, status__in=['PENDING', 'PROCESSING']).exists():
            return Response({'error': 'You already have a payout in progress.'}, status=400)

        with transaction.atomic():
            available = list(PromoterCommission.objects.select_for_update().filter(
                promoter_user=request.user, status='AVAILABLE',
            ).order_by('available_at', 'id'))
            available_total = sum(c.amount_kobo for c in available)
            if available_total <= 0:
                return Response({'error': 'You have no available balance to withdraw yet.'}, status=400)

            raw_amount = request.data.get('amount_kobo')
            if raw_amount in (None, '', 'all'):
                requested = available_total
            else:
                try:
                    requested = int(raw_amount)
                except (TypeError, ValueError):
                    return Response({'error': 'Enter a valid amount.'}, status=400)
            if requested <= 0 or requested > available_total:
                return Response({'error': 'Withdrawal must be between ₦1 and your available balance.'}, status=400)

            selected = []
            running = 0
            for commission in available:
                if running + commission.amount_kobo <= requested:
                    selected.append(commission)
                    running += commission.amount_kobo
                if running == requested:
                    break
            if not selected:
                smallest = available[0].amount_kobo if available else 0
                return Response({
                    'error': f'Withdraw at least ₦{smallest / 100:,.0f}, or choose All to withdraw your full balance.',
                }, status=400)

            payout = PromoterPayout.objects.create(
                promoter_user=request.user,
                amount_kobo=running,
                status='PENDING',
                bank_name=profile.bank_name,
                bank_code=profile.bank_code,
                account_name=profile.account_name,
                account_number=profile.account_number,
                reference=f'PP-{secrets.token_hex(6).upper()}',
                note='Withdrawal requested by promoter',
            )
            ids = [c.id for c in selected]
            PromoterCommission.objects.filter(
                id__in=ids, status='AVAILABLE',
            ).update(status='PROCESSING', payout=payout)

        payout, error = execute_promoter_payout(payout)
        if error:
            return Response(
                {'error': f'Payout could not be initiated: {error}', 'payout': {
                    'id': payout.id, 'status': payout.status, 'reference': payout.reference,
                }},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        _send_email(
            'Withdrawal request received',
            'Promoter payout requested',
            (
                f'<p>Hello {request.user.get_full_name() or "there"},</p>'
                f'<p>We received your withdrawal request for <strong>{_money(payout.amount_kobo)}</strong> '
                f'(reference {payout.reference}). It is now being processed and will be confirmed once '
                f'the bank transfer completes.</p>'
            ),
            request.user.email,
        )
        return Response({
            'id': payout.id,
            'amount_kobo': payout.amount_kobo,
            'status': payout.status,
            'reference': payout.reference,
        }, status=201)


class PromoterHubTermsAcceptView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        denied = _require_promoter(request.user)
        if denied:
            return denied
        partnership_id = request.data.get('partnership_id')
        partnerships = PromoterPartnership.objects.filter(promoter_user=request.user)
        if partnership_id:
            partnerships = partnerships.filter(pk=partnership_id)
        accepted = []
        for partnership in partnerships.select_related('event', 'organizer', 'promoter_user', 'referral'):
            terms = dict(partnership.terms or {})
            pending = terms.get('pending_terms')
            if not pending:
                continue
            partnership.terms = pending
            partnership.save(update_fields=['terms', 'updated_at'])
            accepted.append(_serialize_partnership(partnership))
            _send_email(
                f'{partnership.promoter_user.email} accepted updated promoter terms',
                'Updated promoter terms accepted',
                (
                    f'<p>{partnership.promoter_user.get_full_name() or partnership.promoter_user.email} '
                    f'accepted the updated commission terms for <strong>{partnership.event.title}</strong>.</p>'
                ),
                partnership.event.organizer.user.email if partnership.event.organizer else '',
            )
        if not accepted:
            return Response({'error': 'No updated terms are waiting for your acceptance.'}, status=400)
        return Response({'accepted': accepted})


class PromoterClickView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        code = str(request.data.get('code') or '').strip()
        event_slug = str(request.data.get('event_slug') or '').strip()
        if not code:
            return Response({'recorded': False}, status=200)
        qs = Referral.objects.filter(code__iexact=code, is_active=True)
        if event_slug:
            qs = qs.filter(event__slug=event_slug)
        referral = qs.select_related('event').first()
        if not referral:
            return Response({'recorded': False}, status=200)
        partnership = PromoterPartnership.objects.filter(
            referral=referral, event=referral.event, status='ACTIVE',
        ).first()
        if not partnership:
            return Response({'recorded': False}, status=200)
        forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
        ip = (forwarded.split(',')[0].strip() if forwarded else request.META.get('REMOTE_ADDR')) or ''
        PromoterClick.objects.create(
            partnership=partnership,
            event=referral.event,
            ip_address=ip[:64],
            user_agent=(request.META.get('HTTP_USER_AGENT') or '')[:255],
        )
        return Response({'recorded': True, 'attribution_window_days': 30}, status=200)


class AdminPromotersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'error': 'Admin access required.'}, status=403)
        programmes = PromoterProgramme.objects.select_related('event').filter(enabled=True)
        partnerships = PromoterPartnership.objects.select_related('event', 'promoter_user', 'referral')
        commissions = PromoterCommission.objects.select_related('promoter_user', 'event', 'order', 'payout')
        payouts = PromoterPayout.objects.select_related('promoter_user')
        profiles = PromoterProfile.objects.select_related('user')
        totals = {
            'pending_kobo': 0, 'available_kobo': 0, 'processing_kobo': 0, 'paid_kobo': 0, 'reversed_kobo': 0,
        }
        for c in commissions.values('status', 'amount_kobo'):
            key = c['status'].lower() + '_kobo'
            if key in totals:
                totals[key] += int(c['amount_kobo'] or 0)
        promoter_rows = []
        for profile in profiles:
            user = profile.user
            user_totals = _promoter_totals(user)
            promoter_rows.append({
                'id': profile.id,
                'user_id': user.id,
                'name': user.get_full_name() or user.username,
                'email': user.email,
                'bank_name': profile.bank_name,
                'account_name': profile.account_name,
                'account_number': profile.account_number,
                'bank_code': profile.bank_code,
                'bank_verified': profile.bank_verified,
                'payouts_suspended': profile.payouts_suspended,
                'recovery_owed_kobo': profile.recovery_owed_kobo,
                'auto_payout_enabled': profile.auto_payout_enabled,
                'payout_frequency': profile.payout_frequency,
                'min_payout_kobo': profile.min_payout_kobo,
                'partnerships_count': PromoterPartnership.objects.filter(promoter_user=user).count(),
                **user_totals,
            })
        return Response({
            'totals': totals,
            'programmes': [_serialize_programme(p) for p in programmes[:200]],
            'partnerships': [_serialize_partnership(p) for p in partnerships[:500]],
            'promoters': promoter_rows,
            'commissions': [{
                'id': c.id,
                'promoter_email': c.promoter_user.email,
                'event_title': c.event.title,
                'order_id': c.order_id,
                'amount_kobo': c.amount_kobo,
                'status': c.status,
                'payment_reference': c.payment_reference,
                'payout_reference': c.payout.reference if c.payout_id and c.payout else '',
                'note': c.note,
                'created_at': c.created_at,
            } for c in commissions[:500]],
            'payouts': [{
                'id': p.id,
                'promoter_email': p.promoter_user.email,
                'amount_kobo': p.amount_kobo,
                'status': p.status,
                'reference': p.reference,
                'provider': p.provider,
                'transfer_code': p.transfer_code,
                'failure_reason': p.failure_reason,
                'attempts': p.attempts,
                'bank_name': p.bank_name,
                'account_name': p.account_name,
                'account_number': p.account_number,
                'requested_at': p.requested_at,
                'processed_at': p.processed_at,
                'note': p.note,
            } for p in payouts[:500]],
        })


class AdminPromoterProfileActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, profile_id):
        if not is_admin_user(request.user):
            return Response({'error': 'Admin access required.'}, status=403)
        profile = PromoterProfile.objects.filter(pk=profile_id).select_related('user').first()
        if not profile:
            return Response({'error': 'Promoter not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        before = {
            'payouts_suspended': profile.payouts_suspended,
            'bank_verified': profile.bank_verified,
        }
        if action == 'suspend':
            profile.payouts_suspended = True
        elif action == 'unsuspend':
            profile.payouts_suspended = False
        elif action == 'verify_bank':
            profile.bank_verified = True
        elif action == 'unverify_bank':
            profile.bank_verified = False
        else:
            return Response({'error': 'Unknown action.'}, status=400)
        profile.save(update_fields=['payouts_suspended', 'bank_verified', 'updated_at'])
        log_audit(
            request.user,
            f'promoter_{action}',
            entity_type='PromoterProfile',
            entity_id=profile.id,
            summary=f'{action.replace("_", " ").title()} promoter {profile.user.email}',
            before=before,
            after={'payouts_suspended': profile.payouts_suspended, 'bank_verified': profile.bank_verified},
            request=request,
        )
        return Response({
            'id': profile.id,
            'payouts_suspended': profile.payouts_suspended,
            'bank_verified': profile.bank_verified,
        })


class AdminPromoterPayoutActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, payout_id):
        if not is_admin_user(request.user):
            return Response({'error': 'Admin access required.'}, status=403)
        payout = PromoterPayout.objects.filter(pk=payout_id).select_related('promoter_user').first()
        if not payout:
            return Response({'error': 'Payout not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        note = str(request.data.get('note') or '').strip()
        before = {'status': payout.status, 'reference': payout.reference}
        if action == 'complete':
            if payout.status not in ('PENDING', 'PROCESSING'):
                return Response({'error': 'Only pending or processing payouts can be completed.'}, status=400)
            payout = apply_promoter_payout_outcome(payout, True, note=note)
        elif action == 'fail':
            if payout.status not in ('PENDING', 'PROCESSING'):
                return Response({'error': 'Only pending or processing payouts can be marked failed.'}, status=400)
            payout = apply_promoter_payout_outcome(payout, False, note=note or 'Marked failed by admin')
        elif action == 'retry':
            if payout.status not in ('FAILED', 'REJECTED'):
                return Response({'error': 'Only failed or rejected payouts can be retried.'}, status=400)
            with transaction.atomic():
                p = PromoterPayout.objects.select_for_update().get(pk=payout.pk)
                commissions = PromoterCommission.objects.filter(payout=p, status='AVAILABLE')
                if not commissions.exists():
                    return Response({
                        'error': 'The commissions for this payout are no longer available. The promoter can request a new payout.'
                    }, status=400)
                p.attempts = int(p.attempts or 0)
                new_ref = f"{p.reference.split('-R')[0]}-R{int(p.attempts or 0) + 1}"
                p.reference = new_ref[:100]
                p.status = 'PROCESSING'
                p.processed_at = None
                p.failure_reason = ''
                p.note = (p.note + ' | Retried by admin').strip(' |')
                p.save(update_fields=['reference', 'status', 'processed_at', 'failure_reason', 'note', 'updated_at'])
                commissions.update(status='PROCESSING')
            payout, error = execute_promoter_payout(payout)
            if error:
                return Response({'error': f'Retry failed: {error}', 'payout': {'id': payout.id, 'status': payout.status}}, status=502)
        else:
            return Response({'error': 'Unknown action.'}, status=400)
        log_audit(
            request.user,
            f'promoter_payout_{action}',
            entity_type='PromoterPayout',
            entity_id=payout.id,
            summary=f'{action.title()} promoter payout {payout.reference} ({payout.promoter_user.email})',
            before=before,
            after={'status': payout.status, 'note': payout.note},
            request=request,
        )
        return Response({
            'id': payout.id,
            'status': payout.status,
            'reference': payout.reference,
        })
