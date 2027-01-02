"""Shared helpers for Voting, Nominations and Polls."""
import logging
import re
import secrets
import string
import uuid

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone
from django.utils.text import slugify

from core.models import (
    FollowedOrganizer, OrganizerWallet, PlatformSetting, VotingCategory,
    VotingFreeVote, VotingNominee, VotingSubmission, VotingTransaction,
    WalletTransaction,
)
from core.utils.notifications import _send_and_log_email

logger = logging.getLogger(__name__)

VOTING_FEE_PERCENT = 7
NOMINATION_COMMISSION_PERCENT = 5


def voting_is_enabled():
    try:
        return bool(PlatformSetting.get_solo().voting_enabled)
    except Exception:
        return False


def new_token():
    return secrets.token_urlsafe(24)[:40]


def new_reference(prefix='CPV'):
    return f'{prefix}-{uuid.uuid4().hex[:20].upper()}'


def unique_contest_slug(title, exclude_id=None):
    base = slugify(title or 'contest')[:190] or 'contest'
    slug = base
    qs = __import__('core.models', fromlist=['VotingContest']).VotingContest.objects.all()
    if exclude_id:
        qs = qs.exclude(pk=exclude_id)
    i = 2
    while qs.filter(slug=slug).exists():
        suffix = f'-{i}'
        slug = f'{base[:190 - len(suffix)]}{suffix}'
        i += 1
    return slug


def generate_vote_code(contest):
    alphabet = ''.join(c for c in string.ascii_uppercase + string.digits if c not in 'O0I1')
    for _ in range(200):
        code = ''.join(secrets.choice(alphabet) for _ in range(6))
        if not VotingNominee.objects.filter(contest=contest, vote_code=code).exists():
            return code
    return uuid.uuid4().hex[:8].upper()


def unique_nominee_slug(contest, name):
    base = slugify(name or 'nominee')[:170] or 'nominee'
    slug = base
    i = 2
    while VotingNominee.objects.filter(contest=contest, slug=slug).exists():
        suffix = f'-{i}'
        slug = f'{base[:170 - len(suffix)]}{suffix}'
        i += 1
    return slug


def refresh_contest_status(contest):
    """Move open contests to ended when their closing time has passed."""
    now = timezone.now()
    changed = False
    auto_opened = False
    if contest.status == 'VOTING' and contest.voting_ends_at and now >= contest.voting_ends_at:
        contest.status = 'ENDED'
        changed = True
    if (
        contest.status == 'NOMINATIONS'
        and contest.mode == 'NOMINATIONS_THEN_VOTING'
        and contest.voting_starts_at
        and now >= contest.voting_starts_at
        and (not contest.voting_ends_at or now < contest.voting_ends_at)
    ):
        contest.status = 'VOTING'
        changed = True
        auto_opened = True
    if changed:
        contest.save(update_fields=['status', 'updated_at'])
    if auto_opened:
        try:
            send_voting_open(contest)
        except Exception:
            logger.exception('Could not send voting-open email for contest %s', contest.pk)
    return contest


def results_state(contest):
    contest = refresh_contest_status(contest)
    now = timezone.now()
    voting_open = (
        contest.status == 'VOTING'
        and (not contest.voting_starts_at or now >= contest.voting_starts_at)
        and (not contest.voting_ends_at or now < contest.voting_ends_at)
    )
    ended = contest.status in ('ENDED', 'PUBLISHED')
    published = contest.status == 'PUBLISHED'
    show_results = published or (
        ended and contest.results_visibility in ('LIVE', 'AFTER_END')
    )
    show_votes = show_results or (
        voting_open and contest.results_visibility == 'LIVE'
    )
    nominations_open = (
        contest.status == 'NOMINATIONS'
        and contest.mode in ('NOMINATIONS_THEN_VOTING', 'NOMINATIONS_ONLY')
        and (not contest.nominations_close_at or now < contest.nominations_close_at)
    )
    return {
        'voting_open': voting_open,
        'ended': ended,
        'published': published,
        'show_results': show_results,
        'show_votes': show_votes,
        'nominations_open': nominations_open,
    }


def create_nominees_for_submission(submission):
    contest = submission.contest
    created = []
    for category_id in submission.category_ids or []:
        try:
            category = VotingCategory.objects.get(pk=int(category_id), contest=contest)
        except (VotingCategory.DoesNotExist, ValueError, TypeError):
            continue
        existing = VotingNominee.objects.filter(submission=submission, category=category).first()
        if existing:
            created.append(existing)
            continue
        nominee = VotingNominee.objects.create(
            contest=contest,
            category=category,
            submission=submission,
            name=submission.name,
            slug=unique_nominee_slug(contest, submission.name),
            vote_code=generate_vote_code(contest),
            bio=submission.bio,
            photo_url=submission.photo_url,
            flyer_url=submission.flyer_url,
            contact_email=submission.email,
            status='ACTIVE',
            private_token=new_token(),
        )
        created.append(nominee)
    return created


def _send_nominee_links(submission, nominees):
    if not nominees:
        return
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    lines = [
        f'Hi {submission.name},',
        '',
        f'You are now in {submission.contest.title} on CirclePass.',
        '',
    ]
    for nominee in nominees:
        link = f'{frontend}/voting/private/{nominee.private_token}'
        lines.append(f'{nominee.category.name}: {link}')
    lines += [
        '',
        'Open your private page to copy your voting link, get flyers and manage your photo.',
        '',
        'CirclePass',
    ]
    _send_and_log_email(
        f'Your CirclePass voting links for {submission.contest.title}',
        '\n'.join(lines),
        [submission.email],
    )


def send_nomination_invite(submission):
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    link = f'{frontend}/voting/accept/{submission.private_token}'
    _send_and_log_email(
        f'You were nominated for {submission.contest.title}',
        '\n'.join([
            f'Hi {submission.name},',
            '',
            f'Someone entered you for {submission.contest.title} on CirclePass.',
            'Open your private link to accept or decline. Nothing is shown publicly until you accept.',
            '',
            link,
            '',
            'CirclePass',
        ]),
        [submission.email],
    )


def send_submission_received(submission):
    if not submission.email:
        return
    _send_and_log_email(
        f'Your nomination for {submission.contest.title}',
        '\n'.join([
            f'Hi {submission.name},',
            '',
            f'We received your nomination for {submission.contest.title}.',
            'You will get an email when it is active.',
            '',
            'CirclePass',
        ]),
        [submission.email],
    )


def activate_submission(submission, nominees=None):
    submission.status = 'ACTIVE'
    submission.save(update_fields=['status', 'updated_at'])
    nominees = nominees if nominees is not None else create_nominees_for_submission(submission)
    _send_nominee_links(submission, nominees)
    send_submission_received(submission)
    return nominees


def accept_submission(submission):
    with transaction.atomic():
        submission = VotingSubmission.objects.select_for_update().get(pk=submission.pk)
        if submission.status != 'INVITED':
            return submission, []
        submission.accepted_at = timezone.now()
        if submission.is_paid:
            return submission, activate_submission(submission)
        submission.status = 'PENDING_REVIEW'
        submission.save(update_fields=['accepted_at', 'status', 'updated_at'])
    return submission, []


def credit_organizer(contest, amount_kobo, reference, description):
    if amount_kobo <= 0:
        return
    wallet, _ = OrganizerWallet.objects.get_or_create(organizer=contest.organizer)
    with transaction.atomic():
        wallet = OrganizerWallet.objects.select_for_update().get(pk=wallet.pk)
        wallet.available_balance = F('available_balance') + amount_kobo
        wallet.total_earnings = F('total_earnings') + amount_kobo
        wallet.save(update_fields=['available_balance', 'total_earnings'])
        wallet.refresh_from_db()
        WalletTransaction.objects.create(
            wallet=wallet,
            type='CREDIT',
            amount=amount_kobo,
            balance_after=wallet.available_balance,
            reference=reference,
            description=description,
        )


def send_vote_receipt(tx):
    email = (tx.voter_email or '').strip()
    if not email:
        return
    _send_and_log_email(
        f'Your vote for {tx.nominee.name}',
        '\n'.join([
            f'Hi {tx.voter_name or "there"},',
            '',
            f'Your {tx.votes} vote{"s" if tx.votes != 1 else ""} for {tx.nominee.name} '
            f'in {tx.category.name} ({tx.contest.title}) counted.',
            f'Reference: {tx.reference}',
            '',
            'Thanks for voting on CirclePass.',
        ]),
        [email],
    )


def fulfill_voting_transaction(tx, verification_data=None):
    """Mark a paid vote successful once. Idempotent and atomic."""
    with transaction.atomic():
        fresh = VotingTransaction.objects.select_for_update().get(pk=tx.pk)
        if fresh.status == 'SUCCESS':
            return fresh
        cancelled = fresh.contest.status == 'CANCELLED'
        fresh.status = 'SUCCESS'
        fresh.paid_at = timezone.now()
        if verification_data:
            fresh.provider_data = verification_data
            fresh.channel = verification_data.get('channel', '') or fresh.channel
        fresh.save(update_fields=['status', 'paid_at', 'provider_data', 'channel'])
        if cancelled:
            # The contest closed before this payment was confirmed. The voter
            # was still charged, so record the money as refund due for the team
            # instead of counting votes in a cancelled contest.
            VotingContest.objects.filter(pk=fresh.contest_id).update(
                refund_due_kobo=F('refund_due_kobo') + fresh.total_kobo
            )
            return fresh
        VotingNominee.objects.filter(pk=fresh.nominee_id).update(
            votes_count=F('votes_count') + fresh.votes
        )
        credit_organizer(
            fresh.contest,
            fresh.organizer_credit_kobo,
            fresh.reference,
            f'Voting: {fresh.votes} votes for {fresh.nominee.name} ({fresh.contest.title})',
        )
    if fresh.contest.status != 'CANCELLED':
        try:
            if fresh.voter_user_id:
                from core.utils.score import award_vote_points
                award_vote_points(fresh.voter_user, fresh.contest)
        except Exception:
            logger.exception('Could not award Circle Score for vote %s', fresh.reference)
        try:
            send_vote_receipt(fresh)
        except Exception:
            logger.exception('Could not send voting receipt for %s', fresh.reference)
    return fresh


def fulfill_submission_payment(submission, verification_data=None):
    """Mark a paid nomination as paid once. Idempotent and atomic."""
    with transaction.atomic():
        fresh = VotingSubmission.objects.select_for_update().get(pk=submission.pk)
        if fresh.is_paid:
            return fresh
        fresh.is_paid = True
        if fresh.contest.status == 'CANCELLED':
            fresh.status = 'REJECTED'
            fresh.save(update_fields=['is_paid', 'status', 'updated_at'])
            VotingContest.objects.filter(pk=fresh.contest_id).update(
                refund_due_kobo=F('refund_due_kobo') + fresh.total_kobo
            )
            return fresh
        organizer_credit = max(0, fresh.amount_kobo - fresh.fee_kobo)
        if organizer_credit > 0:
            credit_organizer(
                fresh.contest,
                organizer_credit,
                fresh.payment_reference,
                f'Nomination fee: {fresh.name} ({fresh.contest.title})',
            )
        nominees = []
        if fresh.mode == 'SELF' or fresh.accepted_at:
            fresh.status = 'ACTIVE'
            fresh.save(update_fields=['is_paid', 'status', 'updated_at'])
            nominees = create_nominees_for_submission(fresh)
        else:
            fresh.status = 'INVITED'
            fresh.save(update_fields=['is_paid', 'status', 'updated_at'])
    if nominees:
        _send_nominee_links(fresh, nominees)
        send_submission_received(fresh)
    else:
        send_nomination_invite(fresh)
    return fresh


def _nominee_emails(contest):
    return {
        n.contact_email.strip().lower()
        for n in contest.nominees.filter(status='ACTIVE')
        if n.contact_email
    }


def send_voting_open(contest):
    """Email nominees and followers once when voting opens."""
    if contest.voting_open_notified_at:
        return
    contest.voting_open_notified_at = timezone.now()
    contest.save(update_fields=['voting_open_notified_at'])
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    link = f'{frontend}/voting/{contest.slug}'
    recipients = _nominee_emails(contest)
    for follower in FollowedOrganizer.objects.filter(
        organizer=contest.organizer, notify_email=True
    ).select_related('user'):
        if follower.user and follower.user.email:
            recipients.add(follower.user.email.strip().lower())
    for email in list(recipients)[:1000]:
        try:
            _send_and_log_email(
                f'Voting is open for {contest.title}',
                '\n'.join([
                    'Hi,',
                    '',
                    f'Voting is now open for {contest.title} on CirclePass.',
                    f'Vote here: {link}',
                    '',
                    'CirclePass',
                ]),
                [email],
            )
        except Exception:
            logger.exception('Could not send voting-open email to %s', email)


def send_voting_reminder(contest):
    """Email nominees and the organiser once when 24 hours or less remain."""
    if contest.reminder_sent_at:
        return
    contest.reminder_sent_at = timezone.now()
    contest.save(update_fields=['reminder_sent_at'])
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    link = f'{frontend}/voting/{contest.slug}'
    recipients = _nominee_emails(contest)
    org = contest.organizer
    org_email = (org.contact_email or (org.user.email if org.user else '') or '').strip().lower()
    if org_email:
        recipients.add(org_email)
    for email in list(recipients)[:1000]:
        try:
            _send_and_log_email(
                f'24 hours left to vote in {contest.title}',
                '\n'.join([
                    'Hi,',
                    '',
                    f'There are 24 hours left to vote in {contest.title} on CirclePass.',
                    f'Share the contest page: {link}',
                    '',
                    'CirclePass',
                ]),
                [email],
            )
        except Exception:
            logger.exception('Could not send voting reminder to %s', email)


def send_results_published(contest):
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    link = f'{frontend}/voting/{contest.slug}'
    recipients = set()
    for nominee in contest.nominees.filter(status='ACTIVE'):
        if nominee.contact_email:
            recipients.add(nominee.contact_email.strip().lower())
    for tx in contest.transactions.filter(status='SUCCESS'):
        if tx.voter_email:
            recipients.add(tx.voter_email.strip().lower())
    for email in list(recipients)[:1000]:
        _send_and_log_email(
            f'Results are out: {contest.title}',
            '\n'.join([
                'Hi,',
                '',
                f'The results for {contest.title} are now published on CirclePass.',
                f'See the winners: {link}',
                '',
                'CirclePass',
            ]),
            [email],
        )


def create_submission_payment(submission):
    """Initialize Paystack for a paid nomination submission."""
    from core.utils.paystack import initialize_transaction
    reference = new_reference('CPN')
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    email = submission.email
    data = initialize_transaction(
        submission.total_kobo,
        email,
        reference,
        callback_url=f'{frontend}/voting/accept/{submission.private_token}',
    )
    if not data.get('status'):
        raise RuntimeError(data.get('message') or 'Could not start payment.')
    payment_data = data.get('data') or {}
    submission.payment_reference = reference
    submission.payment_access_code = payment_data.get('access_code', '') or ''
    submission.payment_authorization_url = payment_data.get('authorization_url', '') or ''
    submission.status = 'AWAITING_PAYMENT'
    submission.save(update_fields=[
        'payment_reference', 'payment_access_code', 'payment_authorization_url',
        'status', 'updated_at',
    ])
    return {
        'reference': reference,
        'access_code': submission.payment_access_code,
        'authorization_url': submission.payment_authorization_url,
    }


def create_vote_payment(tx):
    from core.utils.paystack import initialize_transaction
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    data = initialize_transaction(
        tx.total_kobo,
        tx.voter_email,
        tx.reference,
        callback_url=f'{frontend}/voting/{tx.contest.slug}?vote_ref={tx.reference}',
    )
    if not data.get('status'):
        raise RuntimeError(data.get('message') or 'Could not start payment.')
    tx.provider_data = data.get('data') or {}
    tx.save(update_fields=['provider_data'])
    return {
        'reference': tx.reference,
        'access_code': (data.get('data') or {}).get('access_code', ''),
        'authorization_url': (data.get('data') or {}).get('authorization_url', ''),
    }


def record_free_vote(contest, category, nominee, voter_key, voter_email='', voter_name='', voter_user=None):
    with transaction.atomic():
        reference = new_reference('CPF')
        try:
            VotingFreeVote.objects.create(
                contest=contest, category=category, nominee=nominee,
                voter_key=voter_key, voter_email=voter_email,
            )
        except IntegrityError:
            raise ValueError('You have already used your free vote in this category. Share with friends to get more votes.')
        tx = VotingTransaction.objects.create(
            contest=contest, category=category, nominee=nominee,
            votes=1, amount_kobo=0, fee_kobo=0, total_kobo=0, organizer_credit_kobo=0,
            status='SUCCESS', provider='FREE', reference=reference,
            voter_name=voter_name, voter_email=voter_email, voter_key=voter_key,
            voter_user=voter_user if getattr(voter_user, 'is_authenticated', False) else None,
            paid_at=timezone.now(),
        )
        VotingNominee.objects.filter(pk=nominee.pk).update(votes_count=F('votes_count') + 1)
    try:
        if tx.voter_user_id:
            from core.utils.score import award_vote_points
            award_vote_points(tx.voter_user, contest)
    except Exception:
        pass
    try:
        send_vote_receipt(tx)
    except Exception:
        logger.exception('Could not send free vote receipt')
    return tx
