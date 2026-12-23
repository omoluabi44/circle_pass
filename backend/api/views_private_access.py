"""Organiser Private Access management (Part 4 item 51 / Attachment F)."""
import secrets
from datetime import datetime

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import user_can_manage_event
from core.models import (
    Event, PrivateAccessCode, PrivateAccessLink, PrivateInvitation, TicketType,
)
from core.utils.private_access import (
    check_access_for_tickets, generate_access_token, normalise_code,
    resolve_private_access,
)


def _frontend_url():
    return getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')


def _parse_dt(value):
    if not value:
        return None
    if isinstance(value, datetime):
        parsed = value
    else:
        parsed = parse_datetime(str(value))
    if parsed is None:
        raise ValueError('Enter a valid date and time.')
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


def _ticket_type_ids(event, raw):
    if not raw:
        return []
    if not isinstance(raw, (list, tuple)):
        raw = [raw]
    ids = []
    valid_ids = set(event.ticket_types.values_list('id', flat=True))
    for value in raw:
        try:
            tid = int(value)
        except (TypeError, ValueError):
            continue
        if tid in valid_ids:
            ids.append(tid)
    return ids


def _serialize_link(event, link):
    tts = list(link.ticket_types.values('id', 'name'))
    return {
        'id': link.id,
        'label': link.label,
        'token': link.token,
        'url': f'{_frontend_url()}/events/{event.slug}?access={link.token}',
        'ticket_type_ids': [t['id'] for t in tts],
        'ticket_types': tts,
        'is_active': link.is_active,
        'max_redemptions': link.max_redemptions,
        'redemption_count': link.redemption_count,
        'expires_at': link.expires_at,
        'created_at': link.created_at,
    }


def _serialize_code(code_obj):
    tts = list(code_obj.ticket_types.values('id', 'name'))
    return {
        'id': code_obj.id,
        'code': code_obj.code,
        'label': code_obj.label,
        'ticket_type_ids': [t['id'] for t in tts],
        'ticket_types': tts,
        'is_active': code_obj.is_active,
        'max_redemptions': code_obj.max_redemptions,
        'redemption_count': code_obj.redemption_count,
        'expires_at': code_obj.expires_at,
        'created_at': code_obj.created_at,
    }


def _serialize_invitation(event, invitation):
    tts = list(invitation.ticket_types.values('id', 'name'))
    status_value = invitation.status
    if status_value == 'PENDING' and invitation.expires_at and timezone.now() > invitation.expires_at:
        status_value = 'EXPIRED'
    return {
        'id': invitation.id,
        'name': invitation.name,
        'email': invitation.email,
        'token': invitation.token,
        'url': f'{_frontend_url()}/events/{event.slug}?invite={invitation.token}',
        'ticket_type_ids': [t['id'] for t in tts],
        'ticket_types': tts,
        'allowance': invitation.allowance,
        'redemption_count': invitation.redemption_count,
        'remaining': max(0, int(invitation.allowance or 0) - int(invitation.redemption_count or 0)),
        'status': status_value,
        'expires_at': invitation.expires_at,
        'accepted_at': invitation.accepted_at,
        'revoked_at': invitation.revoked_at,
        'created_at': invitation.created_at,
    }


def _send_invitation_email(event, invitation):
    try:
        from api.tasks import send_html_email
        url = f'{_frontend_url()}/events/{event.slug}?invite={invitation.token}'
        event_date = ''
        if event.start_time:
            event_date = event.start_time.strftime('%a, %d %b %Y, %I:%M %p')
        body = (
            f'<p>Hello {invitation.name or "there"},</p>'
            f'<p>You have a personal invitation to <strong>{event.title}</strong>'
            f'{f" on {event_date}" if event_date else ""}.</p>'
            f'<p>Use the link below with your invited email address ({invitation.email}) to choose '
            f'your ticket{"s" if int(invitation.allowance or 0) > 1 else ""}. '
            f'This invitation allows up to {invitation.allowance} ticket(s).</p>'
            f'<p style="margin:24px 0;"><a href="{url}" '
            f'style="background:#6366f1;color:#ffffff;padding:12px 24px;border-radius:8px;'
            f'text-decoration:none;font-weight:bold;">View invitation</a></p>'
            f'<p style="font-size:13px;color:#6b7280;">This invitation is personal to {invitation.email}. '
            f'You can sign in or create a CirclePass account with that email address to continue.</p>'
        )
        send_html_email(
            f'Your invitation to {event.title}',
            body,
            [invitation.email],
            title_for_html='You are invited',
        )
    except Exception:
        pass


def _audit(request, action, event, summary, entity_type='PrivateAccess', entity_id='', before=None, after=None):
    try:
        from core.models import AuditLog
        user = getattr(request, 'user', None)
        actor_name = (getattr(user, 'email', '') or getattr(user, 'username', '') or '') if user else ''
        actor_role = (getattr(user, 'role', '') or '') if user else ''
        ip = ''
        try:
            xff = request.META.get('HTTP_X_FORWARDED_FOR', '')
            ip = (xff.split(',')[0].strip() if xff else request.META.get('REMOTE_ADDR', '')) or None
        except Exception:
            ip = None
        AuditLog.objects.create(
            actor=user if getattr(user, 'is_authenticated', False) else None,
            actor_name=actor_name,
            actor_role=actor_role,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id or event.id),
            summary=summary,
            before=before or {},
            after=after or {},
            ip_address=ip,
        )
    except Exception:
        pass


class OrganizerPrivateAccessView(APIView):
    permission_classes = [IsAuthenticated]

    def _event(self, request, event_id):
        try:
            event = Event.objects.select_related('organizer').get(pk=event_id)
        except Event.DoesNotExist:
            return None, Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, Response({'error': 'You do not have permission to manage private access for this event.'}, status=403)
        return event, None

    def get(self, request, event_id):
        event, error = self._event(request, event_id)
        if error:
            return error
        links = PrivateAccessLink.objects.filter(event=event).prefetch_related('ticket_types')
        codes = PrivateAccessCode.objects.filter(event=event).prefetch_related('ticket_types')
        invitations = PrivateInvitation.objects.filter(event=event).prefetch_related('ticket_types')
        return Response({
            'event': {
                'id': event.id,
                'title': event.title,
                'slug': event.slug,
                'visibility': event.visibility,
                'private_code': event.private_code,
                'has_password': bool(event.private_password),
                'private_url': f'{_frontend_url()}/events/{event.slug}?access={event.private_code}' if event.private_code else '',
            },
            'ticket_types': [
                {'id': tt.id, 'name': tt.name, 'tier': tt.tier, 'price': tt.price,
                 'is_private': tt.is_private, 'design_category': tt.design_category}
                for tt in event.ticket_types.all()
            ],
            'links': [_serialize_link(event, link) for link in links],
            'codes': [_serialize_code(c) for c in codes],
            'invitations': [_serialize_invitation(event, inv) for inv in invitations],
        })

    def post(self, request, event_id):
        event, error = self._event(request, event_id)
        if error:
            return error
        kind = str(request.data.get('kind') or '').strip().lower()
        try:
            expires_at = _parse_dt(request.data.get('expires_at'))
        except ValueError as exc:
            return Response({'error': str(exc)}, status=400)

        if kind == 'link':
            label = str(request.data.get('label') or '').strip()[:120]
            try:
                max_redemptions = max(0, int(request.data.get('max_redemptions') or 0))
            except (TypeError, ValueError):
                return Response({'error': 'Ticket limit must be a number.'}, status=400)
            link = PrivateAccessLink.objects.create(
                event=event,
                token=generate_access_token(),
                label=label,
                max_redemptions=max_redemptions,
                expires_at=expires_at,
            )
            _audit(request, 'private_access.link_created', event, f'Created private link for {event.title}', entity_id=link.id, after={'label': label, 'max_redemptions': max_redemptions})
            ids = _ticket_type_ids(event, request.data.get('ticket_type_ids'))
            if ids:
                link.ticket_types.set(TicketType.objects.filter(event=event, id__in=ids))
            return Response(_serialize_link(event, link), status=201)

        if kind == 'code':
            label = str(request.data.get('label') or '').strip()[:120]
            raw_code = normalise_code(request.data.get('code'))
            if not raw_code:
                raw_code = secrets.token_hex(4).upper()
            if len(raw_code) < 4:
                return Response({'error': 'Access codes must be at least 4 characters long.'}, status=400)
            if PrivateAccessCode.objects.filter(event=event, code=raw_code).exists():
                return Response({'error': 'That access code already exists for this event.'}, status=400)
            try:
                max_redemptions = max(0, int(request.data.get('max_redemptions') or 0))
            except (TypeError, ValueError):
                return Response({'error': 'Ticket limit must be a number.'}, status=400)
            code_obj = PrivateAccessCode.objects.create(
                event=event,
                code=raw_code,
                label=label,
                max_redemptions=max_redemptions,
                expires_at=expires_at,
            )
            _audit(request, 'private_access.code_created', event, f'Created private access code for {event.title}', entity_id=code_obj.id, after={'label': label, 'max_redemptions': max_redemptions})
            ids = _ticket_type_ids(event, request.data.get('ticket_type_ids'))
            if ids:
                code_obj.ticket_types.set(TicketType.objects.filter(event=event, id__in=ids))
            return Response(_serialize_code(code_obj), status=201)

        if kind == 'invitation':
            name = str(request.data.get('name') or '').strip()[:255]
            email = str(request.data.get('email') or '').strip().lower()
            if not name or not email or '@' not in email:
                return Response({'error': 'Guest name and a valid email address are required.'}, status=400)
            try:
                allowance = max(1, int(request.data.get('allowance') or 1))
            except (TypeError, ValueError):
                return Response({'error': 'Ticket allowance must be a number.'}, status=400)
            invitation = PrivateInvitation.objects.create(
                event=event,
                name=name,
                email=email,
                token=generate_access_token(),
                allowance=allowance,
                expires_at=expires_at,
            )
            ids = _ticket_type_ids(event, request.data.get('ticket_type_ids'))
            if ids:
                invitation.ticket_types.set(TicketType.objects.filter(event=event, id__in=ids))
            _send_invitation_email(event, invitation)
            _audit(request, 'private_access.invitation_created', event, f'Invited {email} to {event.title}', entity_id=invitation.id, after={'email': email, 'allowance': allowance})
            return Response(_serialize_invitation(event, invitation), status=201)

        return Response({'error': 'Choose link, code or invitation.'}, status=400)


class OrganizerPrivateAccessLinkDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, event_id, link_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return None, None, Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, None, Response({'error': 'You do not have permission to manage private access for this event.'}, status=403)
        link = PrivateAccessLink.objects.filter(pk=link_id, event=event).prefetch_related('ticket_types').first()
        if not link:
            return None, None, Response({'error': 'Private link not found.'}, status=404)
        return event, link, None

    def post(self, request, event_id, link_id):
        event, link, error = self._get(request, event_id, link_id)
        if error:
            return error
        action = str(request.data.get('action') or '').lower()
        if action in ('deactivate', 'disable'):
            link.is_active = False
            _audit(request, 'private_access.link_disabled', event, f'Disabled private link for {event.title}', entity_id=link.id)
        elif action in ('activate', 'enable'):
            link.is_active = True
            _audit(request, 'private_access.link_enabled', event, f'Enabled private link for {event.title}', entity_id=link.id)
        elif action == 'delete':
            link.delete()
            _audit(request, 'private_access.link_deleted', event, f'Deleted private link for {event.title}', entity_id=link_id)
            return Response({'success': True})
        else:
            return Response({'error': 'Unknown action.'}, status=400)
        link.save(update_fields=['is_active'])
        return Response(_serialize_link(event, link))

    def delete(self, request, event_id, link_id):
        event, link, error = self._get(request, event_id, link_id)
        if error:
            return error
        link.delete()
        return Response({'success': True})


class OrganizerPrivateAccessCodeDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, event_id, code_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return None, None, Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, None, Response({'error': 'You do not have permission to manage private access for this event.'}, status=403)
        code_obj = PrivateAccessCode.objects.filter(pk=code_id, event=event).prefetch_related('ticket_types').first()
        if not code_obj:
            return None, None, Response({'error': 'Access code not found.'}, status=404)
        return event, code_obj, None

    def post(self, request, event_id, code_id):
        event, code_obj, error = self._get(request, event_id, code_id)
        if error:
            return error
        action = str(request.data.get('action') or '').lower()
        if action in ('deactivate', 'disable'):
            code_obj.is_active = False
            _audit(request, 'private_access.code_disabled', event, f'Disabled private access code for {event.title}', entity_id=code_obj.id)
        elif action in ('activate', 'enable'):
            code_obj.is_active = True
            _audit(request, 'private_access.code_enabled', event, f'Enabled private access code for {event.title}', entity_id=code_obj.id)
        elif action == 'delete':
            code_obj.delete()
            _audit(request, 'private_access.code_deleted', event, f'Deleted private access code for {event.title}', entity_id=code_id)
            return Response({'success': True})
        else:
            return Response({'error': 'Unknown action.'}, status=400)
        code_obj.save(update_fields=['is_active'])
        return Response(_serialize_code(code_obj))

    def delete(self, request, event_id, code_id):
        event, code_obj, error = self._get(request, event_id, code_id)
        if error:
            return error
        code_obj.delete()
        return Response({'success': True})


class OrganizerPrivateInvitationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, event_id, invitation_id):
        try:
            event = Event.objects.select_related('organizer').get(pk=event_id)
        except Event.DoesNotExist:
            return None, None, Response({'error': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, None, Response({'error': 'You do not have permission to manage private access for this event.'}, status=403)
        invitation = PrivateInvitation.objects.filter(pk=invitation_id, event=event).prefetch_related('ticket_types').first()
        if not invitation:
            return None, None, Response({'error': 'Invitation not found.'}, status=404)
        return event, invitation, None

    def post(self, request, event_id, invitation_id):
        event, invitation, error = self._get(request, event_id, invitation_id)
        if error:
            return error
        action = str(request.data.get('action') or '').lower()
        if action == 'revoke':
            invitation.status = 'REVOKED'
            invitation.revoked_at = timezone.now()
            invitation.save(update_fields=['status', 'revoked_at'])
            _audit(request, 'private_access.invitation_revoked', event, f'Revoked invitation for {invitation.email}', entity_id=invitation.id)
        elif action == 'resend':
            if invitation.status == 'REVOKED':
                return Response({'error': 'Revoked invitations cannot be resent.'}, status=400)
            _send_invitation_email(event, invitation)
            _audit(request, 'private_access.invitation_resent', event, f'Resent invitation to {invitation.email}', entity_id=invitation.id)
        else:
            return Response({'error': 'Unknown action.'}, status=400)
        return Response(_serialize_invitation(event, invitation))

    def delete(self, request, event_id, invitation_id):
        event, invitation, error = self._get(request, event_id, invitation_id)
        if error:
            return error
        invitation.delete()
        return Response({'success': True})


class PrivateInvitationCheckView(APIView):
    """GET /api/events/<slug>/private-invitation/?token=... - inspect a personal invite."""

    permission_classes = [AllowAny]

    def get(self, request, slug):
        token = str(request.query_params.get('token') or '').strip()
        if not token:
            return Response({'detail': 'Invitation token is required.'}, status=400)
        try:
            event = Event.objects.get(slug=slug)
        except Event.DoesNotExist:
            return Response({'detail': 'Event not found.'}, status=404)
        invitation = PrivateInvitation.objects.filter(event=event, token=token).prefetch_related('ticket_types').first()
        if not invitation:
            return Response({'detail': 'Invitation not found.'}, status=404)
        now = timezone.now()
        if invitation.status == 'PENDING' and invitation.expires_at and now > invitation.expires_at:
            invitation.status = 'EXPIRED'
            invitation.save(update_fields=['status'])
        if invitation.status == 'REVOKED':
            return Response({'detail': 'This invitation has been revoked.'}, status=403)
        if invitation.status == 'EXPIRED':
            return Response({'detail': 'This invitation has expired.'}, status=410)
        return Response({
            'valid': True,
            'name': invitation.name,
            'email': invitation.email,
            'event_title': event.title,
            'event_slug': event.slug,
            'allowance': invitation.allowance,
            'redemption_count': invitation.redemption_count,
            'remaining': max(0, int(invitation.allowance or 0) - int(invitation.redemption_count or 0)),
            'ticket_type_ids': [tt.id for tt in invitation.ticket_types.all()],
            'status': invitation.status,
            'expires_at': invitation.expires_at,
        })



class PrivateTicketAccessCheckView(APIView):
    """POST /api/events/<slug>/private-ticket-access/ - validate private credentials for UI unlock."""

    permission_classes = [AllowAny]

    def post(self, request, slug):
        try:
            event = Event.objects.get(slug=slug)
        except Event.DoesNotExist:
            return Response({'detail': 'Event not found.'}, status=404)
        if event.status not in ('PUBLISHED', 'LIVE', 'COMPLETED', 'DRAFT'):
            return Response({'detail': 'Event not found.'}, status=404)
        code = str(request.data.get('access_code') or request.data.get('code') or '').strip()
        invite_token = str(request.data.get('invitation_token') or '').strip()
        password = str(request.data.get('access_password') or request.data.get('password') or '')
        email = str(request.data.get('email') or '').strip().lower()
        if request.user and getattr(request.user, 'is_authenticated', False):
            email = (request.user.email or email).strip().lower()
        if not (code or invite_token or password):
            return Response({'detail': 'Enter an access code or open your invitation link.'}, status=400)
        credential, error = resolve_private_access(
            event, code=code, invitation_token=invite_token, password=password, buyer_email=email,
        )
        if not credential:
            return Response({'detail': error or 'This private access code is not valid.'}, status=400)
        allowed = credential.get('allowed')
        return Response({
            'valid': True,
            'access_type': credential.get('access_type'),
            'label': credential.get('label') or '',
            'allowed_ticket_type_ids': sorted(allowed) if allowed is not None else None,
            'event': {
                'id': event.id,
                'title': event.title,
                'slug': event.slug,
            },
        })
