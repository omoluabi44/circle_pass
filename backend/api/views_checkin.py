from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status, permissions
from django.db import transaction
from django.db.models import Q
import re

from core.models import Ticket, CheckIn, TeamMember
from core.utils.qr import verify_qr_token
from .permissions import IsOrganizerOrTeamMember, is_admin_user

class CheckInScanView(APIView):
    """
    PassControl Check-in endpoint for organizers.

    Verifies the QR token securely and atomically transitions the ticket to USED.
    Admins may scan any ticket on the platform and can leave out event_id: the
    event is then taken from the ticket itself, so a gate scanner never has to
    know which event a pass belongs to.
    """
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def post(self, request, *args, **kwargs):
        qr_token = request.data.get('qr_token')
        ticket_id = request.data.get('ticket_id')
        event_id = request.data.get('event_id')
        admin = is_admin_user(request.user)
        
        if not qr_token and not ticket_id:
            return Response({"detail": "QR token or ticket ID is required."}, status=status.HTTP_400_BAD_REQUEST)
            
        if not event_id and not admin:
            return Response({"detail": "Event ID is required to verify ticket context."}, status=status.HTTP_400_BAD_REQUEST)

        # 1. Cryptographically verify the token (signature check) if using QR
        if qr_token and not verify_qr_token(qr_token):
            return Response(
                {"detail": "Invalid or tampered QR token.", "status": "Invalid"},
                status=status.HTTP_400_BAD_REQUEST,
            )
            
        with transaction.atomic():
            # 2. Lookup the ticket and lock the row to prevent concurrent double-scanning
            try:
                if qr_token:
                    ticket = Ticket.objects.select_for_update().get(qr_token=qr_token)
                else:
                    ticket = Ticket.objects.select_for_update().get(pk=ticket_id)
            except Ticket.DoesNotExist:
                return Response(
                    {"detail": "Ticket not found.", "status": "Not Found"},
                    status=status.HTTP_404_NOT_FOUND,
                )
                
            # Verify the ticket belongs to the specified event. Admins scanning
            # without an event skip this: the ticket's own event is authoritative.
            event_obj = ticket.order.event
            if event_id and str(event_obj.id) != str(event_id):
                return Response({
                    "detail": "Wrong Event: This ticket is for a different event.",
                    "status": "Wrong Event",
                    "event_id": event_obj.id,
                    "event_title": event_obj.title,
                    "attendee_name": ticket.attendee_name,
                    "ticket_tier": ticket.ticket_type.name,
                }, status=status.HTTP_400_BAD_REQUEST)
                
            # Verify the user has permission to scan tickets for this event
            has_permission = False
            if admin or event_obj.organizer.user_id == request.user.id:
                has_permission = True
            else:
                # Check if user is an active team member for this organizer, either globally or specifically for this event
                has_permission = TeamMember.objects.filter(
                    user=request.user,
                    organizer=event_obj.organizer,
                    status='ACTIVE'
                ).filter(Q(event=event_obj) | Q(event__isnull=True)).exists()

            if not has_permission:
                return Response({"detail": "You do not have permission to scan tickets for this event."}, status=status.HTTP_403_FORBIDDEN)

            

            
            # 4. Check status and process transition
            scan_status = 'Invalid'
            http_status = status.HTTP_400_BAD_REQUEST
            response_detail = ""
            
            if ticket.status == 'USED':
                scan_status = 'Already Used'
                last_valid = CheckIn.objects.filter(
                    ticket=ticket, status='Valid'
                ).select_related('scanned_by').order_by('-scanned_at').first()
                if last_valid:
                    response_detail = (
                        f"Already checked in at {_lagos_time(last_valid.scanned_at)} "
                        f"by {_usher_name(last_valid.scanned_by)}"
                    )
                else:
                    response_detail = "This ticket has already been used."
            elif ticket.status == 'EXPIRED':
                scan_status = 'Expired'
                response_detail = "This ticket has expired."
            elif ticket.status == 'INVALIDATED':
                scan_status = 'Invalid'
                response_detail = "This ticket is invalidated."

            elif ticket.order and ticket.order.status in ('CANCELLED', 'FAILED'):
                scan_status = 'Refunded'
                response_detail = "This ticket was refunded or cancelled and is no longer valid."
            elif ticket.status == 'PENDING':
                scan_status = 'Invalid'
                response_detail = "This ticket is pending payment."
            elif ticket.status in ['ACTIVE', 'ISSUED']:
                # Success path
                ticket.status = 'USED'
                ticket.save(update_fields=['status'])
                scan_status = 'Valid'
                http_status = status.HTTP_200_OK
                response_detail = "Ticket successfully checked in."
                
            # Create Audit Record (method: scan, manual search or self check-in)
            method = str(request.data.get('method') or '').strip().upper()
            if method not in ('SCAN', 'MANUAL', 'SELF'):
                method = 'MANUAL' if ticket_id else 'SCAN'
            checkin = CheckIn.objects.create(
                ticket=ticket,
                status=scan_status,
                scanned_by=request.user,
                method=method,
            )

            if scan_status == 'Valid':
                try:
                    from core.utils.notifications import send_checkin_confirmation
                    send_checkin_confirmation(ticket, checkin)
                except Exception:
                    pass
                try:
                    from core.utils.score import award_checkin_points
                    award_checkin_points(ticket)
                except Exception:
                    pass

            payload = {
                "status": scan_status,
                "detail": response_detail,
                "ticket_tier": ticket.ticket_type.name,
                "attendee_name": ticket.attendee_name,
                "event_id": event_obj.id,
                "event_title": event_obj.title,
                "checked_in_at": checkin.scanned_at if scan_status == 'Valid' else (
                    CheckIn.objects.filter(ticket=ticket, status='Valid').order_by('-scanned_at')
                    .values_list('scanned_at', flat=True).first()
                ),
                "scanned_by_name": _usher_name(request.user) if scan_status == 'Valid' else '',
            }
            return Response(payload, status=http_status)


from django.db.models import Q, Count
from .serializers import TicketSerializer

class CheckInManualSearchView(APIView):
    """
    Manual search for tickets by name, email, or token string.

    Admins can search the whole platform by leaving event_id out; organizers
    and team members stay scoped to the event they pass in.
    """
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def get(self, request, *args, **kwargs):
        event_id = request.query_params.get('event_id')
        query = request.query_params.get('q', '').strip()
        admin = is_admin_user(request.user)

        if not event_id and not admin:
            return Response({"detail": "event_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        from django.shortcuts import get_object_or_404
        from core.models import Event
        
        # Check permissions for this event (admins may search everything)
        if event_id:
            event_obj = get_object_or_404(Event, id=event_id)
            if not admin and event_obj.organizer.user_id != request.user.id:
                has_permission = TeamMember.objects.filter(
                    user=request.user,
                    organizer=event_obj.organizer,
                    status='ACTIVE'
                ).filter(Q(event=event_obj) | Q(event__isnull=True)).exists()
                if not has_permission:
                    return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

            # Basic search
            tickets = Ticket.objects.filter(order__event_id=event_id)
        else:
            tickets = Ticket.objects.all()

        if query:
            q_filter = (
                Q(attendee_name__icontains=query) |
                Q(attendee_email__icontains=query) |
                Q(qr_token__icontains=query) |
                Q(order__guest_name__icontains=query) |
                Q(order__guest_email__icontains=query) |
                Q(order__guest_phone__icontains=query) |
                Q(order__attendee__phone_number__icontains=query) |
                Q(order__event__title__icontains=query)
            )
            digits = re.sub(r'\D', '', query)
            if digits:
                try:
                    q_filter |= Q(id=int(digits)) | Q(order_id=int(digits))
                except ValueError:
                    pass
            tickets = tickets.filter(q_filter)

        # Limit to 20 for performance
        tickets = tickets.select_related('order__event', 'ticket_type')[:20]

        # Use existing ticket serializer or just return raw data
        data = [{
            "id": t.id,
            "attendee_name": t.attendee_name,
            "attendee_email": t.attendee_email,
            "status": t.status,
            "ticket_type": t.ticket_type.name,
            "event_id": t.order.event_id,
            "event_title": t.order.event.title,
            "qr_token_snippet": t.qr_token[:8] + "...",
            "phone": t.order.guest_phone or (getattr(t.order.attendee, 'phone_number', '') if t.order.attendee else ''),
        } for t in tickets]

        return Response(data, status=status.HTTP_200_OK)


class CheckInStatsView(APIView):
    """
    Live scan feed and statistics.
    """
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def get(self, request, *args, **kwargs):
        event_id = request.query_params.get('event_id')
        
        if not event_id:
            return Response({"detail": "event_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        from django.shortcuts import get_object_or_404
        from core.models import Event
        
        # Check permissions for this event
        event_obj = get_object_or_404(Event, id=event_id)
        if event_obj.organizer.user != request.user and request.user.role != "ADMIN":
            has_permission = TeamMember.objects.filter(
                user=request.user,
                organizer=event_obj.organizer,
                status='ACTIVE'
            ).filter(Q(event=event_obj) | Q(event__isnull=True)).exists()
            if not has_permission:
                return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        # Base tickets queryset
        tickets_qs = Ticket.objects.filter(order__event_id=event_id)

        # Stats requested by user:
        # Total Passes (Total issued)
        total_tickets = tickets_qs.filter(status__in=['ISSUED', 'ACTIVE', 'USED']).count()
        # Active/Unused Passes
        active_passes = tickets_qs.filter(status__in=['ISSUED', 'ACTIVE']).count()
        # Checked-in Passes
        checked_in = tickets_qs.filter(status='USED').count()
        # Remaining Passes (Same as active_passes conceptually, but we can return it as requested)
        remaining = total_tickets - checked_in
        # Check-in Rate
        check_in_rate = (checked_in / total_tickets * 100) if total_tickets > 0 else 0

        # Recent scans (CheckIn objects)
        recent_checkins = CheckIn.objects.filter(
            ticket__order__event_id=event_id
        ).select_related('ticket__ticket_type', 'scanned_by').order_by('-scanned_at')[:20]

        recent_data = [{
            "id": c.id,
            "attendee_name": c.ticket.attendee_name,
            "ticket_type": c.ticket.ticket_type.name,
            "status": c.status,
            "scanned_at": c.scanned_at,
            "scanned_by_name": (c.scanned_by.get_full_name().strip() or c.scanned_by.username or c.scanned_by.email) if c.scanned_by else "System"
        } for c in recent_checkins]

        return Response({
            "total_tickets": total_tickets,
            "active_passes": active_passes,
            "checked_in": checked_in,
            "remaining": remaining,
            "percentage": check_in_rate,
            "recent_scans": recent_data
        }, status=status.HTTP_200_OK)


def _lagos_time(dt):
    from django.utils import timezone as _tz
    from zoneinfo import ZoneInfo
    if not dt:
        return ''
    return _tz.localtime(dt).astimezone(ZoneInfo('Africa/Lagos')).strftime('%I:%M %p').lstrip('0')


def _usher_name(user):
    if not user:
        return 'an usher'
    return (user.get_full_name() or '').strip() or user.username or user.email or 'an usher'


class CheckInTicketListView(APIView):
    """GET /api/check-in/tickets/?event_id= - downloadable list for offline scanning.

    PassControl downloads this before the event so the phone can recognise a
    pass and queue the check-in when the network at the venue is poor. Only
    the event owner, active team members and admins can download it.
    """

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from django.utils import timezone
        from core.models import Event
        from .permissions import user_can_manage_event

        event_id = request.query_params.get('event_id')
        if not event_id:
            return Response({'detail': 'event_id is required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            event = Event.objects.get(pk=int(event_id))
        except (Event.DoesNotExist, ValueError, TypeError):
            return Response({'detail': 'Event not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not (is_admin_user(request.user) or user_can_manage_event(request.user, event)):
            return Response({'detail': "You don't have access to this event."}, status=status.HTTP_403_FORBIDDEN)

        qs = (
            Ticket.objects.filter(order__event=event)
            .exclude(status='PENDING')
            .select_related('ticket_type', 'order')
            .order_by('id')
        )
        rows = []
        for t in qs:
            last_valid = None
            if t.status == 'USED':
                last_valid = (
                    CheckIn.objects.filter(ticket=t, status='Valid')
                    .select_related('scanned_by')
                    .order_by('-scanned_at')
                    .first()
                )
            rows.append({
                'qr_token': t.qr_token,
                'attendee_name': t.attendee_name or (t.order.guest_name if t.order else '') or 'Guest',
                'attendee_email': t.attendee_email or (t.order.guest_email if t.order else '') or '',
                'ticket_type': t.ticket_type.name if t.ticket_type else '',
                'status': t.status,
                'checked_in_at': last_valid.scanned_at.isoformat() if last_valid else None,
                'checked_in_by': _usher_name(last_valid.scanned_by) if last_valid else '',
            })
        return Response({
            'event_id': event.id,
            'event_title': event.title,
            'generated_at': timezone.now().isoformat(),
            'count': len(rows),
            'tickets': rows,
        })


# ============================================================
# Attendance by QR (self check-in) - Part 3 item 32
# ============================================================
import hashlib
import hmac
import time
from django.conf import settings as _dj_settings
from django.utils import timezone
from core.models import Event


def _self_checkin_sig(event_id, bucket):
    key = str(getattr(_dj_settings, 'SECRET_KEY', 'circlepass')).encode('utf-8')
    msg = f'self-checkin:{event_id}:{bucket}'.encode('utf-8')
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:32]


def _self_checkin_token(event_id, bucket=None):
    if bucket is None:
        bucket = int(time.time() // 30)
    return f'{bucket}.{_self_checkin_sig(event_id, bucket)}'


def _self_checkin_valid(event_id, token, now_ts=None):
    if not token or '.' not in str(token):
        return False
    if now_ts is None:
        now_ts = time.time()
    bucket_now = int(now_ts // 30)
    parts = str(token).split('.', 1)
    try:
        bucket = int(parts[0])
    except ValueError:
        return False
    if bucket not in (bucket_now, bucket_now - 1):
        return False
    expected = _self_checkin_sig(event_id, bucket)
    return hmac.compare_digest(expected, parts[1])


def _can_manage_event_checkin(user, event):
    if is_admin_user(user) or event.organizer.user_id == user.id:
        return True
    return TeamMember.objects.filter(
        user=user, organizer=event.organizer, status='ACTIVE'
    ).filter(Q(event=event) | Q(event__isnull=True)).exists()


class SelfCheckInTokenView(APIView):
    """GET /api/check-in/self-token/?event_id=... - rotating QR for self check-in."""
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def get(self, request):
        event_id = request.query_params.get('event_id')
        try:
            event = Event.objects.select_related('organizer').get(pk=event_id)
        except (Event.DoesNotExist, ValueError, TypeError):
            return Response({'detail': 'Event not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not _can_manage_event_checkin(request.user, event):
            return Response({'detail': 'You do not have permission for this event.'}, status=status.HTTP_403_FORBIDDEN)
        frontend = getattr(_dj_settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
        bucket = int(time.time() // 30)
        token = _self_checkin_token(event.id, bucket)
        return Response({
            'enabled': bool(event.self_checkin_enabled),
            'token': token,
            'url': f"{frontend}/check-in/{event.id}?t={token}",
            'expires_in': max(1, 30 - int(time.time() % 30)),
            'event_id': event.id,
        })


class SelfCheckInToggleView(APIView):
    """POST /api/check-in/self-toggle/ {event_id, enabled} - switch Attendance by QR on/off."""
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrTeamMember]

    def post(self, request):
        event_id = request.data.get('event_id')
        try:
            event = Event.objects.select_related('organizer').get(pk=event_id)
        except (Event.DoesNotExist, ValueError, TypeError):
            return Response({'detail': 'Event not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not _can_manage_event_checkin(request.user, event):
            return Response({'detail': 'You do not have permission for this event.'}, status=status.HTTP_403_FORBIDDEN)
        event.self_checkin_enabled = bool(request.data.get('enabled'))
        event.save(update_fields=['self_checkin_enabled'])
        return Response({'enabled': event.self_checkin_enabled})


class SelfCheckInPublicView(APIView):
    """POST /api/check-in/self/ {event_id, token, email} - attendee checks themselves in."""
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        event_id = request.data.get('event_id')
        token = request.data.get('token')
        email = (request.data.get('email') or '').strip().lower()
        if not email or '@' not in email:
            return Response({'detail': 'Enter the email address used to buy your ticket.'}, status=status.HTTP_400_BAD_REQUEST)
        if not _self_checkin_valid(event_id, token):
            return Response({'detail': 'This QR code has expired. Scan the latest one on screen.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            event = Event.objects.get(pk=event_id)
        except (Event.DoesNotExist, ValueError, TypeError):
            return Response({'detail': 'Event not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not event.self_checkin_enabled:
            return Response({'detail': 'Self check-in is not switched on for this event.'}, status=status.HTTP_400_BAD_REQUEST)
        if event.status not in ('PUBLISHED', 'LIVE', 'COMPLETED'):
            return Response({'detail': 'This event is not open for check-in.'}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        from datetime import timedelta
        if event.start_time and now < event.start_time - timedelta(hours=1):
            return Response({'detail': 'Check-in has not opened yet for this event.'}, status=status.HTTP_400_BAD_REQUEST)
        if event.end_time and now > event.end_time + timedelta(hours=3):
            return Response({'detail': 'Check-in has closed for this event.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            tickets = list(
                Ticket.objects.select_for_update()
                .filter(ticket_type__event=event, attendee_email__iexact=email)
                .exclude(status__in=['CANCELLED', 'INVALIDATED', 'PENDING'])
                .select_related('ticket_type', 'order')
                .order_by('id')
            )
            if not tickets:
                return Response({'detail': 'No ticket found for that email at this event. Try the email you bought with or ask an usher for help.'}, status=status.HTTP_404_NOT_FOUND)

            unused = next((t for t in tickets if t.status in ('ISSUED', 'ACTIVE')), None)
            if unused is None:
                used = next((t for t in tickets if t.status == 'USED'), None)
                if used is not None:
                    last = CheckIn.objects.filter(ticket=used, status='Valid').order_by('-scanned_at').first()
                    return Response({
                        'status': 'Already Used',
                        'already_checked_in': True,
                        'detail': f"You're already checked in" + (f" at {_lagos_time(last.scanned_at)}" if last else ''),
                        'attendee_name': used.attendee_name,
                        'ticket_tier': used.ticket_type.name if used.ticket_type else '',
                        'event_title': event.title,
                        'checked_in_at': _lagos_time(last.scanned_at) if last else '',
                    }, status=status.HTTP_200_OK)
                return Response({'detail': 'This ticket cannot be checked in right now.'}, status=status.HTTP_400_BAD_REQUEST)

            ticket = unused
            ticket.status = 'USED'
            ticket.save(update_fields=['status'])
            checkin = CheckIn.objects.create(ticket=ticket, status='Valid', method='SELF', scanned_by=None)
            try:
                from core.utils.score import award_checkin_points
                award_checkin_points(ticket)
            except Exception:
                pass
            return Response({
                'status': 'Valid',
                'already_checked_in': False,
                'detail': "You're checked in",
                'attendee_name': ticket.attendee_name,
                'ticket_tier': ticket.ticket_type.name if ticket.ticket_type else '',
                'event_title': event.title,
                'checked_in_at': _lagos_time(checkin.scanned_at),
            }, status=status.HTTP_200_OK)
