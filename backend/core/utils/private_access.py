"""Private access verification for events, ticket categories and invitations.

Part 4 item 51 / Attachment F. Used by checkout and the private invitation
lookup endpoint so URL manipulation cannot unlock restricted tickets.
"""
import secrets
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from core.models import (
    Event, PrivateAccessCode, PrivateAccessLink, PrivateInvitation,
)


def generate_access_token():
    return secrets.token_urlsafe(36)[:64]


def normalise_code(value):
    return str(value or '').strip().upper()


def _restricted_types(event):
    return event.ticket_types.filter(is_private=True)


def _event_requires_access(event):
    return (event.visibility or 'PUBLIC').upper() == 'PRIVATE'


def _ticket_types_for(obj):
    return set(obj.ticket_types.values_list('id', flat=True))


def _link_usable(link, now):
    if not link.is_active:
        return False, 'This private link has been deactivated.'
    if link.expires_at and now > link.expires_at:
        return False, 'This private link has expired.'
    if link.max_redemptions and link.redemption_count >= link.max_redemptions:
        return False, 'This private link has reached its ticket limit.'
    return True, ''


def _code_usable(code_obj, now):
    if not code_obj.is_active:
        return False, 'This access code has been disabled.'
    if code_obj.expires_at and now > code_obj.expires_at:
        return False, 'This access code has expired.'
    if code_obj.max_redemptions and code_obj.redemption_count >= code_obj.max_redemptions:
        return False, 'This access code has reached its ticket limit.'
    return True, ''


def _invitation_usable(invitation, now, buyer_email=''):
    if invitation.status == 'REVOKED':
        return False, 'This invitation has been revoked.'
    if invitation.status == 'EXPIRED' or (invitation.expires_at and now > invitation.expires_at):
        return False, 'This invitation has expired.'
    remaining = int(invitation.allowance or 0) - int(invitation.redemption_count or 0)
    if remaining <= 0:
        return False, 'This invitation has already been used.'
    if buyer_email and invitation.email.strip().lower() != buyer_email.strip().lower():
        return False, 'Sign in or check out with the invited email address to use this invitation.'
    return True, ''


def resolve_private_access(event, *, code='', invitation_token='', password='', buyer_email=''):
    """Validate any supplied private credential against the event.

    Returns ``(credential_dict, error_message)``. ``credential_dict`` contains:
    ``access_type`` (EVENT_LINK/EVENT_PASSWORD/LINK/CODE/INVITATION),
    ``access_id``, ``label``, ``allowed`` (set of ticket type ids or None for
    all), and the underlying object under ``obj``.
    """
    now = timezone.now()
    raw_code = str(code or '').strip()
    norm_code = normalise_code(raw_code)
    invite_token = str(invitation_token or '').strip()
    password = str(password or '')

    # 1. Personal invitation token (tied to the invited email).
    if invite_token:
        invitation = PrivateInvitation.objects.filter(event=event, token=invite_token).first()
        if not invitation:
            return None, 'This invitation link is not valid for this event.'
        ok, msg = _invitation_usable(invitation, now, buyer_email=buyer_email)
        if not ok:
            return None, msg
        allowed = _ticket_types_for(invitation)
        return {
            'access_type': 'INVITATION',
            'access_id': invitation.id,
            'label': f'Invitation for {invitation.email}',
            'allowed': allowed or None,
            'invitation': invitation,
            'obj': invitation,
        }, ''

    # 2. Event password.
    if password and event.private_password and password == event.private_password:
        return {
            'access_type': 'EVENT_PASSWORD',
            'access_id': None,
            'label': 'Event password',
            'allowed': None,
            'obj': None,
        }, ''

    # 3. Event-wide private code (the random link generated when an event is private).
    if raw_code and event.private_code and raw_code == event.private_code:
        return {
            'access_type': 'EVENT_LINK',
            'access_id': None,
            'label': 'Private event link',
            'allowed': None,
            'obj': None,
        }, ''

    # 4. Shareable private links.
    if raw_code:
        link = PrivateAccessLink.objects.filter(event=event, token=raw_code).first()
        if link:
            ok, msg = _link_usable(link, now)
            if not ok:
                return None, msg
            return {
                'access_type': 'LINK',
                'access_id': link.id,
                'label': link.label or 'Private link',
                'allowed': _ticket_types_for(link) or None,
                'obj': link,
            }, ''

    # 5. Access codes (case-insensitive, stored uppercase).
    if norm_code:
        code_obj = PrivateAccessCode.objects.filter(event=event, code=norm_code).first()
        if code_obj:
            ok, msg = _code_usable(code_obj, now)
            if not ok:
                return None, msg
            return {
                'access_type': 'CODE',
                'access_id': code_obj.id,
                'label': code_obj.label or code_obj.code,
                'allowed': _ticket_types_for(code_obj) or None,
                'obj': code_obj,
            }, ''

    return None, ''


def check_access_for_tickets(event, ticket_types, *, credential=None):
    """Return an error string when the credential does not cover requested tickets."""
    is_private_event = _event_requires_access(event)
    restricted = [tt for tt in ticket_types if getattr(tt, 'is_private', False)]

    if not is_private_event and not restricted:
        return ''

    if credential is None:
        if is_private_event:
            return (
                'This is a private event. Use your private link, access code, password or '
                'personal invitation to continue.'
            )
        names = ', '.join(tt.name for tt in restricted)
        return f'{names} require a private access code, link or personal invitation.'

    allowed = credential.get('allowed')
    if allowed is not None:
        if is_private_event:
            # Private event credential (for example a link scoped to selected tiers) must
            # cover every ticket being bought.
            missing = [tt for tt in ticket_types if tt.id not in allowed]
            if missing:
                names = ', '.join(tt.name for tt in missing)
                return f'Your private access does not include: {names}.'
        else:
            missing = [tt for tt in restricted if tt.id not in allowed]
            if missing:
                names = ', '.join(tt.name for tt in missing)
                return f'Your private access does not include: {names}.'
    return ''


def redeem_access_for_order(event, credential, total_tickets):
    """Lock and increment the credential's redemption counter.

    Returns the locked object (or True for event-level credentials) or raises
    ``ValueError`` when another checkout consumed the last use.
    """
    if not credential:
        return None
    access_type = credential.get('access_type')
    access_id = credential.get('access_id')
    now = timezone.now()

    if access_type == 'LINK':
        link = PrivateAccessLink.objects.select_for_update().filter(pk=access_id, event=event).first()
        if not link:
            raise ValueError('This private link is no longer available.')
        ok, msg = _link_usable(link, now)
        if not ok:
            raise ValueError(msg)
        if link.max_redemptions and link.redemption_count + total_tickets > link.max_redemptions:
            raise ValueError('This private link does not have enough tickets left.')
        link.redemption_count += total_tickets
        link.save(update_fields=['redemption_count'])
        return link

    if access_type == 'CODE':
        code_obj = PrivateAccessCode.objects.select_for_update().filter(pk=access_id, event=event).first()
        if not code_obj:
            raise ValueError('This access code is no longer available.')
        ok, msg = _code_usable(code_obj, now)
        if not ok:
            raise ValueError(msg)
        if code_obj.max_redemptions and code_obj.redemption_count + total_tickets > code_obj.max_redemptions:
            raise ValueError('This access code does not have enough tickets left.')
        code_obj.redemption_count += total_tickets
        code_obj.save(update_fields=['redemption_count'])
        return code_obj

    if access_type == 'INVITATION':
        invitation = PrivateInvitation.objects.select_for_update().filter(pk=access_id, event=event).first()
        if not invitation:
            raise ValueError('This invitation is no longer available.')
        ok, msg = _invitation_usable(invitation, now)
        if not ok:
            raise ValueError(msg)
        if invitation.redemption_count + total_tickets > int(invitation.allowance or 0):
            raise ValueError('This invitation does not have enough tickets left.')
        invitation.redemption_count += total_tickets
        if invitation.status == 'PENDING':
            invitation.status = 'ACCEPTED'
            invitation.accepted_at = now
        invitation.save(update_fields=['redemption_count', 'status', 'accepted_at'])
        return invitation

    return True


def release_access_redemption(order):
    """Return the redemption count if a pending order expires/cancels before payment."""
    access_type = getattr(order, 'private_access_type', '') or ''
    access_id = getattr(order, 'private_access_id', None)
    if not access_id or access_type not in ('LINK', 'CODE', 'INVITATION'):
        return
    total = 0
    try:
        total = sum(int(item.quantity or 0) for item in order.items.all())
    except Exception:
        total = 0
    if total <= 0:
        return
    with transaction.atomic():
        if access_type == 'LINK':
            link = PrivateAccessLink.objects.select_for_update().filter(pk=access_id).first()
            if link:
                link.redemption_count = max(0, int(link.redemption_count or 0) - total)
                link.save(update_fields=['redemption_count'])
        elif access_type == 'CODE':
            code_obj = PrivateAccessCode.objects.select_for_update().filter(pk=access_id).first()
            if code_obj:
                code_obj.redemption_count = max(0, int(code_obj.redemption_count or 0) - total)
                code_obj.save(update_fields=['redemption_count'])
        elif access_type == 'INVITATION':
            invitation = PrivateInvitation.objects.select_for_update().filter(pk=access_id).first()
            if invitation:
                was_accepted = invitation.status == 'ACCEPTED'
                invitation.redemption_count = max(0, int(invitation.redemption_count or 0) - total)
                fields = ['redemption_count']
                if was_accepted and invitation.redemption_count < int(invitation.allowance or 0):
                    invitation.status = 'PENDING'
                    invitation.accepted_at = None
                    fields += ['status', 'accepted_at']
                invitation.save(update_fields=fields)


def invitation_by_token(token, event_slug=None):
    qs = PrivateInvitation.objects.select_related('event').filter(token=token)
    if event_slug:
        qs = qs.filter(event__slug=event_slug)
    invitation = qs.first()
    if not invitation:
        return None
    now = timezone.now()
    if invitation.status == 'PENDING' and invitation.expires_at and now > invitation.expires_at:
        invitation.status = 'EXPIRED'
        invitation.save(update_fields=['status'])
    return invitation


def access_is_expired_now(expires_at):
    return bool(expires_at and timezone.now() > expires_at)


def default_invitation_expiry(days=30):
    return timezone.now() + timedelta(days=days)
