"""Circle Match flags and Circle Score helpers."""
from django.db import transaction
from django.db.models import F, Sum
from django.utils import timezone

from core.models import (
    CircleScoreAccount, CircleScoreConfig, CircleScoreEntry, CircleScoreReferral,
    PlatformSetting, User,
)


def circle_score_enabled():
    try:
        return bool(PlatformSetting.get_solo().circle_score_enabled)
    except Exception:
        return False


def circle_match_enabled():
    try:
        return bool(PlatformSetting.get_solo().circle_match_enabled)
    except Exception:
        return False


def score_config():
    return CircleScoreConfig.get_solo()


def level_for_points(points, cfg=None):
    cfg = cfg or score_config()
    points = max(0, int(points or 0))
    regular = max(1, int(cfg.regular_min or 10))
    insider = max(regular, int(cfg.insider_min or 100))
    icon = max(insider, int(cfg.icon_min or 300))
    if points >= icon:
        return {'level': 'Icon', 'min': icon, 'next': None, 'next_level': None, 'to_next': 0, 'progress': 100}
    if points >= insider:
        return {'level': 'Insider', 'min': insider, 'next': icon, 'next_level': 'Icon', 'to_next': icon - points,
                'progress': int(((points - insider) / max(1, icon - insider)) * 100)}
    if points >= regular:
        return {'level': 'Regular', 'min': regular, 'next': insider, 'next_level': 'Insider', 'to_next': insider - points,
                'progress': int(((points - regular) / max(1, insider - regular)) * 100)}
    return {'level': 'New', 'min': 0, 'next': regular, 'next_level': 'Regular', 'to_next': regular - points,
            'progress': int((points / max(1, regular)) * 100)}


def _account_for(user):
    account, _ = CircleScoreAccount.objects.get_or_create(user=user)
    return account


def _add_points_to_account(user_id, points):
    account = CircleScoreAccount.objects.select_for_update().filter(user_id=user_id).first()
    if not account:
        account = CircleScoreAccount.objects.create(user_id=user_id, points=0)
        account = CircleScoreAccount.objects.select_for_update().get(pk=account.pk)
    account.points = max(0, int(account.points or 0) + int(points or 0))
    account.save(update_fields=['points', 'updated_at'])
    return account


def add_positive_points(user, action, points, reference, description='', hold_reason='', suspicious=False):
    """Idempotent positive point award. Never lowers a score."""
    if not user or not getattr(user, 'is_authenticated', False):
        return None
    points = int(points or 0)
    if points <= 0:
        return None
    with transaction.atomic():
        if CircleScoreEntry.objects.filter(reference=reference).exists():
            return CircleScoreEntry.objects.get(reference=reference)
        status_value = 'HELD' if (suspicious or hold_reason) else 'POSTED'
        entry = CircleScoreEntry.objects.create(
            user=user, action=action, points=points, reference=reference,
            description=description[:255], status=status_value,
            suspicious_reason=hold_reason[:255],
        )
        if status_value == 'POSTED':
            _add_points_to_account(user.id, points)
        return entry


def remove_entry_points(entry, admin=None):
    with transaction.atomic():
        entry = CircleScoreEntry.objects.select_for_update().get(pk=entry.pk)
        if entry.status == 'POSTED':
            _add_points_to_account(entry.user_id, -int(entry.points or 0))
        entry.status = 'REMOVED'
        entry.reviewed_by = admin
        entry.reviewed_at = timezone.now()
        entry.save(update_fields=['status', 'reviewed_by', 'reviewed_at'])
        return entry


def post_entry_points(entry, admin=None):
    with transaction.atomic():
        entry = CircleScoreEntry.objects.select_for_update().get(pk=entry.pk)
        if entry.status == 'HELD':
            _add_points_to_account(entry.user_id, int(entry.points or 0))
        entry.status = 'POSTED'
        entry.reviewed_by = admin
        entry.reviewed_at = timezone.now()
        entry.save(update_fields=['status', 'reviewed_by', 'reviewed_at'])
        return entry


def _user_for_ticket(ticket):
    order = getattr(ticket, 'order', None)
    if not order:
        return None
    if order.attendee_id and order.attendee.user_id:
        return order.attendee.user
    emails = [ticket.attendee_email, order.guest_email]
    for email in emails:
        if email:
            user = User.objects.filter(email__iexact=email).first()
            if user:
                return user
    return None


def award_checkin_points(ticket):
    """Award Circle Score for a valid check-in once, and credit any friend referral."""
    if not circle_score_enabled():
        return None
    cfg = score_config()
    user = _user_for_ticket(ticket)
    if not user:
        return None
    event = ticket.order.event
    order = ticket.order
    try:
        if getattr(ticket, 'ticket_type_id', None) and ticket.ticket_type is not None:
            is_free = int(ticket.ticket_type.price or 0) == 0
        elif event.ticket_types.exists():
            is_free = all(int(t.price or 0) == 0 for t in event.ticket_types.all())
        else:
            is_free = True
    except Exception:
        is_free = False
    points = int(cfg.free_event_points if is_free else cfg.paid_event_points)
    day_start = timezone.localtime(timezone.now()).replace(hour=0, minute=0, second=0, microsecond=0)
    same_day = CircleScoreEntry.objects.filter(
        user=user, action='checkin', created_at__gte=day_start,
    ).exclude(status='REMOVED').count()
    hold_reason = ''
    if same_day >= 3:
        hold_reason = 'More than 3 check-ins in one day'
    entry = add_positive_points(
        user, 'checkin', points, f'checkin:{ticket.id}',
        f'Attended {event.title}', hold_reason=hold_reason,
    )
    # Friend came too: award the inviter once.
    try:
        emails = [e.strip().lower() for e in [ticket.attendee_email, order.guest_email, getattr(user, 'email', '')] if e]
        referral = CircleScoreReferral.objects.filter(
            invited_email__in=emails, status='PENDING', awarded=False,
        ).filter(event__in=[event, None]).order_by('created_at').first()
        if referral and referral.inviter_id != user.id:
            add_positive_points(
                referral.inviter, 'friend', int(cfg.friend_came_points),
                f'friend:{referral.id}',
                f'{user.get_full_name() or user.email.split("@")[0]} came to {event.title}',
            )
            referral.status = 'ATTENDED'
            referral.awarded = True
            referral.invited_user = user
            referral.attended_at = timezone.now()
            referral.save(update_fields=['status', 'awarded', 'invited_user', 'attended_at'])
    except Exception:
        pass
    return entry


def award_match_points(connection, user=None):
    if not circle_score_enabled():
        return None
    cfg = score_config()
    users = [user] if user else [connection.requester, connection.recipient]
    result = None
    for person in users:
        if not person:
            continue
        result = add_positive_points(
            person, 'match', int(cfg.match_met_points),
            f'match:{connection.id}:{person.id}',
            'Met somebody new through Circle Match',
        )
    return result


def award_gallery_points(item):
    if not circle_score_enabled() or not getattr(item, 'uploader_user_id', None):
        return None
    cfg = score_config()
    return add_positive_points(
        item.uploader_user, 'gallery', int(cfg.gallery_points),
        f'gallery:{item.id}',
        f'Added a photo to {item.event.title}',
    )


def award_vote_points(user, contest):
    if not circle_score_enabled() or not user or not getattr(user, 'is_authenticated', False):
        return None
    cfg = score_config()
    return add_positive_points(
        user, 'vote', int(cfg.vote_points),
        f'vote:{contest.id}:{user.id}',
        f'Voted in {contest.title}',
    )


def award_rating_points(rating):
    if not circle_score_enabled():
        return None
    cfg = score_config()
    return add_positive_points(
        rating.user, 'rating', int(cfg.rating_points),
        f'rating:{rating.event_id}:{rating.user_id}',
        f'Rated {rating.event.title}',
    )


def effective_sold_count(ticket_type):
    from core.models import OrderItem
    completed = OrderItem.objects.filter(ticket_type=ticket_type, order__status='COMPLETED').aggregate(s=Sum('quantity'))['s'] or 0
    return max(int(completed), int(ticket_type.quantity_sold or 0))
