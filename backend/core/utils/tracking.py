"""Visitor and conversion tracking (Part 2 item 74 / Attachment B).

Raw events live in TrackingEvent; a periodic job rolls them up into hourly and
daily totals per event in TrackingRollup. Organisers only ever read aggregated
figures (built in Part 3).
"""
from __future__ import annotations

import logging
import re
from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone

logger = logging.getLogger(__name__)

LAGOS_TZ = ZoneInfo('Africa/Lagos')

TRACKING_EVENT_NAMES = (
    'event_view',
    'get_tickets_click',
    'tickets_selected',
    'checkout_started',
    'payment_started',
    'order_paid',
    'payment_failed',
    'share_click',
    'save_event',
    'calendar_add',
    'waitlist_join',
    'presale_join',
    'soldout_seen',
)
TRACKING_EVENT_SET = set(TRACKING_EVENT_NAMES)

# Channels shown to organisers (Attachment B 2.3).
SOURCE_CHANNELS = (
    'WhatsApp',
    'Instagram',
    'TikTok',
    'X',
    'Facebook',
    'Google',
    'Email',
    'Marketing campaigns',
    'Promoters',
    'Promo codes',
    'Flyer QR',
    'CircleDP',
    'CirclePass',
    'Direct',
    'Other',
)

_SOURCE_ALIASES = {
    'whatsapp': 'WhatsApp',
    'wa': 'WhatsApp',
    'instagram': 'Instagram',
    'instagram_bio': 'Instagram',
    'instagram_story': 'Instagram',
    'ig': 'Instagram',
    'tiktok': 'TikTok',
    'x': 'X',
    'twitter': 'X',
    'facebook': 'Facebook',
    'fb': 'Facebook',
    'google': 'Google',
    'email': 'Email',
    'announcement': 'Marketing campaigns',
    'marketing': 'Marketing campaigns',
    'campaign': 'Marketing campaigns',
    'promoter': 'Promoters',
    'referral': 'Promoters',
    'promo': 'Promo codes',
    'promo_code': 'Promo codes',
    'discount': 'Promo codes',
    'qr': 'Flyer QR',
    'flyer_qr': 'Flyer QR',
    'circledp': 'CircleDP',
    'circlepass': 'CirclePass',
    'direct': 'Direct',
    'other': 'Other',
}

_REFERRER_RULES = (
    ('whatsapp', 'WhatsApp'),
    ('instagram', 'Instagram'),
    ('tiktok', 'TikTok'),
    ('twitter.com', 'X'),
    ('x.com', 'X'),
    ('t.co', 'X'),
    ('facebook', 'Facebook'),
    ('fb.me', 'Facebook'),
    ('google.', 'Google'),
    ('bing.', 'Google'),
    ('duckduckgo.', 'Google'),
    ('mail.google', 'Email'),
    ('outlook.', 'Email'),
    ('yahoo.', 'Email'),
    ('circlepass', 'CirclePass'),
)

# Bots, uptime monitors and link-preview fetchers must not be counted as visits.
_BOT_RE = re.compile(
    r'(facebookexternalhit|facebot|twitterbot|telegrambot|discordbot|slackbot|'
    r'linkedinbot|whatsapp/2|googlebot|bingbot|yandexbot|duckduckbot|applebot|'
    r'baiduspider|semrushbot|ahrefsbot|mj12bot|petalbot|curl/|wget/|python-requests|'
    r'python-urllib|go-http-client|axios/|node-fetch|okhttp/|headlesschrome|phantomjs|'
    r'playwright|puppeteer|selenium|lighthouse|pagespeed|uptimerobot|pingdom|statuscake|'
    r'preview|slurp|ia_archiver)',
    re.IGNORECASE,
)


def is_bot_user_agent(user_agent: str | None) -> bool:
    ua = (user_agent or '').strip()
    if not ua:
        return True
    # WhatsApp's link-preview fetcher sends a short "WhatsApp/2.x" UA with no
    # Mozilla prefix; the in-app browser includes Mozilla/Chrome, so keep that.
    if ua.startswith('WhatsApp/') and 'Mozilla' not in ua:
        return True
    return bool(_BOT_RE.search(ua))


def normalize_source(raw: str | None, referrer: str = '') -> str:
    """Turn a ?src= value (or referrer) into a source channel name."""
    value = (raw or '').strip().lower()
    if value:
        if value in _SOURCE_ALIASES:
            return _SOURCE_ALIASES[value]
        for key, channel in _SOURCE_ALIASES.items():
            if key and key in value:
                return channel
        return 'Other'
    ref = (referrer or '').strip().lower()
    if ref:
        try:
            from urllib.parse import urlparse

            host = urlparse(ref).netloc.lower()
        except Exception:
            host = ref
        if host:
            for needle, channel in _REFERRER_RULES:
                if needle in host:
                    return channel
    return 'Direct'


def detect_device_type(user_agent: str | None) -> str:
    ua = (user_agent or '').lower()
    if not ua:
        return 'desktop'
    if re.search(r'ipad|tablet|playbook|silk|(android(?!.*mobile))', ua):
        return 'tablet'
    if re.search(r'mobile|iphone|ipod|android|blackberry|opera mini|iemobile', ua):
        return 'phone'
    return 'desktop'


def client_ip(request) -> str:
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', '') or ''


def approximate_geo(request) -> tuple[str, str]:
    """Approximate state and city from CDN/proxy geo headers when available.

    No raw IP addresses are stored. When the edge/proxy does not provide geo
    headers, these stay blank rather than guessing.
    """
    meta = request.META
    city = (
        meta.get('HTTP_CF_IP_CITY')
        or meta.get('HTTP_X_VERCEL_IP_CITY')
        or meta.get('HTTP_CLOUDFRONT_VIEWER_CITY')
        or meta.get('HTTP_X_APPENGINE_CITY')
        or ''
    )
    state = (
        meta.get('HTTP_CF_REGION')
        or meta.get('HTTP_X_VERCEL_IP_REGION')
        or meta.get('HTTP_CLOUDFRONT_VIEWER_REGION')
        or meta.get('HTTP_X_APPENGINE_REGION')
        or ''
    )
    return state.strip()[:120], city.strip()[:120]


def link_visitor_to_user(visitor_id: str, user):
    """Tie an anonymous visitor ID to an account and backfill earlier events."""
    from core.models import TrackingEvent, VisitorLink

    visitor_id = (visitor_id or '').strip()[:64]
    if not visitor_id or not user or not getattr(user, 'is_authenticated', False):
        return
    try:
        VisitorLink.objects.update_or_create(
            visitor_id=visitor_id,
            defaults={'user': user},
        )
        TrackingEvent.objects.filter(visitor_id=visitor_id, user__isnull=True).update(user=user)
    except Exception:
        logger.exception('Failed to link visitor %s to user', visitor_id)


def event_is_internal_for_user(user, event) -> bool:
    """True when this visitor organises (or co-hosts) the event."""
    if not event or not user or not getattr(user, 'is_authenticated', False):
        return False
    try:
        from api.permissions import user_can_manage_event

        return bool(user_can_manage_event(user, event))
    except Exception:
        return False


def record_tracking_event(
    request,
    name: str,
    *,
    event=None,
    user=None,
    order=None,
    visitor_id: str = '',
    session_id: str = '',
    device_type: str = '',
    source: str = '',
    campaign: str = '',
    path: str = '',
    referrer: str = '',
    metadata: dict | None = None,
    state: str = '',
    city: str = '',
    skip_bot_check: bool = False,
):
    from core.models import TrackingEvent

    if name not in TRACKING_EVENT_SET:
        return None

    ua = request.META.get('HTTP_USER_AGENT', '') if request is not None else ''
    if not skip_bot_check and is_bot_user_agent(ua):
        return None

    if request is not None and user is None and getattr(request, 'user', None) is not None:
        if request.user.is_authenticated:
            user = request.user
    if event is not None and event_is_internal_for_user(user, event):
        return None

    if request is not None:
        if not state and not city:
            state, city = approximate_geo(request)
        if not device_type:
            device_type = detect_device_type(ua)
        if not referrer:
            referrer = (request.META.get('HTTP_REFERER') or '')[:500]
    device_type = (device_type or 'desktop')[:20]
    if device_type not in ('phone', 'tablet', 'desktop'):
        device_type = 'desktop'

    visitor_id = (visitor_id or '').strip()[:64]
    source_channel = normalize_source(source, referrer)

    if visitor_id and user is not None:
        link_visitor_to_user(visitor_id, user)

    try:
        return TrackingEvent.objects.create(
            name=name,
            visitor_id=visitor_id,
            user=user if getattr(user, 'is_authenticated', False) else None,
            event=event,
            order=order,
            session_id=(session_id or '')[:64],
            device_type=device_type,
            state=(state or '')[:120],
            city=(city or '')[:120],
            source=source_channel,
            campaign=(campaign or '')[:100],
            path=(path or '')[:500],
            referrer=(referrer or '')[:500],
            metadata=metadata or {},
        )
    except Exception:
        logger.exception('Failed to record tracking event %s', name)
        return None


def _order_buyer_user(order):
    try:
        if order.attendee and order.attendee.user_id:
            return order.attendee.user
    except Exception:
        pass
    return None


def record_order_paid(order):
    """Server-side order_paid event. One per order, ever."""
    from core.models import TrackingEvent

    if not order:
        return None
    try:
        if TrackingEvent.objects.filter(name='order_paid', order=order).exists():
            return None
        user = _order_buyer_user(order)
        source = (order.last_source or '').strip()
        if not source:
            source = _fallback_order_source(order)
        return record_tracking_event(
            None,
            'order_paid',
            event=order.event,
            user=user,
            order=order,
            visitor_id=order.visitor_id or '',
            source=source,
            campaign=order.source_campaign or '',
            metadata={
                'order_id': order.id,
                'total_amount': order.total_amount,
                'tickets': order.tickets.count(),
                'first_source': order.first_source or source,
                'last_source': source,
            },
            skip_bot_check=True,
        )
    except Exception:
        logger.exception('Failed to record order_paid for order %s', getattr(order, 'id', None))
        return None


def record_payment_failed(order, reason: str = ''):
    from core.models import TrackingEvent

    if not order:
        return None
    try:
        if TrackingEvent.objects.filter(name='payment_failed', order=order).exists():
            return None
        user = _order_buyer_user(order)
        source = (order.last_source or '').strip() or _fallback_order_source(order)
        return record_tracking_event(
            None,
            'payment_failed',
            event=order.event,
            user=user,
            order=order,
            visitor_id=order.visitor_id or '',
            source=source,
            campaign=order.source_campaign or '',
            metadata={'order_id': order.id, 'reason': (reason or '')[:120]},
            skip_bot_check=True,
        )
    except Exception:
        logger.exception('Failed to record payment_failed for order %s', getattr(order, 'id', None))
        return None


def _fallback_order_source(order) -> str:
    """Best available source for an order when the browser sent no attribution."""
    if getattr(order, 'referral_code', ''):
        return 'Promoters'
    try:
        if order.discount_redemptions.exists():
            return 'Promo codes'
    except Exception:
        pass
    return 'Direct'


def apply_order_attribution(order, tracking_data, discount_used: bool = False):
    """Save first/last source and visitor ID on a newly-created order."""
    data = tracking_data if isinstance(tracking_data, dict) else {}
    raw_first = str(data.get('first_source') or '').strip()
    raw_last = str(data.get('last_source') or '').strip()
    campaign = str(data.get('campaign') or '').strip()[:100]
    visitor_id = str(data.get('visitor_id') or '').strip()[:64]

    first = normalize_source(raw_first) if raw_first else ''
    last = normalize_source(raw_last) if raw_last else ''

    promo_source = False
    if discount_used:
        try:
            promo_source = order.discount_redemptions.exists()
        except Exception:
            promo_source = False

    if getattr(order, 'referral_code', ''):
        if not last or last in ('Direct', 'Other'):
            last = 'Promoters'
    elif promo_source and (not last or last in ('Direct', 'Other')):
        last = 'Promo codes'

    if not last:
        last = _fallback_order_source(order)
    if not first:
        first = last

    order.first_source = first[:50]
    order.last_source = last[:50]
    order.source_campaign = campaign
    order.visitor_id = visitor_id
    try:
        order.save(update_fields=['first_source', 'last_source', 'source_campaign', 'visitor_id'])
    except Exception:
        logger.exception('Failed to save order attribution for order %s', getattr(order, 'id', None))


def rollup_tracking_events(now=None) -> dict:
    """Roll raw tracking events into hourly and daily totals per event.

    Runs every 15 minutes and is safe to run repeatedly: affected recent
    buckets are rebuilt from raw events. Raw events older than 13 months are
    deleted.
    """
    from django.db.models import Count
    from core.models import TrackingEvent, TrackingRollup

    now = now or timezone.now()
    horizon = now - timedelta(days=40)
    last_updated = (
        TrackingRollup.objects.order_by('-updated_at')
        .values_list('updated_at', flat=True)
        .first()
    )
    recompute_from = max(last_updated - timedelta(hours=2), horizon) if last_updated else horizon
    local_from = recompute_from.astimezone(LAGOS_TZ)
    day_floor_local = local_from.replace(hour=0, minute=0, second=0, microsecond=0)
    hour_floor_local = local_from.replace(minute=0, second=0, microsecond=0)
    fetch_from = day_floor_local.astimezone(ZoneInfo('UTC'))

    counts = {'hourly': 0, 'daily': 0, 'events': 0}
    metric_fields = {
        'event_view': 'visits',
        'get_tickets_click': 'get_tickets_clicks',
        'tickets_selected': 'tickets_selected',
        'checkout_started': 'checkout_started',
        'payment_started': 'payment_started',
        'order_paid': 'orders_paid',
        'payment_failed': 'payment_failed',
        'share_click': 'share_clicks',
        'save_event': 'save_events',
        'calendar_add': 'calendar_adds',
        'waitlist_join': 'waitlist_joins',
        'presale_join': 'presale_joins',
        'soldout_seen': 'soldout_seen',
    }

    rows = (
        TrackingEvent.objects.filter(created_at__gte=fetch_from, event__isnull=False)
        .values('event_id', 'name', 'visitor_id', 'source', 'created_at')
        .order_by('created_at')
    )
    by_event = defaultdict(list)
    for row in rows.iterator(chunk_size=4000):
        by_event[row['event_id']].append(row)

    def bucketize(event_id: int, granularity: str, key_fn, min_bucket):
        buckets = {}
        for row in by_event[event_id]:
            local_dt = row['created_at'].astimezone(LAGOS_TZ)
            key = key_fn(local_dt)
            if key < min_bucket:
                continue
            bucket = buckets.get(key)
            if bucket is None:
                bucket = {
                    'counts': defaultdict(int),
                    'visitor_ids': set(),
                    'source_counts': defaultdict(int),
                    'visitors': 0,
                }
                buckets[key] = bucket
            name = row['name']
            bucket['counts'][name] += 1
            visitor = row['visitor_id'] or ''
            if name == 'event_view':
                bucket['visitor_ids'].add(visitor or f"__anon_{len(bucket['visitor_ids'])}")
                bucket['source_counts'][row['source'] or 'Direct'] += 1
        out = []
        for key, bucket in buckets.items():
            obj = TrackingRollup(
                event_id=event_id,
                granularity=granularity,
                bucket_start=key.astimezone(ZoneInfo('UTC')),
                source_counts=dict(bucket['source_counts']),
                updated_at=timezone.now(),
            )
            for name, field in metric_fields.items():
                setattr(obj, field, bucket['counts'].get(name, 0))
            obj.unique_visitors = len(bucket['visitor_ids']) if granularity == 'HOURLY' else len(bucket['visitor_ids'])
            out.append(obj)
        return out

    min_hour_local = hour_floor_local
    min_day_local = day_floor_local

    for event_id in by_event.keys():
        counts['events'] += 1
        # Hourly
        hourly = bucketize(
            event_id,
            'HOURLY',
            lambda dt: dt.replace(minute=0, second=0, microsecond=0),
            min_hour_local,
        )
        TrackingRollup.objects.filter(
            event_id=event_id,
            granularity='HOURLY',
            bucket_start__gte=min_hour_local.astimezone(ZoneInfo('UTC')),
        ).delete()
        TrackingRollup.objects.bulk_create(hourly)
        counts['hourly'] += len(hourly)

        # Daily
        daily = bucketize(
            event_id,
            'DAILY',
            lambda dt: dt.replace(hour=0, minute=0, second=0, microsecond=0),
            min_day_local,
        )
        TrackingRollup.objects.filter(
            event_id=event_id,
            granularity='DAILY',
            bucket_start__gte=min_day_local.astimezone(ZoneInfo('UTC')),
        ).delete()
        TrackingRollup.objects.bulk_create(daily)
        counts['daily'] += len(daily)

    # Keep raw events for 13 months; totals live as long as the event exists.
    cutoff = now - timedelta(days=395)
    TrackingEvent.objects.filter(created_at__lt=cutoff).delete()
    return counts
