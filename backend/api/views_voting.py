"""Voting, nominations, polls: public, organiser and admin APIs."""
import csv
import io
import logging
import re
import uuid
from datetime import datetime

from django.conf import settings
from django.db import transaction
from django.db.models import Q, Sum
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import (
    OrganizerProfile, PlatformSetting, VotingCategory, VotingContest,
    VotingNominee, VotingPackage, VotingSubmission, VotingTransaction,
    VotingVoteAdjustment, VotingWebhookEvent,
)
from core.utils.audit import log_audit
from core.utils.notifications import _send_and_log_email
from core.utils.voting import (
    NOMINATION_COMMISSION_PERCENT, VOTING_FEE_PERCENT, accept_submission,
    activate_submission, create_submission_payment, create_vote_payment,
    fulfill_submission_payment, fulfill_voting_transaction, generate_vote_code,
    new_reference, new_token, record_free_vote, refresh_contest_status,
    results_state, send_nomination_invite, send_results_published,
    send_submission_received, send_voting_open, unique_contest_slug,
    unique_nominee_slug, voting_is_enabled,
)
from .permissions import IsAdmin, is_admin_user

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _parse_dt(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    dt = parse_datetime(str(value))
    if dt and timezone.is_naive(dt):
        dt = timezone.make_aware(dt, timezone.get_current_timezone())
    return dt


def _int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _bool(value, default=False):
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).lower() in ('1', 'true', 'yes', 'on')


def _organizer_for(request):
    if not request.user or not request.user.is_authenticated:
        return None
    if getattr(request.user, 'role', '') not in ('ORGANIZER', 'ADMIN'):
        return None
    return OrganizerProfile.objects.filter(user=request.user).first()


def _organizer_name(contest):
    org = contest.organizer
    return (org.company_name or org.user.get_full_name() or org.user.email or '').strip()


def _public_site_url(path=''):
    base = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    return f'{base}{path}'


def _category_totals(contest, include_hidden=False):
    qs = VotingNominee.objects.filter(contest=contest)
    if not include_hidden:
        qs = qs.filter(status='ACTIVE')
    rows = qs.values('category_id').annotate(total=Sum('votes_count'))
    return {r['category_id']: int(r['total'] or 0) for r in rows}


def _nominee_rank(nominee):
    qs = VotingNominee.objects.filter(category=nominee.category, status='ACTIVE')
    higher = qs.filter(votes_count__gt=nominee.votes_count).count()
    return higher + 1


def _pct(votes, total):
    if not total:
        return 0
    return round((votes / total) * 100, 1)


def _nominee_public(contest, nominee, totals, state):
    show = state['show_votes'] or state['show_results']
    total = totals.get(nominee.category_id, 0)
    return {
        'id': nominee.id,
        'category_id': nominee.category_id,
        'category_name': nominee.category.name,
        'name': nominee.name,
        'slug': nominee.slug,
        'vote_code': nominee.vote_code,
        'bio': nominee.bio,
        'photo_url': nominee.photo_url,
        'flyer_url': nominee.flyer_url,
        'status': nominee.status,
        'public_url': _public_site_url(f'/voting/nominee/{nominee.id}'),
        'votes_count': nominee.votes_count if show else None,
        'percentage': _pct(nominee.votes_count, total) if show else None,
        'position': _nominee_rank(nominee) if show else None,
    }


def _category_public(contest, category, totals, state):
    nominees = list(category.nominees.filter(status='ACTIVE').order_by('-votes_count', 'display_order', 'id'))
    return {
        'id': category.id,
        'name': category.name,
        'description': category.description,
        'total_votes': totals.get(category.id, 0) if (state['show_votes'] or state['show_results']) else None,
        'nominees': [_nominee_public(contest, n, totals, state) for n in nominees],
    }


def _public_contest_card(contest, state=None):
    state = state or results_state(contest)
    totals = _category_totals(contest)
    nominees = list(
        VotingNominee.objects.filter(contest=contest, status='ACTIVE')
        .select_related('category').order_by('-votes_count', 'display_order', 'id')[:2]
    )
    total_votes = sum(totals.values())
    days_left = None
    if contest.voting_ends_at:
        delta = contest.voting_ends_at - timezone.now()
        days_left = max(0, int(delta.total_seconds() // 86400))
    show = state['show_votes'] or state['show_results']
    return {
        'id': contest.id,
        'title': contest.title,
        'slug': contest.slug,
        'contest_type': contest.contest_type or 'Awards',
        'mode': contest.mode,
        'status': contest.status,
        'banner_url': contest.banner_url,
        'flyer_url': contest.flyer_url,
        'organizer_name': _organizer_name(contest),
        'question': contest.question,
        'vote_price_kobo': contest.vote_price_kobo,
        'nomination_fee_kobo': contest.nomination_fee_kobo,
        'is_free': contest.vote_price_kobo == 0,
        'categories_count': contest.categories.count(),
        'nominees_count': VotingNominee.objects.filter(contest=contest, status='ACTIVE').count(),
        'total_votes': total_votes if show else None,
        'days_left': days_left,
        'voting_ends_at': contest.voting_ends_at,
        'nominations_close_at': contest.nominations_close_at,
        'published_at': contest.published_at,
        'cancelled_at': contest.cancelled_at,
        'lead_category': nominees[0].category.name if nominees else '',
        'top_nominees': [_nominee_public(contest, n, totals, state) for n in nominees],
        'show_votes': show,
        'show_results': state['show_results'],
        'voting_open': state['voting_open'],
        'nominations_open': state['nominations_open'],
        'ended': state['ended'],
        'published': state['published'],
    }


def _contest_public_detail(contest):
    state = results_state(contest)
    totals = _category_totals(contest)
    categories = list(contest.categories.order_by('order', 'id'))
    packages = list(contest.packages.filter(is_active=True))
    total_votes = sum(totals.values())
    return {
        'id': contest.id,
        'title': contest.title,
        'slug': contest.slug,
        'description': contest.description,
        'is_free': contest.vote_price_kobo == 0,
        'categories_count': len(categories),
        'created_at': contest.created_at,
        'rules': contest.rules,
        'contest_type': contest.contest_type or 'Awards',
        'mode': contest.mode,
        'status': contest.status,
        'banner_url': contest.banner_url,
        'flyer_url': contest.flyer_url,
        'organizer_name': _organizer_name(contest),
        'organizer_slug': getattr(contest.organizer, 'slug', '') or '',
        'question': contest.question,
        'vote_price_kobo': contest.vote_price_kobo,
        'nomination_fee_kobo': contest.nomination_fee_kobo,
        'fee_bearer': contest.fee_bearer,
        'results_visibility': contest.results_visibility,
        'max_categories_per_entry': contest.max_categories_per_entry,
        'allow_self_nominate': contest.allow_self_nominate,
        'allow_other_nominate': contest.allow_other_nominate,
        'nominee_whatsapp_url': contest.nominee_whatsapp_url,
        'starts_at': contest.starts_at,
        'nominations_close_at': contest.nominations_close_at,
        'voting_starts_at': contest.voting_starts_at,
        'voting_ends_at': contest.voting_ends_at,
        'published_at': contest.published_at,
        'cancelled_at': contest.cancelled_at,
        'suspended_reason': contest.suspended_reason if contest.status == 'SUSPENDED' else '',
        'categories_count': len(categories),
        'nominees_count': VotingNominee.objects.filter(contest=contest, status='ACTIVE').count(),
        'total_votes': total_votes if state['show_votes'] or state['show_results'] else None,
        'vote_price': contest.vote_price_kobo,
        'packages': [
            {'id': p.id, 'name': p.name, 'votes': p.votes, 'price_kobo': p.price_kobo}
            for p in packages
        ],
        'categories': [_category_public(contest, c, totals, state) for c in categories],
        **state,
    }


def _submission_dict(sub):
    return {
        'id': sub.id,
        'mode': sub.mode,
        'name': sub.name,
        'email': sub.email,
        'phone': sub.phone,
        'bio': sub.bio,
        'photo_url': sub.photo_url,
        'flyer_url': sub.flyer_url,
        'answers': sub.answers,
        'category_ids': sub.category_ids,
        'status': sub.status,
        'is_paid': sub.is_paid,
        'private_token': sub.private_token,
        'amount_kobo': sub.amount_kobo,
        'fee_kobo': sub.fee_kobo,
        'total_kobo': sub.total_kobo,
        'payment_reference': sub.payment_reference,
        'payment_access_code': sub.payment_access_code,
        'payment_authorization_url': sub.payment_authorization_url,
        'accepted_at': sub.accepted_at,
        'created_at': sub.created_at,
    }


def _organizer_nominee(n):
    return {
        'id': n.id,
        'contest_id': n.contest_id,
        'category_id': n.category_id,
        'category_name': n.category.name,
        'name': n.name,
        'slug': n.slug,
        'vote_code': n.vote_code,
        'bio': n.bio,
        'photo_url': n.photo_url,
        'flyer_url': n.flyer_url,
        'contact_email': n.contact_email,
        'status': n.status,
        'votes_count': n.votes_count,
        'private_token': n.private_token,
        'created_at': n.created_at,
    }


def _organizer_contest_detail(request, contest):
    refresh_contest_status(contest)
    state = results_state(contest)
    categories = list(contest.categories.order_by('order', 'id'))
    nominees = list(
        contest.nominees.select_related('category').order_by('category__order', '-votes_count', 'display_order', 'id')
    )
    totals = {}
    for n in nominees:
        if n.status == 'ACTIVE':
            totals[n.category_id] = totals.get(n.category_id, 0) + n.votes_count
    tx_success = contest.transactions.filter(status='SUCCESS')
    total_votes = sum(totals.values())
    voters = tx_success.exclude(voter_key='').values('voter_key').distinct().count()
    earned = tx_success.aggregate(s=Sum('organizer_credit_kobo'))['s'] or 0
    paid_voters = tx_success.filter(total_kobo__gt=0).values('voter_key').distinct().count()
    refund_due = tx_success.filter(total_kobo__gt=0).aggregate(s=Sum('total_kobo'))['s'] or 0
    submissions = list(contest.submissions.order_by('-created_at'))
    categories_data = []
    for c in categories:
        c_nominees = [n for n in nominees if n.category_id == c.id]
        categories_data.append({
            'id': c.id,
            'name': c.name,
            'description': c.description,
            'order': c.order,
            'nominees': [
                {**_organizer_nominee(n), 'percentage': _pct(n.votes_count, totals.get(c.id, 0))}
                for n in c_nominees
            ],
        })
    return {
        'id': contest.id,
        'title': contest.title,
        'slug': contest.slug,
        'description': contest.description,
        'rules': contest.rules,
        'contest_type': contest.contest_type,
        'mode': contest.mode,
        'status': contest.status,
        'banner_url': contest.banner_url,
        'flyer_url': contest.flyer_url,
        'question': contest.question,
        'vote_price_kobo': contest.vote_price_kobo,
        'nomination_fee_kobo': contest.nomination_fee_kobo,
        'fee_bearer': contest.fee_bearer,
        'results_visibility': contest.results_visibility,
        'max_categories_per_entry': contest.max_categories_per_entry,
        'allow_self_nominate': contest.allow_self_nominate,
        'allow_other_nominate': contest.allow_other_nominate,
        'nominee_whatsapp_url': contest.nominee_whatsapp_url,
        'starts_at': contest.starts_at,
        'nominations_close_at': contest.nominations_close_at,
        'voting_starts_at': contest.voting_starts_at,
        'voting_ends_at': contest.voting_ends_at,
        'published_at': contest.published_at,
        'cancelled_at': contest.cancelled_at,
        'suspended_reason': contest.suspended_reason,
        'refund_due_kobo': refund_due,
        'public_url': _public_site_url(f'/voting/{contest.slug}'),
        'organizer_name': _organizer_name(contest),
        'stats': {
            'votes': total_votes,
            'voters': voters,
            'earned_kobo': earned,
            'nominees': len([n for n in nominees if n.status == 'ACTIVE']),
            'entries': len(submissions),
            'categories': len(categories),
            'refund_due_kobo': refund_due,
            'paid_voters': paid_voters,
        },
        'categories': categories_data,
        'packages': [
            {'id': p.id, 'name': p.name, 'votes': p.votes, 'price_kobo': p.price_kobo, 'is_active': p.is_active, 'order': p.order}
            for p in contest.packages.all()
        ],
        'submissions': [_submission_dict(s) for s in submissions],
        **state,
    }


def _serialize_for_admin(request, contest):
    data = _organizer_contest_detail(request, contest)
    data['organizer'] = {
        'id': contest.organizer_id,
        'name': _organizer_name(contest),
        'email': contest.organizer.contact_email or contest.organizer.user.email,
    }
    return data


def _validate_contest_payload(request, contest=None, creating=False):
    data = request.data
    errors = []
    updates = {}
    if creating or 'title' in data:
        title = ' '.join(str(data.get('title') or '').split()).strip()
        if not title:
            errors.append('Enter a contest title.')
        updates['title'] = title[:180]
    if creating or 'mode' in data:
        mode = str(data.get('mode') or 'VOTING').upper()
        if mode not in ('VOTING', 'NOMINATIONS_THEN_VOTING', 'NOMINATIONS_ONLY', 'POLL'):
            errors.append('Choose Voting, Nominations then voting, Nominations only or Free poll.')
        updates['mode'] = mode
    if creating or 'contest_type' in data:
        updates['contest_type'] = str(data.get('contest_type') or 'Awards').strip()[:60]
    for field in ('description', 'rules', 'question', 'nominee_whatsapp_url'):
        if creating or field in data:
            updates[field] = str(data.get(field) or '').strip()
    for field in ('banner_url', 'flyer_url'):
        if creating or field in data:
            updates[field] = str(data.get(field) or '').strip()[:600]
    for field in ('vote_price_kobo', 'nomination_fee_kobo'):
        if creating or field in data:
            value = _int(data.get(field), 0)
            if value < 0:
                errors.append('Amounts cannot be negative.')
            updates[field] = max(0, value)
    if creating or 'fee_bearer' in data:
        bearer = str(data.get('fee_bearer') or 'BUYER').upper()
        if bearer not in ('ORGANIZER', 'BUYER'):
            errors.append('Choose who pays the 7% voting fee.')
        updates['fee_bearer'] = bearer
    if creating or 'results_visibility' in data:
        vis = str(data.get('results_visibility') or 'LIVE').upper()
        if vis not in ('LIVE', 'AFTER_END', 'WHEN_I_PUBLISH'):
            errors.append('Choose when results show.')
        updates['results_visibility'] = vis
    if creating or 'max_categories_per_entry' in data:
        updates['max_categories_per_entry'] = max(1, min(20, _int(data.get('max_categories_per_entry'), 1)))
    for field in ('allow_self_nominate', 'allow_other_nominate'):
        if creating or field in data:
            updates[field] = _bool(data.get(field), True)
    for field in ('starts_at', 'nominations_close_at', 'voting_starts_at', 'voting_ends_at'):
        if creating or field in data:
            raw = data.get(field)
            updates[field] = _parse_dt(raw) if raw else None
    mode = updates.get('mode', contest.mode if contest else 'VOTING')
    if mode == 'POLL':
        updates['vote_price_kobo'] = 0
        updates['nomination_fee_kobo'] = 0
        if not (updates.get('question') or (contest.question if contest else '')):
            errors.append('Ask the poll question.')
    if mode == 'NOMINATIONS_ONLY':
        updates['vote_price_kobo'] = 0
    return updates, errors


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------
class VotingConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'enabled': voting_is_enabled()})


class VotingUploadUrlView(APIView):
    """Public image upload URL for nomination photos and flyers."""
    permission_classes = [AllowAny]

    def post(self, request):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        file_type = str(request.data.get('file_type') or '').strip().lower()
        allowed = {
            'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
            'image/webp': 'webp', 'image/gif': 'gif',
        }
        if file_type not in allowed:
            return Response({'detail': 'Use a JPG, PNG, WebP or GIF image.'}, status=400)
        bucket = getattr(settings, 'AWS_STORAGE_BUCKET_NAME', '')
        region = getattr(settings, 'AWS_S3_REGION_NAME', 'us-east-1')
        if not bucket:
            return Response({'detail': 'Image uploads are not configured.'}, status=500)
        try:
            import boto3
            from botocore.config import Config
            ext = allowed[file_type]
            key = f"voting_media/{uuid.uuid4().hex}.{ext}"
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


class VotingPublicListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        if not voting_is_enabled():
            return Response({'enabled': False, 'results': [], 'count': 0})
        tab = (request.query_params.get('tab') or 'vote').lower()
        sort = (request.query_params.get('sort') or 'all').lower()
        q = (request.query_params.get('q') or '').strip()
        qs = VotingContest.objects.select_related('organizer__user').all()
        if tab == 'nominate':
            qs = qs.filter(mode__in=['NOMINATIONS_THEN_VOTING', 'NOMINATIONS_ONLY'], status='NOMINATIONS')
        else:
            qs = qs.filter(
                mode__in=['VOTING', 'NOMINATIONS_THEN_VOTING', 'POLL'],
                status='VOTING',
            )
        if q:
            qs = qs.filter(
                Q(title__icontains=q)
                | Q(organizer__company_name__icontains=q)
                | Q(nominees__name__icontains=q)
                | Q(nominees__vote_code__icontains=q)
            ).distinct()
        if sort == 'ending':
            qs = qs.order_by('voting_ends_at', '-created_at')
        elif sort == 'most':
            qs = qs.annotate(vote_total=Sum('nominees__votes_count')).order_by('-vote_total')
        elif sort == 'free':
            qs = qs.filter(vote_price_kobo=0).order_by('-created_at')
        else:
            qs = qs.order_by('-created_at')
        results = []
        for contest in qs[:80]:
            state = results_state(contest)
            if tab == 'nominate' and not state['nominations_open']:
                continue
            if tab != 'nominate' and not state['voting_open']:
                continue
            card = _public_contest_card(contest, state)
            if q:
                matched = VotingNominee.objects.filter(contest=contest, status='ACTIVE').filter(
                    Q(name__icontains=q) | Q(vote_code__icontains=q)
                ).order_by('-votes_count', 'id')[:5]
                card['matched_nominees'] = [
                    {'id': n.id, 'name': n.name, 'vote_code': n.vote_code,
                     'category_name': n.category.name}
                    for n in matched
                ]
            results.append(card)
        return Response({'enabled': True, 'results': results, 'count': len(results)})


class VotingPublicDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        contest = VotingContest.objects.select_related('organizer__user').filter(slug=slug).first()
        if not contest or contest.status in ('DRAFT', 'PREPARATION'):
            return Response({'detail': 'Contest not found.'}, status=404)
        return Response(_contest_public_detail(contest))


class VotingPublicNomineeDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        nominee = VotingNominee.objects.select_related('contest', 'category').filter(pk=pk).first()
        if not nominee or nominee.status != 'ACTIVE' or nominee.contest.status in ('DRAFT', 'PREPARATION', 'CANCELLED'):
            return Response({'detail': 'Nominee not found.'}, status=404)
        contest = nominee.contest
        state = results_state(contest)
        totals = _category_totals(contest)
        return Response({
            'nominee': _nominee_public(contest, nominee, totals, state),
            'contest': _public_contest_card(contest, state),
            'category': {'id': nominee.category_id, 'name': nominee.category.name},
            'categories': [
                {'id': c.id, 'name': c.name}
                for c in contest.categories.order_by('order', 'id')
            ],
            'packages': [
                {'id': p.id, 'name': p.name, 'votes': p.votes, 'price_kobo': p.price_kobo}
                for p in contest.packages.filter(is_active=True)
            ],
            **state,
        })


class VotingPublicVoteView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        contest = VotingContest.objects.select_related('organizer').filter(slug=slug).first()
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        state = results_state(contest)
        if not state['voting_open']:
            return Response({'detail': 'Voting is not open for this contest.'}, status=400)
        nominee_id = _int(request.data.get('nominee_id'), 0)
        nominee = VotingNominee.objects.select_related('category').filter(
            pk=nominee_id, contest=contest, status='ACTIVE'
        ).first()
        if not nominee:
            return Response({'detail': 'Choose a nominee to vote for.'}, status=400)
        package = None
        package_id = _int(request.data.get('package_id'), 0)
        if package_id:
            package = VotingPackage.objects.filter(pk=package_id, contest=contest, is_active=True).first()
            if not package:
                return Response({'detail': 'That vote package is not available.'}, status=400)
            votes = package.votes
            base = package.price_kobo
        else:
            votes = _int(request.data.get('votes'), 1)
            if votes < 1 or votes > 10000:
                return Response({'detail': 'Choose between 1 and 10,000 votes.'}, status=400)
            base = votes * contest.vote_price_kobo
        user = request.user if request.user and request.user.is_authenticated else None
        email = (str(request.data.get('email') or '').strip().lower()
                 or (user.email.strip().lower() if user and user.email else ''))
        name = str(request.data.get('name') or '').strip()
        if not email or '@' not in email:
            return Response({'detail': 'Enter your email address so we can send your vote receipt.'}, status=400)
        voter_key = f'user:{user.id}' if user else f'email:{email}'
        if base == 0:
            if votes != 1:
                return Response({'detail': 'A free vote is one vote for each person in each category.'}, status=400)
            try:
                tx = record_free_vote(
                    contest, nominee.category, nominee, voter_key,
                    voter_email=email, voter_name=name, voter_user=user,
                )
            except ValueError as exc:
                return Response({'detail': str(exc)}, status=409 if 'already' in str(exc) else 400)
            return Response({
                'status': 'SUCCESS',
                'payment_required': False,
                'message': f'Your vote for {nominee.name} counted.',
                'transaction': {'id': tx.id, 'reference': tx.reference, 'votes': tx.votes},
            })
        fee = int(base * VOTING_FEE_PERCENT / 100)
        if contest.fee_bearer == 'BUYER':
            total = base + fee
            organizer_credit = base
        else:
            total = base
            organizer_credit = base - fee
        with transaction.atomic():
            tx = VotingTransaction.objects.create(
                contest=contest, category=nominee.category, nominee=nominee,
                package=package, votes=votes, amount_kobo=base, fee_kobo=fee,
                total_kobo=total, organizer_credit_kobo=organizer_credit,
                status='PENDING', provider='PAYSTACK', reference=new_reference('CPV'),
                voter_name=name[:180], voter_email=email, voter_key=voter_key,
                voter_user=user,
            )
            try:
                payment = create_vote_payment(tx)
            except Exception as exc:
                tx.status = 'FAILED'
                tx.save(update_fields=['status'])
                return Response({'detail': str(exc) or 'Could not start payment.'}, status=502)
        return Response({
            'status': 'PENDING',
            'payment_required': True,
            'payment': {
                'provider': 'PAYSTACK',
                'reference': payment['reference'],
                'access_code': payment['access_code'],
                'authorization_url': payment['authorization_url'],
            },
            'transaction': {
                'id': tx.id, 'reference': tx.reference, 'votes': tx.votes,
                'amount_kobo': base, 'fee_kobo': fee, 'total_kobo': total,
            },
        })


class VotingNominationInfoView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        contest = VotingContest.objects.select_related('organizer__user').filter(slug=slug).first()
        if not contest or contest.status in ('DRAFT', 'PREPARATION'):
            return Response({'detail': 'Contest not found.'}, status=404)
        state = results_state(contest)
        return Response({
            'contest': {
                'id': contest.id, 'title': contest.title, 'slug': contest.slug,
                'mode': contest.mode, 'question': contest.question,
                'nomination_fee_kobo': contest.nomination_fee_kobo,
                'max_categories_per_entry': contest.max_categories_per_entry,
                'allow_self_nominate': contest.allow_self_nominate,
                'allow_other_nominate': contest.allow_other_nominate,
                'nominations_close_at': contest.nominations_close_at,
                'organizer_name': _organizer_name(contest),
            },
            'categories': [
                {'id': c.id, 'name': c.name, 'description': c.description}
                for c in contest.categories.order_by('order', 'id')
            ],
            'nominations_open': state['nominations_open'],
            **state,
        })


class VotingNominateView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        contest = VotingContest.objects.select_related('organizer').filter(slug=slug).first()
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        state = results_state(contest)
        if not state['nominations_open']:
            return Response({'detail': 'Nominations are not open for this contest.'}, status=400)
        mode = str(request.data.get('mode') or 'SELF').upper()
        if mode not in ('SELF', 'OTHER'):
            return Response({'detail': 'Choose Myself or Someone else.'}, status=400)
        if mode == 'SELF' and not contest.allow_self_nominate:
            return Response({'detail': 'This contest does not accept self nominations.'}, status=400)
        if mode == 'OTHER' and not contest.allow_other_nominate:
            return Response({'detail': 'This contest does not accept nominations for someone else.'}, status=400)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        email = str(request.data.get('email') or '').strip().lower()
        if not name or len(name) < 2:
            return Response({'detail': 'Enter the nominee’s full name.'}, status=400)
        if not email or '@' not in email or '.' not in email.split('@')[-1]:
            return Response({'detail': 'Enter a valid email address.'}, status=400)
        raw_categories = request.data.get('category_ids') or []
        if isinstance(raw_categories, str):
            raw_categories = [x for x in raw_categories.split(',') if x.strip()]
        category_ids = []
        for raw in raw_categories:
            cid = _int(raw, 0)
            if cid and cid not in category_ids:
                category_ids.append(cid)
        if not category_ids:
            return Response({'detail': 'Choose at least one category.'}, status=400)
        if len(category_ids) > contest.max_categories_per_entry:
            return Response({'detail': f'You can choose up to {contest.max_categories_per_entry} categories.'}, status=400)
        valid_ids = set(contest.categories.filter(pk__in=category_ids).values_list('id', flat=True))
        if set(category_ids) != valid_ids:
            return Response({'detail': 'One of those categories is not in this contest.'}, status=400)
        base = contest.nomination_fee_kobo * len(category_ids)
        fee = int(base * NOMINATION_COMMISSION_PERCENT / 100) if base > 0 else 0
        total = base
        submission = VotingSubmission.objects.create(
            contest=contest, mode=mode, name=name[:180], email=email,
            phone=str(request.data.get('phone') or '').strip()[:40],
            bio=str(request.data.get('bio') or request.data.get('answers_text') or '').strip(),
            photo_url=str(request.data.get('photo_url') or '').strip()[:600],
            flyer_url=str(request.data.get('flyer_url') or '').strip()[:600],
            answers=request.data.get('answers') if isinstance(request.data.get('answers'), dict) else {},
            category_ids=category_ids,
            status='AWAITING_PAYMENT' if base > 0 else ('INVITED' if mode == 'OTHER' else 'PENDING_REVIEW'),
            private_token=new_token(),
            amount_kobo=base, fee_kobo=fee, total_kobo=total,
        )
        if base > 0:
            try:
                payment = create_submission_payment(submission)
            except Exception as exc:
                return Response({'detail': str(exc) or 'Could not start payment.'}, status=502)
            return Response({
                'status': 'AWAITING_PAYMENT',
                'payment_required': True,
                'payment': {
                    'provider': 'PAYSTACK',
                    'reference': payment['reference'],
                    'access_code': payment['access_code'],
                    'authorization_url': payment['authorization_url'],
                },
                'submission': _submission_dict(submission),
            })
        if mode == 'OTHER':
            send_nomination_invite(submission)
            return Response({
                'status': 'INVITED',
                'payment_required': False,
                'message': f'We emailed {submission.name} a private link to accept. Nothing shows until they accept.',
                'submission': _submission_dict(submission),
            })
        send_submission_received(submission)
        return Response({
            'status': 'PENDING_REVIEW',
            'payment_required': False,
            'message': 'Nomination sent. The organiser will review it.',
            'submission': _submission_dict(submission),
        })


class VotingSubmissionTokenView(APIView):
    permission_classes = [AllowAny]

    def _get(self, token):
        return VotingSubmission.objects.select_related('contest').filter(private_token=token).first()

    def get(self, request, token):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        sub = self._get(token)
        if not sub:
            return Response({'detail': 'This link is no longer available.'}, status=404)
        return Response({
            'submission': _submission_dict(sub),
            'contest': {
                'id': sub.contest_id, 'title': sub.contest.title, 'slug': sub.contest.slug,
                'mode': sub.contest.mode, 'nomination_fee_kobo': sub.contest.nomination_fee_kobo,
            },
        })

    def post(self, request, token):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        sub = self._get(token)
        if not sub:
            return Response({'detail': 'This link is no longer available.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'decline':
            if sub.status not in ('INVITED', 'AWAITING_PAYMENT'):
                return Response({'detail': 'This nomination can no longer be declined.'}, status=400)
            sub.status = 'REJECTED'
            sub.save(update_fields=['status', 'updated_at'])
            return Response({'status': 'REJECTED', 'message': 'You declined this nomination.'})
        if action != 'accept':
            return Response({'detail': 'Choose accept or decline.'}, status=400)
        updates = []
        if 'flyer_url' in request.data:
            sub.flyer_url = str(request.data.get('flyer_url') or '').strip()[:600]
            updates.append('flyer_url')
        if 'photo_url' in request.data:
            sub.photo_url = str(request.data.get('photo_url') or '').strip()[:600]
            updates.append('photo_url')
        if updates:
            updates.append('updated_at')
            sub.save(update_fields=updates)
        sub, nominees = accept_submission(sub)
        if sub.status == 'AWAITING_PAYMENT':
            return Response({
                'status': sub.status,
                'payment_required': True,
                'message': 'Complete the entry payment to finish.',
                'reference': sub.payment_reference,
                'payment': {
                    'provider': 'PAYSTACK',
                    'reference': sub.payment_reference,
                    'access_code': sub.payment_access_code,
                    'authorization_url': sub.payment_authorization_url,
                },
            })
        if sub.status == 'INVITED':
            return Response({'status': sub.status, 'message': 'Waiting for payment confirmation.'})
        return Response({
            'status': sub.status,
            'accepted': True,
            'nominees': [_organizer_nominee(n) for n in nominees],
            'message': (
                'You are in! Open your private page below.'
                if sub.status == 'ACTIVE'
                else 'Accepted. The organiser will review your entry.'
            ),
        })


class VotingNomineePrivateView(APIView):
    permission_classes = [AllowAny]

    def _get(self, token):
        return VotingNominee.objects.select_related(
            'contest', 'contest__organizer__user', 'category'
        ).filter(private_token=token).first()

    def _payload(self, nominee):
        contest = nominee.contest
        state = results_state(contest)
        show = state['show_votes'] or state['show_results']
        return {
            'nominee': {
                'id': nominee.id,
                'name': nominee.name,
                'vote_code': nominee.vote_code,
                'photo_url': nominee.photo_url,
                'flyer_url': nominee.flyer_url,
                'status': nominee.status,
                'can_change_flyer': state['voting_open'] and nominee.status == 'ACTIVE',
                'category': {'id': nominee.category_id, 'name': nominee.category.name},
                'votes_count': nominee.votes_count if show else None,
                'position': _nominee_rank(nominee) if show else None,
                'voting_link': _public_site_url(f'/voting/nominee/{nominee.id}'),
                'private_url': _public_site_url(f'/voting/private/{nominee.private_token}'),
                'can_change_photo': state['voting_open'] and nominee.status == 'ACTIVE',
                'can_withdraw': state['voting_open'] and nominee.status == 'ACTIVE',
            },
            'contest': {
                'id': contest.id,
                'title': contest.title,
                'slug': contest.slug,
                'voting_ends_at': contest.voting_ends_at,
                'nominee_whatsapp_url': contest.nominee_whatsapp_url,
                'status': contest.status,
                'results_hidden': not show,
            },
            'show_votes': show,
            'show_results': state['show_results'],
            'voting_open': state['voting_open'],
        }

    def get(self, request, token):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        nominee = self._get(token)
        if not nominee:
            return Response({'detail': 'This nominee page is not available.'}, status=404)
        return Response(self._payload(nominee))

    def post(self, request, token):
        if not voting_is_enabled():
            return Response({'detail': 'Voting is not open yet.'}, status=404)
        nominee = self._get(token)
        if not nominee:
            return Response({'detail': 'This nominee page is not available.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'change_photo':
            state = results_state(nominee.contest)
            if not state['voting_open'] or nominee.status != 'ACTIVE':
                return Response({'detail': 'The photo can only be changed while voting is open.'}, status=400)
            photo_url = str(request.data.get('photo_url') or '').strip()[:600]
            if not photo_url:
                return Response({'detail': 'Upload a new photo first.'}, status=400)
            nominee.photo_url = photo_url
            nominee.save(update_fields=['photo_url', 'updated_at'])
            return Response({'detail': 'Photo updated. Your flyers use the new photo.', **self._payload(nominee)})
        if action == 'change_flyer':
            state = results_state(nominee.contest)
            if not state['voting_open'] or nominee.status != 'ACTIVE':
                return Response({'detail': 'The flyer can only be changed while voting is open.'}, status=400)
            flyer_url = str(request.data.get('flyer_url') or '').strip()[:600]
            if not flyer_url:
                return Response({'detail': 'Upload a flyer first.'}, status=400)
            nominee.flyer_url = flyer_url
            nominee.save(update_fields=['flyer_url', 'updated_at'])
            return Response({'detail': 'Flyer updated.', **self._payload(nominee)})
        if action == 'withdraw':
            state = results_state(nominee.contest)
            if not state['voting_open'] or nominee.status != 'ACTIVE':
                return Response({'detail': 'You can only leave while voting is open.'}, status=400)
            nominee.status = 'WITHDRAWN'
            nominee.save(update_fields=['status', 'updated_at'])
            return Response({'detail': 'You have left the contest.', **self._payload(nominee)})
        if action == 'join_whatsapp':
            return Response({'whatsapp_url': nominee.contest.nominee_whatsapp_url})
        return Response({'detail': 'Unknown action.'}, status=400)


# ---------------------------------------------------------------------------
# Organizer API
# ---------------------------------------------------------------------------
class OrganizerVotingContestListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        org = _organizer_for(request)
        if not org:
            return Response({'detail': 'Organiser account required.'}, status=403)
        contests = VotingContest.objects.filter(organizer=org).prefetch_related('categories', 'nominees', 'submissions')
        rows = []
        for c in contests[:100]:
            state = results_state(c)
            total_votes = VotingNominee.objects.filter(contest=c, status='ACTIVE').aggregate(s=Sum('votes_count'))['s'] or 0
            rows.append({
                'id': c.id, 'title': c.title, 'slug': c.slug, 'mode': c.mode,
                'status': c.status, 'contest_type': c.contest_type,
                'banner_url': c.banner_url, 'flyer_url': c.flyer_url,
                'categories_count': c.categories.count(),
                'nominees_count': c.nominees.filter(status='ACTIVE').count(),
                'entries_count': c.submissions.count(),
                'votes': total_votes,
                'vote_price_kobo': c.vote_price_kobo,
                'nomination_fee_kobo': c.nomination_fee_kobo,
                'is_free': c.vote_price_kobo == 0,
                'voting_ends_at': c.voting_ends_at,
                'nominations_close_at': c.nominations_close_at,
                'public_url': _public_site_url(f'/voting/{c.slug}'),
                'created_at': c.created_at,
                **state,
            })
        return Response({'results': rows, 'enabled': voting_is_enabled()})

    def post(self, request):
        org = _organizer_for(request)
        if not org:
            return Response({'detail': 'Organiser account required.'}, status=403)
        updates, errors = _validate_contest_payload(request, creating=True)
        if errors:
            return Response({'detail': errors[0], 'errors': errors}, status=400)
        mode = updates.get('mode', 'VOTING')
        now = timezone.now()
        status = 'VOTING' if mode in ('VOTING', 'POLL') else 'NOMINATIONS'
        contest = VotingContest.objects.create(
            organizer=org,
            slug=unique_contest_slug(updates.get('title') or 'contest'),
            status=status,
            **updates,
        )
        if mode in ('VOTING', 'POLL') and not contest.voting_starts_at:
            contest.voting_starts_at = now
            contest.save(update_fields=['voting_starts_at'])
        VotingCategory.objects.create(contest=contest, name='Options' if mode == 'POLL' else 'General', order=0)
        if mode == 'POLL' or contest.vote_price_kobo == 0:
            VotingPackage.objects.create(contest=contest, name='Free vote', votes=1, price_kobo=0, order=0)
        else:
            price = contest.vote_price_kobo
            for i, (votes, name) in enumerate([(1, '1 vote'), (5, '5 votes'), (10, '10 votes')]):
                VotingPackage.objects.create(contest=contest, name=name, votes=votes, price_kobo=price * votes, order=i)
        return Response(_organizer_contest_detail(request, contest), status=201)


class OrganizerVotingContestDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, pk):
        org = _organizer_for(request)
        if not org:
            return None
        return VotingContest.objects.select_related('organizer__user').filter(pk=pk, organizer=org).first()

    def get(self, request, pk):
        contest = self._get(request, pk)
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        return Response(_organizer_contest_detail(request, contest))

    def patch(self, request, pk):
        contest = self._get(request, pk)
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        updates, errors = _validate_contest_payload(request, contest=contest)
        if errors:
            return Response({'detail': errors[0], 'errors': errors}, status=400)
        if updates.get('mode') == 'POLL':
            updates['vote_price_kobo'] = 0
        for key, value in updates.items():
            setattr(contest, key, value)
        contest.save()
        return Response(_organizer_contest_detail(request, contest))


class OrganizerVotingActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        org = _organizer_for(request)
        if not org:
            return Response({'detail': 'Organiser account required.'}, status=403)
        contest = VotingContest.objects.select_related('organizer').filter(pk=pk, organizer=org).first()
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        refresh_contest_status(contest)
        if action == 'open_voting':
            if contest.mode != 'NOMINATIONS_THEN_VOTING':
                return Response({'detail': 'Only contests taking nominations can open voting.'}, status=400)
            if contest.status not in ('NOMINATIONS', 'PREPARATION'):
                return Response({'detail': 'Voting cannot be opened now.'}, status=400)
            contest.status = 'VOTING'
            if not contest.voting_starts_at:
                contest.voting_starts_at = timezone.now()
            contest.save(update_fields=['status', 'voting_starts_at', 'updated_at'])
            try:
                send_voting_open(contest)
            except Exception:
                pass
        elif action == 'end_voting':
            if contest.status != 'VOTING':
                return Response({'detail': 'Voting is not open.'}, status=400)
            contest.status = 'ENDED'
            contest.save(update_fields=['status', 'updated_at'])
        elif action == 'publish_results':
            if contest.status != 'ENDED':
                return Response({'detail': 'End voting before publishing results.'}, status=400)
            contest.status = 'PUBLISHED'
            contest.published_at = timezone.now()
            contest.save(update_fields=['status', 'published_at', 'updated_at'])
            try:
                send_results_published(contest)
            except Exception:
                pass
        elif action == 'cancel':
            if contest.status == 'CANCELLED':
                return Response({'detail': 'This contest is already cancelled.'}, status=400)
            paid_total = contest.transactions.filter(status='SUCCESS', total_kobo__gt=0).aggregate(s=Sum('total_kobo'))['s'] or 0
            if not _bool(request.data.get('confirm'), False):
                return Response({
                    'requires_confirm': True,
                    'refund_total_kobo': paid_total,
                    'message': f'Cancelling closes the contest. {paid_total / 100:,.2f} naira was paid by voters.',
                }, status=400)
            contest.status = 'CANCELLED'
            contest.cancelled_at = timezone.now()
            contest.refund_due_kobo = paid_total
            contest.save(update_fields=['status', 'cancelled_at', 'refund_due_kobo', 'updated_at'])
        else:
            return Response({'detail': 'Unknown action.'}, status=400)
        return Response(_organizer_contest_detail(request, contest))


class OrganizerVotingCategoryView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        org = _organizer_for(request)
        contest = VotingContest.objects.filter(pk=pk, organizer=org).first() if org else None
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        if not name:
            return Response({'detail': 'Enter a category name.'}, status=400)
        if contest.categories.filter(name__iexact=name).exists():
            return Response({'detail': 'That category already exists.'}, status=400)
        count = contest.categories.count()
        VotingCategory.objects.create(
            contest=contest, name=name[:140],
            description=str(request.data.get('description') or '').strip(),
            order=_int(request.data.get('order'), count),
        )
        return Response(_organizer_contest_detail(request, contest), status=201)


class OrganizerVotingCategoryDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        org = _organizer_for(request)
        category = VotingCategory.objects.select_related('contest__organizer').filter(
            pk=pk, contest__organizer=org
        ).first() if org else None
        if not category:
            return Response({'detail': 'Category not found.'}, status=404)
        if 'name' in request.data:
            name = ' '.join(str(request.data.get('name') or '').split()).strip()
            if not name:
                return Response({'detail': 'Enter a category name.'}, status=400)
            category.name = name[:140]
        if 'description' in request.data:
            category.description = str(request.data.get('description') or '').strip()
        if 'order' in request.data:
            category.order = max(0, _int(request.data.get('order'), category.order))
        category.save()
        return Response(_organizer_contest_detail(request, category.contest))

    def delete(self, request, pk):
        org = _organizer_for(request)
        category = VotingCategory.objects.select_related('contest__organizer').filter(
            pk=pk, contest__organizer=org
        ).first() if org else None
        if not category:
            return Response({'detail': 'Category not found.'}, status=404)
        if category.transactions.exists() or category.nominees.exists():
            return Response({'detail': 'Remove or hide its nominees before removing this category.'}, status=400)
        contest = category.contest
        category.delete()
        return Response(_organizer_contest_detail(request, contest))


class OrganizerVotingNomineeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        org = _organizer_for(request)
        contest = VotingContest.objects.select_related('organizer').filter(pk=pk, organizer=org).first() if org else None
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        category_id = _int(request.data.get('category_id'), 0)
        category = contest.categories.filter(pk=category_id).first()
        if not category:
            category = contest.categories.order_by('order', 'id').first()
        if not category:
            category = VotingCategory.objects.create(contest=contest, name='General')
        name = ' '.join(str(request.data.get('name') or '').split()).strip()
        if not name:
            return Response({'detail': 'Enter the nominee or option name.'}, status=400)
        code = str(request.data.get('vote_code') or '').strip().upper()
        if code:
            if len(code) > 16:
                return Response({'detail': 'Vote code is too long.'}, status=400)
            if contest.nominees.filter(vote_code=code).exists():
                return Response({'detail': 'That vote code is already used in this contest.'}, status=400)
        else:
            code = generate_vote_code(contest)
        VotingNominee.objects.create(
            contest=contest, category=category, name=name[:180],
            slug=unique_nominee_slug(contest, name), vote_code=code,
            bio=str(request.data.get('bio') or '').strip(),
            photo_url=str(request.data.get('photo_url') or '').strip()[:600],
            flyer_url=str(request.data.get('flyer_url') or '').strip()[:600],
            contact_email=str(request.data.get('contact_email') or '').strip().lower(),
            private_token=new_token(),
            display_order=_int(request.data.get('display_order'), 0),
        )
        return Response(_organizer_contest_detail(request, contest), status=201)


class OrganizerVotingNomineeDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        org = _organizer_for(request)
        nominee = VotingNominee.objects.select_related('contest__organizer').filter(
            pk=pk, contest__organizer=org
        ).first() if org else None
        if not nominee:
            return Response({'detail': 'Nominee not found.'}, status=404)
        contest = nominee.contest
        if 'category_id' in request.data:
            cat = contest.categories.filter(pk=_int(request.data.get('category_id'), 0)).first()
            if not cat:
                return Response({'detail': 'Category not found.'}, status=400)
            nominee.category = cat
        if 'name' in request.data:
            name = ' '.join(str(request.data.get('name') or '').split()).strip()
            if not name:
                return Response({'detail': 'Enter the nominee name.'}, status=400)
            nominee.name = name[:180]
            if not nominee.slug:
                nominee.slug = unique_nominee_slug(contest, name)
        for field in ('bio', 'photo_url', 'flyer_url', 'contact_email', 'vote_code', 'status'):
            if field in request.data:
                value = str(request.data.get(field) or '').strip()
                if field == 'vote_code':
                    value = value.upper()
                    if value and contest.nominees.exclude(pk=nominee.pk).filter(vote_code=value).exists():
                        return Response({'detail': 'That vote code is already used.'}, status=400)
                if field == 'status' and value not in ('ACTIVE', 'HIDDEN', 'WITHDRAWN', 'DISQUALIFIED'):
                    return Response({'detail': 'Choose a valid nominee status.'}, status=400)
                setattr(nominee, field, value[:600] if field.endswith('_url') else value)
        if 'display_order' in request.data:
            nominee.display_order = max(0, _int(request.data.get('display_order'), nominee.display_order))
        nominee.save()
        return Response(_organizer_contest_detail(request, contest))

    def delete(self, request, pk):
        org = _organizer_for(request)
        nominee = VotingNominee.objects.select_related('contest__organizer').filter(
            pk=pk, contest__organizer=org
        ).first() if org else None
        if not nominee:
            return Response({'detail': 'Nominee not found.'}, status=404)
        contest = nominee.contest
        if nominee.votes_count > 0 or nominee.transactions.exists():
            nominee.status = 'WITHDRAWN'
            nominee.save(update_fields=['status', 'updated_at'])
        else:
            nominee.delete()
        return Response(_organizer_contest_detail(request, contest))


class OrganizerVotingPackagesView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        org = _organizer_for(request)
        contest = VotingContest.objects.filter(pk=pk, organizer=org).first() if org else None
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        rows = request.data.get('packages')
        if not isinstance(rows, list) or not rows:
            return Response({'detail': 'Add at least one vote package.'}, status=400)
        cleaned = []
        for i, row in enumerate(rows):
            if not isinstance(row, dict):
                continue
            votes = _int(row.get('votes'), 0)
            price = _int(row.get('price_kobo'), -1)
            if votes < 1 or votes > 100000:
                return Response({'detail': 'Each package needs between 1 and 100,000 votes.'}, status=400)
            if price < 0:
                return Response({'detail': 'Package price cannot be negative.'}, status=400)
            name = str(row.get('name') or f'{votes} votes').strip()[:80] or f'{votes} votes'
            cleaned.append((name, votes, price, _bool(row.get('is_active', True), True), i))
        if not cleaned:
            return Response({'detail': 'Add at least one valid vote package.'}, status=400)
        if contest.mode == 'POLL':
            return Response({'detail': 'A free poll does not need paid vote packages.'}, status=400)
        with transaction.atomic():
            contest.packages.all().delete()
            for name, votes, price, active, i in cleaned:
                VotingPackage.objects.create(
                    contest=contest, name=name, votes=votes, price_kobo=price,
                    is_active=active, order=i,
                )
            prices = [c[2] / c[1] for c in cleaned if c[1]]
            if prices:
                contest.vote_price_kobo = int(min(prices))
                contest.save(update_fields=['vote_price_kobo'])
        return Response(_organizer_contest_detail(request, contest))


class OrganizerVotingSubmissionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        org = _organizer_for(request)
        sub = VotingSubmission.objects.select_related('contest__organizer').filter(
            pk=pk, contest__organizer=org
        ).first() if org else None
        if not sub:
            return Response({'detail': 'Entry not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'accept':
            if sub.status != 'PENDING_REVIEW':
                return Response({'detail': 'Only entries waiting for review can be accepted.'}, status=400)
            activate_submission(sub)
        elif action == 'reject':
            if sub.status not in ('PENDING_REVIEW', 'INVITED'):
                return Response({'detail': 'This entry cannot be declined now.'}, status=400)
            sub.status = 'REJECTED'
            sub.reviewed_by = request.user
            sub.save(update_fields=['status', 'reviewed_by', 'updated_at'])
            _send_and_log_email(
                f'Update on your nomination for {sub.contest.title}',
                f'Hi {sub.name},\n\nYour nomination for {sub.contest.title} was not accepted.\n\nCirclePass',
                [sub.email],
            )
        else:
            return Response({'detail': 'Unknown action.'}, status=400)
        return Response(_organizer_contest_detail(request, sub.contest))


class OrganizerVotingBulkUploadView(APIView):
    """Attach uploaded photos or own flyers to nominees by filename match."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        org = _organizer_for(request)
        contest = VotingContest.objects.filter(pk=pk, organizer=org).first() if org else None
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        kind = str(request.data.get('kind') or 'photos').lower()
        files = request.data.get('files')
        if not isinstance(files, list) or not files:
            return Response({'detail': 'Add at least one file.'}, status=400)
        field = 'flyer_url' if kind == 'flyers' else 'photo_url'
        matched = 0
        unmatched = []
        for item in files:
            if not isinstance(item, dict):
                continue
            url = str(item.get('url') or '').strip()[:600]
            filename = str(item.get('filename') or '').strip()
            if not url:
                continue
            stem = filename.rsplit('.', 1)[0] if '.' in filename else filename
            needle = re.sub(r'[^a-z0-9]+', ' ', stem.lower()).strip()
            found = None
            for n in contest.nominees.all():
                tokens = [n.vote_code.lower(), (n.slug or '').lower(), n.name.lower()]
                compact = re.sub(r'[^a-z0-9]+', ' ', n.name.lower()).strip()
                if any(tok and (tok in needle or needle in tok) for tok in tokens) or (compact and compact in needle):
                    found = n
                    break
            if found:
                setattr(found, field, url)
                found.save(update_fields=[field, 'updated_at'])
                matched += 1
            else:
                unmatched.append(filename)
        return Response({
            'matched': matched,
            'unmatched': unmatched,
            'contest': _organizer_contest_detail(request, contest),
        })


class OrganizerVotingResultsCsvView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        org = _organizer_for(request)
        contest = VotingContest.objects.filter(pk=pk, organizer=org).first() if org else None
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        refresh_contest_status(contest)
        return _results_csv_response(contest)


def _results_csv_response(contest):
    totals = _category_totals(contest, include_hidden=True)
    rows = []
    for category in contest.categories.order_by('order', 'id'):
        nominees = list(category.nominees.exclude(status='DISQUALIFIED'))
        nominees.sort(key=lambda n: (-n.votes_count, n.id))
        for pos, n in enumerate(nominees, 1):
            total = totals.get(category.id, 0)
            rows.append([
                category.name, pos, n.name, n.vote_code, n.votes_count,
                f'{_pct(n.votes_count, total):.1f}%',
            ])
    out = io.StringIO()
    out.write('\ufeff')
    writer = csv.writer(out)
    writer.writerow(['Category', 'Position', 'Nominee', 'Vote code', 'Votes', 'Share'])
    writer.writerows(rows)
    resp = HttpResponse(out.getvalue(), content_type='text/csv; charset=utf-8')
    resp['Content-Disposition'] = f'attachment; filename="results-{contest.slug}.csv"'
    return resp


# ---------------------------------------------------------------------------
# Admin API
# ---------------------------------------------------------------------------
def _admin_role(user):
    return getattr(user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'


def _can_manage_voting(user):
    return is_admin_user(user) and _admin_role(user) in ('SUPER_ADMIN', 'CONTENT')


class AdminVotingContestListView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        qs = VotingContest.objects.select_related('organizer__user').all()
        filter_key = (request.query_params.get('filter') or 'all').lower()
        q = (request.query_params.get('q') or '').strip()
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(organizer__company_name__icontains=q) | Q(slug__icontains=q))
        if filter_key == 'voting':
            qs = qs.filter(status='VOTING')
        elif filter_key == 'nominations':
            qs = qs.filter(status='NOMINATIONS')
        elif filter_key == 'suspended':
            qs = qs.filter(status='SUSPENDED')
        elif filter_key == 'ended':
            qs = qs.filter(status__in=['ENDED', 'PUBLISHED'])
        results = []
        for contest in qs.order_by('-created_at')[:150]:
            refresh_contest_status(contest)
            total_votes = contest.nominees.aggregate(s=Sum('votes_count'))['s'] or 0
            results.append({
                'id': contest.id, 'title': contest.title, 'slug': contest.slug,
                'mode': contest.mode, 'status': contest.status,
                'contest_type': contest.contest_type,
                'organizer_id': contest.organizer_id,
                'organizer_name': _organizer_name(contest),
                'categories_count': contest.categories.count(),
                'nominees_count': contest.nominees.filter(status='ACTIVE').count(),
                'entries_count': contest.submissions.count(),
                'votes': total_votes,
                'created_at': contest.created_at,
                'voting_ends_at': contest.voting_ends_at,
                'published_at': contest.published_at,
                'cancelled_at': contest.cancelled_at,
                'public_url': _public_site_url(f'/voting/{contest.slug}'),
            })
        return Response({'results': results, 'count': len(results), 'roles': {
            'can_manage': _can_manage_voting(request.user),
        }})


class AdminVotingContestDetailView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request, pk):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        contest = VotingContest.objects.select_related('organizer__user').filter(pk=pk).first()
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        return Response(_serialize_for_admin(request, contest))


class AdminVotingActionView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        if not _can_manage_voting(request.user):
            return Response({'detail': 'Only Super admin or Content admins can manage voting.'}, status=403)
        contest = VotingContest.objects.select_related('organizer__user').filter(pk=pk).first()
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        refresh_contest_status(contest)
        before = {'status': contest.status}
        if action == 'suspend':
            reason = str(request.data.get('reason') or '').strip()
            if not reason:
                return Response({'detail': 'Give a reason for suspending this contest.'}, status=400)
            if contest.status in ('CANCELLED', 'PUBLISHED'):
                return Response({'detail': 'This contest cannot be suspended now.'}, status=400)
            contest.status = 'SUSPENDED'
            contest.suspended_reason = reason
            contest.save(update_fields=['status', 'suspended_reason', 'updated_at'])
        elif action == 'resume':
            if contest.status != 'SUSPENDED':
                return Response({'detail': 'Only suspended contests can be resumed.'}, status=400)
            now = timezone.now()
            if contest.mode == 'NOMINATIONS_ONLY':
                contest.status = 'NOMINATIONS'
            elif contest.voting_ends_at and now >= contest.voting_ends_at:
                contest.status = 'ENDED'
            elif contest.mode == 'NOMINATIONS_THEN_VOTING' and (
                not contest.voting_starts_at or now < contest.voting_starts_at
            ):
                contest.status = 'NOMINATIONS'
            else:
                contest.status = 'VOTING'
            contest.suspended_reason = ''
            contest.save(update_fields=['status', 'suspended_reason', 'updated_at'])
        elif action == 'end_voting':
            if contest.status != 'VOTING':
                return Response({'detail': 'Voting is not open.'}, status=400)
            contest.status = 'ENDED'
            contest.save(update_fields=['status', 'updated_at'])
        elif action == 'publish_results':
            if contest.status != 'ENDED':
                return Response({'detail': 'End voting before publishing results.'}, status=400)
            contest.status = 'PUBLISHED'
            contest.published_at = timezone.now()
            contest.save(update_fields=['status', 'published_at', 'updated_at'])
            try:
                send_results_published(contest)
            except Exception:
                pass
        elif action == 'cancel':
            if contest.status == 'CANCELLED':
                return Response({'detail': 'This contest is already cancelled.'}, status=400)
            paid = contest.transactions.filter(status='SUCCESS', total_kobo__gt=0)
            paid_total = paid.aggregate(s=Sum('total_kobo'))['s'] or 0
            if not _bool(request.data.get('confirm'), False):
                return Response({
                    'requires_confirm': True,
                    'refund_total_kobo': paid_total,
                    'paid_votes': paid.count(),
                    'paid_voters': paid.values('voter_key').distinct().count(),
                }, status=400)
            reason = str(request.data.get('reason') or '').strip() or 'Contest cancelled'
            contest.status = 'CANCELLED'
            contest.cancelled_at = timezone.now()
            contest.refund_due_kobo = paid_total
            contest.save(update_fields=['status', 'cancelled_at', 'refund_due_kobo', 'updated_at'])
            log_audit(request.user, action='voting.cancel', entity_type='VotingContest', entity_id=contest.id,
                      summary=f'Cancelled contest {contest.title}; refund due {paid_total / 100:.2f} naira. {reason}',
                      before=before, after={'status': contest.status, 'refund_due_kobo': paid_total}, request=request)
        elif action == 'adjust_votes':
            nominee_id = _int(request.data.get('nominee_id'), 0)
            delta = _int(request.data.get('votes_delta'), 0)
            reason = str(request.data.get('reason') or '').strip()
            if not reason:
                return Response({'detail': 'Give a reason for changing these votes.'}, status=400)
            if delta == 0:
                return Response({'detail': 'Enter a positive or negative number of votes.'}, status=400)
            nominee = VotingNominee.objects.filter(pk=nominee_id, contest=contest).first()
            if not nominee:
                return Response({'detail': 'Nominee not found in this contest.'}, status=404)
            if nominee.votes_count + delta < 0:
                return Response({'detail': 'Votes cannot go below zero.'}, status=400)
            with transaction.atomic():
                nominee.votes_count = nominee.votes_count + delta
                nominee.save(update_fields=['votes_count', 'updated_at'])
                VotingVoteAdjustment.objects.create(
                    nominee=nominee, admin=request.user, votes_delta=delta, reason=reason,
                )
            log_audit(request.user, action='voting.adjust_votes', entity_type='VotingNominee', entity_id=nominee.id,
                      summary=f'Adjusted votes for {nominee.name} by {delta:+d}: {reason}',
                      before={'votes_count': nominee.votes_count - delta},
                      after={'votes_count': nominee.votes_count}, request=request)
        else:
            return Response({'detail': 'Unknown action.'}, status=400)
        if action != 'adjust_votes':
            log_audit(request.user, action=f'voting.{action}', entity_type='VotingContest', entity_id=contest.id,
                      summary=f'{action} for {contest.title}', before=before,
                      after={'status': contest.status}, request=request)
        return Response(_serialize_for_admin(request, contest))


class AdminVotingExportView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request, pk):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        contest = VotingContest.objects.filter(pk=pk).first()
        if not contest:
            return Response({'detail': 'Contest not found.'}, status=404)
        refresh_contest_status(contest)
        return _results_csv_response(contest)


class AdminVotingSettingsView(APIView):
    permission_classes = [IsAdmin]

    def _payload(self, setting):
        return {'voting_enabled': bool(setting.voting_enabled), 'updated_at': setting.updated_at}

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        return Response(self._payload(PlatformSetting.get_solo()))

    def patch(self, request):
        if not is_admin_user(request.user) or _admin_role(request.user) != 'SUPER_ADMIN':
            return Response({'detail': 'Only Super admins can switch Voting on or off.'}, status=403)
        setting = PlatformSetting.get_solo()
        before = self._payload(setting)
        if 'voting_enabled' not in request.data:
            return Response({'detail': 'Send voting_enabled true or false.'}, status=400)
        setting.voting_enabled = _bool(request.data.get('voting_enabled'), False)
        setting.updated_by = request.user
        setting.save(update_fields=['voting_enabled', 'updated_by', 'updated_at'])
        log_audit(request.user, action='settings.voting', entity_type='PlatformSetting', entity_id=setting.pk,
                  summary=f'Voting switched {"on" if setting.voting_enabled else "off"}',
                  before=before, after=self._payload(setting), request=request)
        return Response(self._payload(setting))


# ---------------------------------------------------------------------------
# Webhook / verification helpers used by views_payment
# ---------------------------------------------------------------------------
def handle_voting_charge(reference, event_type, payload, data, event_id=None):
    """Process a Paystack charge event for voting or nomination payments."""
    tx = VotingTransaction.objects.filter(reference=reference).first()
    sub = None if tx else VotingSubmission.objects.filter(payment_reference=reference).first()
    if not tx and not sub:
        return False
    from core.utils.paystack import verify_transaction
    event_key = f"{event_type}-{event_id or reference}"
    try:
        event, created = VotingWebhookEvent.objects.get_or_create(
            event_id=event_key,
            defaults={'event_type': event_type, 'reference': reference, 'raw_body': payload},
        )
        if not created and event.processed:
            return True
    except Exception:
        event = None
    if event_type == 'charge.failed':
        if tx and tx.status == 'PENDING':
            tx.status = 'FAILED'
            tx.save(update_fields=['status'])
        if event:
            event.processed = True
            event.save(update_fields=['processed'])
        return True
    try:
        verification = verify_transaction(reference)
    except Exception:
        return False
    if (verification.get('data') or {}).get('status') != 'success':
        return True
    vdata = verification.get('data') or {}
    expected = tx.total_kobo if tx else sub.total_kobo
    paid_amount = vdata.get('amount')
    if paid_amount is not None and expected and _int(paid_amount, 0) < expected:
        logger.warning('Voting payment amount mismatch for %s: expected %s, got %s', reference, expected, paid_amount)
        return True
    if tx:
        fulfill_voting_transaction(tx, verification_data=vdata)
    elif sub:
        fulfill_submission_payment(sub, verification_data=vdata)
    if event:
        event.processed = True
        event.save(update_fields=['processed'])
    return True


def verify_voting_or_nomination(reference):
    """Re-check a voting or nomination payment with Paystack. Returns payload or None."""
    tx = VotingTransaction.objects.select_related('contest', 'nominee', 'category').filter(reference=reference).first()
    sub = None if tx else VotingSubmission.objects.filter(payment_reference=reference).first()
    if not tx and not sub:
        return None
    from core.utils.paystack import verify_transaction
    try:
        verification = verify_transaction(reference)
    except Exception as exc:
        if tx and tx.status == 'FAILED':
            return {'status': 'FAILED', 'detail': 'Payment failed.'}
        return {'status': 'PENDING', 'detail': str(exc), 'error': True}
    data = verification.get('data') or {}
    if verification.get('status') and data.get('status') == 'success':
        expected = tx.total_kobo if tx else sub.total_kobo
        paid_amount = data.get('amount')
        if paid_amount is not None and expected and _int(paid_amount, 0) < expected:
            return {
                'status': 'FAILED',
                'detail': 'The amount paid did not match this payment. Contact support with your reference.',
            }
        if tx:
            tx = fulfill_voting_transaction(tx, verification_data=data)
            tx.contest.refresh_from_db(fields=['status', 'refund_due_kobo'])
            refund_due = tx.contest.status == 'CANCELLED'
            payload = {
                'status': 'SUCCESS',
                'kind': 'vote',
                'transaction': {
                    'id': tx.id, 'reference': tx.reference, 'votes': tx.votes,
                    'nominee_name': tx.nominee.name,
                },
            }
            if refund_due:
                payload['refund_due'] = True
                payload['detail'] = (
                    'This contest was cancelled before your payment was confirmed. '
                    'Your payment is recorded as refund due and CirclePass will follow up.'
                )
            return payload
        sub = fulfill_submission_payment(sub, verification_data=data)
        sub.contest.refresh_from_db(fields=['status', 'refund_due_kobo'])
        payload = {
            'status': 'SUCCESS',
            'kind': 'nomination',
            'submission': _submission_dict(sub),
        }
        if sub.contest.status == 'CANCELLED':
            payload['refund_due'] = True
            payload['detail'] = (
                'This contest was cancelled before your payment was confirmed. '
                'Your payment is recorded as refund due and CirclePass will follow up.'
            )
        return payload
    if tx and tx.status == 'PENDING' and data.get('status') in ('failed', 'abandoned', 'reversed'):
        tx.status = 'FAILED'
        tx.save(update_fields=['status'])
        return {'status': 'FAILED'}
    if tx and tx.status == 'FAILED':
        return {'status': 'FAILED'}
    return {'status': 'PENDING', 'detail': 'Payment has not been completed yet.'}
