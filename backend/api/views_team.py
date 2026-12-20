"""Team roles: Owner, Co-host and Scanner (Part 2 item 75)."""
from django.conf import settings
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.crypto import get_random_string
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Event, OrganizerProfile, TeamMember
from core.utils.audit import log_audit
from .permissions import IsOrganizerOrTeamMember, user_is_event_owner


def _normalise_role(raw):
    value = str(raw or '').strip().upper()
    if value in ('CO_HOST', 'COHOST', 'ORGANIZER_ADMIN', 'ADMIN', 'MANAGER'):
        return 'CO_HOST'
    return 'SCANNER'


def _role_label(role):
    return 'Co-host' if _normalise_role(role) == 'CO_HOST' else 'Scanner'


def _organizer_for(user):
    profile = OrganizerProfile.objects.filter(user=user).first()
    return profile


def _is_owner(user, organizer):
    return bool(organizer and organizer.user_id == user.id)


def _can_manage_team(user, organizer, event=None):
    if _is_owner(user, organizer):
        return True
    if not organizer or not user or not user.is_authenticated:
        return False
    qs = TeamMember.objects.filter(
        organizer=organizer,
        user=user,
        status='ACTIVE',
        role__in=['CO_HOST', 'ORGANIZER_ADMIN'],
    )
    if event is not None:
        qs = qs.filter(Q(event=event) | Q(event__isnull=True))
    return qs.exists()


def _send_invite_email(member, organizer, event=None):
    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    invite_link = f"{frontend_url}/invite?token={member.token}"
    display_name = member.email.split('@')[0]
    event_name = event.title if event else "All events"
    role_name = _role_label(member.role)
    organizer_name = organizer.company_name or 'CirclePass organiser'
    html_content = f"""
    <html><body style="font-family: Arial, sans-serif; background-color: #f9fafb; padding: 40px 0; margin: 0;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; padding: 40px; border-radius: 12px;">
        <p style="color: #111827; font-size: 16px;">Hello {display_name},</p>
        <p style="color: #4b5563; font-size: 16px; line-height: 1.5;">
          You have been invited by <strong>{organizer_name}</strong> to join <strong>{event_name}</strong> on CirclePass as a <strong>{role_name}</strong>.
        </p>
        <p style="color: #4b5563; font-size: 16px; line-height: 1.5;">
          {'As a co-host you can help manage the event dashboard. You cannot withdraw funds, change payout bank details, issue refunds, delete events or remove team members.' if role_name == 'Co-host' else 'As a scanner you have PassControl access only for the events you are assigned to, with no access to sales, money or contact data.'}
        </p>
        <p style="text-align: center; margin: 30px 0;">
          <a href="{invite_link}" style="background:#5046E5;color:#ffffff;padding:14px 28px;border-radius:10px;text-decoration:none;font-weight:bold;">Accept invitation</a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">Sign in with your own CirclePass account ({member.email}) to accept. If you were not expecting this invitation you can ignore this email.</p>
      </div>
    </body></html>"""
    from core.utils.notifications import _send_and_log_email
    _send_and_log_email(
        f"You're invited to join {event_name} on CirclePass",
        f"Hello {display_name},\n\n{organizer_name} invited you as a {role_name} for {event_name}.\nAccept: {invite_link}",
        [member.email],
        html_message=html_content,
    )


def _member_row(member, event=None):
    from core.models import CheckIn
    scan_count = 0
    if member.user:
        scans = CheckIn.objects.filter(scanned_by=member.user)
        if event is not None:
            scans = scans.filter(ticket__order__event=event)
        else:
            scans = scans.filter(ticket__order__event__organizer=member.organizer)
        scan_count = scans.count()
    if member.event_id:
        scope = f"Event: {member.event.title}"
    else:
        scope = "All events"
    return {
        'id': member.id,
        'email': member.email,
        'role': _normalise_role(member.role),
        'raw_role': member.role,
        'role_label': _role_label(member.role),
        'status': member.status,
        'scope': scope,
        'event_id': member.event_id,
        'event_title': member.event.title if member.event_id else None,
        'user_id': member.user_id,
        'created_at': member.created_at,
        'scan_count': scan_count,
        'is_owner': False,
    }


def _owner_row(organizer):
    owner = organizer.user
    name = (owner.get_full_name() or '').strip() or owner.username or owner.email
    return {
        'id': 0,
        'email': owner.email,
        'role': 'OWNER',
        'raw_role': 'OWNER',
        'role_label': 'Owner',
        'status': 'ACTIVE',
        'scope': 'All events',
        'event_id': None,
        'event_title': None,
        'user_id': owner.id,
        'created_at': organizer.created_at if hasattr(organizer, 'created_at') else None,
        'scan_count': 0,
        'is_owner': True,
    }


def _invite_member(request, organizer, event, scope='event'):
    email = str(request.data.get('email') or '').strip().lower()
    if not email or '@' not in email:
        return Response({'detail': 'A valid email address is required.'}, status=400)
    role = _normalise_role(request.data.get('role'))
    target_event = event if scope == 'event' else None
    owner_email = (organizer.user.email or '').strip().lower()
    if email == owner_email:
        return Response({'detail': 'That email belongs to the event owner.'}, status=400)

    member = TeamMember.objects.filter(
        organizer=organizer, event=target_event, email__iexact=email,
    ).first()
    existed = member is not None
    old = _member_row(member, event).copy() if existed else {}
    if member is None:
        member = TeamMember(
            organizer=organizer,
            event=target_event,
            email=email,
            token=get_random_string(64),
            role=role,
            status='PENDING',
        )
    else:
        if not member.token:
            member.token = get_random_string(64)
        member.role = role
        member.email = email
        if member.status != 'ACTIVE':
            member.status = 'PENDING'
    member.save()
    try:
        _send_invite_email(member, organizer, target_event)
    except Exception:
        pass
    log_audit(
        request.user,
        action='team.invite',
        entity_type='TeamMember',
        entity_id=member.id,
        summary=f"Invited {email} as {_role_label(role)} for {'all events' if target_event is None else target_event.title}",
        before=old if existed else {},
        after=_member_row(member, event),
        request=request,
    )
    return Response(_member_row(member, event), status=status.HTTP_201_CREATED)


class TeamMemberManagementView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def get(self, request, event_id):
        event = get_object_or_404(Event, id=event_id)
        organizer = event.organizer
        if not (_is_owner(request.user, organizer) or _can_manage_team(request.user, organizer, event)):
            return Response({'detail': 'No Event matches the given query.'}, status=404)
        # Show the owner plus everyone assigned to this event or to all events.
        members = TeamMember.objects.filter(organizer=organizer).filter(
            Q(event=event) | Q(event__isnull=True)
        ).select_related('event').order_by('id')
        data = [_owner_row(organizer)] + [_member_row(m, event) for m in members]
        return Response(data)

    def post(self, request, event_id):
        event = get_object_or_404(Event, id=event_id)
        organizer = event.organizer
        if not (_is_owner(request.user, organizer) or _can_manage_team(request.user, organizer, event)):
            return Response({'detail': 'No Event matches the given query.'}, status=404)
        scope = str(request.data.get('scope') or 'event')
        return _invite_member(request, organizer, event, scope=scope)


class TeamMemberDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def get(self, request, event_id, pk):
        event = get_object_or_404(Event, id=event_id)
        organizer = event.organizer
        if not (_is_owner(request.user, organizer) or _can_manage_team(request.user, organizer, event)):
            return Response({'detail': 'No Event matches the given query.'}, status=404)
        member = get_object_or_404(TeamMember, pk=pk, organizer=organizer)
        if not member.user:
            return Response({'recent_scans': [], 'total_scans': 0})
        from core.models import CheckIn
        scans = CheckIn.objects.filter(
            scanned_by=member.user, ticket__order__event=event,
        ).select_related('ticket__ticket_type').order_by('-scanned_at')
        total_scans = scans.count()
        data = [{
            'id': c.id,
            'attendee_name': c.ticket.attendee_name,
            'ticket_type': c.ticket.ticket_type.name,
            'status': c.status,
            'scanned_at': c.scanned_at,
        } for c in scans[:50]]
        return Response({'member_email': member.email, 'total_scans': total_scans, 'recent_scans': data})

    def post(self, request, event_id, pk):
        """Resend the invitation email for a pending invite."""
        event = get_object_or_404(Event, id=event_id)
        organizer = event.organizer
        if not (_is_owner(request.user, organizer) or _can_manage_team(request.user, organizer, event)):
            return Response({'detail': 'No Event matches the given query.'}, status=404)
        member = get_object_or_404(TeamMember, pk=pk, organizer=organizer)
        if member.status == 'ACTIVE':
            return Response({'detail': 'This person has already accepted their invitation.'}, status=400)
        if not member.token:
            member.token = get_random_string(64)
            member.save(update_fields=['token'])
        try:
            _send_invite_email(member, organizer, member.event)
        except Exception:
            return Response({'detail': 'Could not resend the invitation email right now.'}, status=502)
        log_audit(request.user, action='team.resend', entity_type='TeamMember', entity_id=member.id,
                  summary=f'Resent invitation to {member.email}', request=request)
        return Response({'detail': 'Invitation resent.'}, status=200)

    def delete(self, request, event_id, pk):
        event = get_object_or_404(Event, id=event_id)
        organizer = event.organizer
        if not _is_owner(request.user, organizer):
            return Response({'detail': 'Only the account owner can remove team members.'}, status=403)
        member = get_object_or_404(TeamMember, pk=pk, organizer=organizer)
        before = _member_row(member, event).copy()
        member.delete()
        log_audit(request.user, action='team.remove', entity_type='TeamMember', entity_id=pk,
                  summary=f"Removed {before.get('email')} ({before.get('role_label')})",
                  before=before, after={}, request=request)
        return Response({'detail': 'Team member removed.'}, status=status.HTTP_204_NO_CONTENT)


class OrganizerTeamView(APIView):
    """Organiser-wide team page: invitations across all events."""

    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def get(self, request):
        organizer = _organizer_for(request.user)
        if organizer is None:
            member_profile = TeamMember.objects.filter(user=request.user, status='ACTIVE').select_related('organizer').first()
            organizer = member_profile.organizer if member_profile else None
        if organizer is None:
            return Response([])
        if not _can_manage_team(request.user, organizer):
            return Response({'detail': "You don't have access to this team."}, status=403)
        members = TeamMember.objects.filter(organizer=organizer).select_related('event').order_by('id')
        data = [_owner_row(organizer)] + [_member_row(m) for m in members]
        return Response(data)

    def post(self, request):
        organizer = _organizer_for(request.user)
        if organizer is None:
            return Response({'detail': 'Organiser profile not found.'}, status=404)
        if not _can_manage_team(request.user, organizer):
            return Response({'detail': 'Only the owner or a co-host can invite team members.'}, status=403)
        scope = str(request.data.get('scope') or 'all')
        event = None
        event_id = request.data.get('event_id')
        if event_id:
            event = get_object_or_404(Event, id=event_id, organizer=organizer)
        return _invite_member(request, organizer, event, scope=scope)


class OrganizerTeamDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def _organizer_and_member(self, request, pk):
        organizer = _organizer_for(request.user)
        if organizer is None:
            member_profile = TeamMember.objects.filter(user=request.user, status='ACTIVE').select_related('organizer').first()
            organizer = member_profile.organizer if member_profile else None
        if organizer is None:
            return None, None
        member = get_object_or_404(TeamMember, pk=pk, organizer=organizer)
        return organizer, member

    def get(self, request, pk):
        organizer, member = self._organizer_and_member(request, pk)
        if not organizer:
            return Response({'detail': 'Team member not found.'}, status=404)
        if not _can_manage_team(request.user, organizer):
            return Response({'detail': "You don't have access to this team."}, status=403)
        event = member.event
        if not member.user:
            return Response({'recent_scans': [], 'total_scans': 0, 'member_email': member.email})
        from core.models import CheckIn
        scans = CheckIn.objects.filter(scanned_by=member.user, ticket__order__event__organizer=organizer)
        if event is not None:
            scans = scans.filter(ticket__order__event=event)
        scans = scans.select_related('ticket__ticket_type').order_by('-scanned_at')
        return Response({
            'member_email': member.email,
            'total_scans': scans.count(),
            'recent_scans': [{
                'id': c.id,
                'attendee_name': c.ticket.attendee_name,
                'ticket_type': c.ticket.ticket_type.name,
                'status': c.status,
                'scanned_at': c.scanned_at,
            } for c in scans[:50]],
        })

    def post(self, request, pk):
        organizer, member = self._organizer_and_member(request, pk)
        if not organizer:
            return Response({'detail': 'Team member not found.'}, status=404)
        if not _can_manage_team(request.user, organizer):
            return Response({'detail': "You don't have access to this team."}, status=403)
        if member.status == 'ACTIVE':
            return Response({'detail': 'This person has already accepted their invitation.'}, status=400)
        if not member.token:
            member.token = get_random_string(64)
            member.save(update_fields=['token'])
        try:
            _send_invite_email(member, organizer, member.event)
        except Exception:
            return Response({'detail': 'Could not resend the invitation email right now.'}, status=502)
        log_audit(request.user, action='team.resend', entity_type='TeamMember', entity_id=member.id,
                  summary=f'Resent invitation to {member.email}', request=request)
        return Response({'detail': 'Invitation resent.'})

    def delete(self, request, pk):
        organizer, member = self._organizer_and_member(request, pk)
        if not organizer:
            return Response({'detail': 'Team member not found.'}, status=404)
        if not _is_owner(request.user, organizer):
            return Response({'detail': 'Only the account owner can remove team members.'}, status=403)
        before = _member_row(member).copy()
        member.delete()
        log_audit(request.user, action='team.remove', entity_type='TeamMember', entity_id=pk,
                  summary=f"Removed {before.get('email')} ({before.get('role_label')})",
                  before=before, after={}, request=request)
        return Response({'detail': 'Team member removed.'}, status=status.HTTP_204_NO_CONTENT)


class AcceptTeamInviteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        token = str(request.data.get('token') or '').strip()
        if not token:
            return Response({'detail': 'Token is required.'}, status=400)
        member = TeamMember.objects.filter(token=token).first()
        if member is None:
            return Response({'detail': 'This invitation link is no longer valid. Ask the organiser to send a fresh invitation.'}, status=404)
        user_email = (request.user.email or '').strip().lower()
        invited_email = (member.email or '').strip().lower()
        if member.status == 'ACTIVE' and member.user_id == request.user.id:
            return Response({'detail': 'You already have access to this team.', 'organizer': member.organizer.company_name, 'event_id': member.event_id, 'already_accepted': True})
        if member.status == 'ACTIVE' and member.user_id:
            return Response({'detail': 'This invitation has already been accepted by another account.'}, status=400)
        if user_email != invited_email:
            return Response({'detail': f'This invitation was sent to {member.email}, but you are signed in as {request.user.email}. Sign out and sign in with {member.email} to accept it.'}, status=400)
        member.user = request.user
        member.status = 'ACTIVE'
        member.email = invited_email
        member.save(update_fields=['user', 'status', 'email'])
        log_audit(request.user, action='team.accept', entity_type='TeamMember', entity_id=member.id,
                  summary=f"Accepted invitation as {_role_label(member.role)} for {member.event.title if member.event else 'all events'}",
                  request=request)
        return Response({'detail': 'Invitation accepted successfully.', 'organizer': member.organizer.company_name, 'event_id': member.event_id, 'role': _normalise_role(member.role)})


class UserTeamRolesView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        roles = TeamMember.objects.filter(user=request.user, status='ACTIVE').select_related('event', 'organizer')
        return Response([{
            'id': role.id,
            'organizer_name': role.organizer.company_name,
            'event_id': role.event.id if role.event else None,
            'event_title': role.event.title if role.event else 'All Events',
            'role': _normalise_role(role.role),
            'role_label': _role_label(role.role),
            'scope': 'event' if role.event else 'all',
        } for role in roles])
