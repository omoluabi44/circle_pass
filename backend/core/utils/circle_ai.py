"""Circle AI (Step 10).

The AI model is only the planner. Every real action is a server-side tool in
this module, with the same permission checks as the normal screen. Actions that
change data are shown as a card first and run only after the person approves.
Read-only tools run during the chat to answer questions from the person's own
real data. No tool ever moves money or changes a bank account.
"""
import json
import logging
import os
import re
import secrets
from datetime import datetime, time, timedelta
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.db import transaction
from django.db.models import Min, Q, Sum
from django.utils import timezone
from django.utils.crypto import get_random_string

from core.models import (
    AuditLog, CircleAIAction, CircleAIConversation, CircleAIMessage,
    CircleMatchSetting, Discount, Event, EventAnnouncement, EventCategory,
    EventGalleryItem, EventSeries, EventSeriesItem, FollowedOrganizer, OrganizerProfile, OrganizerWallet,
    Payout, PlatformSetting, Referral, SavedEvent, TeamMember, Ticket,
    TicketType, Venue, VotingContest, VotingNominee, VotingTransaction,
)
from core.utils.audit import log_audit

logger = logging.getLogger(__name__)

LAGOS = ZoneInfo('Africa/Lagos')

GROUP_LABELS = {
    'create': 'Create',
    'change': 'Change',
    'sell': 'Sell',
    'people': 'People',
    'money': 'Money',
    'attendee': 'Attendee',
    'answer': 'Answer',
    'advise': 'Advise',
}


class ToolError(Exception):
    """A user-facing problem with a tool call (missing info, permission...)."""


class AIUnavailable(Exception):
    """The AI model cannot be reached, or no key is configured."""


# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
def ai_key():
    return (os.environ.get('GEMINI_API_KEY') or os.environ.get('CIRCLE_AI_API_KEY') or '').strip()


def ai_model_name():
    return (os.environ.get('GEMINI_MODEL') or 'gemini-2.5-flash').strip()


def ai_available():
    return bool(ai_key())


def ai_config(setting=None):
    setting = setting or PlatformSetting.get_solo()
    key_ok = ai_available()
    switch_on = bool(setting.circle_ai_enabled)
    if not key_ok:
        reason = 'ai_key_missing'
    elif not switch_on:
        reason = 'switch_off'
    else:
        reason = 'ready'
    return {
        'enabled': switch_on,
        'available': key_ok,
        'ready': bool(key_ok and switch_on),
        'reason': reason,
    }


def _setting():
    return PlatformSetting.get_solo()


def circle_ai_ready():
    try:
        return ai_config()['ready']
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def naira(kobo):
    try:
        value = Decimal(int(kobo or 0)) / Decimal(100)
    except Exception:
        return '₦0'
    if value == value.to_integral_value():
        return f'₦{int(value):,}'
    return f'₦{value:,.2f}'


def _s(v, max_len=255):
    return ' '.join(str(v or '').split()).strip()[:max_len]


def _dec_float(v, default=None):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def _kobo_from_naira(value, label='price', allow_zero=True):
    if value is None or value == '':
        raise ToolError(f'Give me the {label} in naira.')
    try:
        amount = Decimal(str(value).replace(',', '').replace('₦', '').strip())
    except (InvalidOperation, ValueError):
        raise ToolError(f'The {label} must be a number, e.g. 5000.')
    if amount < 0:
        raise ToolError(f'The {label} cannot be negative.')
    if not allow_zero and amount <= 0:
        raise ToolError(f'The {label} must be more than ₦0.')
    kobo = int((amount * Decimal(100)).quantize(Decimal('1')))
    return kobo


def _parse_date(value, label='date'):
    raw = _s(value, 40)
    if not raw:
        raise ToolError(f'What {label} should I use?')
    for fmt in ('%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%Y/%m/%d'):
        try:
            return datetime.strptime(raw[:10], fmt).date()
        except ValueError:
            continue
    raise ToolError(f'Use a date like 2027-03-15 for the {label}.')


def _parse_time(value, label='time'):
    raw = _s(value, 20).upper()
    if not raw:
        raise ToolError(f'What {label} should I use?')
    for fmt in ('%H:%M', '%H:%M:%S', '%I:%M %p', '%I:%M%p', '%I %p', '%I%p'):
        try:
            return datetime.strptime(raw, fmt).time()
        except ValueError:
            continue
    raise ToolError(f'Use a time like 20:00 (24-hour) for the {label}.')


def _local_dt(d, t):
    return datetime.combine(d, t).replace(tzinfo=LAGOS)


def _short_dt(dt):
    if not dt:
        return 'date not set'
    local = timezone.localtime(dt) if timezone.is_aware(dt) else dt.replace(tzinfo=LAGOS)
    return local.strftime('%a %-d %b %Y, %H:%M').replace(' 0', ' ') if os.name != 'nt' else local.strftime('%a %d %b %Y, %H:%M')


def _iso(dt):
    if not dt:
        return None
    return timezone.localtime(dt).isoformat() if timezone.is_aware(dt) else dt.replace(tzinfo=LAGOS).isoformat()


def _truthy(value, default=None):
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    raw = str(value).strip().lower()
    if raw in ('1', 'true', 'yes', 'on'):
        return True
    if raw in ('0', 'false', 'no', 'off'):
        return False
    return default


def _organizer_for(user):
    if not user or not getattr(user, 'is_authenticated', False):
        return None
    return OrganizerProfile.objects.filter(user=user).first()


def _ensure_organizer_account(user):
    """Mirror EventViewSet.perform_create: organiser/admin can create one."""
    organizer = _organizer_for(user)
    if organizer:
        return organizer
    if getattr(user, 'role', '') in ('ADMIN', 'ORGANIZER'):
        from core.models import OrganizerVerification
        organizer = OrganizerProfile.objects.create(
            user=user,
            company_name=(f"{user.username} Events" if getattr(user, 'role', '') != 'ADMIN' else 'CirclePass Admin'),
            is_verified=(getattr(user, 'role', '') == 'ADMIN'),
        )
        OrganizerWallet.objects.get_or_create(organizer=organizer)
        OrganizerVerification.objects.get_or_create(organizer=organizer)
        return organizer
    raise ToolError('Only an organiser account can do that. Switch to your organiser account first.')


def _manageable_events(user):
    if not user or not getattr(user, 'is_authenticated', False):
        return Event.objects.none()
    return Event.objects.filter(
        Q(organizer__user=user) |
        Q(
            event_team_members__user=user,
            event_team_members__status='ACTIVE',
            event_team_members__role__in=['CO_HOST', 'ORGANIZER_ADMIN'],
        )
    ).distinct()


def _resolve_event(user, ref=None, ctx=None, require_manage=True):
    ctx = ctx or {}
    base = _manageable_events(user) if require_manage else Event.objects.filter(
        status__in=['PUBLISHED', 'LIVE'], is_hidden=False, visibility='PUBLIC'
    )
    if ref in (None, ''):
        context_event = ctx.get('event')
        if context_event is not None:
            ev = base.filter(pk=context_event.pk).first() if require_manage else base.filter(pk=context_event.pk).first()
            if ev:
                return ev
        raise ToolError('Which event do you mean? Tell me the event name, or pick one in the event menu.')
    if isinstance(ref, bool):
        raise ToolError('Tell me which event you mean.')
    if isinstance(ref, int) or (isinstance(ref, str) and ref.strip().isdigit()):
        ev = base.filter(pk=int(ref)).first()
        if ev:
            return ev
        raise ToolError('I could not find that event in your account.')
    text = _s(ref, 180)
    if not text:
        raise ToolError('Tell me which event you mean.')
    exact = base.filter(Q(title__iexact=text) | Q(slug__iexact=text)).first()
    if exact:
        return exact
    matches = list(base.filter(Q(title__icontains=text) | Q(slug__icontains=text)).order_by('-id')[:6])
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        names = ', '.join(f'"{m.title}"' for m in matches[:4])
        raise ToolError(f'More than one event matches "{text}": {names}. Which one do you mean?')
    raise ToolError(f'I could not find an event called "{text}" in your account.')


def _resolve_category(ref):
    text = _s(ref, 120)
    if not text:
        raise ToolError('Which category does the event belong to?')
    cat = EventCategory.objects.filter(Q(name__iexact=text) | Q(slug__iexact=text)).first()
    if not cat:
        cat = EventCategory.objects.filter(name__icontains=text).first()
    if not cat:
        names = ', '.join(EventCategory.objects.order_by('name').values_list('name', flat=True)[:40])
        raise ToolError(f'I could not find the category "{text}". Use one of: {names}.')
    return cat


def _tier_for_ticket(name, price_kobo):
    upper = _s(name, 120).upper()
    if price_kobo == 0:
        return 'FREE'
    if 'EARLY' in upper:
        return 'EARLY_BIRD'
    if 'VVIP' in upper:
        return 'VVIP'
    if 'VIP' in upper:
        return 'VIP'
    return 'REGULAR'


def _ticket_tier_from_name(event, ref):
    if ref in (None, ''):
        raise ToolError('Which ticket type do you mean?')
    if isinstance(ref, int) or (isinstance(ref, str) and ref.strip().isdigit()):
        tt = event.ticket_types.filter(pk=int(ref)).first()
        if tt:
            return tt
    text = _s(ref, 120)
    tt = event.ticket_types.filter(name__iexact=text).first()
    if not tt:
        tt = event.ticket_types.filter(name__icontains=text).first()
    if not tt:
        names = ', '.join(event.ticket_types.values_list('name', flat=True)) or 'none yet'
        raise ToolError(f'I could not find the ticket type "{text}" on {event.title}. It has: {names}.')
    return tt


def _resolve_public_event(ref, ctx=None):
    return _resolve_event(ctx.get('user') if ctx else None, ref, ctx=ctx, require_manage=False)


def _log_ai(actor, request, action, entity_type, entity_id, summary, before=None, after=None):
    text = summary.strip()
    if 'by Circle AI' not in text:
        text = f'{text} — by Circle AI'
    try:
        log_audit(
            actor, action=action, entity_type=entity_type, entity_id=entity_id,
            summary=text[:255], before=before or {}, after=after or {}, request=request,
        )
    except Exception:
        logger.exception('Circle AI audit log failed')


def _event_row(event):
    return {
        'id': event.id,
        'title': event.title,
        'slug': event.slug,
        'status': event.status,
        'start_time': _iso(event.start_time),
        'end_time': _iso(event.end_time),
        'venue': event.venue.name if event.venue else event.location_name,
        'city': event.city,
        'state': event.state,
        'public_url': f"{getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')}/e/{event.slug}",
    }


def _revalidate_event_manage(user, event_id):
    event = _manageable_events(user).filter(pk=event_id).first() if event_id else None
    if not event:
        raise ToolError('You no longer have permission to manage that event.')
    return event


# ---------------------------------------------------------------------------
# READ / LINK tools
# ---------------------------------------------------------------------------
def run_search_events(args, ctx):
    user = ctx.get('user')
    now = timezone.now()
    qs = Event.objects.filter(
        status__in=['PUBLISHED', 'LIVE'], is_hidden=False, visibility='PUBLIC',
        start_time__isnull=False,
    ).select_related('venue', 'category').order_by('start_time', 'id')

    date_from = _parse_date(args.get('date_from'), 'start date') if args.get('date_from') else None
    date_to = _parse_date(args.get('date_to'), 'end date') if args.get('date_to') else None
    if date_from and not date_to:
        date_to = date_from
    if date_from:
        start = _local_dt(date_from, time.min)
        end = _local_dt(date_to, time(23, 59, 59))
        qs = qs.filter(start_time__gte=start, start_time__lte=end)
    else:
        qs = qs.filter(Q(end_time__gte=now) | Q(start_time__gte=now))

    city = _s(args.get('city'), 80)
    if city:
        qs = qs.filter(Q(city__icontains=city) | Q(venue__location__icontains=city) | Q(state__icontains=city))

    query = _s(args.get('query'), 160)
    if query:
        terms = [t for t in re.split(r'\s+', query) if len(t) > 1][:6]
        if terms:
            cond = Q()
            for term in terms:
                cond |= (
                    Q(title__icontains=term) | Q(description__icontains=term) |
                    Q(venue__name__icontains=term) | Q(venue__location__icontains=term) |
                    Q(city__icontains=term) | Q(state__icontains=term) |
                    Q(category__name__icontains=term)
                )
            qs = qs.filter(cond)

    max_price = args.get('max_price_naira')
    max_kobo = None
    if max_price not in (None, ''):
        max_kobo = _kobo_from_naira(max_price, 'maximum price')
    free_only = _truthy(args.get('free_only'), False)

    rows = []
    for event in qs[:80]:
        tiers = list(event.ticket_types.filter(is_active=True))
        prices = [t.price for t in tiers if t.quantity_remaining > 0]
        if not prices:
            if tiers:
                continue
            prices = [0]
        min_price = min(prices)
        if free_only and min_price != 0:
            continue
        if max_kobo is not None and min_price > max_kobo:
            continue
        rows.append({
            'id': event.id,
            'title': event.title,
            'slug': event.slug,
            'url': f"/e/{event.slug}",
            'start_time': _iso(event.start_time),
            'venue': event.venue.name if event.venue else event.location_name,
            'city': event.city,
            'state': event.state,
            'category': event.category.name if event.category else '',
            'price_from_kobo': min_price,
            'price_from': naira(min_price),
            'is_free': min_price == 0,
            'cover_image': event.cover_image or '',
        })
        if len(rows) >= 8:
            break
    return {'count': len(rows), 'events': rows}


def run_get_my_tickets(args, ctx):
    user = ctx.get('user')
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in to see your own tickets.')
    qs = Ticket.objects.filter(
        Q(order__attendee__user=user) |
        Q(attendee_email__iexact=user.email) |
        Q(order__guest_email__iexact=user.email)
    ).select_related('ticket_type__event__venue', 'order').exclude(
        status='INVALIDATED'
    ).order_by('-order__created_at', '-id')[:10]
    rows = []
    for t in qs:
        event = t.ticket_type.event if t.ticket_type_id else None
        rows.append({
            'ticket_type': t.ticket_type.name if t.ticket_type_id else '',
            'event_title': event.title if event else '',
            'event_slug': event.slug if event else '',
            'event_start': _iso(event.start_time) if event and event.start_time else None,
            'venue': (event.venue.name if event and event.venue else (event.location_name if event else '')),
            'status': t.status,
            'url': '/dashboard/tickets',
        })
    return {'count': len(rows), 'tickets': rows}


def run_list_my_events(args, ctx):
    user = ctx.get('user')
    events = _manageable_events(user).select_related('venue', 'category').order_by('-id')[:30]
    return {'count': events.count() if hasattr(events, 'count') else len(events), 'events': [_event_row(e) for e in events]}


def _scope_events(user, args, ctx):
    if args.get('event') not in (None, ''):
        return [_resolve_event(user, args.get('event'), ctx=ctx)]
    if ctx.get('event') is not None:
        return [_resolve_event(user, None, ctx=ctx)]
    return list(_manageable_events(user).select_related('venue').order_by('-id')[:50])


def _sales_for_event(event):
    from core.models import Order
    orders = Order.objects.filter(event=event, status='COMPLETED')
    agg = orders.aggregate(subtotal=Sum('subtotal'), discount=Sum('discount_amount'), total=Sum('total_amount'))
    subtotal = int(agg.get('subtotal') or 0)
    discount = int(agg.get('discount') or 0)
    gross = subtotal - discount
    net = int(gross * 0.95) if event.absorb_fees else gross
    tickets_sold = Ticket.objects.filter(
        ticket_type__event=event, status__in=['ISSUED', 'ACTIVE', 'USED']
    ).count()
    check_ins = Ticket.objects.filter(ticket_type__event=event, status='USED').count()
    return {
        'event_id': event.id, 'title': event.title, 'status': event.status,
        'start_time': _iso(event.start_time),
        'orders': orders.count(),
        'tickets_sold': tickets_sold,
        'checked_in': check_ins,
        'gross_kobo': gross,
        'gross': naira(gross),
        'net_kobo': net,
        'net': naira(net),
        'page_views': event.page_views,
        'capacity': event.capacity,
    }


def run_sales_summary(args, ctx):
    user = ctx.get('user')
    events = _scope_events(user, args, ctx)
    rows = [_sales_for_event(e) for e in events]
    total = {
        'orders': sum(r['orders'] for r in rows),
        'tickets_sold': sum(r['tickets_sold'] for r in rows),
        'checked_in': sum(r['checked_in'] for r in rows),
        'gross_kobo': sum(r['gross_kobo'] for r in rows),
        'net_kobo': sum(r['net_kobo'] for r in rows),
        'page_views': sum(r['page_views'] for r in rows),
    }
    total['gross'] = naira(total['gross_kobo'])
    total['net'] = naira(total['net_kobo'])
    return {'scope': 'events', 'totals': total, 'events': rows[:20]}


def run_attendees_summary(args, ctx):
    user = ctx.get('user')
    events = _scope_events(user, args, ctx)
    out = []
    for event in events:
        tickets = Ticket.objects.filter(ticket_type__event=event).exclude(status='INVALIDATED')
        tiers = []
        for tt in event.ticket_types.all():
            sold = Ticket.objects.filter(ticket_type=tt).exclude(status='INVALIDATED').count()
            tiers.append({
                'name': tt.name, 'price_kobo': tt.price, 'price': naira(tt.price),
                'quantity': tt.quantity, 'sold': sold, 'remaining': max(tt.quantity - max(sold, tt.quantity_sold), 0),
            })
        out.append({
            'event_id': event.id, 'title': event.title,
            'attendees': tickets.count(),
            'checked_in': tickets.filter(status='USED').count(),
            'tiers': tiers,
        })
    return {'events': out[:20]}


def run_votes_summary(args, ctx):
    user = ctx.get('user')
    organizer = _organizer_for(user)
    if not organizer:
        raise ToolError('Only an organiser account has contests.')
    contests = VotingContest.objects.filter(organizer=organizer).order_by('-created_at')[:20]
    rows = []
    for c in contests:
        nominees = VotingNominee.objects.filter(contest=c)
        total_votes = int(nominees.aggregate(n=Sum('votes_count')).get('n') or 0)
        leaders = list(nominees.exclude(status='WITHDRAWN').order_by('-votes_count', 'display_order', 'id')[:3])
        tx = VotingTransaction.objects.filter(contest=c, status='SUCCESS')
        revenue = int(tx.aggregate(n=Sum('amount_kobo')).get('n') or 0)
        rows.append({
            'contest_id': c.id, 'title': c.title, 'status': c.status, 'mode': c.mode,
            'total_votes': total_votes,
            'paid_transactions': tx.count(),
            'paid_votes_kobo': revenue, 'paid_votes': naira(revenue),
            'leaders': [
                {'name': n.name, 'category': n.category.name, 'votes': n.votes_count}
                for n in leaders
            ],
        })
    return {'contests': rows}


def run_wallet_summary(args, ctx):
    user = ctx.get('user')
    organizer = _organizer_for(user)
    if not organizer:
        raise ToolError('Only an organiser account has a wallet.')
    wallet, _ = OrganizerWallet.objects.get_or_create(organizer=organizer)
    processing = Payout.objects.filter(wallet=wallet, status='PROCESSING')
    recent = Payout.objects.filter(wallet=wallet).order_by('-requested_at')[:5]
    return {
        'pending_balance': naira(wallet.pending_balance), 'pending_balance_kobo': wallet.pending_balance,
        'available_balance': naira(wallet.available_balance), 'available_balance_kobo': wallet.available_balance,
        'total_earnings': naira(wallet.total_earnings), 'total_earnings_kobo': wallet.total_earnings,
        'total_payouts': naira(wallet.total_payouts), 'total_payouts_kobo': wallet.total_payouts,
        'pending_payouts': processing.count(),
        'pending_payout_amount': naira(processing.aggregate(n=Sum('amount')).get('n') or 0),
        'recent_payouts': [
            {'amount': naira(p.amount), 'status': p.status, 'requested_at': _iso(p.requested_at)}
            for p in recent
        ],
        'wallet_url': '/organizer/wallet',
    }


def run_open_withdrawal(args, ctx):
    organizer = _organizer_for(ctx.get('user'))
    if not organizer:
        raise ToolError('Only an organiser account has a wallet.')
    wallet, _ = OrganizerWallet.objects.get_or_create(organizer=organizer)
    return {
        'answer': (
            f'You have {naira(wallet.available_balance)} available to withdraw. '
            'Open the Wallet screen to choose the amount and confirm it yourself. '
            'I never move money by myself.'
        ),
        'navigate': {
            'label': 'Open Wallet',
            'url': '/organizer/wallet',
            'description': 'Finish the withdrawal on the normal wallet screen.',
        },
    }


def run_get_public_event(args, ctx):
    event = _resolve_public_event(args.get('event'), ctx)
    return {
        'event': {
            'title': event.title, 'slug': event.slug, 'url': f'/e/{event.slug}',
            'start_time': _iso(event.start_time), 'venue': event.venue.name if event.venue else event.location_name,
            'city': event.city, 'description': (event.description or '')[:400],
            'cover_image': event.cover_image or '',
        }
    }


# ---------------------------------------------------------------------------
# WRITE tools: prepare (preview payload) + run (after approval)
# ---------------------------------------------------------------------------
def _prep_create_event(args, ctx):
    user = ctx.get('user')
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in as an organiser to create an event.')
    if not _organizer_for(user) and getattr(user, 'role', '') not in ('ADMIN', 'ORGANIZER'):
        raise ToolError('Only an organiser account can create events.')
    title = _s(args.get('title'), 255)
    if not title:
        raise ToolError('What is the event called?')
    start_date = _parse_date(args.get('start_date'), 'start date')
    start_time = _parse_time(args.get('start_time'), 'start time')
    end_date = _parse_date(args.get('end_date'), 'end date') if args.get('end_date') else start_date
    end_time = _parse_time(args.get('end_time'), 'end time')
    start_dt = _local_dt(start_date, start_time)
    end_dt = _local_dt(end_date, end_time)
    if end_dt <= start_dt:
        # Allow an end time earlier than start only when no end date was given:
        # treat it as ending the next day.
        if not args.get('end_date'):
            end_dt = end_dt + timedelta(days=1)
        else:
            raise ToolError('The end time must be after the start time.')
    if start_dt <= timezone.now():
        raise ToolError('The event date & time must be in the future.')

    venue_name = _s(args.get('venue_name') or args.get('venue'), 255)
    if not venue_name:
        raise ToolError('Where is the event taking place? Tell me the venue name.')
    city = _s(args.get('city'), 100)
    state = _s(args.get('state'), 100)
    if not city:
        raise ToolError('Which city is the venue in?')
    if not state:
        raise ToolError('Which state is the venue in?')
    category = _resolve_category(args.get('category'))
    description = str(args.get('description') or '').strip()

    raw_tickets = args.get('tickets')
    if not isinstance(raw_tickets, list) or not raw_tickets:
        raise ToolError('What ticket types should I set up? Tell me the name, price & quantity for each.')
    tickets = []
    total_qty = 0
    seen = set()
    for i, item in enumerate(raw_tickets[:20]):
        if not isinstance(item, dict):
            raise ToolError('Each ticket needs a name, price & quantity.')
        name = _s(item.get('name'), 100)
        if not name:
            raise ToolError(f'Ticket {i + 1} needs a name.')
        key = name.upper()
        if key in seen:
            raise ToolError(f'There are two ticket types called "{name}".')
        seen.add(key)
        price_kobo = _kobo_from_naira(item.get('price_naira', item.get('price')), f'price for {name}')
        try:
            qty = int(item.get('quantity'))
        except (TypeError, ValueError):
            raise ToolError(f'How many {name} tickets should be available?')
        if qty <= 0:
            raise ToolError(f'The quantity for {name} must be more than 0.')
        total_qty += qty
        tickets.append({
            'name': name, 'price_kobo': price_kobo, 'price_naira': price_kobo / 100,
            'quantity': qty, 'description': str(item.get('description') or '').strip()[:500],
        })
    capacity = args.get('capacity')
    try:
        capacity = int(capacity) if capacity not in (None, '') else total_qty
    except (TypeError, ValueError):
        raise ToolError('Capacity must be a whole number.')
    if capacity < total_qty:
        raise ToolError(f'Capacity ({capacity}) is less than the total tickets ({total_qty}).')

    payload = {
        'title': title,
        'start_at': _iso(start_dt),
        'end_at': _iso(end_dt),
        'venue_name': venue_name,
        'city': city,
        'state': state,
        'category': category.name,
        'description': description,
        'capacity': capacity,
        'tickets': tickets,
        'cover_image': str(args.get('cover_image') or '').strip(),
        'dress_code': _s(args.get('dress_code'), 100),
        'lineup': str(args.get('lineup') or '').strip(),
        'age_restriction': _s(args.get('age_restriction'), 50),
        'absorb_fees': bool(_truthy(args.get('absorb_fees'), False)),
        'organizer_contact': _s(args.get('organizer_contact'), 255),
    }
    ticket_text = ', '.join(f"{t['name']} {naira(t['price_kobo'])} x {t['quantity']}" for t in tickets)
    summary = (
        f"{title} — {_short_dt(start_dt)} to {_short_dt(end_dt)}, {venue_name}, {city}, {state}. "
        f"Tickets: {ticket_text}."
    )
    return {
        'title': f'Create event: {title}',
        'summary': summary,
        'payload': payload,
        'editable': [
            'title', 'start_at', 'end_at', 'venue_name', 'city', 'state', 'category',
            'description', 'capacity', 'tickets', 'cover_image', 'dress_code', 'lineup',
            'age_restriction', 'absorb_fees',
        ],
        'event': None,
    }


def _run_create_event(action, payload, request):
    from api.serializers import next_available_slug, normalize_event_slug
    from django.core.exceptions import ValidationError

    user = action.user
    actor = user or (request.user if getattr(request, 'user', None) and request.user.is_authenticated else None)
    if not actor:
        raise ToolError('Sign in as an organiser to publish this event.')
    organizer = _ensure_organizer_account(actor)

    title = _s(payload.get('title'), 255)
    if not title:
        raise ToolError('Add an event name before publishing.')
    try:
        start_dt = datetime.fromisoformat(str(payload.get('start_at')))
        end_dt = datetime.fromisoformat(str(payload.get('end_at')))
    except Exception:
        raise ToolError('Add a valid start date, start time, end date & end time.')
    if timezone.is_naive(start_dt):
        start_dt = start_dt.replace(tzinfo=LAGOS)
    if timezone.is_naive(end_dt):
        end_dt = end_dt.replace(tzinfo=LAGOS)
    if end_dt <= start_dt:
        raise ToolError('The end time must be after the start time.')
    if not str(payload.get('cover_image') or '').strip():
        raise ToolError('Add your flyer before publishing the event.')
    venue_name = _s(payload.get('venue_name'), 255)
    city = _s(payload.get('city'), 100)
    state = _s(payload.get('state'), 100)
    if not venue_name or not city or not state:
        raise ToolError('Add the venue, city & state before publishing.')
    category = _resolve_category(payload.get('category'))
    description = str(payload.get('description') or '').strip()
    cover_image = str(payload.get('cover_image') or '').strip()

    tickets = payload.get('tickets') or []
    if not isinstance(tickets, list) or not tickets:
        raise ToolError('Add at least one ticket type before publishing.')
    clean_tickets = []
    for t in tickets:
        name = _s(t.get('name'), 100)
        try:
            qty = int(t.get('quantity'))
            price = int(t.get('price_kobo'))
        except (TypeError, ValueError):
            raise ToolError('Each ticket needs a name, price & quantity.')
        if not name or qty <= 0 or price < 0:
            raise ToolError('Each ticket needs a name, a price of ₦0 or more, and a quantity above 0.')
        clean_tickets.append((name, price, qty))
    total_qty = sum(q for _, _, q in clean_tickets)
    try:
        capacity = int(payload.get('capacity') or total_qty)
    except (TypeError, ValueError):
        capacity = total_qty
    if capacity < total_qty:
        raise ToolError(f'Capacity ({capacity}) is less than the total tickets ({total_qty}).')

    with transaction.atomic():
        venue = Venue.objects.filter(name__iexact=venue_name, location__icontains=city).first()
        if venue is None:
            venue = Venue.objects.filter(name__iexact=venue_name).first()
        if venue is None:
            venue = Venue.objects.create(name=venue_name, location=f'{city}, {state}')
        slug = next_available_slug(normalize_event_slug(title))
        event = Event.objects.create(
            organizer=organizer,
            category=category,
            venue=venue,
            title=title,
            slug=slug,
            description=description,
            cover_image=cover_image,
            event_type='PHYSICAL',
            country='Nigeria',
            state=state,
            city=city,
            location_name=venue.name,
            start_time=start_dt,
            end_time=end_dt,
            capacity=capacity,
            organizer_contact=_s(payload.get('organizer_contact'), 255) or organizer.contact_email or getattr(actor, 'email', ''),
            notification_email=(organizer.contact_email or getattr(actor, 'email', '') or ''),
            dress_code=_s(payload.get('dress_code'), 100),
            lineup=str(payload.get('lineup') or '').strip(),
            age_restriction=_s(payload.get('age_restriction'), 50),
            tags=[],
            status='DRAFT',
            absorb_fees=bool(payload.get('absorb_fees')),
        )
        for idx, (name, price, qty) in enumerate(clean_tickets):
            tt = TicketType(
                event=event,
                tier=_tier_for_ticket(name, price),
                name=name.upper(),
                price=price,
                quantity=qty,
                quantity_sold=0,
                sort_order=idx,
                is_active=True,
            )
            try:
                tt.full_clean()
            except ValidationError as exc:
                msgs = '; '.join(str(m) for errs in exc.message_dict.values() for m in errs) if hasattr(exc, 'message_dict') else str(exc)
                raise ToolError(f'Ticket "{name}": {msgs}')
            tt.save()

        # Same publish rules as EventViewSet.submit + auto-publish (no approval gate).
        if not event.title or not event.start_time or not event.end_time:
            raise ToolError('The event needs a name, start time and end time.')
        if not (event.cover_image or '').strip():
            raise ToolError('Add your flyer before publishing the event.')
        if not event.category_id:
            raise ToolError('Choose a category before publishing the event.')
        event.status = 'PUBLISHED'
        event.save(update_fields=['status'])

    try:
        from core.utils.notifications import notify_followers_new_event
        notify_followers_new_event(event)
    except Exception:
        pass

    base = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    _log_ai(
        actor, request, 'event.create', 'Event', event.id,
        f'Created & published event "{event.title}"',
        before={}, after={'title': event.title, 'slug': event.slug, 'status': event.status},
    )
    return {
        'event_id': event.id,
        'title': event.title,
        'slug': event.slug,
        'published': True,
        'public_url': f'{base}/e/{event.slug}',
        'manage_url': f'/organizer/events/{event.id}',
        'look': {
            'heading': 'Your event is live',
            'lines': [
                f'{event.title} is published.',
                'Share the link, or open Manage to add more details.',
            ],
        },
    }


def _prep_update_event(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    changes = {}
    summaries = []

    if 'title' in args and args.get('title') not in (None, ''):
        title = _s(args.get('title'), 255)
        if not title:
            raise ToolError('The event name cannot be empty.')
        if title != event.title:
            changes['title'] = title
            summaries.append(f'name to "{title}"')
    if 'description' in args and args.get('description') is not None:
        desc = str(args.get('description') or '').strip()
        if desc != (event.description or ''):
            changes['description'] = desc
            summaries.append('description')
    for field, label in (('dress_code', 'dress code'), ('lineup', 'line-up'), ('age_restriction', 'age rule')):
        if field in args and args.get(field) is not None:
            val = _s(args.get(field), 255 if field == 'lineup' else 100)
            if val != (getattr(event, field) or ''):
                changes[field] = val
                summaries.append(label)

    if any(k in args for k in ('start_date', 'start_time', 'end_date', 'end_time')):
        cur_start = timezone.localtime(event.start_time) if event.start_time else None
        cur_end = timezone.localtime(event.end_time) if event.end_time else None
        s_date = _parse_date(args.get('start_date'), 'start date') if args.get('start_date') else (cur_start.date() if cur_start else None)
        s_time = _parse_time(args.get('start_time'), 'start time') if args.get('start_time') else (cur_start.time().replace(second=0, microsecond=0) if cur_start else None)
        if not s_date or not s_time:
            raise ToolError('The event has no date or time yet. Give me both the date and the start time.')
        e_date = _parse_date(args.get('end_date'), 'end date') if args.get('end_date') else (cur_end.date() if cur_end else s_date)
        e_time = _parse_time(args.get('end_time'), 'end time') if args.get('end_time') else (cur_end.time().replace(second=0, microsecond=0) if cur_end else None)
        if not e_time:
            raise ToolError('What time does the event end?')
        new_start = _local_dt(s_date, s_time)
        new_end = _local_dt(e_date, e_time)
        if new_end <= new_start:
            if not args.get('end_date') and cur_end and cur_end.time() <= s_time:
                new_end = new_end + timedelta(days=1)
            else:
                raise ToolError('The end time must be after the start time.')
        if new_start != event.start_time:
            changes['start_at'] = _iso(new_start)
            summaries.append(f'start to {_short_dt(new_start)}')
        if new_end != event.end_time:
            changes['end_at'] = _iso(new_end)
            summaries.append(f'end to {_short_dt(new_end)}')

    venue_name = _s(args.get('venue_name') or args.get('venue'), 255)
    city = _s(args.get('city'), 100)
    state = _s(args.get('state'), 100)
    cur_venue = event.venue.name if event.venue else (event.location_name or '')
    if venue_name and venue_name != cur_venue:
        changes['venue_name'] = venue_name
        summaries.append(f'venue to "{venue_name}"')
    if city and city != (event.city or ''):
        changes['city'] = city
        summaries.append(f'city to {city}')
    if state and state != (event.state or ''):
        changes['state'] = state
        summaries.append(f'state to {state}')
    if 'cover_image' in args and args.get('cover_image') not in (None, ''):
        cover = str(args.get('cover_image') or '').strip()
        if cover != (event.cover_image or ''):
            changes['cover_image'] = cover
            summaries.append('flyer')
    if 'absorb_fees' in args and args.get('absorb_fees') is not None:
        val = bool(_truthy(args.get('absorb_fees'), event.absorb_fees))
        if val != bool(event.absorb_fees):
            changes['absorb_fees'] = val
            summaries.append('fee bearer to ' + ('organiser pays' if val else 'buyer pays'))
    if 'interest_list_enabled' in args and args.get('interest_list_enabled') is not None:
        val = bool(_truthy(args.get('interest_list_enabled'), event.interest_list_enabled))
        if val != bool(event.interest_list_enabled):
            changes['interest_list_enabled'] = val
            summaries.append('pre-sale list ' + ('on' if val else 'off'))
    if 'self_checkin_enabled' in args and args.get('self_checkin_enabled') is not None:
        val = bool(_truthy(args.get('self_checkin_enabled'), event.self_checkin_enabled))
        if val != bool(event.self_checkin_enabled):
            changes['self_checkin_enabled'] = val
            summaries.append('self check-in ' + ('on' if val else 'off'))

    if not changes:
        raise ToolError('I did not find anything to change. Tell me what to change on this event.')
    summary = f'{event.title}: change ' + ', '.join(summaries) + '.'
    return {
        'title': f'Change event: {event.title}',
        'summary': summary,
        'payload': {'event_id': event.id, 'changes': changes},
        'editable': list(changes.keys()),
        'event': event,
    }


def _run_update_event(action, payload, request):
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    changes = payload.get('changes') or {}
    if not isinstance(changes, dict) or not changes:
        raise ToolError('There is nothing to change on this event.')
    before = {k: getattr(event, k, None) for k in ('title', 'dress_code', 'lineup', 'city', 'state', 'cover_image', 'absorb_fees', 'interest_list_enabled', 'self_checkin_enabled')}
    before['start_time'] = _iso(event.start_time)
    before['end_time'] = _iso(event.end_time)

    update_fields = []
    for field in ('title', 'description', 'dress_code', 'lineup', 'age_restriction', 'cover_image'):
        if field in changes:
            setattr(event, field, str(changes.get(field) or '')[: (255 if field == 'title' else 100 if field in ('dress_code', 'age_restriction') else 500)])
            update_fields.append(field)
    for field in ('city', 'state'):
        if field in changes:
            setattr(event, field, str(changes.get(field) or '')[:100])
            update_fields.append(field)
    for field in ('absorb_fees', 'interest_list_enabled', 'self_checkin_enabled'):
        if field in changes:
            setattr(event, field, bool(changes.get(field)))
            update_fields.append(field)
    for field, model_field in (('start_at', 'start_time'), ('end_at', 'end_time')):
        if field in changes:
            try:
                dt = datetime.fromisoformat(str(changes.get(field)))
            except Exception:
                raise ToolError('The new date or time is not valid.')
            if timezone.is_naive(dt):
                dt = dt.replace(tzinfo=LAGOS)
            setattr(event, model_field, dt)
            update_fields.append(model_field)
    if 'venue_name' in changes:
        name = _s(changes.get('venue_name'), 255)
        if not name:
            raise ToolError('The venue name cannot be empty.')
        city = _s(changes.get('city') or event.city, 100)
        state = _s(changes.get('state') or event.state, 100)
        venue = Venue.objects.filter(name__iexact=name).first()
        if venue is None:
            venue = Venue.objects.create(name=name, location=', '.join([x for x in (city, state) if x]))
        event.venue = venue
        event.location_name = venue.name
        update_fields.extend(['venue', 'location_name'])
    if not update_fields:
        raise ToolError('There is nothing to change on this event.')
    event.save(update_fields=list(dict.fromkeys(update_fields)))
    after = {k: getattr(event, k, None) for k in ('title', 'dress_code', 'lineup', 'city', 'state', 'cover_image', 'absorb_fees', 'interest_list_enabled', 'self_checkin_enabled')}
    after['start_time'] = _iso(event.start_time)
    after['end_time'] = _iso(event.end_time)
    _log_ai(
        action.user, request, 'event.update', 'Event', event.id,
        f'Updated "{event.title}": ' + ', '.join(changes.keys()),
        before=before, after=after,
    )
    return {
        'event_id': event.id, 'title': event.title,
        'look': {'heading': 'Event updated', 'lines': [f'{event.title} has been updated.']},
    }


def _prep_add_ticket(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    name = _s(args.get('name'), 100)
    if not name:
        raise ToolError('What should the ticket type be called?')
    if event.ticket_types.filter(name__iexact=name).exists():
        raise ToolError(f'{event.title} already has a ticket type called "{name}".')
    price_kobo = _kobo_from_naira(args.get('price_naira', args.get('price')), f'price for {name}')
    try:
        qty = int(args.get('quantity'))
    except (TypeError, ValueError):
        raise ToolError(f'How many {name} tickets should be available?')
    if qty <= 0:
        raise ToolError('Quantity must be more than 0.')
    current_total = int(event.ticket_types.aggregate(n=Sum('quantity')).get('n') or 0)
    if event.capacity and current_total + qty > event.capacity:
        raise ToolError(
            f'That would bring total tickets to {current_total + qty}, above the event capacity of {event.capacity}. '
            'Raise the capacity first or lower the quantity.'
        )
    payload = {
        'event_id': event.id, 'name': name.upper(), 'price_kobo': price_kobo,
        'quantity': qty, 'description': str(args.get('description') or '').strip()[:500],
    }
    summary = f'{event.title}: add {name} at {naira(price_kobo)} with {qty} available.'
    return {
        'title': f'Add ticket type: {name}',
        'summary': summary, 'payload': payload,
        'editable': ['name', 'price_kobo', 'quantity', 'description'], 'event': event,
    }


def _run_add_ticket(action, payload, request):
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    name = _s(payload.get('name'), 100).upper()
    try:
        price_kobo = int(payload.get('price_kobo'))
        qty = int(payload.get('quantity'))
    except (TypeError, ValueError):
        raise ToolError('Enter a price (₦0 or more) and a quantity above 0.')
    if not name or price_kobo < 0 or qty <= 0:
        raise ToolError('Enter a ticket name, a price of ₦0 or more, and a quantity above 0.')
    if event.ticket_types.filter(name__iexact=name).exists():
        raise ToolError(f'{event.title} already has a ticket type called "{name}".')
    current_total = int(event.ticket_types.aggregate(n=Sum('quantity')).get('n') or 0)
    if event.capacity and current_total + qty > event.capacity:
        raise ToolError(f'Adding {qty} would pass the event capacity of {event.capacity}.')
    tt = TicketType(
        event=event, tier=_tier_for_ticket(name, price_kobo), name=name, price=price_kobo,
        quantity=qty, description=str(payload.get('description') or '')[:500],
        sort_order=event.ticket_types.count(), is_active=True,
    )
    try:
        tt.full_clean()
    except Exception as exc:
        raise ToolError(f'Could not add the ticket: {exc}')
    tt.save()
    _log_ai(user, request, 'ticket.add', 'TicketType', tt.id, f'Added ticket type {name} to "{event.title}"',
            before={}, after={'name': name, 'price_kobo': price_kobo, 'quantity': qty})
    return {'event_id': event.id, 'ticket_type_id': tt.id,
            'look': {'heading': 'Ticket type added', 'lines': [f'{name} — {naira(price_kobo)}, {qty} available on {event.title}.']}}


def _prep_update_ticket(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    tt = _ticket_tier_from_name(event, args.get('ticket') or args.get('ticket_name') or args.get('name'))
    changes = {}
    parts = []
    if args.get('new_name'):
        new_name = _s(args.get('new_name'), 100).upper()
        if new_name and new_name != tt.name:
            if event.ticket_types.filter(name__iexact=new_name).exclude(pk=tt.pk).exists():
                raise ToolError(f'Another ticket type is already called "{new_name}".')
            changes['name'] = new_name
            parts.append(f'rename to {new_name}')
    if args.get('price_naira') not in (None, '') or args.get('price') not in (None, ''):
        price_kobo = _kobo_from_naira(args.get('price_naira', args.get('price')), f'price for {tt.name}')
        if price_kobo != tt.price:
            changes['price_kobo'] = price_kobo
            parts.append(f'price to {naira(price_kobo)}')
    if args.get('quantity') not in (None, ''):
        try:
            qty = int(args.get('quantity'))
        except (TypeError, ValueError):
            raise ToolError('Quantity must be a whole number.')
        if qty < tt.quantity_sold:
            raise ToolError(f'{tt.quantity_sold} {tt.name} tickets are already sold, so the quantity cannot go below that.')
        if qty <= 0:
            raise ToolError('Quantity must be more than 0.')
        other_total = int(event.ticket_types.exclude(pk=tt.pk).aggregate(n=Sum('quantity')).get('n') or 0)
        if event.capacity and other_total + qty > event.capacity:
            raise ToolError(f'That would bring total tickets to {other_total + qty}, above the event capacity of {event.capacity}.')
        if qty != tt.quantity:
            changes['quantity'] = qty
            parts.append(f'quantity to {qty}')
    if args.get('is_active') is not None:
        active = bool(_truthy(args.get('is_active'), tt.is_active))
        if active != tt.is_active:
            changes['is_active'] = active
            parts.append('turn tickets ' + ('on' if active else 'off'))
    if not changes:
        raise ToolError('I did not find anything to change on that ticket type.')
    payload = {'event_id': event.id, 'ticket_type_id': tt.id, 'changes': changes}
    return {
        'title': f'Change ticket type: {tt.name}',
        'summary': f'{event.title} — {tt.name}: change ' + ', '.join(parts) + '.',
        'payload': payload, 'editable': list(changes.keys()), 'event': event,
    }


def _run_update_ticket(action, payload, request):
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    tt = event.ticket_types.filter(pk=payload.get('ticket_type_id')).first()
    if not tt:
        raise ToolError('That ticket type no longer exists.')
    changes = payload.get('changes') or {}
    if not changes:
        raise ToolError('There is nothing to change.')
    before = {'name': tt.name, 'price': tt.price, 'quantity': tt.quantity, 'quantity_sold': tt.quantity_sold, 'is_active': tt.is_active}
    if 'name' in changes:
        name = _s(changes.get('name'), 100).upper()
        if not name:
            raise ToolError('Ticket name cannot be empty.')
        if event.ticket_types.filter(name__iexact=name).exclude(pk=tt.pk).exists():
            raise ToolError(f'Another ticket type is already called "{name}".')
        tt.name = name
    if 'price_kobo' in changes:
        try:
            price = int(changes.get('price_kobo'))
        except (TypeError, ValueError):
            raise ToolError('Enter a valid price.')
        if price < 0:
            raise ToolError('Price cannot be negative.')
        tt.price = price
        tt.tier = _tier_for_ticket(tt.name, price)
    if 'quantity' in changes:
        try:
            qty = int(changes.get('quantity'))
        except (TypeError, ValueError):
            raise ToolError('Quantity must be a whole number.')
        if qty < tt.quantity_sold:
            raise ToolError(f'{tt.quantity_sold} tickets are already sold; quantity cannot be below that.')
        if qty <= 0:
            raise ToolError('Quantity must be more than 0.')
        other_total = int(event.ticket_types.exclude(pk=tt.pk).aggregate(n=Sum('quantity')).get('n') or 0)
        if event.capacity and other_total + qty > event.capacity:
            raise ToolError(f'That would exceed the event capacity of {event.capacity}.')
        tt.quantity = qty
    if 'is_active' in changes:
        tt.is_active = bool(changes.get('is_active'))
    tt.save()
    _log_ai(user, request, 'ticket.update', 'TicketType', tt.id, f'Updated ticket type {tt.name} on "{event.title}"',
            before=before, after={'name': tt.name, 'price': tt.price, 'quantity': tt.quantity, 'is_active': tt.is_active})
    return {'event_id': event.id, 'ticket_type_id': tt.id,
            'look': {'heading': 'Ticket type updated', 'lines': [f'{tt.name} on {event.title} is now {naira(tt.price)} with {tt.quantity} total.']}}


def _prep_create_discount(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    dtype = str(args.get('type') or 'PERCENTAGE').strip().upper()
    if dtype in ('PERCENT', 'PERCENTAGE'):
        dtype = 'PERCENTAGE'
    elif dtype in ('FIXED', 'FIXED_AMOUNT', 'AMOUNT'):
        dtype = 'FIXED'
    else:
        raise ToolError('Choose a percentage discount or a fixed naira amount.')
    if dtype == 'PERCENTAGE':
        try:
            percent = int(float(str(args.get('value')).replace('%', '').strip()))
        except (TypeError, ValueError):
            raise ToolError('What percentage should the code take off?')
        if percent <= 0 or percent > 100:
            raise ToolError('Percentage must be between 1 and 100.')
        value = percent
        value_text = f'{percent}% off'
    else:
        value = _kobo_from_naira(args.get('value'), 'discount amount', allow_zero=False)
        value_text = f'{naira(value)} off'

    code = _s(args.get('code'), 50).upper().replace(' ', '')
    if code:
        if not re.match(r'^[A-Z0-9_-]{3,30}$', code):
            raise ToolError('The code should be 3–30 letters or numbers, with no spaces.')
        if Discount.objects.filter(event=event, code__iexact=code).exists():
            raise ToolError(f'{event.title} already has a discount code called {code}.')
    else:
        base = re.sub(r'[^A-Z0-9]', '', (event.slug or event.title or 'OFFER').upper())[:6] or 'OFFER'
        for _ in range(10):
            candidate = f'{base}{secrets.randbelow(9000) + 1000}'
            if not Discount.objects.filter(event=event, code__iexact=candidate).exists():
                code = candidate
                break
        if not code:
            code = f'OFFER{get_random_string(6, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789")}'

    try:
        usage_limit = int(args.get('usage_limit')) if args.get('usage_limit') not in (None, '') else 0
    except (TypeError, ValueError):
        raise ToolError('Usage limit must be a whole number (0 for unlimited).')
    if usage_limit < 0:
        raise ToolError('Usage limit cannot be negative.')
    valid_until = None
    if args.get('valid_until'):
        vd = _parse_date(args.get('valid_until'), 'valid until date')
        valid_until = _local_dt(vd, time(23, 59, 59))
    ticket_ids = []
    names = args.get('ticket_names') or []
    if isinstance(names, str):
        names = [names]
    for name in names:
        tt = _ticket_tier_from_name(event, name)
        ticket_ids.append(tt.id)

    payload = {
        'event_id': event.id, 'code': code, 'type': dtype, 'value': value,
        'usage_limit': usage_limit, 'valid_until': _iso(valid_until), 'ticket_type_ids': ticket_ids,
    }
    expiry = f', valid until {valid_until.strftime("%d %b %Y")}' if valid_until else ''
    limit = f', limited to {usage_limit} uses' if usage_limit else ''
    summary = f'{event.title}: create discount code {code} — {value_text}{limit}{expiry}.'
    return {
        'title': f'Create discount code {code}', 'summary': summary,
        'payload': payload, 'editable': ['code', 'type', 'value', 'usage_limit', 'valid_until'],
        'event': event,
    }


def _run_create_discount(action, payload, request):
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    code = _s(payload.get('code'), 50).upper().replace(' ', '')
    if not code:
        raise ToolError('Add a discount code.')
    if Discount.objects.filter(event=event, code__iexact=code).exists():
        raise ToolError(f'{event.title} already has a discount code called {code}.')
    dtype = str(payload.get('type') or 'PERCENTAGE').upper()
    if dtype == 'PERCENTAGE':
        try:
            value = int(float(str(payload.get('value'))))
        except (TypeError, ValueError):
            raise ToolError('Enter a percentage.')
        if value <= 0 or value > 100:
            raise ToolError('Percentage must be between 1 and 100.')
    else:
        try:
            value = int(payload.get('value'))
        except (TypeError, ValueError):
            raise ToolError('Enter the fixed discount amount in kobo.')
        if value <= 0:
            raise ToolError('Enter a fixed discount above ₦0.')
    try:
        usage_limit = int(payload.get('usage_limit') or 0)
    except (TypeError, ValueError):
        usage_limit = 0
    valid_until = None
    if payload.get('valid_until'):
        try:
            valid_until = datetime.fromisoformat(str(payload.get('valid_until')))
            if timezone.is_naive(valid_until):
                valid_until = valid_until.replace(tzinfo=LAGOS)
        except Exception:
            raise ToolError('The expiry date is not valid.')
    ticket_ids = [int(x) for x in (payload.get('ticket_type_ids') or []) if str(x).isdigit()]
    if ticket_ids:
        valid_ids = set(event.ticket_types.filter(id__in=ticket_ids).values_list('id', flat=True))
        if any(i not in valid_ids for i in ticket_ids):
            raise ToolError('One of those ticket types does not belong to this event.')
    discount = Discount.objects.create(
        event=event, code=code, type=dtype, value=value, usage_limit=usage_limit,
        ticket_type_ids=ticket_ids, valid_until=valid_until, is_active=True,
    )
    _log_ai(user, request, 'discount.create', 'Discount', discount.id,
            f'Created discount code {code} on "{event.title}"',
            before={}, after={'code': code, 'type': dtype, 'value': value, 'usage_limit': usage_limit})
    return {
        'discount_id': discount.id, 'code': code, 'event_id': event.id,
        'look': {'heading': 'Discount code created', 'lines': [f'{code} is active on {event.title}. Buyers can type it at checkout.']},
    }


def _prep_create_referral(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    name = _s(args.get('name'), 120)
    if not name:
        raise ToolError('Whose tracking code is this? Give me the promoter or person name.')
    role = _s(args.get('role'), 20).upper() or 'PROMOTER'
    if role not in ('PROMOTER', 'AFFILIATE', 'PARTNER'):
        role = 'PROMOTER'
    code = _s(args.get('code'), 50).upper().replace(' ', '')
    if code:
        if not re.match(r'^[A-Z0-9_-]{3,30}$', code):
            raise ToolError('The code should be 3–30 letters or numbers, with no spaces.')
        if Referral.objects.filter(event=event, code__iexact=code).exists():
            raise ToolError(f'{event.title} already has a tracking code called {code}.')
    else:
        base = re.sub(r'[^A-Z0-9]', '', name.upper())[:8] or 'PROMO'
        for _ in range(10):
            candidate = f'{base}{secrets.randbelow(900) + 100}'
            if not Referral.objects.filter(event=event, code__iexact=candidate).exists():
                code = candidate
                break
        if not code:
            code = get_random_string(8, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')
    link = f'/e/{event.slug}?src=promoter&ref={code}'
    payload = {'event_id': event.id, 'name': name, 'code': code, 'role': role}
    summary = f'{event.title}: create tracking code {code} for {name}. Link: {link}'
    return {
        'title': f'Create tracking code {code}', 'summary': summary,
        'payload': payload, 'editable': ['name', 'code', 'role'], 'event': event,
    }


def _run_create_referral(action, payload, request):
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    code = _s(payload.get('code'), 50).upper().replace(' ', '')
    name = _s(payload.get('name'), 120)
    if not code or not name:
        raise ToolError('A tracking code needs a name and a code.')
    if Referral.objects.filter(event=event, code__iexact=code).exists():
        raise ToolError(f'{event.title} already has a tracking code called {code}.')
    role = _s(payload.get('role'), 20).upper() or 'PROMOTER'
    ref = Referral.objects.create(event=event, name=name, code=code, role=role, is_active=True)
    _log_ai(user, request, 'referral.create', 'Referral', ref.id,
            f'Created tracking code {code} for {name} on "{event.title}"',
            before={}, after={'code': code, 'name': name, 'role': role})
    base = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    return {
        'referral_id': ref.id, 'code': code, 'event_id': event.id,
        'link': f'{base}/e/{event.slug}?src=promoter&ref={code}',
        'look': {'heading': 'Tracking code created',
                 'lines': [f'{code} for {name} is active on {event.title}.', f'Link: {base}/e/{event.slug}?src=promoter&ref={code}']},
    }


def _prep_send_announcement(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    title = _s(args.get('title'), 255)
    message = str(args.get('message') or '').strip()
    if not title or not message:
        raise ToolError('An email needs a subject and a message.')
    audience = _s(args.get('audience'), 30).lower() or 'attendees_only'
    if audience not in ('attendees_only', 'custom_only', 'both'):
        raise ToolError('Choose who gets the email: attendees_only, custom_only or both.')
    emails = args.get('custom_emails') or []
    if isinstance(emails, str):
        emails = [e.strip() for e in re.split(r'[,\s;]+', emails) if e.strip()]
    emails = [e.lower() for e in emails if isinstance(e, str) and '@' in e]
    if audience in ('custom_only', 'both') and not emails:
        raise ToolError('Give me the email addresses to send to.')
    ticket_ids = []
    names = args.get('ticket_names') or []
    if isinstance(names, str):
        names = [names]
    for name in names:
        ticket_ids.append(_ticket_tier_from_name(event, name).id)
    payload = {
        'event_id': event.id, 'title': title, 'message': message,
        'audience': audience, 'custom_emails': emails, 'ticket_type_ids': ticket_ids,
    }
    who = {'attendees_only': 'ticket holders', 'custom_only': f'{len(emails)} email address(es)',
           'both': 'ticket holders & custom addresses'}[audience]
    summary = f'Email "{title}" to {who} for {event.title}: {message[:180]}'
    return {
        'title': f'Send email: {title}', 'summary': summary,
        'payload': payload, 'editable': ['title', 'message', 'audience', 'custom_emails'], 'event': event,
    }


def _run_send_announcement(action, payload, request):
    from api.tasks import resolve_announcement_recipients, send_event_announcement_email
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    title = _s(payload.get('title'), 255)
    message = str(payload.get('message') or '').strip()
    if not title or not message:
        raise ToolError('An email needs a subject and a message.')
    audience = str(payload.get('audience') or 'attendees_only')
    if audience not in ('attendees_only', 'custom_only', 'both'):
        raise ToolError('Choose who gets the email.')
    extra = [e.lower() for e in (payload.get('custom_emails') or []) if isinstance(e, str) and '@' in e]
    ticket_ids = [int(x) for x in (payload.get('ticket_type_ids') or []) if str(x).isdigit()]
    if ticket_ids:
        valid = set(event.ticket_types.filter(id__in=ticket_ids).values_list('id', flat=True))
        ticket_ids = [i for i in ticket_ids if i in valid]
    include_attendees = audience in ('attendees_only', 'both')
    extra = extra if audience in ('custom_only', 'both') else []
    recipients = resolve_announcement_recipients(
        event, include_attendees=include_attendees, extra_recipients=extra,
        ticket_type_ids=ticket_ids if include_attendees else [],
    )
    if not recipients:
        raise ToolError('There are no recipients for that audience yet. Check the audience or send to another email.')
    announcement = EventAnnouncement.objects.create(
        event=event, title=title, message=message, audience=audience,
        ticket_type_ids=ticket_ids, recipients_count=len(recipients),
    )
    dispatch = 'queued'
    workers_available = False
    try:
        from circlepass_backend.celery import app as celery_app
        workers_available = bool(celery_app.control.ping(timeout=1.0))
    except Exception:
        workers_available = False
    if workers_available:
        try:
            send_event_announcement_email.delay(
                announcement.id, include_attendees=include_attendees,
                extra_recipients=extra, ticket_type_ids=ticket_ids,
            )
        except Exception:
            workers_available = False
    if not workers_available:
        dispatch = 'sent'
        try:
            send_event_announcement_email(
                announcement.id, include_attendees=include_attendees,
                extra_recipients=extra, ticket_type_ids=ticket_ids,
            )
        except Exception:
            dispatch = 'failed'
    announcement.refresh_from_db()
    _log_ai(user, request, 'announcement.send', 'EventAnnouncement', announcement.id,
            f'Sent email "{title}" to {len(recipients)} recipient(s) for "{event.title}"',
            before={}, after={'title': title, 'audience': audience, 'recipients': len(recipients)})
    return {
        'announcement_id': announcement.id, 'recipients': len(recipients), 'dispatch': dispatch,
        'look': {
            'heading': 'Email saved' if dispatch != 'failed' else 'Email could not be sent',
            'lines': [
                f'"{title}" reached {announcement.delivered_count} of {len(recipients)} recipient(s) for {event.title}.'
                if dispatch != 'failed' else 'The email was saved but sending failed. Open Marketing to try again.'
            ],
        },
    }


def _prep_add_team(args, ctx):
    user = ctx.get('user')
    email = _s(args.get('email'), 254).lower()
    if '@' not in email:
        raise ToolError('Give me the email address of the person to add.')
    role = str(args.get('role') or 'SCANNER').strip().upper()
    role = 'CO_HOST' if role in ('CO_HOST', 'COHOST', 'ADMIN', 'MANAGER', 'HOST') else 'SCANNER'
    event = None
    if args.get('event') not in (None, ''):
        event = _resolve_event(user, args.get('event'), ctx=ctx)
        if not user or not getattr(user, 'is_authenticated', False):
            raise ToolError('Sign in as an organiser to add team members.')
        if event.organizer.user_id != user.id:
            member = TeamMember.objects.filter(organizer=event.organizer, user=user, status='ACTIVE', role__in=['CO_HOST', 'ORGANIZER_ADMIN']).exists()
            if not member:
                raise ToolError('Only the owner or a co-host can invite team members.')
        organizer = event.organizer
    else:
        organizer = _organizer_for(user)
        if not organizer:
            raise ToolError('Sign in as an organiser to add team members.')
        if organizer.user_id != user.id:
            raise ToolError('Only the account owner can add someone to all events.')
    if email == (organizer.user.email or '').strip().lower():
        raise ToolError('That email belongs to the event owner.')
    existing = TeamMember.objects.filter(organizer=organizer, event=event, email__iexact=email).first()
    label = 'Co-host' if role == 'CO_HOST' else 'Scanner'
    scope_text = event.title if event else 'all events'
    payload = {'organizer_id': organizer.id, 'event_id': event.id if event else None, 'email': email, 'role': role, 'scope': 'event' if event else 'all'}
    summary = (
        f'{"Resend invitation" if existing else "Invite"} {email} as {label} for {scope_text}.'
    )
    return {
        'title': f'Add {label}: {email}', 'summary': summary,
        'payload': payload, 'editable': ['email', 'role'], 'event': event,
    }


def _run_add_team(action, payload, request):
    user = action.user
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in as an organiser to add team members.')
    organizer = OrganizerProfile.objects.filter(pk=payload.get('organizer_id')).first()
    if not organizer:
        raise ToolError('The organiser account no longer exists.')
    event = Event.objects.filter(pk=payload.get('event_id')).first() if payload.get('event_id') else None
    if event:
        if not _manageable_events(user).filter(pk=event.pk).exists():
            raise ToolError('You no longer have permission to manage that event.')
        if event.organizer.user_id != user.id:
            member = TeamMember.objects.filter(organizer=event.organizer, user=user, status='ACTIVE', role__in=['CO_HOST', 'ORGANIZER_ADMIN']).exists()
            if not member:
                raise ToolError('Only the owner or a co-host can invite team members.')
    else:
        if organizer.user_id != user.id:
            raise ToolError('Only the account owner can add someone to all events.')
    email = _s(payload.get('email'), 254).lower()
    if '@' not in email:
        raise ToolError('A valid email address is required.')
    role = 'CO_HOST' if str(payload.get('role') or '').upper() == 'CO_HOST' else 'SCANNER'
    if email == (organizer.user.email or '').strip().lower():
        raise ToolError('That email belongs to the event owner.')
    member = TeamMember.objects.filter(organizer=organizer, event=event, email__iexact=email).first()
    if member is None:
        member = TeamMember(
            organizer=organizer, event=event, email=email, role=role,
            status='PENDING', token=get_random_string(64),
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
        from api.views_team import _send_invite_email
        _send_invite_email(member, organizer, event)
    except Exception:
        logger.exception('Circle AI team invite email failed')
    _log_ai(user, request, 'team.invite', 'TeamMember', member.id,
            f'Invited {email} as {"Co-host" if role == "CO_HOST" else "Scanner"} for {event.title if event else "all events"}',
            before={}, after={'email': email, 'role': role, 'status': member.status})
    return {
        'team_member_id': member.id,
        'look': {'heading': 'Invitation sent',
                 'lines': [f'Invited {email} as {"Co-host" if role == "CO_HOST" else "Scanner"} for {event.title if event else "all events"}.']},
    }


def _prep_approve_gallery(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    action = str(args.get('action') or 'approve_all').strip().lower()
    if action not in ('approve_all', 'approve', 'reject'):
        raise ToolError('Choose approve_all, approve or reject.')
    item_id = args.get('item_id')
    pending = EventGalleryItem.objects.filter(event=event, status='PENDING')
    if action == 'approve_all':
        count = pending.count()
        if count == 0:
            raise ToolError(f'There are no photos waiting for approval on {event.title}.')
        payload = {'event_id': event.id, 'action': action, 'item_id': None}
        summary = f'{event.title}: approve all {count} photo(s) waiting for review.'
        title = f'Approve {count} photo(s): {event.title}'
    else:
        if item_id in (None, ''):
            raise ToolError('Which photo? Give me its number, or say approve all.')
        item = EventGalleryItem.objects.filter(pk=item_id, event=event, status='PENDING').first() if str(item_id).isdigit() else None
        if not item:
            raise ToolError('That photo is not waiting for approval on this event.')
        payload = {'event_id': event.id, 'action': action, 'item_id': item.id}
        verb = 'approve' if action == 'approve' else 'reject'
        summary = f'{event.title}: {verb} {item.uploader_name or "a guest"}\'s photo{(" — " + item.caption[:80]) if item.caption else ""}.'
        title = f'{verb.title()} photo: {event.title}'
    return {'title': title, 'summary': summary, 'payload': payload, 'editable': [], 'event': event}


def _run_approve_gallery(action, payload, request):
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    act = str(payload.get('action') or 'approve_all')
    if act == 'approve_all':
        items = list(EventGalleryItem.objects.filter(event=event, status='PENDING'))
        now = timezone.now()
        for item in items:
            item.status = 'APPROVED'
            item.approved_at = now
            item.save(update_fields=['status', 'approved_at'])
            try:
                from core.utils.score import award_gallery_points
                award_gallery_points(item)
            except Exception:
                pass
        count = len(items)
        if count == 0:
            raise ToolError('There are no photos waiting for approval now.')
        _log_ai(user, request, 'gallery.approve', 'Event', event.id,
                f'Approved {count} gallery photo(s) on "{event.title}"', before={'pending': count}, after={'pending': 0})
        return {'approved': count,
                'look': {'heading': 'Photos approved', 'lines': [f'{count} photo(s) are now live in the {event.title} gallery.']}}
    item = EventGalleryItem.objects.filter(pk=payload.get('item_id'), event=event, status='PENDING').first()
    if not item:
        raise ToolError('That photo is no longer waiting for approval.')
    if act == 'approve':
        item.status = 'APPROVED'
        item.approved_at = timezone.now()
        item.save(update_fields=['status', 'approved_at'])
        try:
            from core.utils.score import award_gallery_points
            award_gallery_points(item)
        except Exception:
            pass
        word = 'approved'
    elif act == 'reject':
        item.status = 'REJECTED'
        item.save(update_fields=['status'])
        word = 'rejected'
    else:
        raise ToolError('Unknown gallery action.')
    _log_ai(user, request, 'gallery.approve' if act == 'approve' else 'gallery.reject',
            'EventGalleryItem', item.id, f'{word.title()} a gallery photo on "{event.title}"',
            before={'status': 'PENDING'}, after={'status': item.status})
    return {'item_id': item.id, 'status': item.status,
            'look': {'heading': f'Photo {word}', 'lines': [f'The photo on {event.title} was {word}.']}}


def _prep_toggle_match(args, ctx):
    user = ctx.get('user')
    event = _resolve_event(user, args.get('event'), ctx=ctx)
    enabled = _truthy(args.get('enabled'))
    if enabled is None:
        raise ToolError('Should Circle Match be on or off for this event?')
    setting = CircleMatchSetting.objects.filter(event=event).first()
    if bool(setting and setting.is_enabled) == enabled:
        raise ToolError(f'Circle Match is already {"on" if enabled else "off"} for {event.title}.')
    payload = {'event_id': event.id, 'enabled': enabled}
    summary = f'{event.title}: turn Circle Match {"on" if enabled else "off"}.'
    return {
        'title': f'{"Turn on" if enabled else "Turn off"} Circle Match', 'summary': summary,
        'payload': payload, 'editable': [], 'event': event,
    }


def _run_toggle_match(action, payload, request):
    user = action.user
    event = _revalidate_event_manage(user, payload.get('event_id'))
    enabled = bool(payload.get('enabled'))
    setting, _ = CircleMatchSetting.objects.get_or_create(event=event)
    old = bool(setting.is_enabled)
    setting.is_enabled = enabled
    setting.save(update_fields=['is_enabled', 'updated_at'])
    _log_ai(user, request, 'match.toggle', 'Event', event.id,
            f'Turned Circle Match {"on" if enabled else "off"} for "{event.title}"',
            before={'is_enabled': old}, after={'is_enabled': enabled})
    return {
        'event_id': event.id, 'enabled': enabled,
        'look': {'heading': f'Circle Match {"on" if enabled else "off"}',
                 'lines': [f'Circle Match is now {"on" if enabled else "off"} for {event.title}. Ticket holders can join from the event page.']},
    }


def _prep_save_event(args, ctx):
    user = ctx.get('user')
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in to save an event to your account.')
    event = _resolve_public_event(args.get('event'), ctx)
    if SavedEvent.objects.filter(user=user, event=event).exists():
        raise ToolError(f'{event.title} is already in your saved events.')
    return {
        'title': f'Save event: {event.title}',
        'summary': f'Save {event.title} ({_short_dt(event.start_time)}) to your saved events.',
        'payload': {'event_id': event.id}, 'editable': [], 'event': event,
    }


def _run_save_event(action, payload, request):
    from api.permissions import is_admin_user  # noqa: F401
    user = action.user
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in to save events.')
    event = Event.objects.filter(pk=payload.get('event_id'), status__in=['PUBLISHED', 'LIVE'], is_hidden=False, visibility='PUBLIC').first()
    if not event:
        raise ToolError('That event is no longer public.')
    saved, created = SavedEvent.objects.get_or_create(user=user, event=event)
    if not created:
        raise ToolError('That event is already saved.')
    _log_ai(user, request, 'event.save', 'Event', event.id, f'Saved event "{event.title}"', before={}, after={'saved': True})
    return {'event_id': event.id,
            'look': {'heading': 'Event saved', 'lines': [f'{event.title} is now in your saved events.'], 'url': f'/e/{event.slug}'}}


def _prep_follow_organizer(args, ctx):
    user = ctx.get('user')
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in to follow an organiser.')
    name = _s(args.get('organizer') or args.get('name'), 180)
    if not name:
        raise ToolError('Which organiser do you want to follow?')
    organizer = OrganizerProfile.objects.filter(company_name__iexact=name).first()
    if not organizer:
        matches = list(OrganizerProfile.objects.filter(company_name__icontains=name)[:5])
        if len(matches) == 1:
            organizer = matches[0]
        elif len(matches) > 1:
            names = ', '.join(m.company_name for m in matches[:4])
            raise ToolError(f'More than one organiser matches "{name}": {names}. Which one?')
        else:
            raise ToolError(f'I could not find an organiser called "{name}".')
    if FollowedOrganizer.objects.filter(user=user, organizer=organizer).exists():
        raise ToolError(f'You already follow {organizer.company_name}.')
    return {
        'title': f'Follow organiser: {organizer.company_name}',
        'summary': f'Follow {organizer.company_name} to hear about their new events.',
        'payload': {'organizer_id': organizer.id}, 'editable': [], 'event': None,
    }


def _run_follow_organizer(action, payload, request):
    user = action.user
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in to follow organisers.')
    organizer = OrganizerProfile.objects.filter(pk=payload.get('organizer_id')).first()
    if not organizer:
        raise ToolError('That organiser no longer exists.')
    followed, created = FollowedOrganizer.objects.get_or_create(user=user, organizer=organizer)
    if not created:
        raise ToolError(f'You already follow {organizer.company_name}.')
    _log_ai(user, request, 'organizer.follow', 'OrganizerProfile', organizer.id,
            f'Followed organiser "{organizer.company_name}"', before={}, after={'followed': True})
    return {'organizer_id': organizer.id,
            'look': {'heading': 'Following', 'lines': [f'You now follow {organizer.company_name}.']}}


def _prep_copy_event(args, ctx):
    user = ctx.get('user')
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in as an organiser to copy an event.')
    source = _resolve_event(user, args.get('event') or args.get('source'), ctx=ctx)
    title = _s(args.get('title'), 255) or f'{source.title} (Copy)'
    start_date = _parse_date(args.get('start_date'), 'new start date')
    start_time = _parse_time(args.get('start_time'), 'new start time')
    end_date = _parse_date(args.get('end_date'), 'new end date') if args.get('end_date') else start_date
    end_time = _parse_time(args.get('end_time'), 'new end time')
    start_dt = _local_dt(start_date, start_time)
    end_dt = _local_dt(end_date, end_time)
    if end_dt <= start_dt:
        if not args.get('end_date'):
            end_dt = end_dt + timedelta(days=1)
        else:
            raise ToolError('The end time must be after the start time.')
    if start_dt <= timezone.now():
        raise ToolError('The new event date & time must be in the future.')
    payload = {
        'source_event_id': source.id, 'title': title,
        'start_at': _iso(start_dt), 'end_at': _iso(end_dt),
    }
    summary = f'Copy "{source.title}" as "{title}" on {_short_dt(start_dt)} to {_short_dt(end_dt)}. It starts as a draft.'
    return {
        'title': f'Copy event: {title}', 'summary': summary,
        'payload': payload, 'editable': ['title', 'start_at', 'end_at'], 'event': source,
    }


def _run_copy_event(action, payload, request):
    user = action.user
    if not user or not getattr(user, 'is_authenticated', False):
        raise ToolError('Sign in as an organiser to copy an event.')
    source = _manageable_events(user).filter(pk=payload.get('source_event_id')).first()
    if not source:
        raise ToolError('You no longer have permission to copy that event.')
    title = _s(payload.get('title'), 255)
    if not title:
        raise ToolError('Add a name for the new event.')
    try:
        start_dt = datetime.fromisoformat(str(payload.get('start_at')))
        end_dt = datetime.fromisoformat(str(payload.get('end_at')))
    except Exception:
        raise ToolError('Add a valid new date and time.')
    if timezone.is_naive(start_dt):
        start_dt = start_dt.replace(tzinfo=LAGOS)
    if timezone.is_naive(end_dt):
        end_dt = end_dt.replace(tzinfo=LAGOS)
    if end_dt <= start_dt:
        raise ToolError('The end time must be after the start time.')
    from api.serializers import next_available_slug, normalize_event_slug
    with transaction.atomic():
        event = Event.objects.create(
            organizer=source.organizer, category=source.category, venue=source.venue,
            title=title, slug=next_available_slug(normalize_event_slug(title)),
            description=source.description, cover_image=source.cover_image,
            event_type=source.event_type, country=source.country, state=source.state,
            city=source.city, start_time=start_dt, end_time=end_dt,
            capacity=source.capacity, organizer_contact=source.organizer_contact,
            notification_email=source.notification_email or source.organizer.contact_email,
            location_name=source.location_name, age_restriction=source.age_restriction,
            dress_code=source.dress_code, lineup=source.lineup, tags=list(source.tags or []),
            meeting_link=source.meeting_link, meeting_platform=source.meeting_platform,
            absorb_fees=source.absorb_fees, status='DRAFT',
        )
        for tt in source.ticket_types.order_by('sort_order', 'id'):
            TicketType.objects.create(
                event=event, tier=tt.tier, name=tt.name, description=tt.description,
                price=tt.price, quantity=tt.quantity, quantity_sold=0,
                sort_order=tt.sort_order, is_active=tt.is_active,
            )
    _log_ai(user, request, 'event.copy', 'Event', event.id,
            f'Copied event "{source.title}" as "{event.title}"',
            before={'source_event_id': source.id}, after={'event_id': event.id, 'title': event.title})
    return {
        'event_id': event.id, 'title': event.title, 'slug': event.slug,
        'manage_url': f'/organizer/events/{event.id}',
        'look': {'heading': 'Copy saved as draft',
                 'lines': [f'"{event.title}" was created as a draft with the same tickets. Open Manage to check it and publish.'],
                 'url': f'/organizer/events/{event.id}'},
    }


def _prep_create_contest(args, ctx):
    user = ctx.get('user')
    organizer = _organizer_for(user)
    if not organizer or getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN'):
        raise ToolError('Only an organiser account can create a contest or poll.')
    title = _s(args.get('title'), 180)
    if not title:
        raise ToolError('What is the contest or poll called?')
    mode = str(args.get('mode') or 'VOTING').strip().upper().replace(' ', '_')
    if mode in ('POLL', 'FREE_POLL'):
        mode = 'POLL'
    elif mode in ('VOTING', 'PAID_VOTING'):
        mode = 'VOTING'
    elif mode not in ('NOMINATIONS_THEN_VOTING', 'NOMINATIONS_ONLY'):
        raise ToolError('Choose VOTING, POLL, NOMINATIONS_THEN_VOTING or NOMINATIONS_ONLY.')
    if mode == 'POLL':
        vote_price_kobo = 0
    else:
        if args.get('vote_price_naira') in (None, ''):
            raise ToolError('How much is one vote in naira? Use 0 for free votes.')
        vote_price_kobo = _kobo_from_naira(args.get('vote_price_naira'), 'vote price')
    payload = {
        'title': title, 'mode': mode, 'description': str(args.get('description') or '').strip(),
        'vote_price_kobo': vote_price_kobo, 'contest_type': _s(args.get('contest_type'), 60) or ('Poll' if mode == 'POLL' else 'Awards'),
    }
    price_text = 'free votes' if vote_price_kobo == 0 else f'₦{vote_price_kobo / 100:,.0f} per vote'
    return {
        'title': f'Create {"poll" if mode == "POLL" else "contest"}: {title}',
        'summary': f'{title} — {mode.replace("_", " ").lower()}, {price_text}.',
        'payload': payload, 'editable': ['title', 'mode', 'description', 'vote_price_kobo'], 'event': None,
    }


def _run_create_contest(action, payload, request):
    from core.utils.voting import unique_contest_slug
    user = action.user
    organizer = _organizer_for(user)
    if not organizer or getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN'):
        raise ToolError('Only an organiser account can create a contest or poll.')
    title = _s(payload.get('title'), 180)
    if not title:
        raise ToolError('Add a contest title.')
    mode = str(payload.get('mode') or 'VOTING').upper()
    if mode not in ('VOTING', 'POLL', 'NOMINATIONS_THEN_VOTING', 'NOMINATIONS_ONLY'):
        raise ToolError('Choose a valid contest mode.')
    try:
        price_kobo = int(payload.get('vote_price_kobo') or 0)
    except (TypeError, ValueError):
        raise ToolError('Enter a valid vote price.')
    if mode == 'POLL':
        price_kobo = 0
    if price_kobo < 0:
        raise ToolError('Vote price cannot be negative.')
    now = timezone.now()
    with transaction.atomic():
        contest = VotingContest.objects.create(
            organizer=organizer, title=title, slug=unique_contest_slug(title),
            description=str(payload.get('description') or '')[:3000],
            contest_type=_s(payload.get('contest_type'), 60) or ('Poll' if mode == 'POLL' else 'Awards'),
            mode=mode, status='VOTING' if mode in ('VOTING', 'POLL') else 'NOMINATIONS',
            vote_price_kobo=price_kobo,
            voting_starts_at=now if mode in ('VOTING', 'POLL') else None,
        )
        VotingCategory.objects.create(contest=contest, name='Options' if mode == 'POLL' else 'General', order=0)
        if mode == 'POLL' or price_kobo == 0:
            VotingPackage.objects.create(contest=contest, name='Free vote', votes=1, price_kobo=0, order=0)
        else:
            for i, (votes, name) in enumerate([(1, '1 vote'), (5, '5 votes'), (10, '10 votes')]):
                VotingPackage.objects.create(contest=contest, name=name, votes=votes, price_kobo=price_kobo * votes, order=i)
    _log_ai(user, request, 'voting.create', 'VotingContest', contest.id,
            f'Created {"poll" if mode == "POLL" else "contest"} "{contest.title}"',
            before={}, after={'title': contest.title, 'mode': mode, 'vote_price_kobo': price_kobo})
    return {
        'contest_id': contest.id, 'title': contest.title, 'slug': contest.slug,
        'manage_url': f'/organizer/voting/{contest.id}',
        'look': {'heading': 'Contest created',
                 'lines': [f'"{contest.title}" is ready. Add categories, options & nominees on the voting screen.'],
                 'url': f'/organizer/voting/{contest.id}'},
    }


def _prep_create_series(args, ctx):
    user = ctx.get('user')
    organizer = _organizer_for(user)
    if not organizer or getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN'):
        raise ToolError('Only an organiser account can create a recurring series.')
    title = _s(args.get('title'), 180)
    if not title:
        raise ToolError('What is the series called?')
    event = None
    if args.get('event') not in (None, ''):
        event = _resolve_event(user, args.get('event'), ctx=ctx)
        if EventSeriesItem.objects.filter(event=event).exists():
            raise ToolError(f'{event.title} is already in another series.')
    payload = {
        'title': title,
        'description': str(args.get('description') or '').strip()[:3000],
        'event_id': event.id if event else None,
    }
    scope = f' and add {event.title}' if event else ''
    return {
        'title': f'Create series: {title}',
        'summary': f'Create recurring series "{title}"{scope}.',
        'payload': payload, 'editable': ['title', 'description'], 'event': event,
    }


def _run_create_series(action, payload, request):
    from core.utils.conference import unique_slug
    user = action.user
    organizer = _organizer_for(user)
    if not organizer or getattr(user, 'role', '') not in ('ORGANIZER', 'ADMIN'):
        raise ToolError('Only an organiser account can create a recurring series.')
    title = _s(payload.get('title'), 180)
    if not title:
        raise ToolError('Add a series title.')
    event = None
    if payload.get('event_id'):
        event = _manageable_events(user).filter(pk=payload.get('event_id')).first()
        if not event:
            raise ToolError('You no longer have permission to manage that event.')
        if EventSeriesItem.objects.filter(event=event).exists():
            raise ToolError(f'{event.title} is already in another series.')
    with transaction.atomic():
        series = EventSeries.objects.create(
            organizer=organizer, title=title, slug=unique_slug(EventSeries, title, 'series'),
            description=str(payload.get('description') or '')[:3000],
        )
        if event:
            EventSeriesItem.objects.create(series=series, event=event, sort_order=0)
    _log_ai(user, request, 'series.create', 'EventSeries', series.id,
            f'Created recurring series "{series.title}"',
            before={}, after={'title': series.title, 'event_id': event.id if event else None})
    base = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    return {
        'series_id': series.id, 'title': series.title, 'slug': series.slug,
        'public_url': f'{base}/series/{series.slug}',
        'manage_url': '/organizer/communities',
        'manage_label': 'Open series',
        'look': {'heading': 'Series created',
                 'lines': [f'"{series.title}" is ready. Add or reorder its dates on the Series screen.'],
                 'url': '/organizer/communities'},
    }


ROUTE_LABELS = {
    'tickets': ('/dashboard/tickets', 'My tickets'),
    'saved': ('/dashboard/saved', 'Saved events'),
    'following': ('/dashboard/following', 'Following'),
    'events': ('/events', 'Discover events'),
    'voting': ('/voting', 'Voting'),
    'wallet': ('/organizer/wallet', 'Wallet'),
    'wallet_payouts': ('/organizer/wallet', 'Wallet'),
    'attendees': ('/organizer/attendees', 'Attendees'),
    'orders': ('/organizer/orders', 'Orders'),
    'passcontrol': ('/organizer/passcontrol', 'PassControl'),
    'analytics': ('/organizer/analytics', 'Event Insights'),
    'marketing': ('/organizer/marketing', 'Marketing'),
}


def run_open_screen(args, ctx):
    user = ctx.get('user')
    page = str(args.get('page') or '').strip().lower().replace(' ', '_').replace('-', '_')
    if page in ('withdrawal', 'payout', 'payouts', 'money'):
        page = 'wallet_payouts'
    if page in ('refund', 'refunds'):
        page = 'attendees'
    if page == 'event' and args.get('event'):
        event = _resolve_public_event(args.get('event'), ctx)
        return {
            'navigate': {'label': event.title, 'url': f'/e/{event.slug}',
                         'description': 'Open the event page to view details and get tickets.'},
            'answer': f'Here is {event.title}. Open it to get tickets.',
        }
    if page in ('vote', 'contest', 'voting') and args.get('contest'):
        raw = _s(args.get('contest'), 120)
        from django.utils.text import slugify
        contest = VotingContest.objects.filter(
            Q(slug__iexact=raw) | Q(title__icontains=raw)
        ).exclude(status__in=['DRAFT', 'SUSPENDED', 'CANCELLED']).first()
        slug = contest.slug if contest else slugify(raw)
        if not slug:
            raise ToolError('Which contest or poll do you mean?')
        return {
            'navigate': {'label': 'Open voting', 'url': f'/voting/{slug}',
                         'description': 'Open the contest page to vote.'},
            'answer': 'Open the contest to vote.',
        }
    if page == 'circle_match':
        if args.get('event') not in (None, ''):
            event = _resolve_public_event(args.get('event'), ctx)
        elif ctx.get('event') is not None:
            event = _resolve_public_event(None, ctx)
        else:
            raise ToolError('Which event do you want to open Circle Match for?')
        return {
            'navigate': {'label': 'Circle Match', 'url': f'/e/{event.slug}#circle-match',
                         'description': 'Open the event page and join Circle Match.'},
            'answer': f'Open {event.title} to join Circle Match.',
        }
    if page == 'send_ticket':
        if not user or not getattr(user, 'is_authenticated', False):
            raise ToolError('Sign in to see your own tickets.')
        return {
            'navigate': {'label': 'My tickets', 'url': '/dashboard/tickets',
                         'description': 'Open your ticket to share or send it.'},
            'answer': 'Open your ticket on My tickets.',
        }
    if page and page not in ROUTE_LABELS:
        raise ToolError('I can open events, voting, your tickets, saved events, following, wallet, attendees, orders or PassControl.')
    if page in ('wallet', 'wallet_payouts', 'attendees', 'orders', 'passcontrol', 'analytics', 'marketing'):
        if not can_use_organiser_ai(user):
            raise ToolError('That screen is only for an organiser or co-host account.')
    if page == 'send_ticket' or page == 'tickets':
        if not user or not getattr(user, 'is_authenticated', False):
            raise ToolError('Sign in to see your tickets.')
    url, label = ROUTE_LABELS.get(page, ('/events', 'Discover events'))
    return {'navigate': {'label': label, 'url': url, 'description': f'Open {label}.'},
            'answer': f'Here is {label}.'}


def run_advice_overview(args, ctx):
    from core.models import Order
    user = ctx.get('user')
    events = _scope_events(user, args, ctx)
    now = timezone.now()
    since = now - timedelta(days=7)
    prev_since = now - timedelta(days=14)
    rows = []
    for event in events:
        completed = Order.objects.filter(event=event, status='COMPLETED')
        last7 = completed.filter(created_at__gte=since)
        prev7 = completed.filter(created_at__gte=prev_since, created_at__lt=since)
        tiers = []
        for tt in event.ticket_types.all():
            sold = Ticket.objects.filter(ticket_type=tt).exclude(status='INVALIDATED').count()
            tiers.append({
                'name': tt.name, 'price': naira(tt.price), 'quantity': tt.quantity,
                'sold': sold, 'remaining': max(tt.quantity - max(sold, tt.quantity_sold), 0),
                'sell_through_percent': int((sold / tt.quantity) * 100) if tt.quantity else 0,
            })
        checkins = Ticket.objects.filter(ticket_type__event=event, status='USED').count()
        total_tickets = Ticket.objects.filter(ticket_type__event=event).exclude(status='INVALIDATED').count()
        rows.append({
            'event_id': event.id, 'title': event.title, 'status': event.status,
            'days_to_event': max((event.start_time - now).days, 0) if event.start_time else None,
            'orders_last_7_days': last7.count(),
            'orders_previous_7_days': prev7.count(),
            'tickets_last_7_days': Ticket.objects.filter(ticket_type__event=event, created_at__gte=since).exclude(status='INVALIDATED').count(),
            'page_views': event.page_views,
            'checked_in': checkins, 'total_tickets': total_tickets,
            'check_in_percent': int((checkins / total_tickets) * 100) if total_tickets else 0,
            'tiers': tiers,
            'manage_url': f'/organizer/events/{event.id}',
            'marketing_url': '/organizer/marketing',
        })
    wallet = None
    organizer = _organizer_for(user)
    if organizer:
        w, _ = OrganizerWallet.objects.get_or_create(organizer=organizer)
        wallet = {'available': naira(w.available_balance), 'pending': naira(w.pending_balance)}
    return {'metrics': rows, 'wallet': wallet}


# ---------------------------------------------------------------------------
# Tool catalog
# ---------------------------------------------------------------------------
def _obj(props=None, required=None):
    return {
        'type': 'OBJECT',
        'properties': props or {},
        'required': required or [],
    }


_STR = lambda desc: {'type': 'STRING', 'description': desc}
_INT = lambda desc: {'type': 'INTEGER', 'description': desc}
_NUM = lambda desc: {'type': 'NUMBER', 'description': desc}
_BOOL = lambda desc: {'type': 'BOOLEAN', 'description': desc}
_ARR = lambda desc, items=None: {'type': 'ARRAY', 'description': desc, 'items': items or {'type': 'STRING'}}

_EVENT_PARAM = _STR('Event name, slug or id. Leave out to use the event selected in the menu.')

TOOLS = {
    # ---------------- Answer / attendee (read-only) ----------------
    'search_events': {
        'group': 'attendee', 'kind': 'read', 'title': 'Find events',
        'description': 'Search real public events on CirclePass by what the person wants (keyword, date, city, price). Shows only public events.',
        'schema': _obj({
            'query': _STR('What they want, e.g. "party", "comedy", "tech".'),
            'date_from': _STR('Start date YYYY-MM-DD. For "this Saturday" use that exact date.'),
            'date_to': _STR('End date YYYY-MM-DD.'),
            'city': _STR('City, e.g. Lagos.'),
            'max_price_naira': _NUM('Maximum ticket price in naira.'),
            'free_only': _BOOL('True when they only want free events.'),
        }),
        'run': run_search_events,
    },
    'get_public_event': {
        'group': 'attendee', 'kind': 'read', 'title': 'Open an event',
        'description': 'Get the real details and link of one public event by name or slug.',
        'schema': _obj({'event': _STR('Event name or slug.')}, ['event']),
        'run': run_get_public_event,
    },
    'get_my_tickets': {
        'group': 'attendee', 'kind': 'read', 'title': 'My tickets',
        'description': "Show the signed-in person's own tickets only. Never another person's tickets.",
        'schema': _obj({}),
        'run': run_get_my_tickets,
    },
    'save_event': {
        'group': 'attendee', 'kind': 'write', 'title': 'Save an event',
        'description': 'Save a public event to the signed-in person\'s saved events. Needs approval.',
        'schema': _obj({'event': _STR('Event name or slug.')}, ['event']),
        'prepare': _prep_save_event, 'run': _run_save_event,
    },
    'follow_organizer': {
        'group': 'attendee', 'kind': 'write', 'title': 'Follow an organiser',
        'description': 'Follow an organiser so the person hears about their new events. Needs approval.',
        'schema': _obj({'organizer': _STR('Organiser or company name.')}, ['organizer']),
        'prepare': _prep_follow_organizer, 'run': _run_follow_organizer,
    },

    # ---------------- Organiser: answer ----------------
    'list_my_events': {
        'group': 'answer', 'kind': 'read', 'title': 'My events',
        'description': "List the events this organiser can manage (own data only).",
        'schema': _obj({}),
        'run': run_list_my_events,
    },
    'sales_summary': {
        'group': 'answer', 'kind': 'read', 'title': 'Sales',
        'description': 'Real ticket sales, order count, revenue (kobo), checked-ins and page views for the organiser\'s own event(s).',
        'schema': _obj({'event': _EVENT_PARAM}),
        'run': run_sales_summary,
    },
    'attendees_summary': {
        'group': 'answer', 'kind': 'read', 'title': 'Attendees',
        'description': 'Real attendee counts, check-ins and ticket tier sales for own event(s).',
        'schema': _obj({'event': _EVENT_PARAM}),
        'run': run_attendees_summary,
    },
    'votes_summary': {
        'group': 'answer', 'kind': 'read', 'title': 'Votes',
        'description': "Real votes, paid vote transactions and leading nominees for the organiser's own contests.",
        'schema': _obj({}),
        'run': run_votes_summary,
    },
    'wallet_summary': {
        'group': 'answer', 'kind': 'read', 'title': 'Wallet',
        'description': "The organiser's real wallet balances and recent payouts.",
        'schema': _obj({}),
        'run': run_wallet_summary,
    },
    'advice_overview': {
        'group': 'advise', 'kind': 'read', 'title': 'What to do next',
        'description': "Real numbers for the organiser's own events: orders in the last 7 days vs the 7 before, tickets sold, page views, tier sell-through, check-in rate and wallet. Use these numbers to advise on prices, slow sales or what to do next; never invent numbers.",
        'schema': _obj({'event': _EVENT_PARAM}),
        'run': run_advice_overview,
    },

    # ---------------- Organiser: create ----------------
    'create_event': {
        'group': 'create', 'kind': 'write', 'title': 'Create an event',
        'description': (
            'Prepare a new event card (name, date, time, venue, city, state, category, description, '
            'ticket types with price in naira & quantity). Never guess a missing date, price or venue: '
            'ask the person first. The person checks & edits the card, adds a flyer and publishes.'
        ),
        'schema': _obj({
            'title': _STR('Event name.'),
            'start_date': _STR('Start date YYYY-MM-DD.'),
            'start_time': _STR('Start time 24-hour HH:MM, Lagos time.'),
            'end_date': _STR('End date YYYY-MM-DD (defaults to start date).'),
            'end_time': _STR('End time 24-hour HH:MM.'),
            'venue_name': _STR('Venue name.'),
            'city': _STR('City.'),
            'state': _STR('State.'),
            'category': _STR('Existing CirclePass event category name, e.g. Music, Tech & Conferences.'),
            'description': _STR('About the event.'),
            'tickets': _ARR('Ticket types.', {
                'type': 'OBJECT',
                'properties': {
                    'name': _STR('Ticket name, e.g. Regular.'),
                    'price_naira': _NUM('Price in naira. 0 for free.'),
                    'quantity': _INT('How many are available.'),
                },
                'required': ['name', 'price_naira', 'quantity'],
            }),
            'capacity': _INT('Total capacity (defaults to total ticket quantity).'),
            'dress_code': _STR('Dress code, if asked.'),
            'lineup': _STR('Line-up, if asked.'),
            'age_restriction': _STR('Age rule, e.g. 18+.'),
            'absorb_fees': _BOOL('True if the organiser absorbs the 5% fee; false if the buyer pays it.'),
        }, ['title', 'start_date', 'start_time', 'end_time', 'venue_name', 'city', 'state', 'category', 'tickets']),
        'prepare': _prep_create_event, 'run': _run_create_event,
    },
    'create_discount_code': {
        'group': 'create', 'kind': 'write', 'title': 'Create a discount code',
        'description': 'Prepare a discount code for an event (percentage or fixed naira off, usage limit, expiry). Needs approval.',
        'schema': _obj({
            'event': _EVENT_PARAM,
            'code': _STR('Optional code, e.g. EARLY20. Leave empty to generate one.'),
            'type': _STR('PERCENTAGE or FIXED.'),
            'value': _NUM('Percentage (for PERCENTAGE) or naira amount (for FIXED).'),
            'usage_limit': _INT('Maximum uses, 0 for unlimited.'),
            'valid_until': _STR('Last date the code works, YYYY-MM-DD.'),
            'ticket_names': _ARR('Optional ticket type names this code applies to.'),
        }, ['event', 'type', 'value']),
        'prepare': _prep_create_discount, 'run': _run_create_discount,
    },
    'create_tracking_code': {
        'group': 'sell', 'kind': 'write', 'title': 'Create a tracking code',
        'description': 'Prepare a promoter/tracking code & share link for an event. Needs approval.',
        'schema': _obj({
            'event': _EVENT_PARAM,
            'name': _STR('Promoter or person name.'),
            'code': _STR('Optional code.'),
            'role': _STR('PROMOTER (default).'),
        }, ['event', 'name']),
        'prepare': _prep_create_referral, 'run': _run_create_referral,
    },
    'create_contest': {
        'group': 'create', 'kind': 'write', 'title': 'Create a contest or poll',
        'description': 'Prepare a new voting contest or free poll (title, mode, vote price in naira). Needs approval.',
        'schema': _obj({
            'title': _STR('Contest or poll title.'),
            'mode': _STR('VOTING, POLL, NOMINATIONS_THEN_VOTING or NOMINATIONS_ONLY.'),
            'description': _STR('Optional description.'),
            'vote_price_naira': _NUM('Price per vote in naira. 0 for free; required for paid voting.'),
            'contest_type': _STR('Optional type, e.g. Awards, Pageant.'),
        }, ['title', 'mode']),
        'prepare': _prep_create_contest, 'run': _run_create_contest,
    },
    'copy_event': {
        'group': 'create', 'kind': 'write', 'title': 'Copy an event',
        'description': 'Prepare a copy of an existing event on a new date & time. Ask for any missing date or time. Needs approval.',
        'schema': _obj({
            'event': _STR('The event to copy (name, slug or id).'),
            'title': _STR('Name for the new event. Leave blank to use the old name + (Copy).'),
            'start_date': _STR('New start date YYYY-MM-DD.'),
            'start_time': _STR('New start time HH:MM.'),
            'end_date': _STR('New end date YYYY-MM-DD (defaults to start date).'),
            'end_time': _STR('New end time HH:MM.'),
        }, ['event', 'start_date', 'start_time', 'end_time']),
        'prepare': _prep_copy_event, 'run': _run_copy_event,
    },

    'create_series': {
        'group': 'create', 'kind': 'write', 'title': 'Create a recurring series',
        'description': 'Prepare a recurring event series (title, optional description) and optionally add one existing event. Needs approval.',
        'schema': _obj({
            'title': _STR('Series title.'),
            'description': _STR('Optional description.'),
            'event': _EVENT_PARAM,
        }, ['title']),
        'prepare': _prep_create_series, 'run': _run_create_series,
    },

    # ---------------- Organiser: change ----------------
    'update_event': {
        'group': 'change', 'kind': 'write', 'title': 'Change an event',
        'description': (
            'Prepare changes to an event: name, description, date, time, venue, city, state, dress code, '
            'line-up, age rule, flyer URL, who pays the fee (absorb_fees), pre-sale list. '
            'Only pass fields the person asked to change; never guess a missing date/time/venue.'
        ),
        'schema': _obj({
            'event': _EVENT_PARAM,
            'title': _STR('New event name.'),
            'description': _STR('New description.'),
            'start_date': _STR('New start date YYYY-MM-DD.'),
            'start_time': _STR('New start time HH:MM.'),
            'end_date': _STR('New end date YYYY-MM-DD.'),
            'end_time': _STR('New end time HH:MM.'),
            'venue_name': _STR('New venue name.'),
            'city': _STR('New city.'),
            'state': _STR('New state.'),
            'dress_code': _STR('New dress code.'),
            'lineup': _STR('New line-up text.'),
            'age_restriction': _STR('New age rule.'),
            'cover_image': _STR('New flyer image URL.'),
            'absorb_fees': _BOOL('True = organiser absorbs the 5% fee; false = buyer pays.'),
            'interest_list_enabled': _BOOL('True = show pre-sale list instead of tickets.'),
            'self_checkin_enabled': _BOOL('True = let ticket holders check themselves in.'),
        }),
        'prepare': _prep_update_event, 'run': _run_update_event,
    },
    'add_ticket_type': {
        'group': 'change', 'kind': 'write', 'title': 'Add a ticket type',
        'description': 'Prepare a new ticket type for an event (name, price in naira, quantity). Needs approval.',
        'schema': _obj({
            'event': _EVENT_PARAM,
            'name': _STR('Ticket type name.'),
            'price_naira': _NUM('Price in naira. 0 for free.'),
            'quantity': _INT('How many are available.'),
            'description': _STR('Optional ticket description.'),
        }, ['event', 'name', 'price_naira', 'quantity']),
        'prepare': _prep_add_ticket, 'run': _run_add_ticket,
    },
    'update_ticket_type': {
        'group': 'change', 'kind': 'write', 'title': 'Change a ticket type',
        'description': 'Prepare changes to a ticket type: rename, price in naira, quantity, or turn sales on/off.',
        'schema': _obj({
            'event': _EVENT_PARAM,
            'ticket': _STR('Ticket type name.'),
            'new_name': _STR('New ticket type name.'),
            'price_naira': _NUM('New price in naira.'),
            'quantity': _INT('New total quantity.'),
            'is_active': _BOOL('Turn this ticket type on or off.'),
        }, ['event', 'ticket']),
        'prepare': _prep_update_ticket, 'run': _run_update_ticket,
    },
    'toggle_event_match': {
        'group': 'change', 'kind': 'write', 'title': 'Circle Match on/off',
        'description': 'Prepare turning Circle Match on or off for an event. Needs approval.',
        'schema': _obj({'event': _EVENT_PARAM, 'enabled': _BOOL('True to turn on, false to turn off.')}, ['event', 'enabled']),
        'prepare': _prep_toggle_match, 'run': _run_toggle_match,
    },

    # ---------------- Organiser: sell / people ----------------
    'send_announcement': {
        'group': 'sell', 'kind': 'write', 'title': 'Send an email',
        'description': (
            'Prepare an email to an event\'s ticket holders, custom addresses or both. '
            'Show the subject & message on a card; nothing is sent until the person approves.'
        ),
        'schema': _obj({
            'event': _EVENT_PARAM,
            'title': _STR('Email subject.'),
            'message': _STR('Email message body.'),
            'audience': _STR('attendees_only (default), custom_only or both.'),
            'custom_emails': _ARR('Email addresses when audience is custom_only or both.'),
            'ticket_names': _ARR('Optional ticket type names to email only those holders.'),
        }, ['event', 'title', 'message']),
        'prepare': _prep_send_announcement, 'run': _run_send_announcement,
    },
    'add_team_member': {
        'group': 'people', 'kind': 'write', 'title': 'Add a co-host or scanner',
        'description': 'Prepare an invitation for a co-host (CO_HOST) or scanner (SCANNER) to an event, or to all events when no event is given. Needs approval.',
        'schema': _obj({
            'email': _STR('Person\'s email address.'),
            'role': _STR('CO_HOST or SCANNER.'),
            'event': _EVENT_PARAM,
        }, ['email', 'role']),
        'prepare': _prep_add_team, 'run': _run_add_team,
    },
    'approve_gallery_items': {
        'group': 'people', 'kind': 'write', 'title': 'Approve gallery photos',
        'description': 'Prepare approving all pending photos, or approving/rejecting one photo by item_id, on an event. Needs approval.',
        'schema': _obj({
            'event': _EVENT_PARAM,
            'action': _STR('approve_all (default), approve or reject.'),
            'item_id': _INT('Photo id for approve or reject.'),
        }, ['event']),
        'prepare': _prep_approve_gallery, 'run': _run_approve_gallery,
    },

    # ---------------- Organiser: money (navigation only) ----------------
    'open_withdrawal': {
        'group': 'money', 'kind': 'read', 'title': 'Open a withdrawal',
        'description': 'Give the organiser the Wallet link to finish a withdrawal themselves. Never moves money.',
        'schema': _obj({}),
        'run': run_open_withdrawal,
    },
    'open_screen': {
        'group': 'answer', 'kind': 'read', 'title': 'Open a page',
        'description': 'Give a safe link to open a CirclePass page: tickets, saved, following, events, voting, event, vote, circle_match, send_ticket, wallet, attendees, orders, passcontrol, analytics, marketing. Never takes a raw URL.',
        'schema': _obj({
            'page': _STR('Which page to open.'),
            'event': _STR('Event name or slug when opening an event or Circle Match.'),
            'contest': _STR('Contest slug or title when opening voting.'),
        }, ['page']),
        'run': run_open_screen,
    },
}

PUBLIC_TOOLS = ['search_events', 'get_public_event', 'get_my_tickets', 'save_event', 'follow_organizer', 'open_screen']
ORGANISER_TOOLS = [
    'list_my_events', 'sales_summary', 'attendees_summary', 'votes_summary', 'wallet_summary', 'advice_overview',
    'create_event', 'create_discount_code', 'create_tracking_code', 'create_contest', 'copy_event', 'create_series',
    'update_event', 'add_ticket_type', 'update_ticket_type', 'toggle_event_match', 'send_announcement',
    'add_team_member', 'approve_gallery_items', 'open_withdrawal', 'open_screen',
]


def tools_for_context(context):
    names = ORGANISER_TOOLS if context == 'ORGANISER' else PUBLIC_TOOLS
    return [n for n in names if n in TOOLS]


def tool_groups(context):
    names = tools_for_context(context)
    grouped = {}
    for name in names:
        t = TOOLS[name]
        grouped.setdefault(t['group'], []).append({'name': name, 'title': t['title']})
    return [
        {'key': key, 'label': GROUP_LABELS.get(key, key.title()), 'tools': grouped[key]}
        for key in GROUP_LABELS if key in grouped
    ]


def can_use_organiser_ai(user):
    if not user or not getattr(user, 'is_authenticated', False):
        return False
    if getattr(user, 'role', '') in ('ORGANIZER', 'ADMIN'):
        return True
    if _organizer_for(user):
        return True
    return TeamMember.objects.filter(
        user=user, status='ACTIVE', role__in=['CO_HOST', 'ORGANIZER_ADMIN']
    ).exists()


# ---------------------------------------------------------------------------
# AI prompt + Gemini call
# ---------------------------------------------------------------------------
def _system_prompt(ctx, conversation):
    user = ctx.get('user')
    today = timezone.localtime().strftime('%A %d %B %Y, %H:%M') + ' (Lagos time)'
    context = ctx.get('context', 'PUBLIC')
    display = ''
    if user and getattr(user, 'is_authenticated', False):
        display = (user.get_full_name() or '').strip() or user.email
    else:
        display = 'a visitor (not signed in)'
    lines = [
        'You are Circle AI, the assistant inside CirclePass.',
        f'Current date & time: {today}.',
        f'The person talking to you is: {display}.',
        f'Mode: {context}.',
        '',
        'Rules you must never break:',
        '1. Use the tools for every fact about events, tickets, people, sales, votes or money. Never invent numbers, names, events, dates, prices or venues.',
        '2. If the person asks for an action and a date, time, price, venue, event or email is missing, ask ONE short question for that missing thing. Never guess it.',
        '3. Actions that change something are prepared as cards by the tools; the person edits & approves them. Never say something was done until the tool result says it was done (approved tools will be reported to you as done in later system context).',
        '4. Never reveal another person\'s data. In PUBLIC mode you only see public events and, if signed in, that person\'s own tickets.',
        '5. You never move money and never change bank details. For a withdrawal, call open_withdrawal and let the person finish on the Wallet screen.',
        '6. In ORGANISER mode the tools only cover the events and contests this person is allowed to manage. Do not claim access to anything else.',
        '7. If no tool fits, say you cannot do that and briefly say what you can do.',
        '8. Keep answers short, plain and friendly. Use ₦ for money. Use the person\'s words.',
        '',
        'What you can do (only these tools are connected):',
    ]
    for g in tool_groups(context):
        lines.append(f"- {g['label']}: " + ', '.join(t['title'] for t in g['tools']))
    if context == 'ORGANISER' and user and getattr(user, 'is_authenticated', False):
        events = _manageable_events(user).order_by('-id')[:12]
        if events:
            lines.append('')
            lines.append('Events this person can manage (use these names/ids):')
            for e in events:
                lines.append(f'- id {e.id}: "{e.title}" [{e.status}] {_short_dt(e.start_time) if e.start_time else "no date yet"}')
        if ctx.get('event') is not None:
            lines.append(f"Selected event in the menu: id {ctx['event'].id} \"{ctx['event'].title}\".")
    # Previously prepared actions in this chat, so the model can answer follow-ups.
    try:
        recent_actions = CircleAIAction.objects.filter(conversation=conversation).order_by('-id')[:6]
        if recent_actions:
            lines.append('')
            lines.append('Actions prepared earlier in this chat:')
            for a in reversed(list(recent_actions)):
                lines.append(f'- {a.title} [{a.status}]')
    except Exception:
        pass
    if ctx.get('attachment_text'):
        lines.append('')
        lines.append('The person attached a file. Its contents (truncated):')
        lines.append(ctx['attachment_text'][:6000])
    if ctx.get('attachment_url'):
        lines.append('')
        lines.append(f"The person attached a file: {ctx.get('attachment_name') or 'file'} at {ctx['attachment_url']}.")
    return '\n'.join(lines)


def _gemini_declarations(context):
    decls = []
    for name in tools_for_context(context):
        t = TOOLS[name]
        decls.append({
            'name': name,
            'description': t['description'],
            'parameters': t['schema'],
        })
    return [{'functionDeclarations': decls}]


def _call_gemini(system, contents, tools):
    key = ai_key()
    if not key:
        raise AIUnavailable('Circle AI is not set up yet.')
    model = ai_model_name()
    url = f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
    body = {
        'systemInstruction': {'parts': [{'text': system}]},
        'contents': contents,
        'tools': tools,
        'generationConfig': {'temperature': 0.25, 'maxOutputTokens': 2048},
    }
    try:
        resp = requests.post(url, params={'key': key}, json=body, timeout=50)
    except requests.RequestException:
        raise AIUnavailable('Circle AI cannot be reached right now. Check your connection and try again.')
    if resp.status_code >= 400:
        logger.warning('Gemini error %s: %s', resp.status_code, (resp.text or '')[:400])
        if resp.status_code in (401, 403):
            raise AIUnavailable('Circle AI is not configured correctly right now.')
        if resp.status_code == 429:
            raise AIUnavailable('Circle AI is busy right now. Try again in a moment.')
        raise AIUnavailable('Circle AI is unavailable right now. Try again in a moment.')
    try:
        data = resp.json()
    except Exception:
        raise AIUnavailable('Circle AI returned an unexpected answer. Try again.')
    candidates = data.get('candidates') or []
    if not candidates:
        feedback = data.get('promptFeedback') or {}
        if feedback.get('blockReason'):
            return {'parts': [{'text': 'I cannot answer that one. Try asking about events, tickets, sales or your own data.'}], 'blocked': True}
        raise AIUnavailable('Circle AI returned no answer. Try again.')
    content = candidates[0].get('content') or {}
    return {'parts': content.get('parts') or []}


def _execute_read(name, args, ctx, request):
    return TOOLS[name]['run'](args or {}, ctx)


def _prepare_action(name, args, ctx, conversation):
    tool = TOOLS[name]
    prepared = tool['prepare'](args or {}, ctx)
    user = ctx.get('user')
    action = CircleAIAction.objects.create(
        conversation=conversation,
        user=user if user and getattr(user, 'is_authenticated', False) else None,
        session_key=conversation.session_key,
        context=conversation.context,
        event=prepared.get('event'),
        tool=name,
        group=tool.get('group', ''),
        title=prepared['title'][:255],
        summary=prepared.get('summary', ''),
        payload=prepared.get('payload') or {},
        editable=prepared.get('editable') or [],
        status='PENDING',
    )
    return action


def _assistant_cards(conversation):
    """Resolve card entries on messages from latest actions + links."""
    return None


def action_public(action):
    return {
        'id': action.id,
        'tool': action.tool,
        'group': action.group,
        'title': action.title,
        'summary': action.summary,
        'payload': action.payload,
        'editable': action.editable,
        'status': action.status,
        'result': action.result,
        'error': action.error,
        'event_id': action.event_id,
        'created_at': action.created_at,
    }


def message_public(msg, actions_by_id=None):
    actions_by_id = actions_by_id or {}
    cards = []
    for entry in (msg.cards or []):
        if isinstance(entry, dict):
            if entry.get('type') == 'action':
                a = actions_by_id.get(entry.get('id')) or entry.get('snapshot')
                if a:
                    cards.append({'type': 'action', 'action': action_public(a) if hasattr(a, 'id') else a})
            elif entry.get('type') == 'link':
                cards.append(entry)
            elif entry.get('type') == 'groups':
                cards.append(entry)
        elif isinstance(entry, int):
            a = actions_by_id.get(entry)
            if a:
                cards.append({'type': 'action', 'action': action_public(a)})
    return {
        'id': msg.id,
        'role': msg.role,
        'content': msg.content,
        'cards': cards,
        'attachment_name': msg.attachment_name,
        'created_at': msg.created_at,
    }


def run_chat(conversation, user_message, ctx, request):
    """Run the model loop for one user message.

    Returns (assistant_text, cards) and saves the assistant message.
    User message must already be saved in the conversation.
    """
    context = conversation.context
    tools = _gemini_declarations(context)
    system = _system_prompt(ctx, conversation)

    # Deterministic "What can you do?" answer so the grouped list always works.
    plain = re.sub(r'[^a-z ]+', ' ', (user_message or '').lower())
    plain = ' '.join(plain.split())
    if plain in ('what can you do', 'what can you do for me', 'what can you do here', 'help', 'what do you do'):
        groups = tool_groups(context)
        msg = CircleAIMessage.objects.create(
            conversation=conversation, role='ASSISTANT',
            content='Here is everything I can do. Tap a suggestion or ask me in your own words.',
            cards=[{'type': 'groups', 'groups': groups}],
        )
        conversation.updated_at = timezone.now()
        conversation.save(update_fields=['updated_at'])
        return msg

    history = list(
        CircleAIMessage.objects.filter(conversation=conversation).order_by('-id')[:20]
    )[::-1]
    contents = []
    for msg in history:
        if msg.role == 'USER':
            contents.append({'role': 'user', 'parts': [{'text': msg.content or ''}]})
        elif msg.role == 'ASSISTANT' and (msg.content or '').strip():
            contents.append({'role': 'model', 'parts': [{'text': msg.content}]})
    if contents and contents[-1]['role'] == 'user' and contents[-1]['parts'][0].get('text', '').endswith('__CURRENT__'):
        pass
    # Make sure the latest user message is the last item (history query above already includes it).
    if not contents or contents[-1]['role'] != 'user':
        contents.append({'role': 'user', 'parts': [{'text': user_message or 'Hello'}]})

    link_cards = []
    action_ids = []
    final_text = ''
    max_rounds = 4
    for _round in range(max_rounds):
        result = _call_gemini(system, contents, tools)
        parts = result.get('parts') or []
        text_bits = []
        call_parts = []
        for part in parts:
            if not isinstance(part, dict):
                continue
            if 'text' in part and part.get('text'):
                text_bits.append(str(part['text']).strip())
            if 'functionCall' in part:
                call_parts.append(part['functionCall'])
        if text_bits:
            final_text = '\n'.join(b for b in text_bits if b).strip()
        if not call_parts:
            break
        # Keep the model turn (including its function calls) then answer each call.
        contents.append({'role': 'model', 'parts': parts})
        response_parts = []
        for call in call_parts:
            name = call.get('name') or ''
            args = call.get('args') or {}
            if name not in TOOLS or name not in tools_for_context(context):
                response_parts.append({'functionResponse': {
                    'name': name, 'response': {'error': 'That action is not available here.'},
                }})
                continue
            tool = TOOLS[name]
            try:
                if tool['kind'] == 'write':
                    action = _prepare_action(name, args, ctx, conversation)
                    action_ids.append(action.id)
                    response = {
                        'status': 'pending_approval',
                        'action_id': action.id,
                        'title': action.title,
                        'note': 'Shown to the person as a card. It runs only after they approve.',
                    }
                else:
                    data = _execute_read(name, args, ctx, request)
                    if isinstance(data, dict) and data.get('navigate'):
                        nav = data['navigate']
                        link_cards.append({'type': 'link', **nav})
                    if isinstance(data, dict) and data.get('answer'):
                        final_text = (final_text + '\n' if final_text else '') + str(data['answer'])
                    response = data if isinstance(data, dict) else {'result': data}
            except ToolError as exc:
                response = {'error': str(exc)}
            except Exception:
                logger.exception('Circle AI tool %s failed', name)
                response = {'error': 'That action could not be prepared. Try again or do it on the normal screen.'}
            response_parts.append({'functionResponse': {'name': name, 'response': response}})
        contents.append({'role': 'user', 'parts': response_parts})
    else:
        if not final_text:
            final_text = 'I prepared what I could. Check the cards below, or ask me again in a simpler way.'

    if not final_text:
        if action_ids or link_cards:
            final_text = 'Check the card below. Nothing happens until you approve it.' if action_ids else 'Here is the link you asked for.'
        else:
            final_text = 'I could not find a clear answer. Try telling me the event name or what you want to do.'

    card_entries = [{'type': 'action', 'id': i} for i in action_ids] + link_cards
    assistant_msg = CircleAIMessage.objects.create(
        conversation=conversation, role='ASSISTANT', content=final_text, cards=card_entries,
    )
    conversation.updated_at = timezone.now()
    conversation.save(update_fields=['updated_at'])
    return assistant_msg


def approve_action(action, new_payload, request):
    """Run a pending action after the person approved it. Returns updated action."""
    if action.status != 'PENDING':
        raise ToolError('This card was already handled.')
    if action.tool not in TOOLS or TOOLS[action.tool].get('kind') != 'write':
        raise ToolError('This card cannot be approved.')
    if not circle_ai_ready():
        raise ToolError('Circle AI is switched off right now.')
    user = request.user if getattr(request, 'user', None) and request.user.is_authenticated else action.user
    if action.user_id and user and user.id != action.user_id:
        raise ToolError('This card belongs to another person.')
    payload = dict(action.payload or {})
    if isinstance(new_payload, dict) and new_payload:
        editable = action.editable or []
        nested = payload.get('changes') if isinstance(payload.get('changes'), dict) else None
        for key in editable:
            if key in new_payload:
                if nested is not None:
                    nested[key] = new_payload[key]
                else:
                    payload[key] = new_payload[key]
    tool = TOOLS[action.tool]
    try:
        result = tool['run'](action, payload, request)
        action.payload = payload
        action.result = result if isinstance(result, dict) else {}
        action.status = 'APPROVED'
        action.error = ''
        action.save()
        return action
    except ToolError as exc:
        action.error = str(exc)
        action.save(update_fields=['error', 'updated_at'])
        raise
    except Exception:
        logger.exception('Circle AI action %s failed', action.id)
        action.error = 'That did not finish. Check the normal screen and try again.'
        action.save(update_fields=['error', 'updated_at'])
        raise ToolError(action.error)
