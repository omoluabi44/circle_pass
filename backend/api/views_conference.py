"""Conferences, communities and recurring event series APIs (Step 8)."""
import csv
import io
import secrets
import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Avg, Count, F, Q, Sum
from django.http import HttpResponse, HttpResponseRedirect
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.html import escape

from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import IsAdmin, is_admin_user, user_can_manage_event
from core.models import (
    CheckIn, Community, CommunityEvent, CommunityMember, ConferenceDay,
    ConferenceLiveState, ConferencePoll, ConferencePollOption,
    ConferencePollVote, ConferenceProfile, ConferenceQuestionVote,
    ConferenceRoom, ConferenceSession, ConferenceSessionPlan,
    ConferenceSessionQuestion, ConferenceSessionRating, ConferenceSpeaker,
    ConferenceSponsor, ConferenceSponsorLead, ConferenceTicketApplication,
    Event, EventSeries, EventSeriesItem, FeaturedEvent, Order, OrderItem,
    OrganizerProfile, PrivateInvitation, Ticket, TicketType,
)
from core.utils.audit import log_audit
from core.utils.conference import (
    communities_is_enabled, conference_is_enabled, feature_flags,
    frontend_url, get_or_create_profile, new_token, parse_dt,
    recurring_is_enabled, unique_slug,
)
from core.utils.notifications import _send_and_log_email


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _bool(value, default=False):
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in ('1', 'true', 'yes', 'on')
    if value is None:
        return default
    return bool(value)


def _admin_role(user):
    return getattr(user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'


def _can_manage_content(user):
    return is_admin_user(user) and _admin_role(user) in ('SUPER_ADMIN', 'CONTENT')


def _public_event_by_slug(slug):
    return Event.objects.select_related('organizer__user', 'venue', 'category').filter(slug=slug).first()


def _event_is_public(event):
    return bool(event and not event.is_hidden and event.status in ('PUBLISHED', 'LIVE', 'COMPLETED'))


def _manage_event(request, event_id):
    event = Event.objects.select_related('organizer__user', 'venue').filter(pk=event_id).first()
    if not event:
        return None, Response({'detail': 'Event not found.'}, status=404)
    if not user_can_manage_event(request.user, event):
        return None, Response({'detail': 'You do not have permission to manage this event.'}, status=403)
    return event, None


def _event_price_range(event):
    prices = [int(t.price) for t in event.ticket_types.all() if t.is_active]
    if not prices:
        return None
    return min(prices)


def _event_card(event):
    price = _event_price_range(event)
    tickets_sold = Ticket.objects.filter(
        order__event=event, order__status='COMPLETED'
    ).exclude(status='INVALIDATED').count()
    total_capacity = sum(int(t.quantity or 0) for t in event.ticket_types.all() if t.is_active)
    return {
        'id': event.id,
        'title': event.title,
        'slug': event.slug,
        'cover_image': event.cover_image or '',
        'start_time': event.start_time,
        'end_time': event.end_time,
        'venue_name': (event.venue.name if event.venue else event.location_name) or '',
        'city': event.city,
        'state': event.state,
        'status': event.status,
        'is_online': event.is_online,
        'min_price_kobo': price,
        'is_free': price == 0,
        'tickets_sold': tickets_sold,
        'is_sold_out': bool(total_capacity > 0 and tickets_sold >= total_capacity),
        'url': f'/e/{event.slug}',
    }


def _speaker_dict(speaker, public=False):
    data = {
        'id': speaker.id,
        'event_id': speaker.event_id,
        'name': speaker.name,
        'role': speaker.role,
        'company': speaker.company,
        'bio': speaker.bio,
        'photo_url': speaker.photo_url,
        'slides_url': speaker.slides_url if (not public or speaker.slides_public) else '',
        'slides_public': speaker.slides_public,
        'sort_order': speaker.sort_order,
        'sessions': [
            {'id': s.id, 'title': s.title, 'start_time': s.start_time, 'end_time': s.end_time}
            for s in speaker.sessions.all()
        ] if hasattr(speaker, 'sessions') else [],
    }
    if not public:
        data['email'] = speaker.email
        data['private_token'] = speaker.private_token
        data['invite_url'] = frontend_url(f'/conferences/speaker/{speaker.private_token}')
    return data


def _question_dict(q):
    return {
        'id': q.id,
        'session_id': q.session_id,
        'name': q.name,
        'body': q.body,
        'votes_count': q.votes_count,
        'status': q.status,
        'created_at': q.created_at,
    }


def _poll_dict(poll):
    options = list(poll.options.all())
    total = sum(int(o.votes_count or 0) for o in options)
    return {
        'id': poll.id,
        'session_id': poll.session_id,
        'question': poll.question,
        'is_active': poll.is_active,
        'created_at': poll.created_at,
        'closed_at': poll.closed_at,
        'total_votes': total,
        'options': [
            {'id': o.id, 'text': o.text, 'votes_count': o.votes_count, 'sort_order': o.sort_order}
            for o in options
        ],
    }


def _session_dict(session, public=False, now=None):
    now = now or timezone.now()
    plan_count = session.plans.count()
    remaining = max(int(session.capacity) - plan_count, 0) if session.capacity else None
    avg = session.ratings.aggregate(v=Avg('rating'))['v'] if not public else None
    data = {
        'id': session.id,
        'event_id': session.event_id,
        'day_id': session.day_id,
        'title': session.title,
        'description': session.description,
        'start_time': session.start_time,
        'end_time': session.end_time,
        'room_id': session.room_id,
        'room_name': session.room.name if session.room else '',
        'capacity': session.capacity,
        'plan_count': plan_count,
        'places_left': remaining,
        'is_full': bool(session.capacity and plan_count >= session.capacity),
        'is_workshop': session.is_workshop,
        'sort_order': session.sort_order,
        'speakers': [_speaker_dict(s, public=public) for s in session.speakers.all()],
        'speaker_ids': [s.id for s in session.speakers.all()],
        'is_started': now >= session.start_time,
        'is_ended': now >= session.end_time,
        'is_live': session.start_time <= now < session.end_time,
    }
    if not public:
        data['average_rating'] = round(float(avg or 0), 1)
        data['polls'] = [_poll_dict(p) for p in session.polls.all()]
        data['questions'] = [_question_dict(q) for q in session.questions.all()]
    return data


def _conference_public_payload(event):
    profile = ConferenceProfile.objects.filter(event=event).first()
    if not profile:
        return None
    now = timezone.now()
    days = list(event.conference_days.all())
    rooms = list(event.conference_rooms.all())
    speakers = list(event.conference_speakers.all())
    sessions = list(
        event.conference_sessions.select_related('day', 'room').prefetch_related('speakers')
    )
    sponsors = list(event.conference_sponsors.filter(is_visible=True))
    student_tt = profile.student_ticket_type if profile.student_application_enabled else None
    return {
        'id': profile.id,
        'event_id': event.id,
        'event_title': event.title,
        'programme_published': profile.programme_published,
        'student_application_enabled': bool(profile.student_application_enabled and student_tt),
        'student_ticket_type': (
            {'id': student_tt.id, 'name': student_tt.name, 'price': student_tt.price}
            if student_tt else None
        ),
        'about_extra': profile.about_extra,
        'days': [{'id': d.id, 'date': d.date, 'label': d.label, 'sort_order': d.sort_order} for d in days],
        'rooms': [{'id': r.id, 'name': r.name, 'capacity': r.capacity} for r in rooms],
        'speakers': [_speaker_dict(s, public=True) for s in speakers],
        'sessions': [_session_dict(s, public=True, now=now) for s in sessions],
        'sponsors': [
            {'id': sp.id, 'name': sp.name, 'logo_url': sp.logo_url, 'level': sp.level,
             'tagline': sp.tagline, 'link_url': sp.link_url, 'is_visible': sp.is_visible}
            for sp in sponsors
        ],
        'server_now': now,
    }


def _series_public_payload(series):
    items = list(
        series.items.select_related('event', 'event__venue').prefetch_related('event__ticket_types')
    )
    cards = []
    for item in items:
        event = item.event
        if _event_is_public(event):
            cards.append(_event_card(event))
    upcoming = [c for c in cards if c['end_time'] and c['end_time'] >= timezone.now()]
    past = [c for c in cards if not c['end_time'] or c['end_time'] < timezone.now()]
    return {
        'id': series.id,
        'title': series.title,
        'slug': series.slug,
        'description': series.description,
        'cover_image': series.cover_image,
        'status': series.status,
        'organizer_name': series.organizer.company_name,
        'organizer_id': series.organizer_id,
        'upcoming': upcoming,
        'past': past,
        'dates_count': len(cards),
    }


def _community_public_payload(community):
    now = timezone.now()
    links = list(community.events.select_related('event', 'event__venue'))
    events = []
    for link in links:
        if _event_is_public(link.event):
            events.append(_event_card(link.event))
    upcoming = [e for e in events if e['end_time'] and e['end_time'] >= now]
    past = [e for e in events if not e['end_time'] or e['end_time'] < now]
    upcoming.sort(key=lambda x: x['start_time'] or now)
    return {
        'id': community.id,
        'name': community.name,
        'slug': community.slug,
        'description': community.description,
        'cover_image': community.cover_image,
        'city': community.city,
        'state': community.state,
        'venue_name': community.venue_name,
        'status': community.status,
        'organizer_name': community.organizer.company_name,
        'organizer_id': community.organizer_id,
        'member_count': community.members.filter(status='ACTIVE').count(),
        'upcoming': upcoming,
        'past': past,
        'meetups_count': len(events),
    }


def _organizer_conference_payload(event):
    profile = ConferenceProfile.objects.filter(event=event).first()
    now = timezone.now()
    days = list(event.conference_days.all())
    rooms = list(event.conference_rooms.all())
    speakers = list(
        event.conference_speakers.prefetch_related('sessions').order_by('sort_order', 'name', 'id')
    )
    sessions = list(
        event.conference_sessions.select_related('day', 'room')
        .prefetch_related('speakers', 'polls__options', 'questions')
    )
    sponsors = list(event.conference_sponsors.all())
    applications = list(event.conference_applications.select_related('ticket_type'))
    live = ConferenceLiveState.objects.filter(event=event).first()
    tickets_sold = Ticket.objects.filter(
        order__event=event, order__status='COMPLETED'
    ).exclude(status='INVALIDATED').count()
    checked_in = Ticket.objects.filter(order__event=event, status='USED').count()
    ratings = ConferenceSessionRating.objects.filter(session__event=event)
    avg_rating = ratings.aggregate(v=Avg('rating'))['v']
    total_sponsor_views = sum(int(s.views_count or 0) for s in sponsors)
    total_sponsor_leads = sum(int(s.leads_count or 0) for s in sponsors)
    return {
        'event': {
            'id': event.id, 'title': event.title, 'slug': event.slug,
            'start_time': event.start_time, 'end_time': event.end_time,
            'cover_image': event.cover_image or '',
            'venue_name': event.venue.name if event.venue else event.location_name,
            'organizer_name': event.organizer.company_name,
            'status': event.status,
        },
        'profile': {
            'id': profile.id if profile else None,
            'programme_published': bool(profile and profile.programme_published),
            'student_application_enabled': bool(profile and profile.student_application_enabled),
            'student_ticket_type_id': profile.student_ticket_type_id if profile else None,
            'about_extra': profile.about_extra if profile else '',
        },
        'days': [{'id': d.id, 'date': d.date, 'label': d.label, 'sort_order': d.sort_order} for d in days],
        'rooms': [{'id': r.id, 'name': r.name, 'capacity': r.capacity, 'sort_order': r.sort_order} for r in rooms],
        'speakers': [_speaker_dict(s) for s in speakers],
        'sessions': [_session_dict(s, public=False, now=now) for s in sessions],
        'sponsors': [
            {'id': sp.id, 'name': sp.name, 'logo_url': sp.logo_url, 'level': sp.level,
             'tagline': sp.tagline, 'link_url': sp.link_url, 'sort_order': sp.sort_order,
             'views_count': sp.views_count, 'leads_count': sp.leads_count, 'is_visible': sp.is_visible}
            for sp in sponsors
        ],
        'applications': [
            {'id': a.id, 'name': a.name, 'email': a.email, 'student_id': a.student_id,
             'note': a.note, 'status': a.status, 'created_at': a.created_at,
             'ticket_type_name': a.ticket_type.name if a.ticket_type else '',
             'ticket_type_id': a.ticket_type_id}
            for a in applications
        ],
        'ticket_types': [
            {'id': tt.id, 'name': tt.name, 'price': tt.price, 'is_active': tt.is_active,
             'is_private': tt.is_private}
            for tt in event.ticket_types.all()
        ],
        'live': _live_state_dict(event, live, organizer=True),
        'stats': {
            'tickets_sold': tickets_sold,
            'checked_in': checked_in,
            'sessions': len(sessions),
            'speakers': len(speakers),
            'sponsors': len(sponsors),
            'applications_waiting': len([a for a in applications if a.status == 'PENDING']),
            'saved_plans': ConferenceSessionPlan.objects.filter(event=event).count(),
            'questions_asked': ConferenceSessionQuestion.objects.filter(session__event=event).count(),
            'average_rating': round(float(avg_rating or 0), 1),
            'sponsor_views': total_sponsor_views,
            'sponsor_leads': total_sponsor_leads,
        },
    }


def _live_state_dict(event, live=None, organizer=False):
    live = live or ConferenceLiveState.objects.filter(event=event).first()
    now = timezone.now()
    sessions = list(
        event.conference_sessions.select_related('day', 'room').prefetch_related('speakers')
    )
    current = next((s for s in sessions if s.start_time <= now < s.end_time), None)
    upcoming = sorted([s for s in sessions if s.start_time > now], key=lambda s: s.start_time)
    next_session = upcoming[0] if upcoming else None
    selected = live.session if (live and live.session_id) else current
    if selected and selected.event_id == event.id:
        selected_dict = _session_dict(selected, public=True, now=now)
    else:
        selected_dict = None
    top_question = None
    selected_question = None
    if live and live.question_id:
        q = live.question
        if q and q.session.event_id == event.id:
            selected_question = _question_dict(q)
    if live and live.session_id:
        qs = live.session.questions.exclude(status='HIDDEN').order_by('-votes_count', 'id')
        if qs.exists():
            top_question = _question_dict(qs.first())
    elif selected:
        qs = selected.questions.exclude(status='HIDDEN').order_by('-votes_count', 'id')
        if qs.exists():
            top_question = _question_dict(qs.first())
    poll_data = None
    if live and live.poll_id and live.poll and live.poll.session.event_id == event.id:
        poll_data = _poll_dict(live.poll)
    elif selected:
        active = selected.polls.filter(is_active=True).first() or selected.polls.first()
        if active:
            poll_data = _poll_dict(active)
    mode = live.mode if live else 'NOW_NEXT'
    return {
        'mode': mode,
        'session': selected_dict,
        'current': _session_dict(current, public=True, now=now) if current else None,
        'next': _session_dict(next_session, public=True, now=now) if next_session else None,
        'question': selected_question or top_question,
        'top_question': top_question,
        'poll': poll_data,
        'message_text': live.message_text if live else '',
        'updated_at': live.updated_at if live else None,
        'event_title': event.title,
        'event_slug': event.slug,
        'organizer': organizer,
        'sessions': [_session_dict(s, public=True, now=now) for s in sessions] if organizer else None,
    }


def _organizer_community_payload(community):
    links = list(community.events.select_related('event', 'event__venue').prefetch_related('event__ticket_types'))
    return {
        'id': community.id,
        'name': community.name,
        'slug': community.slug,
        'description': community.description,
        'cover_image': community.cover_image,
        'city': community.city,
        'state': community.state,
        'venue_name': community.venue_name,
        'status': community.status,
        'report_reason': community.report_reason,
        'member_count': community.members.filter(status='ACTIVE').count(),
        'public_url': frontend_url(f'/communities/{community.slug}'),
        'events': [_event_card(link.event) for link in links],
        'members': [
            {'id': m.id, 'name': m.name, 'email': m.email, 'status': m.status, 'joined_at': m.joined_at}
            for m in community.members.all()[:200]
        ],
        'created_at': community.created_at,
    }


def _organizer_series_payload(series):
    items = list(
        series.items.select_related('event', 'event__venue', 'event__organizer').prefetch_related('event__ticket_types')
    )
    return {
        'id': series.id,
        'title': series.title,
        'slug': series.slug,
        'description': series.description,
        'cover_image': series.cover_image,
        'status': series.status,
        'public_url': frontend_url(f'/series/{series.slug}'),
        'items': [
            {**_event_card(item.event), 'series_item_id': item.id, 'sort_order': item.sort_order}
            for item in items
        ],
        'created_at': series.created_at,
    }


def _organizer_event_options(user):
    """Events the signed-in user may attach to a community or series."""
    from core.models import TeamMember
    qs = Event.objects.select_related('venue').prefetch_related('ticket_types').filter(
        Q(organizer__user=user) |
        Q(event_team_members__user=user, event_team_members__status='ACTIVE')
    ).distinct().order_by('-start_time', '-id')
    return [_event_card(e) for e in qs[:200]]


def _conference_audit(request, action, event, summary, entity_type='Conference', entity_id='', before=None, after=None):
    log_audit(
        request.user, action=action, entity_type=entity_type,
        entity_id=str(entity_id or event.id), summary=summary,
        before=before or {}, after=after or {}, request=request,
    )


# ---------------------------------------------------------------------------
# Public APIs
# ---------------------------------------------------------------------------
class ConferenceConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'enabled': conference_is_enabled(), 'flags': feature_flags()})


class ConferenceUploadUrlView(APIView):
    """Public upload URL for speaker photos/slides while conferences are open."""
    permission_classes = [AllowAny]

    def post(self, request):
        if not (conference_is_enabled() or communities_is_enabled()):
            return Response({'detail': 'This feature is not open yet.'}, status=404)
        file_type = str(request.data.get('file_type') or '').strip().lower()
        allowed = {
            'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
            'image/webp': 'webp', 'image/gif': 'gif',
            'application/pdf': 'pdf',
            'application/vnd.ms-powerpoint': 'ppt',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
        }
        if file_type not in allowed:
            return Response({'detail': 'Use a JPG, PNG, WebP, PDF or PowerPoint file.'}, status=400)
        bucket = getattr(settings, 'AWS_STORAGE_BUCKET_NAME', '')
        region = getattr(settings, 'AWS_S3_REGION_NAME', 'us-east-1')
        if not bucket:
            return Response({'detail': 'Uploads are not configured.'}, status=500)
        try:
            import boto3
            from botocore.config import Config
            ext = allowed[file_type]
            key = f'conference_media/{uuid.uuid4().hex}.{ext}'
            client = boto3.client(
                's3',
                aws_access_key_id=getattr(settings, 'AWS_ACCESS_KEY_ID', ''),
                aws_secret_access_key=getattr(settings, 'AWS_SECRET_ACCESS_KEY', ''),
                region_name=region,
                config=Config(signature_version='s3v4'),
            )
            upload_url = client.generate_presigned_url(
                'put_object',
                Params={'Bucket': bucket, 'Key': key, 'ContentType': file_type},
                ExpiresIn=3600,
            )
            domain = getattr(settings, 'AWS_CLOUDFRONT_DOMAIN', '')
            if domain:
                domain = domain.rstrip('/')
                if not domain.startswith('http'):
                    domain = f'https://{domain}'
                file_url = f'{domain}/{key}'
            else:
                file_url = f'https://{bucket}.s3.{region}.amazonaws.com/{key}'
            return Response({'upload_url': upload_url, 'file_url': file_url})
        except Exception:
            return Response({'detail': 'Could not prepare the upload.'}, status=500)


class EventExtrasView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        event = _public_event_by_slug(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        can_preview = bool(
            request.user.is_authenticated and user_can_manage_event(request.user, event)
        )
        if not _event_is_public(event) and not can_preview:
            return Response({'detail': 'Event not found.'}, status=404)
        flags = feature_flags()
        conference = None
        if flags['conferences'] or can_preview:
            conference = _conference_public_payload(event)
        series = None
        if flags['recurring'] or can_preview:
            item = EventSeriesItem.objects.select_related('series').filter(event=event).first()
            if item and item.series.status == 'ACTIVE':
                series = _series_public_payload(item.series)
        community = None
        if flags['communities'] or can_preview:
            link = CommunityEvent.objects.select_related('community').filter(event=event).first()
            if link and link.community.status == 'ACTIVE':
                community = _community_public_payload(link.community)
        return Response({
            'flags': flags,
            'event': {
                'id': event.id, 'title': event.title, 'slug': event.slug,
                'start_time': event.start_time, 'end_time': event.end_time,
                'cover_image': event.cover_image or '',
                'venue_name': event.venue.name if event.venue else event.location_name,
                'venue_address': event.venue.location if event.venue else '',
                'city': event.city, 'state': event.state,
                'organizer_name': event.organizer.company_name,
                'organizer_id': event.organizer_id,
                'status': event.status,
            },
            'conference': conference,
            'series': series,
            'community': community,
        })


class ConferenceApplyView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        event = _public_event_by_slug(slug)
        if not event or not _event_is_public(event):
            return Response({'detail': 'Event not found.'}, status=404)
        profile = ConferenceProfile.objects.filter(event=event).first()
        if not profile or not profile.student_application_enabled or not profile.student_ticket_type_id:
            return Response({'detail': 'Student applications are not open for this event.'}, status=400)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        email = str(request.data.get('email') or '').strip().lower()
        student_id = str(request.data.get('student_id') or '').strip()[:120]
        note = str(request.data.get('note') or '').strip()[:2000]
        if len(name) < 2:
            return Response({'detail': 'Enter your full name.'}, status=400)
        if not email or '@' not in email or '.' not in email.split('@')[-1]:
            return Response({'detail': 'Enter a valid email address.'}, status=400)
        if not student_id:
            return Response({'detail': 'Enter your student ID or proof details.'}, status=400)
        if ConferenceTicketApplication.objects.filter(event=event, email=email, status='PENDING').exists():
            return Response({'detail': 'You already have a student application waiting for this event.'}, status=409)
        app = ConferenceTicketApplication.objects.create(
            event=event, ticket_type=profile.student_ticket_type,
            name=name[:180], email=email, student_id=student_id, note=note,
            status='PENDING', private_token=new_token(),
        )
        try:
            _send_and_log_email(
                f'We received your student application for {event.title}',
                '\n'.join([
                    f'Hi {name},', '',
                    f'Your student application for {event.title} is waiting for the organiser.',
                    'We will email you as soon as they reply.', '', 'CirclePass',
                ]),
                [email],
            )
        except Exception:
            pass
        return Response({
            'status': app.status,
            'message': 'Application sent. The organiser will reply by email.',
            'application': {'id': app.id, 'status': app.status},
        }, status=201)


class SponsorVisitView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        sponsor = ConferenceSponsor.objects.select_related('event').filter(pk=pk, is_visible=True).first()
        if not sponsor or not _event_is_public(sponsor.event):
            return Response({'detail': 'Sponsor not found.'}, status=404)
        ConferenceSponsor.objects.filter(pk=sponsor.pk).update(views_count=F('views_count') + 1)
        if sponsor.link_url:
            return HttpResponseRedirect(sponsor.link_url)
        return HttpResponseRedirect(frontend_url(f'/e/{sponsor.event.slug}'))


class SponsorLeadView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        sponsor = ConferenceSponsor.objects.select_related('event').filter(pk=pk, is_visible=True).first()
        if not sponsor or not _event_is_public(sponsor.event):
            return Response({'detail': 'Sponsor not found.'}, status=404)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        email = str(request.data.get('email') or '').strip().lower()
        phone = str(request.data.get('phone') or '').strip()[:40]
        if len(name) < 2:
            return Response({'detail': 'Enter your name.'}, status=400)
        if not email or '@' not in email or '.' not in email.split('@')[-1]:
            return Response({'detail': 'Enter a valid email address.'}, status=400)
        ConferenceSponsorLead.objects.create(
            sponsor=sponsor, event=sponsor.event, name=name[:180], email=email, phone=phone,
        )
        ConferenceSponsor.objects.filter(pk=sponsor.pk).update(leads_count=F('leads_count') + 1)
        return Response({'message': f'Your details were shared with {sponsor.name}.'}, status=201)


class SessionLiveView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        session = ConferenceSession.objects.select_related(
            'event', 'room', 'day', 'event__venue'
        ).prefetch_related('speakers', 'polls__options', 'questions').filter(pk=pk).first()
        if not session or not _event_is_public(session.event):
            return Response({'detail': 'Session not found.'}, status=404)
        now = timezone.now()
        started = now >= session.start_time
        ended = now >= session.end_time
        questions = []
        if started:
            questions = [
                _question_dict(q)
                for q in session.questions.exclude(status='HIDDEN').order_by('-votes_count', 'id')[:100]
            ]
        active_poll = session.polls.filter(is_active=True).first()
        if active_poll and not started:
            active_poll = None
        poll = _poll_dict(active_poll) if active_poll else None
        return Response({
            'session': _session_dict(session, public=True, now=now),
            'event': {
                'id': session.event_id, 'title': session.event.title,
                'slug': session.event.slug,
                'venue_name': session.event.venue.name if session.event.venue else session.event.location_name,
                'start_time': session.event.start_time, 'end_time': session.event.end_time,
            },
            'is_started': started,
            'is_ended': ended,
            'question_open': started,
            'questions': questions,
            'poll': poll,
            'poll_open': bool(active_poll and started and active_poll.is_active),
            'server_now': now,
        })


class SessionQuestionCreateView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        session = ConferenceSession.objects.select_related('event').filter(pk=pk).first()
        if not session or not _event_is_public(session.event):
            return Response({'detail': 'Session not found.'}, status=404)
        if timezone.now() < session.start_time:
            return Response({'detail': 'Questions open when the session starts.'}, status=400)
        attendee_key = str(request.data.get('attendee_key') or '').strip()[:80]
        body = ' '.join(str(request.data.get('body') or '').split()).strip()
        name = str(request.data.get('name') or '').strip()[:120]
        if not attendee_key:
            return Response({'detail': 'Refresh the page and try again.'}, status=400)
        if len(body) < 4:
            return Response({'detail': 'Type your question.'}, status=400)
        user = request.user if request.user and request.user.is_authenticated else None
        if user and not name:
            name = (user.get_full_name() or user.email or '').split('@')[0]
        q = ConferenceSessionQuestion.objects.create(
            session=session, attendee_key=attendee_key, name=name[:120],
            body=body[:400], user=user,
        )
        return Response(_question_dict(q), status=201)


class QuestionVoteView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        question = ConferenceSessionQuestion.objects.select_related(
            'session', 'session__event'
        ).filter(pk=pk).first()
        if not question or question.status == 'HIDDEN' or not _event_is_public(question.session.event):
            return Response({'detail': 'Question not found.'}, status=404)
        if timezone.now() < question.session.start_time:
            return Response({'detail': 'Voting opens when the session starts.'}, status=400)
        voter_key = str(request.data.get('voter_key') or '').strip()[:80]
        if not voter_key:
            return Response({'detail': 'Refresh the page and try again.'}, status=400)
        with transaction.atomic():
            vote, created = ConferenceQuestionVote.objects.get_or_create(
                question=question, voter_key=voter_key,
            )
            if created:
                ConferenceSessionQuestion.objects.filter(pk=question.pk).update(
                    votes_count=F('votes_count') + 1
                )
        question.refresh_from_db(fields=['votes_count'])
        return Response({'voted': True, 'votes_count': question.votes_count})


class PollVoteView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        poll = ConferencePoll.objects.select_related('session', 'session__event').filter(pk=pk).first()
        if not poll or not _event_is_public(poll.session.event):
            return Response({'detail': 'Poll not found.'}, status=404)
        if timezone.now() < poll.session.start_time:
            return Response({'detail': 'This poll opens when the session starts.'}, status=400)
        if not poll.is_active:
            return Response({'detail': 'This poll is closed.'}, status=400)
        option_id = _int(request.data.get('option_id'), 0)
        option = poll.options.filter(pk=option_id).first()
        if not option:
            return Response({'detail': 'Choose an answer.'}, status=400)
        voter_key = str(request.data.get('voter_key') or '').strip()[:80]
        if not voter_key:
            return Response({'detail': 'Refresh the page and try again.'}, status=400)
        with transaction.atomic():
            try:
                ConferencePollVote.objects.create(poll=poll, option=option, voter_key=voter_key)
            except Exception:
                return Response({'detail': 'You have already voted in this poll.'}, status=409)
            ConferencePollOption.objects.filter(pk=option.pk).update(
                votes_count=F('votes_count') + 1
            )
        poll = ConferencePoll.objects.prefetch_related('options').get(pk=poll.pk)
        return Response({'voted': True, 'poll': _poll_dict(poll)})


class EventPlanView(APIView):
    permission_classes = [AllowAny]

    def _event(self, slug):
        event = _public_event_by_slug(slug)
        if not event or not _event_is_public(event):
            return None
        return event

    def _saved_ids(self, event, attendee_key):
        return list(
            ConferenceSessionPlan.objects.filter(event=event, attendee_key=attendee_key)
            .values_list('session_id', flat=True)
        )

    def get(self, request, slug):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        event = self._event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        attendee_key = str(request.query_params.get('attendee_key') or '').strip()[:80]
        if not attendee_key:
            return Response({'saved_session_ids': []})
        plans = ConferenceSessionPlan.objects.filter(event=event, attendee_key=attendee_key)
        return Response({
            'saved_session_ids': [p.session_id for p in plans],
            'name': plans.first().name if plans.exists() else '',
            'email': plans.first().email if plans.exists() else '',
        })

    def post(self, request, slug):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        event = self._event(slug)
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        attendee_key = str(request.data.get('attendee_key') or '').strip()[:80]
        action = str(request.data.get('action') or 'add').lower()
        session_id = _int(request.data.get('session_id'), 0)
        if not attendee_key:
            return Response({'detail': 'Refresh the page and try again.'}, status=400)
        session = ConferenceSession.objects.filter(pk=session_id, event=event).first()
        if not session:
            return Response({'detail': 'Session not found.'}, status=404)
        if action == 'remove':
            ConferenceSessionPlan.objects.filter(
                event=event, attendee_key=attendee_key, session=session
            ).delete()
            return Response({
                'message': 'Removed from your plan.',
                'saved_session_ids': self._saved_ids(event, attendee_key),
            })
        saved = list(
            ConferenceSessionPlan.objects.filter(event=event, attendee_key=attendee_key)
            .select_related('session')
        )
        if any(p.session_id == session.id for p in saved):
            return Response({'message': 'Already in your plan.', 'saved_session_ids': self._saved_ids(event, attendee_key)})
        overlaps = [
            {'id': p.session.id, 'title': p.session.title, 'start_time': p.session.start_time, 'end_time': p.session.end_time}
            for p in saved
            if p.session.start_time < session.end_time and p.session.end_time > session.start_time
        ]
        confirm = _bool(request.data.get('confirm_overlap'), False)
        if overlaps and not confirm:
            return Response({
                'requires_choice': True,
                'overlaps': overlaps,
                'detail': f"This clashes with {overlaps[0]['title']} at the same time.",
            }, status=409)
        if session.capacity and session.plans.count() >= session.capacity and not any(p.session_id == session.id for p in saved):
            return Response({'detail': 'This session is full.'}, status=400)
        with transaction.atomic():
            if overlaps and confirm:
                ConferenceSessionPlan.objects.filter(
                    pk__in=[p.pk for p in saved if p.session.start_time < session.end_time and p.session.end_time > session.start_time]
                ).delete()
            ConferenceSessionPlan.objects.get_or_create(
                session=session, attendee_key=attendee_key,
                defaults={
                    'event': event,
                    'name': str(request.data.get('name') or '')[:180],
                    'email': str(request.data.get('email') or '')[:254],
                    'user': request.user if request.user and request.user.is_authenticated else None,
                },
            )
        return Response({
            'message': 'Saved to your plan. We remind you 10 minutes before it starts.',
            'saved_session_ids': self._saved_ids(event, attendee_key),
        })


class SessionRateView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        session = ConferenceSession.objects.select_related('event').filter(pk=pk).first()
        if not session or not _event_is_public(session.event):
            return Response({'detail': 'Session not found.'}, status=404)
        if timezone.now() < session.end_time:
            return Response({'detail': 'You can rate a session after it ends.'}, status=400)
        attendee_key = str(request.data.get('attendee_key') or '').strip()[:80]
        rating = _int(request.data.get('rating'), 0)
        comment = str(request.data.get('comment') or '').strip()[:1000]
        if not attendee_key:
            return Response({'detail': 'Refresh the page and try again.'}, status=400)
        if rating < 1 or rating > 5:
            return Response({'detail': 'Choose a rating from 1 to 5.'}, status=400)
        ConferenceSessionRating.objects.update_or_create(
            session=session, attendee_key=attendee_key,
            defaults={'rating': rating, 'comment': comment},
        )
        avg = session.ratings.aggregate(v=Avg('rating'))['v'] or 0
        return Response({
            'message': 'Thanks for rating this session.',
            'rating': rating,
            'average_rating': round(float(avg), 1),
        })


class ConferenceCertificateView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        if not conference_is_enabled():
            return HttpResponse('Conferences are not open yet.', status=404, content_type='text/plain')
        event = _public_event_by_slug(slug)
        if not event or not _event_is_public(event):
            return HttpResponse('Event not found.', status=404, content_type='text/plain')
        email = str(request.query_params.get('email') or '').strip().lower()
        if not email:
            return HttpResponse(
                self._page('Certificate', 'Enter the email you used for your ticket to open your certificate.', False),
                status=400, content_type='text/html',
            )
        ticket = Ticket.objects.select_related('ticket_type', 'order').filter(
            order__event=event, order__status='COMPLETED', status='USED'
        ).filter(
            Q(attendee_email__iexact=email) |
            Q(order__guest_email__iexact=email) |
            Q(order__attendee__user__email__iexact=email)
        ).first()
        if not ticket:
            return HttpResponse(
                self._page('Certificate', 'Certificates are only for people who checked in to this event.', False),
                status=403, content_type='text/html',
            )
        name = ticket.attendee_name or ticket.order.guest_name or email.split('@')[0]
        date_text = ''
        if event.start_time:
            date_text = timezone.localtime(event.start_time).strftime('%d %B %Y')
        body = self._page(
            'Certificate of attendance',
            f'This certifies that <strong>{escape(name)}</strong> attended <strong>{escape(event.title)}</strong>'
            + (f' on {escape(date_text)}' if date_text else '') + '.',
            True,
            event.title,
        )
        return HttpResponse(body, content_type='text/html')

    def _page(self, title, message, ok, event_title=''):
        return f'''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} | CirclePass</title>
<style>body{{font-family:system-ui,sans-serif;background:#f4f3ff;color:#100e24;margin:0;padding:28px;display:grid;place-items:center;min-height:80vh}}
.card{{background:#fff;max-width:720px;width:100%;border-radius:24px;padding:40px;text-align:center;box-shadow:0 20px 60px -30px #100e2466;border:2px solid #5046e5}}
h1{{margin:0 0 8px;font-size:34px;letter-spacing:-.04em}}p{{color:#5d5a72;line-height:1.6}}small{{display:block;margin-top:24px;color:#5d5a72}}
.print{{margin-top:20px;display:inline-block;padding:12px 22px;border-radius:99px;background:#5046e5;color:#fff;border:0;font-weight:700;cursor:pointer}}
.tag{{display:inline-block;padding:6px 12px;border-radius:99px;background:#e6e4ff;color:#5046e5;font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase}}
@media print{{body{{background:#fff;padding:0}}.card{{box-shadow:none;border:2px solid #5046e5}}.print{{display:none}}}}</style></head>
<body><div class="card"><span class="tag">CirclePass</span><h1>{title}</h1><p>{message}</p>
<small>{escape(event_title) if event_title else 'CirclePass'}</small>{'<br><button class="print" onclick="window.print()">Save or print certificate</button>' if ok else ''}</div></body></html>'''


class BigScreenStateView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        event = _public_event_by_slug(slug)
        if not event or not _event_is_public(event):
            return Response({'detail': 'Event not found.'}, status=404)
        live = ConferenceLiveState.objects.filter(event=event).first()
        return Response(_live_state_dict(event, live, organizer=False))


class ConferenceSpeakerTokenView(APIView):
    permission_classes = [AllowAny]

    def _get(self, token):
        return ConferenceSpeaker.objects.select_related('event').prefetch_related('sessions').filter(
            private_token=token
        ).first()

    def get(self, request, token):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        speaker = self._get(token)
        if not speaker:
            return Response({'detail': 'This speaker link is not available.'}, status=404)
        event = speaker.event
        return Response({
            'speaker': {
                'name': speaker.name, 'role': speaker.role, 'company': speaker.company,
                'bio': speaker.bio, 'photo_url': speaker.photo_url,
                'slides_url': speaker.slides_url, 'slides_public': speaker.slides_public,
                'email': speaker.email,
            },
            'event': {'title': event.title, 'slug': event.slug, 'start_time': event.start_time,
                      'end_time': event.end_time},
            'sessions': [
                {'id': s.id, 'title': s.title, 'start_time': s.start_time, 'end_time': s.end_time,
                 'room_name': s.room.name if s.room else ''}
                for s in speaker.sessions.select_related('room').all()
            ],
        })

    def patch(self, request, token):
        if not conference_is_enabled():
            return Response({'detail': 'Conferences are not open yet.'}, status=404)
        speaker = self._get(token)
        if not speaker:
            return Response({'detail': 'This speaker link is not available.'}, status=404)
        for field in ('role', 'company', 'bio', 'photo_url', 'slides_url'):
            if field in request.data:
                value = str(request.data.get(field) or '').strip()
                setattr(speaker, field, value[:600] if field.endswith('_url') else value)
        if 'slides_public' in request.data:
            speaker.slides_public = _bool(request.data.get('slides_public'), True)
        speaker.save()
        return self.get(request, token)


class SeriesPublicView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        if not recurring_is_enabled():
            return Response({'detail': 'Recurring events are not open yet.'}, status=404)
        series = EventSeries.objects.select_related('organizer').filter(slug=slug).first()
        if not series or series.status != 'ACTIVE':
            return Response({'detail': 'Series not found.'}, status=404)
        return Response(_series_public_payload(series))


class CommunityPublicView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        if not communities_is_enabled():
            return Response({'detail': 'Communities are not open yet.'}, status=404)
        community = Community.objects.select_related('organizer').filter(slug=slug).first()
        if not community or community.status not in ('ACTIVE', 'REPORTED'):
            return Response({'detail': 'Community not found.'}, status=404)
        return Response(_community_public_payload(community))


class CommunityJoinView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        if not communities_is_enabled():
            return Response({'detail': 'Communities are not open yet.'}, status=404)
        community = Community.objects.filter(slug=slug).first()
        if not community or community.status != 'ACTIVE':
            return Response({'detail': 'This community is not open.'}, status=404)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()[:180]
        email = str(request.data.get('email') or '').strip().lower()
        user = request.user if request.user and request.user.is_authenticated else None
        if user and not email:
            email = (user.email or '').lower()
        if not email or '@' not in email or '.' not in email.split('@')[-1]:
            return Response({'detail': 'Enter a valid email address.'}, status=400)
        member, created = CommunityMember.objects.update_or_create(
            community=community, email=email,
            defaults={'name': name, 'status': 'ACTIVE', 'user': user or None},
        )
        return Response({
            'message': 'You joined this community.' if created else 'You are already a member of this community.',
            'member_count': community.members.filter(status='ACTIVE').count(),
            'joined': True,
        })


# ---------------------------------------------------------------------------
# Organizer APIs - Conference
# ---------------------------------------------------------------------------
class OrganizerConferenceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        return Response(_organizer_conference_payload(event))

    def patch(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        profile = get_or_create_profile(event)
        before = {
            'programme_published': profile.programme_published,
            'student_application_enabled': profile.student_application_enabled,
            'student_ticket_type_id': profile.student_ticket_type_id,
            'about_extra': profile.about_extra,
        }
        if 'programme_published' in request.data:
            profile.programme_published = _bool(request.data.get('programme_published'), False)
        if 'student_application_enabled' in request.data:
            profile.student_application_enabled = _bool(request.data.get('student_application_enabled'), False)
        if 'about_extra' in request.data:
            profile.about_extra = str(request.data.get('about_extra') or '').strip()[:3000]
        if 'student_ticket_type_id' in request.data:
            raw = request.data.get('student_ticket_type_id')
            if raw in (None, '', 0, '0'):
                profile.student_ticket_type = None
            else:
                tt = event.ticket_types.filter(pk=_int(raw, 0)).first()
                if not tt:
                    return Response({'detail': 'Choose a ticket type from this event.'}, status=400)
                profile.student_ticket_type = tt
        if profile.student_application_enabled and not profile.student_ticket_type_id:
            return Response({'detail': 'Choose the student ticket type first.'}, status=400)
        profile.save()
        _conference_audit(
            request, 'conference.profile_updated', event, f'Updated conference settings for {event.title}',
            entity_type='ConferenceProfile', entity_id=profile.id, before=before,
            after={'programme_published': profile.programme_published,
                   'student_application_enabled': profile.student_application_enabled,
                   'student_ticket_type_id': profile.student_ticket_type_id},
        )
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceDaysView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        get_or_create_profile(event)
        raw_date = request.data.get('date')
        date = parse_date(str(raw_date)[:10]) if raw_date else None
        if not date:
            return Response({'detail': 'Choose a date.'}, status=400)
        day = ConferenceDay.objects.create(
            event=event, date=date,
            label=str(request.data.get('label') or '').strip()[:120],
            sort_order=_int(request.data.get('sort_order'), event.conference_days.count()),
        )
        return Response({**_organizer_conference_payload(event), 'created_day_id': day.id}, status=201)


class OrganizerConferenceDayDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        day = ConferenceDay.objects.filter(pk=pk, event=event).first()
        if not day:
            return Response({'detail': 'Day not found.'}, status=404)
        if 'date' in request.data:
            parsed = parse_date(str(request.data.get('date') or '')[:10])
            if not parsed:
                return Response({'detail': 'Choose a valid date.'}, status=400)
            day.date = parsed
        if 'label' in request.data:
            day.label = str(request.data.get('label') or '').strip()[:120]
        if 'sort_order' in request.data:
            day.sort_order = max(0, _int(request.data.get('sort_order'), day.sort_order))
        day.save()
        return Response(_organizer_conference_payload(event))

    def delete(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        day = ConferenceDay.objects.filter(pk=pk, event=event).first()
        if not day:
            return Response({'detail': 'Day not found.'}, status=404)
        day.delete()
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceRoomsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        get_or_create_profile(event)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        if not name:
            return Response({'detail': 'Enter a room name.'}, status=400)
        if event.conference_rooms.filter(name__iexact=name).exists():
            return Response({'detail': 'That room already exists.'}, status=400)
        ConferenceRoom.objects.create(
            event=event, name=name[:120],
            capacity=max(0, _int(request.data.get('capacity'), 0)),
            sort_order=_int(request.data.get('sort_order'), event.conference_rooms.count()),
        )
        return Response(_organizer_conference_payload(event), status=201)


class OrganizerConferenceRoomDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        room = ConferenceRoom.objects.filter(pk=pk, event=event).first()
        if not room:
            return Response({'detail': 'Room not found.'}, status=404)
        if 'name' in request.data:
            name = ' '.join(str(request.data.get('name') or '').split()).strip()
            if not name:
                return Response({'detail': 'Enter a room name.'}, status=400)
            room.name = name[:120]
        if 'capacity' in request.data:
            room.capacity = max(0, _int(request.data.get('capacity'), room.capacity))
        if 'sort_order' in request.data:
            room.sort_order = max(0, _int(request.data.get('sort_order'), room.sort_order))
        room.save()
        return Response(_organizer_conference_payload(event))

    def delete(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        room = ConferenceRoom.objects.filter(pk=pk, event=event).first()
        if not room:
            return Response({'detail': 'Room not found.'}, status=404)
        room.delete()
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceSpeakersView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        get_or_create_profile(event)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        if len(name) < 2:
            return Response({'detail': 'Enter the speaker’s name.'}, status=400)
        email = str(request.data.get('email') or '').strip().lower()
        speaker = ConferenceSpeaker.objects.create(
            event=event, name=name[:180],
            role=str(request.data.get('role') or '').strip()[:180],
            company=str(request.data.get('company') or '').strip()[:180],
            bio=str(request.data.get('bio') or '').strip()[:3000],
            photo_url=str(request.data.get('photo_url') or '').strip()[:600],
            slides_url=str(request.data.get('slides_url') or '').strip()[:600],
            slides_public=_bool(request.data.get('slides_public'), True),
            email=email[:254],
            private_token=new_token(),
            sort_order=_int(request.data.get('sort_order'), event.conference_speakers.count()),
        )
        return Response(_organizer_conference_payload(event), status=201)


class OrganizerConferenceSpeakerDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        speaker = ConferenceSpeaker.objects.filter(pk=pk, event=event).first()
        if not speaker:
            return Response({'detail': 'Speaker not found.'}, status=404)
        if 'name' in request.data:
            name = ' '.join(str(request.data.get('name') or '').split()).strip()
            if len(name) < 2:
                return Response({'detail': 'Enter the speaker’s name.'}, status=400)
            speaker.name = name[:180]
        for field in ('role', 'company', 'bio', 'photo_url', 'slides_url'):
            if field in request.data:
                val = str(request.data.get(field) or '').strip()
                setattr(speaker, field, val[:600] if field.endswith('_url') else val[:3000])
        if 'email' in request.data:
            speaker.email = str(request.data.get('email') or '').strip().lower()[:254]
        if 'slides_public' in request.data:
            speaker.slides_public = _bool(request.data.get('slides_public'), True)
        if 'sort_order' in request.data:
            speaker.sort_order = max(0, _int(request.data.get('sort_order'), speaker.sort_order))
        speaker.save()
        return Response(_organizer_conference_payload(event))

    def delete(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        speaker = ConferenceSpeaker.objects.filter(pk=pk, event=event).first()
        if not speaker:
            return Response({'detail': 'Speaker not found.'}, status=404)
        speaker.delete()
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceSpeakerInviteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        speaker = ConferenceSpeaker.objects.filter(pk=pk, event=event).first()
        if not speaker:
            return Response({'detail': 'Speaker not found.'}, status=404)
        if not speaker.email:
            return Response({'detail': 'Add an email address for this speaker first.'}, status=400)
        link = frontend_url(f'/conferences/speaker/{speaker.private_token}')
        try:
            _send_and_log_email(
                f'Your speaker page for {event.title}',
                '\n'.join([
                    f'Hi {speaker.name},', '',
                    f'You are speaking at {event.title} on CirclePass.',
                    'Open your private link to add your photo, bio and slides:', '',
                    link, '', 'CirclePass',
                ]),
                [speaker.email],
            )
        except Exception:
            pass
        _conference_audit(request, 'conference.speaker_invited', event, f'Emailed speaker link to {speaker.name}', entity_type='ConferenceSpeaker', entity_id=speaker.id)
        return Response({'message': f'Speaker link sent to {speaker.email}.'})


class OrganizerConferenceSessionsView(APIView):
    permission_classes = [IsAuthenticated]

    def _validate(self, request, event, session=None):
        updates = {}
        if session is None or 'title' in request.data:
            title = ' '.join(str(request.data.get('title') or '').split()).strip()
            if len(title) < 2:
                return None, 'Enter a session title.'
            updates['title'] = title[:220]
        if session is None or 'description' in request.data:
            updates['description'] = str(request.data.get('description') or '').strip()[:3000]
        if session is None or 'start_time' in request.data:
            start = parse_dt(request.data.get('start_time'))
            if not start:
                return None, 'Choose a start time.'
            updates['start_time'] = start
        if session is None or 'end_time' in request.data:
            end = parse_dt(request.data.get('end_time'))
            if not end:
                return None, 'Choose an end time.'
            updates['end_time'] = end
        start = updates.get('start_time', session.start_time if session else None)
        end = updates.get('end_time', session.end_time if session else None)
        if start and end and end <= start:
            return None, 'The session must end after it starts.'
        if session is None or 'day_id' in request.data:
            raw = request.data.get('day_id')
            if raw in (None, '', 0, '0'):
                updates['day'] = None
            else:
                day = event.conference_days.filter(pk=_int(raw, 0)).first()
                if not day:
                    return None, 'Choose a day from this event.'
                updates['day'] = day
        if session is None or 'room_id' in request.data:
            raw = request.data.get('room_id')
            if raw in (None, '', 0, '0'):
                updates['room'] = None
            else:
                room = event.conference_rooms.filter(pk=_int(raw, 0)).first()
                if not room:
                    return None, 'Choose a room from this event.'
                updates['room'] = room
        if session is None or 'capacity' in request.data:
            updates['capacity'] = max(0, _int(request.data.get('capacity'), 0))
        if session is None or 'is_workshop' in request.data:
            updates['is_workshop'] = _bool(request.data.get('is_workshop'), False)
        if session is None or 'sort_order' in request.data:
            updates['sort_order'] = max(0, _int(request.data.get('sort_order'), session.sort_order if session else event.conference_sessions.count()))
        room = updates.get('room', session.room if session else None)
        if room and start and end:
            overlap = ConferenceSession.objects.filter(
                event=event, room=room, start_time__lt=end, end_time__gt=start,
            )
            if session:
                overlap = overlap.exclude(pk=session.pk)
            conflict = overlap.first()
            if conflict:
                return None, f'{room.name} is already used by “{conflict.title}” at that time.'
        return updates, None

    def post(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        updates, message = self._validate(request, event, session=None)
        if message:
            return Response({'detail': message}, status=400)
        get_or_create_profile(event)
        speaker_ids = request.data.get('speaker_ids') or []
        valid_speakers = set(
            event.conference_speakers.filter(pk__in=[_int(x, 0) for x in speaker_ids]).values_list('id', flat=True)
        ) if isinstance(speaker_ids, list) else set()
        session = ConferenceSession.objects.create(event=event, **updates)
        if valid_speakers:
            session.speakers.set(list(valid_speakers))
        return Response(_organizer_conference_payload(event), status=201)


class OrganizerConferenceSessionDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        session = ConferenceSession.objects.filter(pk=pk, event=event).first()
        if not session:
            return Response({'detail': 'Session not found.'}, status=404)
        updates, message = OrganizerConferenceSessionsView._validate(self, request, event, session=session)
        if message:
            return Response({'detail': message}, status=400)
        for key, value in updates.items():
            setattr(session, key, value)
        session.save()
        if 'speaker_ids' in request.data:
            speaker_ids = request.data.get('speaker_ids') or []
            if isinstance(speaker_ids, list):
                valid = event.conference_speakers.filter(pk__in=[_int(x, 0) for x in speaker_ids])
                session.speakers.set(list(valid))
        return Response(_organizer_conference_payload(event))

    def delete(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        session = ConferenceSession.objects.filter(pk=pk, event=event).first()
        if not session:
            return Response({'detail': 'Session not found.'}, status=404)
        session.delete()
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceSponsorsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        get_or_create_profile(event)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        if len(name) < 2:
            return Response({'detail': 'Enter the sponsor name.'}, status=400)
        ConferenceSponsor.objects.create(
            event=event, name=name[:180],
            logo_url=str(request.data.get('logo_url') or '').strip()[:600],
            level=str(request.data.get('level') or 'Partner').strip()[:60],
            tagline=str(request.data.get('tagline') or '').strip()[:255],
            link_url=str(request.data.get('link_url') or '').strip()[:600],
            sort_order=_int(request.data.get('sort_order'), event.conference_sponsors.count()),
            is_visible=_bool(request.data.get('is_visible'), True),
        )
        return Response(_organizer_conference_payload(event), status=201)


class OrganizerConferenceSponsorDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        sponsor = ConferenceSponsor.objects.filter(pk=pk, event=event).first()
        if not sponsor:
            return Response({'detail': 'Sponsor not found.'}, status=404)
        if 'name' in request.data:
            name = ' '.join(str(request.data.get('name') or '').split()).strip()
            if len(name) < 2:
                return Response({'detail': 'Enter the sponsor name.'}, status=400)
            sponsor.name = name[:180]
        for field in ('logo_url', 'level', 'tagline', 'link_url'):
            if field in request.data:
                setattr(sponsor, field, str(request.data.get(field) or '').strip()[:600 if field.endswith('_url') else 255])
        if 'sort_order' in request.data:
            sponsor.sort_order = max(0, _int(request.data.get('sort_order'), sponsor.sort_order))
        if 'is_visible' in request.data:
            sponsor.is_visible = _bool(request.data.get('is_visible'), True)
        sponsor.save()
        return Response(_organizer_conference_payload(event))

    def delete(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        sponsor = ConferenceSponsor.objects.filter(pk=pk, event=event).first()
        if not sponsor:
            return Response({'detail': 'Sponsor not found.'}, status=404)
        sponsor.delete()
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceApplicationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        application = ConferenceTicketApplication.objects.select_related('ticket_type').filter(
            pk=pk, event=event
        ).first()
        if not application:
            return Response({'detail': 'Application not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'approve':
            if application.status == 'APPROVED':
                return Response({'detail': 'This application was already approved.'}, status=400)
            tt = application.ticket_type
            profile = ConferenceProfile.objects.filter(event=event).first()
            if not tt and profile:
                tt = profile.student_ticket_type
            with transaction.atomic():
                application.status = 'APPROVED'
                application.reviewed_at = timezone.now()
                application.reviewed_by = request.user
                invitation = PrivateInvitation.objects.create(
                    event=event, name=application.name, email=application.email,
                    token=new_token(), allowance=1, status='PENDING',
                )
                if tt:
                    invitation.ticket_types.set([tt])
                application.invitation = invitation
                application.save()
            link = frontend_url(f'/events/{event.slug}?invite={invitation.token}')
            try:
                _send_and_log_email(
                    f'Your student ticket for {event.title} was approved',
                    '\n'.join([
                        f'Hi {application.name},', '',
                        f'Your student application for {event.title} was approved.',
                        'Use this private link with your email to choose your ticket and pay:', '',
                        link, '', 'CirclePass',
                    ]),
                    [application.email],
                )
            except Exception:
                pass
            _conference_audit(request, 'conference.application_approved', event, f'Approved student application for {application.name}', entity_type='ConferenceTicketApplication', entity_id=application.id)
        elif action == 'reject':
            application.status = 'REJECTED'
            application.reviewed_at = timezone.now()
            application.reviewed_by = request.user
            application.save(update_fields=['status', 'reviewed_at', 'reviewed_by'])
            try:
                _send_and_log_email(
                    f'Update on your student application for {event.title}',
                    '\n'.join([
                        f'Hi {application.name},', '',
                        f'Your student application for {event.title} was not accepted.',
                        '', 'CirclePass',
                    ]),
                    [application.email],
                )
            except Exception:
                pass
            _conference_audit(request, 'conference.application_rejected', event, f'Declined student application for {application.name}', entity_type='ConferenceTicketApplication', entity_id=application.id)
        else:
            return Response({'detail': 'Choose approve or reject.'}, status=400)
        return Response(_organizer_conference_payload(event))


class OrganizerConferencePollsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, event_id, session_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        session = ConferenceSession.objects.filter(pk=session_id, event=event).first()
        if not session:
            return Response({'detail': 'Session not found.'}, status=404)
        question = str(request.data.get('question') or '').strip()
        raw_options = request.data.get('options') or []
        if isinstance(raw_options, str):
            raw_options = [x for x in raw_options.splitlines() if x.strip()]
        options = [str(x).strip()[:180] for x in raw_options if str(x).strip()][:10]
        if not question:
            return Response({'detail': 'Enter the poll question.'}, status=400)
        if len(options) < 2:
            return Response({'detail': 'Add at least two answers.'}, status=400)
        with transaction.atomic():
            session.polls.filter(is_active=True).update(is_active=False, closed_at=timezone.now())
            poll = ConferencePoll.objects.create(session=session, question=question[:255], is_active=True)
            for idx, text in enumerate(options):
                ConferencePollOption.objects.create(poll=poll, text=text, sort_order=idx)
        return Response(_organizer_conference_payload(event), status=201)


class OrganizerConferencePollDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        poll = ConferencePoll.objects.select_related('session').filter(pk=pk, session__event=event).first()
        if not poll:
            return Response({'detail': 'Poll not found.'}, status=404)
        if 'is_active' in request.data:
            active = _bool(request.data.get('is_active'), False)
            poll.is_active = active
            poll.closed_at = None if active else timezone.now()
            poll.save(update_fields=['is_active', 'closed_at'])
        return Response(_organizer_conference_payload(event))

    def delete(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        poll = ConferencePoll.objects.filter(pk=pk, session__event=event).first()
        if not poll:
            return Response({'detail': 'Poll not found.'}, status=404)
        poll.delete()
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceQuestionDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, event_id, pk):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        question = ConferenceSessionQuestion.objects.select_related('session').filter(
            pk=pk, session__event=event
        ).first()
        if not question:
            return Response({'detail': 'Question not found.'}, status=404)
        status_value = str(request.data.get('status') or '').upper()
        if status_value not in ('OPEN', 'ANSWERED', 'HIDDEN'):
            return Response({'detail': 'Choose Open, Answered or Hidden.'}, status=400)
        question.status = status_value
        question.save(update_fields=['status'])
        return Response(_organizer_conference_payload(event))


class OrganizerConferenceLiveView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        live = ConferenceLiveState.objects.filter(event=event).first()
        return Response(_live_state_dict(event, live, organizer=True))

    def patch(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        live, _ = ConferenceLiveState.objects.get_or_create(event=event)
        if 'mode' in request.data:
            mode = str(request.data.get('mode') or 'NOW_NEXT').upper()
            if mode not in dict(ConferenceLiveState.MODE_CHOICES):
                return Response({'detail': 'Choose a valid screen mode.'}, status=400)
            live.mode = mode
        if 'message_text' in request.data:
            live.message_text = str(request.data.get('message_text') or '').strip()[:400]
        if 'session_id' in request.data:
            raw = request.data.get('session_id')
            live.session = event.conference_sessions.filter(pk=_int(raw, 0)).first() if raw not in (None, '', 0, '0') else None
        if 'question_id' in request.data:
            raw = request.data.get('question_id')
            live.question = ConferenceSessionQuestion.objects.filter(
                pk=_int(raw, 0), session__event=event
            ).first() if raw not in (None, '', 0, '0') else None
        if 'poll_id' in request.data:
            raw = request.data.get('poll_id')
            live.poll = ConferencePoll.objects.filter(
                pk=_int(raw, 0), session__event=event
            ).first() if raw not in (None, '', 0, '0') else None
        live.save()
        return Response(_live_state_dict(event, live, organizer=True))


class OrganizerConferenceReportView(APIView):
    permission_classes = [IsAuthenticated]

    def _report(self, event):
        now = timezone.now()
        sessions = list(event.conference_sessions.prefetch_related('ratings', 'plans', 'questions'))
        tickets_sold = Ticket.objects.filter(order__event=event, order__status='COMPLETED').exclude(status='INVALIDATED').count()
        checked_in = Ticket.objects.filter(order__event=event, status='USED').count()
        ratings = ConferenceSessionRating.objects.filter(session__event=event)
        avg = ratings.aggregate(v=Avg('rating'))['v']
        questions_count = ConferenceSessionQuestion.objects.filter(session__event=event).count()
        people_met = CommunityMember.objects.filter(community__events__event=event).values('email').distinct().count() if CommunityEvent.objects.filter(event=event).exists() else 0
        session_rows = []
        for s in sessions:
            s_avg = s.ratings.aggregate(v=Avg('rating'))['v']
            session_rows.append({
                'id': s.id, 'title': s.title, 'start_time': s.start_time, 'end_time': s.end_time,
                'room_name': s.room.name if s.room else '',
                'rating': round(float(s_avg), 1) if s_avg else None,
                'ratings_count': s.ratings.count(),
                'plans_count': s.plans.count(),
                'capacity': s.capacity,
                'is_full': bool(s.capacity and s.plans.count() >= s.capacity),
                'questions_count': s.questions.count(),
                'top_question': _question_dict(s.questions.exclude(status='HIDDEN').order_by('-votes_count').first()) if s.questions.exclude(status='HIDDEN').exists() else None,
            })
        comments = [
            {'session': r.session.title, 'rating': r.rating, 'comment': r.comment}
            for r in ratings.exclude(comment='').select_related('session').order_by('-created_at')[:20]
        ]
        # Ratings count / questions asked / check-in rate and simple next-time notes computed from real data.
        full_sessions = [s for s in session_rows if s['is_full']]
        low_sessions = [s for s in session_rows if s['rating'] is not None and s['rating'] < 4]
        notes = []
        if full_sessions:
            notes.append(f"Run again: {', '.join(s['title'] for s in full_sessions[:3])} filled up.")
        if low_sessions:
            notes.append(f"Lower-rated sessions to review: {', '.join(s['title'] for s in low_sessions[:3])}.")
        if checked_in and tickets_sold:
            rate = round((checked_in / tickets_sold) * 100)
            notes.append(f'{rate}% of ticket holders checked in.')
        if questions_count:
            notes.append(f'{questions_count} attendee questions were asked.')
        return {
            'event': {'id': event.id, 'title': event.title, 'slug': event.slug,
                      'start_time': event.start_time, 'end_time': event.end_time},
            'summary': {'tickets_sold': tickets_sold, 'checked_in': checked_in,
                        'check_in_percent': round((checked_in / tickets_sold) * 100) if tickets_sold else 0,
                        'average_rating': round(float(avg), 1) if avg else None,
                        'questions_asked': questions_count, 'people_met': people_met,
                        'sessions': len(sessions)},
            'sessions': session_rows,
            'notes': notes,
            'comments': comments,
            'generated_at': now,
        }

    def get(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        report = self._report(event)
        fmt = (request.query_params.get('format') or '').lower()
        if fmt == 'csv':
            out = io.StringIO()
            out.write('\ufeff')
            writer = csv.writer(out)
            writer.writerow(['Session', 'Start', 'End', 'Room', 'Plans', 'Capacity', 'Rating', 'Ratings', 'Questions'])
            for s in report['sessions']:
                writer.writerow([
                    s['title'], s['start_time'], s['end_time'], s['room_name'],
                    s['plans_count'], s['capacity'], s['rating'] or '', s['ratings_count'], s['questions_count'],
                ])
            resp = HttpResponse(out.getvalue(), content_type='text/csv; charset=utf-8')
            resp['Content-Disposition'] = f'attachment; filename="conference-report-{event.slug}.csv"'
            return resp
        return Response(report)


class OrganizerConferenceBadgesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, event_id):
        event, error = _manage_event(request, event_id)
        if error:
            return error
        tickets = list(
            Ticket.objects.filter(order__event=event, order__status='COMPLETED')
            .exclude(status='INVALIDATED').select_related('order', 'ticket_type')
            .order_by('attendee_name', 'id')
        )
        rows = []
        for t in tickets:
            name = (t.attendee_name or t.order.guest_name or t.attendee_email
                    or t.order.guest_email or 'Guest').strip()
            rows.append({
                'id': t.id,
                'name': name,
                'email': t.attendee_email or t.order.guest_email or '',
                'ticket_name': t.ticket_type.name if t.ticket_type else '',
                'qr_token': t.qr_token,
                'checked_in': t.status == 'USED',
                'code': t.qr_token[-8:].upper(),
            })
        return Response({
            'event': {'id': event.id, 'title': event.title, 'slug': event.slug,
                      'start_time': event.start_time, 'end_time': event.end_time},
            'badges': rows,
        })


# ---------------------------------------------------------------------------
# Organizer APIs - Communities & Recurring series
# ---------------------------------------------------------------------------
class OrganizerCommunityListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        org = OrganizerProfile.objects.filter(user=user).first()
        if getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN') or not org:
            return Response({'detail': 'Organiser account required.'}, status=403)
        communities = Community.objects.filter(organizer=org).select_related('organizer')
        return Response({
            'results': [_organizer_community_payload(c) for c in communities[:100]],
            'events': _organizer_event_options(user),
            'enabled': communities_is_enabled(),
        })

    def post(self, request):
        user = request.user
        org = OrganizerProfile.objects.filter(user=user).first()
        if getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN') or not org:
            return Response({'detail': 'Organiser account required.'}, status=403)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        if len(name) < 2:
            return Response({'detail': 'Enter a community name.'}, status=400)
        community = Community.objects.create(
            organizer=org, name=name[:180],
            slug=unique_slug(Community, name, 'community'),
            description=str(request.data.get('description') or '').strip()[:3000],
            cover_image=str(request.data.get('cover_image') or '').strip()[:600],
            city=str(request.data.get('city') or '').strip()[:100],
            state=str(request.data.get('state') or '').strip()[:100],
            venue_name=str(request.data.get('venue_name') or '').strip()[:255],
        )
        return Response(_organizer_community_payload(community), status=201)


class OrganizerCommunityDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, pk):
        user = request.user
        org = OrganizerProfile.objects.filter(user=user).first()
        if getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN') or not org:
            return None, Response({'detail': 'Organiser account required.'}, status=403)
        community = Community.objects.select_related('organizer').filter(pk=pk, organizer=org).first()
        if not community:
            return None, Response({'detail': 'Community not found.'}, status=404)
        return community, None

    def get(self, request, pk):
        community, error = self._get(request, pk)
        if error:
            return error
        return Response(_organizer_community_payload(community))

    def patch(self, request, pk):
        community, error = self._get(request, pk)
        if error:
            return error
        for field, limit in (('name', 180), ('description', 3000), ('cover_image', 600),
                             ('city', 100), ('state', 100), ('venue_name', 255)):
            if field in request.data:
                value = str(request.data.get(field) or '').strip()
                if field == 'name':
                    value = ' '.join(value.split())
                    if len(value) < 2:
                        return Response({'detail': 'Enter a community name.'}, status=400)
                setattr(community, field, value[:limit])
        if 'status' in request.data and str(request.data.get('status')).upper() in ('ACTIVE', 'CLOSED'):
            # organisers may pause/close their own community, not hide/moderate it
            community.status = 'ACTIVE' if str(request.data.get('status')).upper() == 'ACTIVE' else 'CLOSED'
        if 'event_ids' in request.data:
            raw_ids = request.data.get('event_ids') or []
            if not isinstance(raw_ids, list):
                raw_ids = []
            wanted = []
            for raw in raw_ids:
                event = Event.objects.select_related('organizer').filter(pk=_int(raw, 0)).first()
                if not event or not user_can_manage_event(request.user, event):
                    return Response({'detail': 'One of those events cannot be linked.'}, status=400)
                other = CommunityEvent.objects.filter(event=event).exclude(community=community).first()
                if other:
                    return Response({'detail': f'“{event.title}” is already linked to another community.'}, status=400)
                wanted.append(event)
            CommunityEvent.objects.filter(community=community).exclude(event__in=wanted).delete()
            for event in wanted:
                CommunityEvent.objects.get_or_create(community=community, event=event)
        community.save()
        return Response(_organizer_community_payload(community))

    def delete(self, request, pk):
        community, error = self._get(request, pk)
        if error:
            return error
        community.delete()
        return Response({'message': 'Community removed.'})


class OrganizerSeriesListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        org = OrganizerProfile.objects.filter(user=user).first()
        if getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN') or not org:
            return Response({'detail': 'Organiser account required.'}, status=403)
        series = EventSeries.objects.filter(organizer=org).select_related('organizer')
        return Response({
            'results': [_organizer_series_payload(s) for s in series[:100]],
            'events': _organizer_event_options(user),
            'enabled': recurring_is_enabled(),
        })

    def post(self, request):
        user = request.user
        org = OrganizerProfile.objects.filter(user=user).first()
        if getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN') or not org:
            return Response({'detail': 'Organiser account required.'}, status=403)
        title = ' '.join(str(request.data.get('title') or '').split()).strip()
        if len(title) < 2:
            return Response({'detail': 'Enter a series title.'}, status=400)
        series = EventSeries.objects.create(
            organizer=org, title=title[:180],
            slug=unique_slug(EventSeries, title, 'series'),
            description=str(request.data.get('description') or '').strip()[:3000],
            cover_image=str(request.data.get('cover_image') or '').strip()[:600],
        )
        return Response(_organizer_series_payload(series), status=201)


class OrganizerSeriesDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, pk):
        user = request.user
        org = OrganizerProfile.objects.filter(user=user).first()
        if getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN') or not org:
            return None, Response({'detail': 'Organiser account required.'}, status=403)
        series = EventSeries.objects.select_related('organizer').filter(pk=pk, organizer=org).first()
        if not series:
            return None, Response({'detail': 'Series not found.'}, status=404)
        return series, None

    def get(self, request, pk):
        series, error = self._get(request, pk)
        if error:
            return error
        return Response(_organizer_series_payload(series))

    def patch(self, request, pk):
        series, error = self._get(request, pk)
        if error:
            return error
        for field, limit in (('title', 180), ('description', 3000), ('cover_image', 600)):
            if field in request.data:
                value = str(request.data.get(field) or '').strip()
                if field == 'title':
                    value = ' '.join(value.split())
                    if len(value) < 2:
                        return Response({'detail': 'Enter a series title.'}, status=400)
                setattr(series, field, value[:limit])
        if 'status' in request.data and str(request.data.get('status')).upper() in ('ACTIVE', 'ARCHIVED'):
            series.status = str(request.data.get('status')).upper()
        if 'event_ids' in request.data:
            raw_ids = request.data.get('event_ids') or []
            if not isinstance(raw_ids, list):
                raw_ids = []
            wanted = []
            for raw in raw_ids:
                event = Event.objects.select_related('organizer').filter(pk=_int(raw, 0)).first()
                if not event or not user_can_manage_event(request.user, event):
                    return Response({'detail': 'One of those events cannot be linked.'}, status=400)
                other = EventSeriesItem.objects.filter(event=event).exclude(series=series).first()
                if other:
                    return Response({'detail': f'“{event.title}” is already in another series.'}, status=400)
                wanted.append(event)
            EventSeriesItem.objects.filter(series=series).exclude(event__in=wanted).delete()
            for idx, event in enumerate(wanted):
                EventSeriesItem.objects.update_or_create(
                    event=event, defaults={'series': series, 'sort_order': idx}
                )
        series.save()
        return Response(_organizer_series_payload(series))

    def delete(self, request, pk):
        series, error = self._get(request, pk)
        if error:
            return error
        series.delete()
        return Response({'message': 'Series removed.'})


# ---------------------------------------------------------------------------
# Admin APIs
# ---------------------------------------------------------------------------
class AdminFeaturesView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        setting = __import__('core.models', fromlist=['PlatformSetting']).PlatformSetting.get_solo()
        return Response({
            'voting_enabled': bool(setting.voting_enabled),
            'conferences_enabled': bool(setting.conferences_enabled),
            'communities_enabled': bool(setting.communities_enabled),
            'recurring_events_enabled': bool(setting.recurring_events_enabled),
            'circle_match_enabled': bool(setting.circle_match_enabled),
            'circle_score_enabled': bool(setting.circle_score_enabled),
            'circle_ai_enabled': bool(setting.circle_ai_enabled),
            'circle_ai_key_ready': bool(__import__('core.utils.circle_ai', fromlist=['ai_available']).ai_available()),
            'updated_at': setting.updated_at,
        })

    def patch(self, request):
        if not is_admin_user(request.user) or _admin_role(request.user) != 'SUPER_ADMIN':
            return Response({'detail': 'Only Super admins can change feature switches.'}, status=403)
        from core.models import PlatformSetting
        setting = PlatformSetting.get_solo()
        fields = ('voting_enabled', 'conferences_enabled', 'communities_enabled', 'recurring_events_enabled', 'circle_match_enabled', 'circle_score_enabled', 'circle_ai_enabled')
        before = {f: bool(getattr(setting, f)) for f in fields}
        if not any(f in request.data for f in fields):
            return Response({'detail': 'Send at least one feature switch.'}, status=400)
        for field in fields:
            if field in request.data:
                setattr(setting, field, _bool(request.data.get(field), False))
        setting.updated_by = request.user
        setting.save()
        after = {f: bool(getattr(setting, f)) for f in fields}
        log_audit(request.user, action='settings.features', entity_type='PlatformSetting',
                  entity_id=setting.pk, summary='Updated feature switches', before=before,
                  after=after, request=request)
        return Response({
            **after,
            'circle_ai_key_ready': bool(__import__('core.utils.circle_ai', fromlist=['ai_available']).ai_available()),
            'updated_at': setting.updated_at,
        })


class AdminConferenceListView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        qs = Event.objects.select_related('organizer__user', 'venue', 'category').filter(
            Q(conference__isnull=False) | Q(category__slug='conference')
        ).distinct()
        filter_key = (request.query_params.get('filter') or 'all').lower()
        q = (request.query_params.get('q') or '').strip()
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(organizer__company_name__icontains=q) | Q(slug__icontains=q))
        if filter_key == 'published':
            qs = qs.filter(status__in=['PUBLISHED', 'LIVE'])
        elif filter_key == 'draft':
            qs = qs.filter(status='DRAFT')
        elif filter_key == 'hidden':
            qs = qs.filter(is_hidden=True)
        elif filter_key == 'cancelled':
            qs = qs.filter(status='CANCELLED')
        featured_ids = set(FeaturedEvent.objects.values_list('event_id', flat=True))
        rows = []
        for event in qs.order_by('-start_time', '-id')[:150]:
            tickets_sold = Ticket.objects.filter(order__event=event, order__status='COMPLETED').exclude(status='INVALIDATED').count()
            rows.append({
                'id': event.id, 'title': event.title, 'slug': event.slug,
                'organizer_id': event.organizer_id,
                'organizer_name': event.organizer.company_name,
                'start_time': event.start_time, 'end_time': event.end_time,
                'status': event.status, 'is_hidden': event.is_hidden,
                'is_featured': event.id in featured_ids,
                'going': tickets_sold,
                'sessions_count': event.conference_sessions.count(),
                'sponsors_count': event.conference_sponsors.count(),
                'category_name': event.category.name if event.category else '',
                'public_url': frontend_url(f'/e/{event.slug}'),
            })
        all_qs = Event.objects.filter(Q(conference__isnull=False) | Q(category__slug='conference')).distinct()
        return Response({
            'results': rows, 'count': len(rows),
            'stats': {
                'conferences': all_qs.count(),
                'delegates': Ticket.objects.filter(order__event__in=all_qs, order__status='COMPLETED').exclude(status='INVALIDATED').count(),
                'sessions': ConferenceSession.objects.filter(event__in=all_qs).count(),
                'sponsors': ConferenceSponsor.objects.filter(event__in=all_qs).count(),
            },
            'roles': {'can_manage': _can_manage_content(request.user)},
        })


class AdminConferenceExportView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        out = io.StringIO()
        out.write('\ufeff')
        writer = csv.writer(out)
        writer.writerow(['Event', 'Organiser', 'Start', 'Status', 'Hidden', 'Going', 'Sessions', 'Sponsors'])
        for event in Event.objects.filter(Q(conference__isnull=False) | Q(category__slug='conference')).distinct():
            writer.writerow([
                event.title, event.organizer.company_name, event.start_time or '',
                event.status, 'Yes' if event.is_hidden else 'No',
                Ticket.objects.filter(order__event=event, order__status='COMPLETED').exclude(status='INVALIDATED').count(),
                event.conference_sessions.count(), event.conference_sponsors.count(),
            ])
        resp = HttpResponse(out.getvalue(), content_type='text/csv; charset=utf-8')
        resp['Content-Disposition'] = 'attachment; filename="conferences.csv"'
        return resp


class AdminConferenceActionView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, event_id):
        if not _can_manage_content(request.user):
            return Response({'detail': 'Only Super or Content admins can manage conferences.'}, status=403)
        event = Event.objects.select_related('organizer').filter(pk=event_id).first()
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        before = {'is_hidden': event.is_hidden, 'status': event.status}
        if action == 'hide':
            event.is_hidden = True
            event.save(update_fields=['is_hidden'])
        elif action == 'unhide':
            event.is_hidden = False
            event.save(update_fields=['is_hidden'])
        elif action == 'feature':
            FeaturedEvent.objects.get_or_create(event=event, defaults={'order': 0})
        elif action == 'unfeature':
            FeaturedEvent.objects.filter(event=event).delete()
        else:
            return Response({'detail': 'Unknown action.'}, status=400)
        log_audit(request.user, action=f'conference.{action}', entity_type='Event', entity_id=event.id,
                  summary=f'{action} conference {event.title}', before=before,
                  after={'is_hidden': event.is_hidden, 'status': event.status}, request=request)
        featured = FeaturedEvent.objects.filter(event=event).exists()
        return Response({
            'id': event.id, 'title': event.title, 'slug': event.slug,
            'status': event.status, 'is_hidden': event.is_hidden,
            'is_featured': featured,
            'organizer_name': event.organizer.company_name,
            'organizer_id': event.organizer_id,
            'going': Ticket.objects.filter(order__event=event, order__status='COMPLETED').exclude(status='INVALIDATED').count(),
            'sessions_count': event.conference_sessions.count(),
            'sponsors_count': event.conference_sponsors.count(),
            'public_url': frontend_url(f'/e/{event.slug}'),
        })


class AdminCommunityListView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        qs = Community.objects.select_related('organizer__user')
        filter_key = (request.query_params.get('filter') or 'all').lower()
        q = (request.query_params.get('q') or '').strip()
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(organizer__company_name__icontains=q) | Q(slug__icontains=q))
        status_map = {'open': 'ACTIVE', 'reported': 'REPORTED', 'hidden': 'HIDDEN', 'closed': 'CLOSED'}
        if filter_key in status_map:
            qs = qs.filter(status=status_map[filter_key])
        now = timezone.now()
        month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        rows = []
        for community in qs.order_by('-created_at')[:150]:
            events_qs = Event.objects.filter(community_link__community=community)
            rows.append({
                'id': community.id, 'name': community.name, 'slug': community.slug,
                'organizer_id': community.organizer_id,
                'organizer_name': community.organizer.company_name,
                'venue_name': community.venue_name, 'city': community.city,
                'status': community.status, 'report_reason': community.report_reason,
                'member_count': community.members.filter(status='ACTIVE').count(),
                'events_count': events_qs.count(),
                'meetups_this_month': events_qs.filter(start_time__gte=month_start, start_time__lt=month_start + timedelta(days=32)).count(),
                'public_url': frontend_url(f'/communities/{community.slug}'),
                'created_at': community.created_at,
            })
        all_qs = Community.objects.all()
        return Response({
            'results': rows, 'count': len(rows),
            'stats': {
                'communities': all_qs.count(),
                'people': CommunityMember.objects.filter(status='ACTIVE').count(),
                'meetups_this_month': Event.objects.filter(
                    community_link__isnull=False,
                    start_time__gte=month_start, start_time__lt=month_start + timedelta(days=32),
                ).count(),
            },
            'roles': {'can_manage': _can_manage_content(request.user)},
        })


class AdminCommunityExportView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        out = io.StringIO()
        out.write('\ufeff')
        writer = csv.writer(out)
        writer.writerow(['Community', 'Organiser', 'City', 'Status', 'Members', 'Events'])
        for c in Community.objects.select_related('organizer'):
            writer.writerow([
                c.name, c.organizer.company_name, c.city, c.status,
                c.members.filter(status='ACTIVE').count(), c.events.count(),
            ])
        resp = HttpResponse(out.getvalue(), content_type='text/csv; charset=utf-8')
        resp['Content-Disposition'] = 'attachment; filename="communities.csv"'
        return resp


class AdminCommunityActionView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        if not _can_manage_content(request.user):
            return Response({'detail': 'Only Super or Content admins can manage communities.'}, status=403)
        community = Community.objects.select_related('organizer').filter(pk=pk).first()
        if not community:
            return Response({'detail': 'Community not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        reason = str(request.data.get('reason') or '').strip()
        before = {'status': community.status}
        if action == 'report':
            if community.status != 'ACTIVE':
                return Response({'detail': 'Only open communities can be reported.'}, status=400)
            community.status = 'REPORTED'
            community.report_reason = reason or 'Reported for review'
        elif action == 'hide':
            community.status = 'HIDDEN'
            if reason:
                community.report_reason = reason
        elif action in ('restore', 'reopen'):
            community.status = 'ACTIVE'
            community.report_reason = ''
        elif action == 'close':
            community.status = 'CLOSED'
            community.report_reason = reason
        else:
            return Response({'detail': 'Unknown action.'}, status=400)
        community.save(update_fields=['status', 'report_reason', 'updated_at'])
        log_audit(request.user, action=f'community.{action}', entity_type='Community', entity_id=community.id,
                  summary=f'{action} community {community.name}', before=before,
                  after={'status': community.status}, request=request)
        return Response({
            'id': community.id, 'name': community.name, 'slug': community.slug,
            'status': community.status, 'report_reason': community.report_reason,
            'organizer_name': community.organizer.company_name,
            'organizer_id': community.organizer_id,
            'member_count': community.members.filter(status='ACTIVE').count(),
            'events_count': community.events.count(),
            'meetups_this_month': 0,
            'public_url': frontend_url(f'/communities/{community.slug}'),
        })
