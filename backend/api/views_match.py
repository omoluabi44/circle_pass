"""Circle Match & Circle Score APIs (Step 9)."""
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import IsAdmin, is_admin_user, user_can_manage_event
from core.models import (
    CircleMatchBlock, CircleMatchConnection, CircleMatchGlobalConfig,
    CircleMatchMeeting, CircleMatchMessage, CircleMatchMetCode,
    CircleMatchProfile, CircleMatchReport, CircleMatchSetting, CircleMatchSkip,
    CircleScoreAccount, CircleScoreConfig, CircleScoreEntry, CircleScoreEventRating,
    CircleScoreReferral, CircleScoreReward, Event, Order, PlatformSetting, Ticket, User,
)
from core.utils.audit import log_audit
from core.utils.notifications import _send_and_log_email
from core.utils.score import (
    add_positive_points, award_match_points, award_rating_points,
    backfill_user_checkin_points, circle_match_enabled, circle_score_enabled,
    level_for_points, post_entry_points, remove_entry_points, score_badge_for, score_config,
)


def _int(v, d=0):
    try:
        return int(v)
    except (TypeError, ValueError):
        return d


def _bool(v, d=False):
    if isinstance(v, bool):
        return v
    if isinstance(v, str):
        return v.strip().lower() in ('1', 'true', 'yes', 'on')
    if v is None:
        return d
    return bool(v)


def _parse_dt(v):
    from core.utils.conference import parse_dt
    return parse_dt(v)


def _event(slug):
    return Event.objects.select_related('organizer__user', 'venue', 'category').filter(slug=slug).first()


def _public_event(event):
    return bool(event and not event.is_hidden and event.status in ('PUBLISHED', 'LIVE', 'COMPLETED'))


def _match_context(event):
    cfg = CircleMatchGlobalConfig.get_solo()
    setting = CircleMatchSetting.objects.filter(event=event).first()
    enabled = bool(circle_match_enabled() and setting and setting.is_enabled)
    return cfg, setting, enabled


def _has_ticket(event, user):
    if not user or not user.is_authenticated:
        return False
    q = (
        Q(order__attendee__user=user) |
        Q(attendee_email__iexact=user.email) |
        Q(order__guest_email__iexact=user.email)
    )
    return Ticket.objects.filter(q, order__event=event, order__status='COMPLETED').exclude(status='INVALIDATED').exists()


def _profile_for(event, user):
    return CircleMatchProfile.objects.filter(event=event, user=user).first()


def _active_profile(event, user):
    p = _profile_for(event, user)
    if not p or not p.is_active or p.is_hidden or p.is_removed:
        return None
    return p


def _display_name(user, event, connected=False, first_only=False):
    full = (user.get_full_name() or '').strip() or user.email.split('@')[0]
    parts = full.split()
    conference = bool(event.category_id and 'conference' in (event.category.slug or '').lower())
    if connected or conference or not parts:
        return full
    return f'{parts[0]} {parts[-1][0].upper()}.' if len(parts) > 1 else parts[0]


def _blocked(a_id, b_id):
    return CircleMatchBlock.objects.filter(
        Q(blocker_id=a_id, blocked_id=b_id) | Q(blocker_id=b_id, blocked_id=a_id)
    ).exists()


def _connection_for(event, a_id, b_id):
    return CircleMatchConnection.objects.filter(
        event=event,
        requester_id__in=[a_id, b_id],
        recipient_id__in=[a_id, b_id],
    ).exclude(requester_id=recipient_id).first()


def _connection_state(conn, me_id):
    if not conn:
        return 'none'
    if conn.status == 'ACCEPTED':
        return 'connected'
    if conn.status == 'PENDING':
        return 'pending_sent' if conn.requester_id == me_id else 'pending_received'
    if conn.status == 'DECLINED':
        return 'declined'
    return 'none'


def _send_match_email(subject, message, users):
    emails = []
    for user in users:
        if user and user.email and user.email not in emails:
            emails.append(user.email)
    if not emails:
        return
    try:
        _send_and_log_email(subject, message, emails)
    except Exception:
        pass


def _profile_dict(profile, include_private=False):
    user = profile.user
    badge = score_badge_for(user, respect_hide=True)
    return {
        'id': profile.id,
        'user_id': user.id,
        'name': _display_name(user, profile.event),
        'full_name': (user.get_full_name() or user.email.split('@')[0]),
        'line': profile.line,
        'looking_for': profile.looking_for or [],
        'joined_at': profile.joined_at,
        'is_hidden': profile.is_hidden,
        'is_active': profile.is_active,
        'is_removed': profile.is_removed,
        'level': (badge or {}).get('level') or '',
        'score_hidden': bool(badge and badge.get('hidden')),
    }


def _chat_close_at(event, cfg):
    base = event.end_time or event.start_time
    if not base:
        return None
    return base + timedelta(days=int(cfg.chat_close_days or 7))


def _chat_open(event, cfg):
    close = _chat_close_at(event, cfg)
    return bool(not close or timezone.now() <= close)


def _connection_dict(conn, me):
    other = conn.recipient if conn.requester_id == me.id else conn.requester
    cfg = CircleMatchGlobalConfig.get_solo()
    event = conn.event
    last = conn.messages.last()
    my_wa = conn.requester_whatsapp_shared if conn.requester_id == me.id else conn.recipient_whatsapp_shared
    other_wa = conn.recipient_whatsapp_shared if conn.requester_id == me.id else conn.requester_whatsapp_shared
    other_phone = conn.recipient_whatsapp_phone if conn.requester_id == me.id else conn.requester_whatsapp_phone
    if not conn.recipient_id:
        other_phone = conn.requester_whatsapp_phone
    badge = score_badge_for(other, respect_hide=True)
    return {
        'id': conn.id,
        'user_id': other.id,
        'name': _display_name(other, event, connected=conn.status == 'ACCEPTED'),
        'full_name': (other.get_full_name() or other.email.split('@')[0]),
        'level': (badge or {}).get('level') or '',
        'score_hidden': bool(badge and badge.get('hidden')),
        'status': conn.status,
        'state': _connection_state(conn, me.id),
        'source': conn.source,
        'met_at': conn.met_at,
        'did_not_meet': conn.did_not_meet,
        'accepted_at': conn.accepted_at,
        'chat_close_at': _chat_close_at(event, cfg),
        'chat_open': _chat_open(event, cfg),
        'requester_id': conn.requester_id,
        'recipient_id': conn.recipient_id,
        'my_whatsapp_shared': my_wa,
        'other_whatsapp_shared': other_wa,
        'can_open_whatsapp': bool(my_wa and other_wa and other_phone),
        'whatsapp_link': f'https://wa.me/{other_phone}' if (my_wa and other_wa and other_phone) else '',
        'last_message': ({'body': last.body[:120], 'sender_id': last.sender_id, 'created_at': last.created_at} if last else None),
    }


def _meeting_dict(m, me):
    other = _display_name(
        m.connection.recipient if m.connection.requester_id == me.id else m.connection.requester,
        m.event, connected=True,
    )
    return {
        'id': m.id,
        'connection_id': m.connection_id,
        'event_id': m.event_id,
        'event_slug': m.event.slug,
        'place': m.place,
        'start_time': m.start_time,
        'status': m.status,
        'note': m.note,
        'proposed_by_id': m.proposed_by_id,
        'proposed_by_me': m.proposed_by_id == me.id,
        'other_name': other,
        'is_mine_to_answer': m.proposed_by_id != me.id and m.status in ('PROPOSED', 'ALTERNATIVE'),
        'can_find': m.status == 'ACCEPTED',
        'created_at': m.created_at,
    }


def _admin_match_payload():
    reports = list(
        CircleMatchReport.objects.select_related('reporter', 'reported', 'event').order_by('-created_at')[:100]
    )
    report_rows = []
    for r in reports:
        prior = CircleMatchReport.objects.filter(reported=r.reported).exclude(pk=r.pk).count()
        snap = []
        for m in (r.chat_snapshot or [])[-15:]:
            sender_label = 'Them' if m.get('sender_id') == r.reported_id else 'Reporter'
            snap.append({'sender': sender_label, 'body': m.get('body', ''), 'created_at': m.get('created_at')})
        report_rows.append({
            'id': r.id, 'reason': r.reason, 'detail': r.detail, 'status': r.status,
            'created_at': r.created_at,
            'reporter': _display_name(r.reporter, r.event) if r.event else (r.reporter.email.split('@')[0]),
            'reporter_name': (r.reporter.get_full_name() or r.reporter.email),
            'reported_id': r.reported_id,
            'reported': _display_name(r.reported, r.event) if r.event else (r.reported.email.split('@')[0]),
            'reported_name': (r.reported.get_full_name() or r.reported.email),
            'reported_email': r.reported.email,
            'event_title': r.event.title if r.event else '',
            'event_id': r.event_id,
            'reported_before': prior,
            'messages': snap,
        })
    settings_qs = CircleMatchSetting.objects.select_related('event').order_by('-is_enabled', '-updated_at')
    event_rows = []
    for st in settings_qs[:100]:
        joined = CircleMatchProfile.objects.filter(event=st.event, is_active=True, is_removed=False).count()
        connected = CircleMatchConnection.objects.filter(event=st.event, status='ACCEPTED').count()
        event_rows.append({'event_id': st.event_id, 'title': st.event.title, 'slug': st.event.slug,
                           'joined': joined, 'connected': connected, 'is_enabled': st.is_enabled})
    cfg = CircleMatchGlobalConfig.get_solo()
    return {
        'stats': {
            'people_joined': CircleMatchProfile.objects.filter(is_active=True, is_removed=False).count(),
            'connections': CircleMatchConnection.objects.filter(status='ACCEPTED').count(),
            'meetings_set': CircleMatchMeeting.objects.filter(status__in=['PROPOSED', 'ACCEPTED', 'COMPLETED']).count(),
            'reports_open': CircleMatchReport.objects.filter(status='NEW').count(),
        },
        'reports': report_rows,
        'events': event_rows,
        'config': {
            'lowest_age': cfg.lowest_age,
            'chat_close_days': cfg.chat_close_days,
            'daily_request_limit': cfg.daily_request_limit,
        },
        'enabled': circle_match_enabled(),
    }


def _admin_score_payload():
    cfg = score_config()
    held = list(
        CircleScoreEntry.objects.filter(status='HELD').select_related('user').order_by('-created_at')[:100]
    )
    accounts = list(CircleScoreAccount.objects.select_related('user'))
    level_counts = {'New': 0, 'Regular': 0, 'Insider': 0, 'Icon': 0}
    for acc in accounts:
        level_counts[level_for_points(acc.points, cfg)['level']] += 1
    return {
        'enabled': circle_score_enabled(),
        'config': {
            'paid_event_points': cfg.paid_event_points,
            'free_event_points': cfg.free_event_points,
            'friend_came_points': cfg.friend_came_points,
            'match_met_points': cfg.match_met_points,
            'rating_points': cfg.rating_points,
            'gallery_points': cfg.gallery_points,
            'vote_points': cfg.vote_points,
            'regular_min': cfg.regular_min,
            'insider_min': cfg.insider_min,
            'icon_min': cfg.icon_min,
        },
        'held': [
            {'id': e.id, 'user_id': e.user_id, 'name': e.user.get_full_name() or e.user.email,
             'email': e.user.email, 'action': e.action, 'points': e.points,
             'reason': e.suspicious_reason, 'description': e.description, 'created_at': e.created_at}
            for e in held
        ],
        'level_counts': level_counts,
        'people': len(accounts),
    }


# ---------------------------------------------------------------------------
# Circle Match - attendee APIs
# ---------------------------------------------------------------------------
class MatchConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'enabled': circle_match_enabled(), 'score_enabled': circle_score_enabled()})


class MatchEventStatusView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        event = _event(slug)
        if not event or not _public_event(event):
            return Response({'detail': 'Event not found.'}, status=404)
        cfg, setting, enabled = _match_context(event)
        user = request.user if request.user.is_authenticated else None
        profile = _profile_for(event, user) if user else None
        removed_anywhere = bool(user and CircleMatchProfile.objects.filter(user=user, is_removed=True).exists())
        my_badge = score_badge_for(user, respect_hide=False) if user else None
        return Response({
            'enabled': enabled,
            'global_enabled': circle_match_enabled(),
            'has_ticket': _has_ticket(event, user) if user else False,
            'joined': bool(profile and profile.is_active and not profile.is_hidden and not profile.is_removed and not removed_anywhere),
            'is_removed': removed_anywhere,
            'my_level': (my_badge or {}).get('level') or '',
            'my_score_hidden': bool(my_badge and my_badge.get('hidden')),
            'profile': _profile_dict(profile, True) if profile else None,
            'participant_count': CircleMatchProfile.objects.filter(
                event=event, is_active=True, is_hidden=False, is_removed=False
            ).count(),
            'lowest_age': cfg.lowest_age,
            'chat_close_days': cfg.chat_close_days,
            'daily_request_limit': cfg.daily_request_limit,
            'event': {'id': event.id, 'title': event.title, 'slug': event.slug,
                      'start_time': event.start_time, 'end_time': event.end_time,
                      'venue_name': event.venue.name if event.venue else event.location_name},
            'signed_in': bool(user),
        })


class MatchJoinView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, slug):
        event = _event(slug)
        if not event or not _public_event(event):
            return Response({'detail': 'Event not found.'}, status=404)
        cfg, setting, enabled = _match_context(event)
        if not enabled:
            return Response({'detail': 'Circle Match is not on for this event.'}, status=400)
        if not _has_ticket(event, request.user):
            return Response({'detail': 'Only people with a ticket can join Circle Match.'}, status=403)
        if CircleMatchProfile.objects.filter(user=request.user, is_removed=True).exists():
            return Response({'detail': 'You were removed from Circle Match. Contact CirclePass support.'}, status=403)
        existing = _profile_for(event, request.user)
        line = ' '.join(str(request.data.get('line') or '').split()).strip()
        if not line or len(line) > 60:
            return Response({'detail': 'Write one line about you, 60 letters at most.'}, status=400)
        if not _bool(request.data.get('age_confirmed'), False):
            return Response({'detail': 'Confirm that you are ' + str(cfg.lowest_age) + ' or older.'}, status=400)
        raw_lf = request.data.get('looking_for') or []
        if isinstance(raw_lf, str):
            raw_lf = [x.strip() for x in raw_lf.split(',') if x.strip()]
        looking_for = [str(x).strip()[:50] for x in raw_lf if str(x).strip()][:10]
        profile, _ = CircleMatchProfile.objects.update_or_create(
            event=event, user=request.user,
            defaults={'line': line, 'looking_for': looking_for, 'age_confirmed': True,
                      'is_active': True, 'is_hidden': False},
        )
        return Response({
            'joined': True,
            'message': 'You joined Circle Match. Only people with a ticket can see you.',
            'profile': _profile_dict(profile, True),
        }, status=201)


class MatchProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, slug):
        event = _event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        profile = _profile_for(event, request.user)
        if not profile:
            return Response({'detail': 'Join Circle Match first.'}, status=404)
        if 'line' in request.data:
            line = ' '.join(str(request.data.get('line') or '').split()).strip()
            if not line or len(line) > 60:
                return Response({'detail': 'Write one line about you, 60 letters at most.'}, status=400)
            profile.line = line
        if 'looking_for' in request.data:
            raw = request.data.get('looking_for') or []
            if isinstance(raw, str):
                raw = [x.strip() for x in raw.split(',') if x.strip()]
            profile.looking_for = [str(x).strip()[:50] for x in raw if str(x).strip()][:10]
        if 'is_hidden' in request.data:
            profile.is_hidden = _bool(request.data.get('is_hidden'), False)
        if _bool(request.data.get('leave'), False):
            profile.is_active = False
        profile.save()
        return Response({'message': 'Saved.', 'profile': _profile_dict(profile, True)})


class MatchPeopleView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, slug):
        event = _event(slug)
        if not event or not _public_event(event):
            return Response({'detail': 'Event not found.'}, status=404)
        cfg, setting, enabled = _match_context(event)
        if not enabled:
            return Response({'detail': 'Circle Match is not on for this event.'}, status=400)
        me = _active_profile(event, request.user)
        if not me:
            return Response({'detail': 'Join Circle Match to see people.'}, status=403)
        q = (request.query_params.get('q') or '').strip().lower()
        stopwords = {'a', 'an', 'the', 'in', 'at', 'near', 'who', 'is', 'are', 'to', 'for', 'me', 'my', 'i', 'want', 'find', 'someone', 'people', 'of', 'and', 'or', 'with', 'on'}
        q_tokens = [t for t in q.replace(',', ' ').split() if t and t not in stopwords]
        skipped_ids = set(
            CircleMatchSkip.objects.filter(event=event, user=request.user).values_list('skipped_id', flat=True)
        )
        queryset = CircleMatchProfile.objects.select_related('user', 'event', 'event__category').filter(
            event=event, is_active=True, is_hidden=False, is_removed=False
        ).exclude(user=request.user).exclude(user_id__in=skipped_ids)
        people = []
        for p in queryset[:300]:
            if _blocked(request.user.id, p.user_id):
                continue
            full = (p.user.get_full_name() or p.user.email.split('@')[0])
            line = (p.line or '').lower()
            haystack = ' '.join([line, full.lower(), ' '.join(p.looking_for or []).lower()])
            if q_tokens and not all(tok in haystack for tok in q_tokens):
                continue
            conn = _connection_for(event, request.user.id, p.user_id)
            state = _connection_state(conn, request.user.id)
            shared = [x for x in (p.looking_for or []) if x in (me.looking_for or [])]
            reasons = []
            if shared:
                reasons.append(f'You both picked “{shared[0]}”')
            if p.line and me.line and len(set((p.line + ' ' + me.line).lower().split())) < 99:
                reasons.append(f'{p.line}')
            people.append({
                **_profile_dict(p),
                'name': _display_name(p.user, event, connected=state == 'connected'),
                'state': state,
                'connection_id': conn.id if conn else None,
                'reasons': reasons[:2],
                'is_picked': False,
            })
        people.sort(key=lambda x: (-len(x['reasons']), 0 if x['state'] == 'none' else 1, x['id']))
        for i, item in enumerate(people[:3]):
            item['is_picked'] = item['state'] == 'none'
        return Response({
            'people': people,
            'count': len(people),
            'participant_count': CircleMatchProfile.objects.filter(event=event, is_active=True, is_hidden=False, is_removed=False).count(),
        })


class MatchSkipView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, slug):
        event = _event(slug)
        if not event or not _public_event(event):
            return Response({'detail': 'Event not found.'}, status=404)
        cfg, setting, enabled = _match_context(event)
        if not enabled:
            return Response({'detail': 'Circle Match is not on for this event.'}, status=400)
        if not _active_profile(event, request.user):
            return Response({'detail': 'Join Circle Match first.'}, status=403)
        target = User.objects.filter(pk=_int(request.data.get('user_id'), 0)).first()
        if not target or target.id == request.user.id or not _active_profile(event, target):
            return Response({'detail': 'Choose somebody in Circle Match.'}, status=404)
        CircleMatchSkip.objects.get_or_create(event=event, user=request.user, skipped=target)
        return Response({'message': 'Noted. You will not see this person again for this event.'})


class MatchRequestsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, slug):
        event = _event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        if not _active_profile(event, request.user):
            return Response({'detail': 'Join Circle Match first.'}, status=403)
        incoming = CircleMatchConnection.objects.select_related(
            'requester', 'recipient', 'event', 'event__category'
        ).filter(event=event, recipient=request.user, status='PENDING')
        outgoing = CircleMatchConnection.objects.select_related(
            'requester', 'recipient', 'event', 'event__category'
        ).filter(event=event, requester=request.user, status='PENDING')
        connected = CircleMatchConnection.objects.select_related(
            'requester', 'recipient', 'event', 'event__category'
        ).filter(event=event, status='ACCEPTED').filter(Q(requester=request.user) | Q(recipient=request.user))
        return Response({
            'incoming': [ _connection_dict(c, request.user) for c in incoming if not _blocked(request.user.id, c.requester_id)],
            'outgoing': [_connection_dict(c, request.user) for c in outgoing if not _blocked(request.user.id, c.recipient_id)],
            'connected': [_connection_dict(c, request.user) for c in connected if not _blocked(request.user.id, (c.recipient_id if c.requester_id == request.user.id else c.requester_id))],
        })


class MatchConnectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, slug):
        event = _event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        cfg, setting, enabled = _match_context(event)
        if not enabled:
            return Response({'detail': 'Circle Match is not on for this event.'}, status=400)
        me = _active_profile(event, request.user)
        if not me:
            return Response({'detail': 'Join Circle Match first.'}, status=403)
        target_id = _int(request.data.get('user_id'), 0)
        target = _active_profile(event, User.objects.filter(pk=target_id).first()) if target_id else None
        if not target or target.user_id == request.user.id:
            return Response({'detail': 'Choose somebody in Circle Match.'}, status=404)
        if _blocked(request.user.id, target.user_id):
            return Response({'detail': 'You cannot connect with this person.'}, status=403)
        existing = _connection_for(event, request.user.id, target.user_id)
        if existing:
            if existing.status == 'ACCEPTED':
                return Response({'state': 'connected', 'connection': _connection_dict(existing, request.user), 'message': 'You are already connected.'})
            if existing.status == 'PENDING':
                if existing.requester_id == request.user.id:
                    return Response({'state': 'pending_sent', 'connection': _connection_dict(existing, request.user), 'message': 'Request already waiting.'})
                existing.status = 'ACCEPTED'
                existing.accepted_at = timezone.now()
                existing.save(update_fields=['status', 'accepted_at', 'updated_at'])
                _send_match_email(
                    f'You & {_display_name(request.user, event, connected=True)} both said yes',
                    f'You and {_display_name(request.user, event, connected=True)} both said yes for {event.title}. Say hello before the event.',
                    [target.user],
                )
                return Response({'state': 'connected', 'connection': _connection_dict(existing, request.user), 'message': 'You are connected.'})
            existing.status = 'PENDING'
            existing.requester = request.user
            existing.recipient = target.user
            existing.save(update_fields=['status', 'requester', 'recipient', 'updated_at'])
            conn = existing
        else:
            today = timezone.localtime(timezone.now()).replace(hour=0, minute=0, second=0, microsecond=0)
            sent_today = CircleMatchConnection.objects.filter(
                event=event, requester=request.user, created_at__gte=today
            ).count()
            if sent_today >= int(cfg.daily_request_limit or 20):
                return Response({'detail': f'You can send {cfg.daily_request_limit} requests a day. Try again tomorrow.'}, status=400)
            conn = CircleMatchConnection.objects.create(
                event=event, requester=request.user, recipient=target.user, status='PENDING'
            )
        mail_key = f'match_request_email:{conn.id}'
        if not cache.get(mail_key):
            cache.set(mail_key, True, 3600)
            _send_match_email(
                f'{_display_name(request.user, event)} wants to connect at {event.title}',
                f'Someone in Circle Match wants to connect with you for {event.title}. Open Circle Match to accept or decline.',
                [target.user],
            )
        return Response({'state': 'pending_sent', 'connection': _connection_dict(conn, request.user), 'message': 'Request sent.'}, status=201)


class MatchConnectionActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        conn = CircleMatchConnection.objects.select_related(
            'event', 'requester', 'recipient', 'event__category'
        ).filter(pk=pk).first()
        if not conn or request.user.id not in (conn.requester_id, conn.recipient_id):
            return Response({'detail': 'Request not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        other_id = conn.recipient_id if conn.requester_id == request.user.id else conn.requester_id
        if _blocked(request.user.id, other_id):
            return Response({'detail': 'This connection is closed.'}, status=403)
        if action == 'accept':
            if conn.recipient_id != request.user.id or conn.status != 'PENDING':
                return Response({'detail': 'This request cannot be accepted.'}, status=400)
            conn.status = 'ACCEPTED'
            conn.accepted_at = timezone.now()
            conn.save(update_fields=['status', 'accepted_at', 'updated_at'])
            _send_match_email(
                f'You & {_display_name(request.user, conn.event, connected=True)} both said yes',
                f'You and {_display_name(request.user, conn.event, connected=True)} both said yes for {conn.event.title}. Say hello before the event.',
                [conn.requester],
            )
            return Response({'state': 'connected', 'connection': _connection_dict(conn, request.user), 'message': 'You are connected.'})
        if action == 'decline':
            if conn.recipient_id != request.user.id:
                return Response({'detail': 'Only the person who received the request can decline it.'}, status=400)
            conn.status = 'DECLINED'
            conn.save(update_fields=['status', 'updated_at'])
            return Response({'state': 'declined', 'message': 'Not now. They are not told.'})
        if action == 'withdraw':
            if conn.requester_id != request.user.id or conn.status != 'PENDING':
                return Response({'detail': 'This request cannot be taken back.'}, status=400)
            conn.status = 'WITHDRAWN'
            conn.save(update_fields=['status', 'updated_at'])
            return Response({'state': 'withdrawn', 'message': 'Request taken back.'})
        return Response({'detail': 'Choose accept, decline or withdraw.'}, status=400)


class MatchConnectedView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, slug):
        event = _event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        if not _active_profile(event, request.user):
            return Response({'detail': 'Join Circle Match first.'}, status=403)
        conns = CircleMatchConnection.objects.select_related(
            'event', 'event__category', 'requester', 'recipient'
        ).filter(event=event, status='ACCEPTED').filter(Q(requester=request.user) | Q(recipient=request.user))
        connected = []
        for c in conns:
            other_id = c.recipient_id if c.requester_id == request.user.id else c.requester_id
            if _blocked(request.user.id, other_id):
                continue
            connected.append(_connection_dict(c, request.user))
        return Response({'connected': connected})


class MatchMyPeopleView(APIView):
    """GET /api/match/people/ - everyone this attendee connected with or met."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        conns = CircleMatchConnection.objects.select_related(
            'event', 'event__category', 'requester', 'recipient'
        ).filter(status='ACCEPTED', met_at__isnull=False).filter(
            Q(requester=request.user) | Q(recipient=request.user)
        ).order_by('-met_at', '-accepted_at', '-updated_at')
        rows = []
        for conn in conns:
            other = conn.recipient if conn.requester_id == request.user.id else conn.requester
            other_id = other.id
            if _blocked(request.user.id, other_id):
                continue
            badge = score_badge_for(other, respect_hide=True)
            rows.append({
                'connection_id': conn.id,
                'user_id': other.id,
                'name': _display_name(other, conn.event, connected=True),
                'full_name': (other.get_full_name() or other.email.split('@')[0]),
                'level': (badge or {}).get('level') or '',
                'score_hidden': bool(badge and badge.get('hidden')),
                'event_id': conn.event_id,
                'event_title': conn.event.title,
                'event_slug': conn.event.slug,
                'met_at': conn.met_at,
                'accepted_at': conn.accepted_at,
                'source': conn.source,
            })
        return Response({
            'people': rows,
            'count': len(rows),
            'met_count': sum(1 for r in rows if r['met_at']),
        })


class MatchMessagesView(APIView):
    permission_classes = [IsAuthenticated]

    def _conn(self, request, pk):
        conn = CircleMatchConnection.objects.select_related(
            'event', 'event__category', 'requester', 'recipient'
        ).filter(pk=pk).first()
        if not conn or request.user.id not in (conn.requester_id, conn.recipient_id):
            return None, Response({'detail': 'Chat not found.'}, status=404)
        other_id = conn.recipient_id if conn.requester_id == request.user.id else conn.requester_id
        if conn.status != 'ACCEPTED' or _blocked(request.user.id, other_id):
            return None, Response({'detail': 'Chat is not open.'}, status=403)
        return conn, None

    def get(self, request, pk):
        conn, err = self._conn(request, pk)
        if err:
            return err
        cfg = CircleMatchGlobalConfig.get_solo()
        return Response({
            'connection': _connection_dict(conn, request.user),
            'chat_open': _chat_open(conn.event, cfg),
            'chat_close_at': _chat_close_at(conn.event, cfg),
            'messages': [
                {'id': m.id, 'sender_id': m.sender_id, 'mine': m.sender_id == request.user.id,
                 'body': m.body, 'created_at': m.created_at}
                for m in conn.messages.select_related('sender').all()[:500]
            ],
        })

    def post(self, request, pk):
        conn, err = self._conn(request, pk)
        if err:
            return err
        cfg = CircleMatchGlobalConfig.get_solo()
        if not _chat_open(conn.event, cfg):
            return Response({'detail': 'This chat has closed.'}, status=400)
        body = str(request.data.get('body') or '').strip()
        if not body or len(body) > 1000:
            return Response({'detail': 'Write a message (text only, 1000 letters at most).'}, status=400)
        msg = CircleMatchMessage.objects.create(connection=conn, sender=request.user, body=body)
        conn.save(update_fields=['updated_at'])
        return Response({'id': msg.id, 'sender_id': msg.sender_id, 'mine': True, 'body': msg.body, 'created_at': msg.created_at}, status=201)


class MatchWhatsAppShareView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        conn = CircleMatchConnection.objects.select_related('event', 'requester', 'recipient').filter(pk=pk).first()
        if not conn or request.user.id not in (conn.requester_id, conn.recipient_id) or conn.status != 'ACCEPTED':
            return Response({'detail': 'Chat not found.'}, status=404)
        phone = ''.join(ch for ch in str(request.data.get('phone') or '') if ch.isdigit() or ch == '+')[:40]
        if len(phone) < 7:
            return Response({'detail': 'Enter a valid WhatsApp number.'}, status=400)
        if conn.requester_id == request.user.id:
            conn.requester_whatsapp_shared = True
            conn.requester_whatsapp_phone = phone
        else:
            conn.recipient_whatsapp_shared = True
            conn.recipient_whatsapp_phone = phone
        conn.save()
        CircleMatchMessage.objects.create(connection=conn, sender=request.user, body=f'My WhatsApp number: {phone}')
        return Response({'message': 'Your WhatsApp number was sent in the chat.', 'connection': _connection_dict(conn, request.user)})


class MatchReportBlockView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        conn = CircleMatchConnection.objects.select_related('event', 'requester', 'recipient').filter(pk=pk).first()
        if not conn or request.user.id not in (conn.requester_id, conn.recipient_id):
            return Response({'detail': 'Connection not found.'}, status=404)
        other = conn.recipient if conn.requester_id == request.user.id else conn.requester
        action = str(request.data.get('action') or 'report').lower()
        with transaction.atomic():
            CircleMatchBlock.objects.get_or_create(blocker=request.user, blocked=other)
            CircleMatchBlock.objects.get_or_create(blocker=other, blocked=request.user)
            if action == 'report':
                reason = str(request.data.get('reason') or '').strip()[:120]
                if not reason:
                    return Response({'detail': 'Choose a reason.'}, status=400)
                detail = str(request.data.get('detail') or '').strip()[:2000]
                snapshot = [
                    {'sender_id': m.sender_id, 'body': m.body, 'created_at': m.created_at.isoformat()}
                    for m in conn.messages.all()[max(0, conn.messages.count() - 50):]
                ]
                CircleMatchReport.objects.create(
                    reporter=request.user, reported=other, event=conn.event,
                    reason=reason, detail=detail, chat_snapshot=snapshot, status='NEW',
                )
                log_audit(request.user, action='match.report', entity_type='CircleMatchReport',
                          summary=f'Reported and blocked {other.email}', request=request)
                return Response({'message': 'Report sent and this person is blocked. They are not told who reported.'})
            if action == 'block':
                log_audit(request.user, action='match.block', entity_type='CircleMatchBlock',
                          summary=f'Blocked {other.email}', request=request)
                return Response({'message': 'Blocked. You will not see each other at any event.'})
            return Response({'detail': 'Choose report or block.'}, status=400)


class MatchMeetingListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, slug):
        event = _event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        meetings = CircleMatchMeeting.objects.select_related(
            'connection', 'connection__requester', 'connection__recipient', 'event'
        ).filter(event=event).filter(
            Q(connection__requester=request.user) | Q(connection__recipient=request.user)
        )
        return Response({'meetings': [_meeting_dict(m, request.user) for m in meetings if not _blocked(request.user.id, m.other_user_id(request.user.id))]})

    def post(self, request, slug):
        event = _event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        conn_id = _int(request.data.get('connection_id'), 0)
        conn = CircleMatchConnection.objects.select_related('requester', 'recipient').filter(
            pk=conn_id, event=event, status='ACCEPTED'
        ).filter(Q(requester=request.user) | Q(recipient=request.user)).first()
        if not conn:
            return Response({'detail': 'You must be connected before meeting.'}, status=403)
        place = ' '.join(str(request.data.get('place') or '').split()).strip()[:200]
        start = _parse_dt(request.data.get('start_time'))
        if not place:
            return Response({'detail': 'Choose a place to meet.'}, status=400)
        if not start:
            return Response({'detail': 'Choose a time to meet.'}, status=400)
        meeting = CircleMatchMeeting.objects.create(
            connection=conn, event=event, proposed_by=request.user, place=place, start_time=start,
            note=str(request.data.get('note') or '').strip()[:255], status='PROPOSED',
        )
        other = conn.recipient if conn.requester_id == request.user.id else conn.requester
        _send_match_email(
            f'{_display_name(request.user, event, connected=True)} wants to meet at {event.title}',
            f'{_display_name(request.user, event, connected=True)} proposed to meet at {place}. Open Circle Match to accept, decline or suggest another time.',
            [other],
        )
        return Response({'meeting': _meeting_dict(meeting, request.user), 'message': 'Meeting request sent.'}, status=201)


class MatchMeetingActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        meeting = CircleMatchMeeting.objects.select_related(
            'connection', 'connection__requester', 'connection__recipient', 'event'
        ).filter(pk=pk).first()
        if not meeting or request.user.id not in (meeting.connection.requester_id, meeting.connection.recipient_id):
            return Response({'detail': 'Meeting not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if meeting.proposed_by_id == request.user.id and action in ('accept', 'decline', 'alternative'):
            return Response({'detail': 'Wait for the other person to answer.'}, status=400)
        other = meeting.connection.recipient if meeting.connection.requester_id == request.user.id else meeting.connection.requester
        if action == 'accept':
            meeting.status = 'ACCEPTED'
            meeting.responded_at = timezone.now()
            meeting.save(update_fields=['status', 'responded_at'])
            _send_match_email(
                f'Meeting agreed for {meeting.event.title}',
                f'You and {_display_name(request.user, meeting.event, connected=True)} agreed to meet at {meeting.place}. Open Circle Match for the details.',
                [other],
            )
            return Response({'meeting': _meeting_dict(meeting, request.user), 'message': 'Meeting agreed.'})
        if action == 'decline':
            meeting.status = 'DECLINED'
            meeting.responded_at = timezone.now()
            meeting.save(update_fields=['status', 'responded_at'])
            _send_match_email(
                f'Meeting declined for {meeting.event.title}',
                f'{_display_name(request.user, meeting.event, connected=True)} cannot make that meeting. Open Circle Match to suggest another time.',
                [other],
            )
            return Response({'meeting': _meeting_dict(meeting, request.user), 'message': 'Meeting declined.'})
        if action == 'alternative':
            alt_time = _parse_dt(request.data.get('start_time'))
            alt_place = ' '.join(str(request.data.get('place') or '').split()).strip()[:200] or meeting.place
            if not alt_time:
                return Response({'detail': 'Choose another time.'}, status=400)
            meeting.status = 'ALTERNATIVE'
            meeting.proposed_by = request.user
            meeting.start_time = alt_time
            meeting.place = alt_place
            meeting.responded_at = timezone.now()
            meeting.save(update_fields=['status', 'proposed_by', 'start_time', 'place', 'responded_at'])
            _send_match_email(
                f'{_display_name(request.user, meeting.event, connected=True)} suggested another time',
                f'They suggested {alt_place}. Open Circle Match to accept or suggest another time.',
                [other],
            )
            return Response({'meeting': _meeting_dict(meeting, request.user), 'message': 'Another time sent.'})
        return Response({'detail': 'Choose accept, decline or alternative.'}, status=400)


class MatchMetView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        conn = CircleMatchConnection.objects.select_related(
            'event', 'requester', 'recipient'
        ).filter(pk=pk).first()
        if not conn or request.user.id not in (conn.requester_id, conn.recipient_id) or conn.status != 'ACCEPTED':
            return Response({'detail': 'Connection not found.'}, status=404)
        other_id = conn.recipient_id if conn.requester_id == request.user.id else conn.requester_id
        if _blocked(request.user.id, other_id):
            return Response({'detail': 'This connection is closed.'}, status=403)
        met_value = request.data.get('met', True)
        if met_value is False or str(met_value).strip().lower() in ('false', 'no', '0'):
            conn.did_not_meet = True
            conn.save(update_fields=['did_not_meet', 'updated_at'])
            return Response({'met': False, 'did_not_meet': True, 'message': 'Thanks. We will not ask again.', 'connection': _connection_dict(conn, request.user)})
        if not conn.met_at:
            conn.met_at = timezone.now()
        conn.did_not_meet = False
        conn.save(update_fields=['met_at', 'did_not_meet', 'updated_at'])
        try:
            award_match_points(conn)
        except Exception:
            pass
        CircleMatchMeeting.objects.filter(connection=conn, status='ACCEPTED').update(status='COMPLETED')
        return Response({'met': True, 'did_not_meet': False, 'message': 'Saved. They are now in your people.', 'connection': _connection_dict(conn, request.user)})


class MatchMetCodeView(APIView):
    permission_classes = [IsAuthenticated]

    def _profile(self, request, slug):
        event = _event(slug)
        if not event:
            return None, Response({'detail': 'Event not found.'}, status=404)
        profile = _active_profile(event, request.user)
        if not profile:
            return None, Response({'detail': 'Join Circle Match first.'}, status=403)
        return profile, None

    def get(self, request, slug):
        profile, err = self._profile(request, slug)
        if err:
            return err
        code, _ = CircleMatchMetCode.objects.get_or_create(
            profile=profile, defaults={'token': secrets.token_urlsafe(16)[:24]}
        )
        return Response({'code': code.token, 'used_at': code.used_at})

    def post(self, request, slug):
        profile, err = self._profile(request, slug)
        if err:
            return err
        token = str(request.data.get('code') or '').strip()
        other_code = CircleMatchMetCode.objects.select_related('profile__user', 'profile__event').filter(token=token).first()
        if not other_code or not other_code.profile.is_active or other_code.profile.is_removed:
            return Response({'detail': 'That code is not valid.'}, status=404)
        other = other_code.profile
        if other.user_id == request.user.id:
            return Response({'detail': 'That is your own code.'}, status=400)
        if _blocked(request.user.id, other.user_id):
            return Response({'detail': 'You cannot connect with this person.'}, status=403)
        event = profile.event
        if other.event_id != event.id:
            return Response({'detail': 'That code is for another event.'}, status=400)
        conn = _connection_for(event, request.user.id, other.user_id)
        if conn and conn.status == 'ACCEPTED':
            return Response({'detail': 'You are already connected with this person. You do not need to scan again.'}, status=400)
        if conn:
            conn.status = 'ACCEPTED'
            conn.accepted_at = conn.accepted_at or timezone.now()
            if not conn.met_at:
                conn.met_at = timezone.now()
            conn.did_not_meet = False
            conn.source = conn.source or 'SCAN'
            conn.save()
        else:
            conn = CircleMatchConnection.objects.create(
                event=event, requester=request.user, recipient=other.user,
                status='ACCEPTED', accepted_at=timezone.now(), met_at=timezone.now(), source='SCAN',
            )
        other_code.used_at = timezone.now()
        other_code.used_by = request.user
        other_code.save(update_fields=['used_at', 'used_by'])
        try:
            award_match_points(conn)
        except Exception:
            pass
        return Response({'message': 'You are connected and saved in People.', 'connection': _connection_dict(conn, request.user)})


# ---------------------------------------------------------------------------
# Find each other (temporary location in cache only, never saved in DB)
# ---------------------------------------------------------------------------
def _find_context(request, meeting_id):
    meeting = CircleMatchMeeting.objects.select_related(
        'connection', 'connection__requester', 'connection__recipient', 'event', 'event__category'
    ).filter(pk=meeting_id).first()
    if not meeting or request.user.id not in (meeting.connection.requester_id, meeting.connection.recipient_id):
        return None, Response({'detail': 'Meeting not found.'}, status=404)
    if meeting.status != 'ACCEPTED':
        return None, Response({'detail': 'Both people must agree to the meeting first.'}, status=400)
    cfg, setting, enabled = _match_context(meeting.event)
    if not enabled:
        return None, Response({'detail': 'Circle Match is not on for this event.'}, status=400)
    other_id = meeting.other_user_id(request.user.id)
    if _blocked(request.user.id, other_id):
        return None, Response({'detail': 'This connection is closed.'}, status=403)
    local_now = timezone.localtime(timezone.now())
    start = timezone.localtime(meeting.event.start_time) if meeting.event.start_time else None
    end = timezone.localtime(meeting.event.end_time) if meeting.event.end_time else start
    if not start or not (start.date() <= local_now.date() <= (end.date() if end else start.date())):
        return None, Response({'detail': 'Finding each other works only on the event day.'}, status=400)
    return meeting, None


def _find_key(kind, meeting_id, user_id):
    return f'match_find:{kind}:{meeting_id}:{user_id}'


class MatchFindStartView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, meeting_id):
        meeting, err = _find_context(request, meeting_id)
        if err:
            return err
        other_id = meeting.other_user_id(request.user.id)
        cache.set(_find_key('active', meeting.id, request.user.id), timezone.now().isoformat(), 1800)
        return Response({
            'active': True,
            'both_started': bool(cache.get(_find_key('active', meeting.id, other_id))),
            'other_name': _display_name(meeting.connection.recipient if meeting.connection.requester_id == request.user.id else meeting.connection.requester, meeting.event, connected=True),
            'place': meeting.place,
        })


class MatchFindStopView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, meeting_id):
        meeting, err = _find_context(request, meeting_id)
        if err:
            return err
        other_id = meeting.other_user_id(request.user.id)
        for uid in (request.user.id, other_id):
            cache.delete_many([_find_key('active', meeting.id, uid), _find_key('loc', meeting.id, uid)])
        return Response({'stopped': True})


class MatchFindStateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, meeting_id):
        meeting, err = _find_context(request, meeting_id)
        if err:
            return err
        other_id = meeting.other_user_id(request.user.id)
        other = meeting.connection.recipient if meeting.connection.requester_id == request.user.id else meeting.connection.requester
        mine_active = bool(cache.get(_find_key('active', meeting.id, request.user.id)))
        other_active = bool(cache.get(_find_key('active', meeting.id, other_id)))
        other_loc = cache.get(_find_key('loc', meeting.id, other_id)) if other_active else None
        ring = bool(cache.get(_find_key('ring', meeting.id, request.user.id)))
        if ring:
            cache.delete(_find_key('ring', meeting.id, request.user.id))
        return Response({
            'mine_active': mine_active,
            'other_active': other_active,
            'both_started': bool(mine_active and other_active),
            'other_name': _display_name(other, meeting.event, connected=True),
            'place': meeting.place,
            'other_location': other_loc if other_active else None,
            'ring': ring,
            'server_now': timezone.now(),
        })


class MatchFindPingView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, meeting_id):
        meeting, err = _find_context(request, meeting_id)
        if err:
            return err
        if not cache.get(_find_key('active', meeting.id, request.user.id)):
            return Response({'detail': 'Start finding first.'}, status=400)
        try:
            lat = float(request.data.get('lat'))
            lng = float(request.data.get('lng'))
            acc = max(1.0, float(request.data.get('acc') or 25))
        except (TypeError, ValueError):
            return Response({'detail': 'Location is not valid.'}, status=400)
        if abs(lat) > 90 or abs(lng) > 180:
            return Response({'detail': 'Location is not valid.'}, status=400)
        loc = {'lat': lat, 'lng': lng, 'acc': acc, 'at': timezone.now().isoformat()}
        cache.set(_find_key('loc', meeting.id, request.user.id), loc, 45)
        other_id = meeting.other_user_id(request.user.id)
        return Response({'ok': True, 'other_location': cache.get(_find_key('loc', meeting.id, other_id)) if cache.get(_find_key('active', meeting.id, other_id)) else None})


class MatchFindRingView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, meeting_id):
        meeting, err = _find_context(request, meeting_id)
        if err:
            return err
        other_id = meeting.other_user_id(request.user.id)
        cache.set(_find_key('ring', meeting.id, other_id), True, 15)
        return Response({'ringing': True, 'message': 'Their phone will ring.'})


class MatchFindMetView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, meeting_id):
        meeting, err = _find_context(request, meeting_id)
        if err:
            return err
        conn = meeting.connection
        other_id = meeting.other_user_id(request.user.id)
        for uid in (request.user.id, other_id):
            cache.delete_many([_find_key('active', meeting.id, uid), _find_key('loc', meeting.id, uid)])
        meeting.status = 'COMPLETED'
        meeting.save(update_fields=['status'])
        if not conn.met_at:
            conn.met_at = timezone.now()
            conn.save(update_fields=['met_at', 'updated_at'])
            try:
                award_match_points(conn)
            except Exception:
                pass
        return Response({'met': True, 'message': 'You found each other. Saved in People & Circle Score updated once.'})


# ---------------------------------------------------------------------------
# Circle Score - attendee APIs
# ---------------------------------------------------------------------------
class ScoreMeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        cfg = score_config()
        try:
            backfill_user_checkin_points(request.user)
        except Exception:
            pass
        account, _ = CircleScoreAccount.objects.get_or_create(user=request.user)
        account.refresh_from_db(fields=['points', 'hide_score'])
        level = level_for_points(account.points, cfg)
        entries = list(CircleScoreEntry.objects.filter(user=request.user).order_by('-created_at')[:100])
        attended = Event.objects.filter(
            Q(orders__attendee__user=request.user) | Q(orders__guest_email__iexact=request.user.email)
            | Q(orders__tickets__attendee_email__iexact=request.user.email),
            orders__status='COMPLETED',
        ).distinct().order_by('-start_time')[:20]
        rated_ids = set(CircleScoreEventRating.objects.filter(user=request.user).values_list('event_id', flat=True))
        tickets_used = set(
            Ticket.objects.filter(order__event__in=attended, status='USED').filter(
                Q(order__attendee__user=request.user) | Q(attendee_email__iexact=request.user.email) | Q(order__guest_email__iexact=request.user.email)
            ).values_list('order__event_id', flat=True)
        )
        return Response({
            'enabled': circle_score_enabled(),
            'points': account.points,
            'hide_score': account.hide_score,
            'level': level,
            'tiers': [
                {'name': 'New', 'min': 0, 'give': 'Everybody starts here. You start here after your first event.'},
                {'name': 'Regular', 'min': cfg.regular_min, 'give': 'A badge on your ticket & profile, so organisers know you.'},
                {'name': 'Insider', 'min': cfg.insider_min, 'give': 'You buy before everybody else when a pre-sale opens.'},
                {'name': 'Icon', 'min': cfg.icon_min, 'give': 'First place on the waitlist, & gifts from organisers.'},
            ],
            'earn': [
                {'key': 'paid', 'label': 'Come to a paid event', 'points': cfg.paid_event_points},
                {'key': 'free', 'label': 'Come to a free event', 'points': cfg.free_event_points},
                {'key': 'friend', 'label': 'Bring a friend (when they come in too)', 'points': cfg.friend_came_points},
                {'key': 'match', 'label': 'Meet somebody new through Circle Match', 'points': cfg.match_met_points},
                {'key': 'rating', 'label': 'Rate an event you came to', 'points': cfg.rating_points},
                {'key': 'gallery', 'label': 'Add photos & videos to the gallery', 'points': cfg.gallery_points},
                {'key': 'vote', 'label': 'Vote in a contest (once per contest)', 'points': cfg.vote_points},
            ],
            'entries': [
                {'id': e.id, 'action': e.action, 'points': e.points, 'description': e.description,
                 'status': e.status, 'created_at': e.created_at}
                for e in entries
            ],
            'events_to_rate': [
                {'id': ev.id, 'title': ev.title, 'slug': ev.slug, 'start_time': ev.start_time,
                 'checked_in': ev.id in tickets_used, 'rated': ev.id in rated_ids}
                for ev in attended
            ],
        })

    def patch(self, request):
        account, _ = CircleScoreAccount.objects.get_or_create(user=request.user)
        if 'hide_score' in request.data:
            account.hide_score = _bool(request.data.get('hide_score'), False)
            account.save(update_fields=['hide_score', 'updated_at'])
        return Response({'message': 'Saved.', 'hide_score': account.hide_score})


class ScoreEventRateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, slug):
        if not circle_score_enabled():
            return Response({'detail': 'Circle Score is not on yet.'}, status=404)
        event = _event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        rating = _int(request.data.get('rating'), 0)
        comment = str(request.data.get('comment') or '').strip()[:1000]
        if rating < 1 or rating > 5:
            return Response({'detail': 'Choose a star rating from 1 to 5.'}, status=400)
        attended = Ticket.objects.filter(
            order__event=event, order__status='COMPLETED', status='USED'
        ).filter(
            Q(order__attendee__user=request.user) | Q(attendee_email__iexact=request.user.email) | Q(order__guest_email__iexact=request.user.email)
        ).exists()
        if not attended:
            return Response({'detail': 'You can rate an event after you checked in.'}, status=403)
        obj, _ = CircleScoreEventRating.objects.update_or_create(
            event=event, user=request.user, defaults={'rating': rating, 'comment': comment}
        )
        try:
            award_rating_points(obj)
        except Exception:
            pass
        return Response({'message': 'Thanks for rating this event.', 'rating': rating})


class ScoreReferralView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        email = str(request.data.get('email') or '').strip().lower()
        if not email or '@' not in email or '.' not in email.split('@')[-1]:
            return Response({'detail': 'Enter a valid email address.'}, status=400)
        if email == (request.user.email or '').lower():
            return Response({'detail': 'Use a friend’s email, not your own.'}, status=400)
        event = None
        slug = str(request.data.get('event_slug') or '').strip()
        if slug:
            event = Event.objects.filter(slug=slug).first()
        ref = CircleScoreReferral.objects.create(inviter=request.user, invited_email=email, event=event)
        return Response({'message': 'Invite saved. When your friend comes in, you both get the points.', 'id': ref.id}, status=201)


# ---------------------------------------------------------------------------
# Organiser event Circle Match setting
# ---------------------------------------------------------------------------
class OrganizerEventMatchView(APIView):
    permission_classes = [IsAuthenticated]

    def _event(self, request, event_id):
        event = Event.objects.select_related('organizer', 'category').filter(pk=event_id).first()
        if not event:
            return None, Response({'detail': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return None, Response({'detail': 'You do not have permission for this event.'}, status=403)
        return event, None

    def get(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        setting, _ = CircleMatchSetting.objects.get_or_create(event=event)
        profile_count = CircleMatchProfile.objects.filter(event=event, is_active=True, is_removed=False).count()
        connected = CircleMatchConnection.objects.filter(event=event, status='ACCEPTED').count()
        return Response({
            'event': {'id': event.id, 'title': event.title, 'slug': event.slug},
            'is_enabled': setting.is_enabled,
            'global_enabled': circle_match_enabled(),
            'stats': {'joined': profile_count, 'connected': connected},
            'config': {
                'lowest_age': CircleMatchGlobalConfig.get_solo().lowest_age,
                'chat_close_days': CircleMatchGlobalConfig.get_solo().chat_close_days,
                'daily_request_limit': CircleMatchGlobalConfig.get_solo().daily_request_limit,
            },
        })

    def patch(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        setting, _ = CircleMatchSetting.objects.get_or_create(event=event)
        if 'is_enabled' in request.data:
            setting.is_enabled = _bool(request.data.get('is_enabled'), False)
            setting.save(update_fields=['is_enabled', 'updated_at'])
        return Response({'message': 'Circle Match switched ' + ('on' if setting.is_enabled else 'off') + ' for this event.', 'is_enabled': setting.is_enabled})


# ---------------------------------------------------------------------------
# Admin APIs
# ---------------------------------------------------------------------------
def _admin_features_payload():
    from core.models import PlatformSetting
    s = PlatformSetting.get_solo()
    return {
        'voting_enabled': bool(s.voting_enabled),
        'conferences_enabled': bool(s.conferences_enabled),
        'communities_enabled': bool(s.communities_enabled),
        'recurring_events_enabled': bool(s.recurring_events_enabled),
        'circle_match_enabled': bool(s.circle_match_enabled),
        'circle_score_enabled': bool(s.circle_score_enabled),
        'updated_at': s.updated_at,
    }


class OrganizerEventRewardsView(APIView):
    permission_classes = [IsAuthenticated]

    def _event(self, request, event_id):
        event = Event.objects.filter(pk=event_id).first()
        if not event:
            return None, Response({'detail': 'Event not found.'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'detail': 'You do not have permission for this event.'}, status=403)
        return event, None

    def _payload(self, reward):
        return {
            'regular_reward': reward.regular_reward,
            'insider_reward': reward.insider_reward,
            'icon_reward': reward.icon_reward,
            'updated_at': reward.updated_at,
        }

    def get(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        reward, _ = CircleScoreReward.objects.get_or_create(event=event)
        return Response(self._payload(reward))

    def patch(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        reward, _ = CircleScoreReward.objects.get_or_create(event=event)
        for field in ('regular_reward', 'insider_reward', 'icon_reward'):
            if field in request.data:
                setattr(reward, field, str(request.data.get(field) or '').strip()[:2000])
        reward.save()
        return Response({**self._payload(reward), 'message': 'Circle Score rewards saved.'})


class AdminMatchView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        return Response(_admin_match_payload())

    def patch(self, request):
        if not is_admin_user(request.user) or getattr(request.user, 'admin_role', 'SUPER_ADMIN') != 'SUPER_ADMIN':
            return Response({'detail': 'Only Super admins can change Circle Match rules.'}, status=403)
        cfg = CircleMatchGlobalConfig.get_solo()
        before = {'lowest_age': cfg.lowest_age, 'chat_close_days': cfg.chat_close_days, 'daily_request_limit': cfg.daily_request_limit}
        for field in ('lowest_age', 'chat_close_days', 'daily_request_limit'):
            if field in request.data:
                setattr(cfg, field, max(1, _int(request.data.get(field), getattr(cfg, field))))
        if cfg.lowest_age < 18:
            return Response({'detail': 'Lowest age cannot be below 18.'}, status=400)
        cfg.save()
        log_audit(request.user, action='match.rules_updated', entity_type='CircleMatchGlobalConfig', entity_id=cfg.pk,
                  summary='Updated Circle Match rules', before=before,
                  after={'lowest_age': cfg.lowest_age, 'chat_close_days': cfg.chat_close_days, 'daily_request_limit': cfg.daily_request_limit}, request=request)
        return Response(_admin_match_payload())


class AdminMatchReportActionView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        report = CircleMatchReport.objects.select_related('reporter', 'reported', 'event').filter(pk=pk).first()
        if not report:
            return Response({'detail': 'Report not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'warn':
            report.status = 'WARNED'
            try:
                _send_and_log_email(
                    'Circle Match warning',
                    'CirclePass received a safety report about your behaviour in Circle Match. Please keep things respectful. This is a warning.',
                    [report.reported.email],
                )
            except Exception:
                pass
        elif action == 'remove':
            report.status = 'REMOVED'
            CircleMatchProfile.objects.filter(user=report.reported).update(is_removed=True, is_active=False)
        elif action == 'dismiss':
            report.status = 'DISMISSED'
        else:
            return Response({'detail': 'Choose warn, remove or dismiss.'}, status=400)
        report.action_by = request.user
        report.action_at = timezone.now()
        report.save(update_fields=['status', 'action_by', 'action_at'])
        log_audit(request.user, action=f'match.report_{action}', entity_type='CircleMatchReport', entity_id=report.id,
                  summary=f'{action} report against {report.reported.email}', request=request)
        return Response(_admin_match_payload())


class AdminMatchEventToggleView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, event_id):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        event = Event.objects.filter(pk=event_id).first()
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        setting, _ = CircleMatchSetting.objects.get_or_create(event=event)
        action = str(request.data.get('action') or '').lower()
        setting.is_enabled = action == 'enable'
        setting.save(update_fields=['is_enabled', 'updated_at'])
        log_audit(request.user, action='match.event_toggle', entity_type='CircleMatchSetting', entity_id=setting.id,
                  summary=f'{action} Circle Match for {event.title}', request=request)
        return Response(_admin_match_payload())


class AdminScoreView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        return Response(_admin_score_payload())

    def patch(self, request):
        if not is_admin_user(request.user) or getattr(request.user, 'admin_role', 'SUPER_ADMIN') != 'SUPER_ADMIN':
            return Response({'detail': 'Only Super admins can change Circle Score points.'}, status=403)
        cfg = score_config()
        fields = ('paid_event_points', 'free_event_points', 'friend_came_points', 'match_met_points',
                  'rating_points', 'gallery_points', 'vote_points', 'regular_min', 'insider_min', 'icon_min')
        before = {f: getattr(cfg, f) for f in fields}
        for f in fields:
            if f in request.data:
                setattr(cfg, f, max(0, _int(request.data.get(f), getattr(cfg, f))))
        if not (cfg.regular_min <= cfg.insider_min <= cfg.icon_min):
            return Response({'detail': 'Levels must go up: Regular ≤ Insider ≤ Icon.'}, status=400)
        cfg.save()
        log_audit(request.user, action='score.config_updated', entity_type='CircleScoreConfig', entity_id=cfg.pk,
                  summary='Updated Circle Score points & levels', before=before,
                  after={f: getattr(cfg, f) for f in fields}, request=request)
        return Response(_admin_score_payload())


class AdminScoreEntryActionView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        entry = CircleScoreEntry.objects.select_related('user').filter(pk=pk).first()
        if not entry:
            return Response({'detail': 'Entry not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'approve':
            post_entry_points(entry, admin=request.user)
        elif action == 'remove':
            remove_entry_points(entry, admin=request.user)
        else:
            return Response({'detail': 'Choose approve or remove.'}, status=400)
        log_audit(request.user, action=f'score.{action}_entry', entity_type='CircleScoreEntry', entity_id=entry.id,
                  summary=f'{action} {entry.points} points for {entry.user.email}', request=request)
        return Response(_admin_score_payload())
