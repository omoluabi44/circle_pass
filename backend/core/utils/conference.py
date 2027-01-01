"""Helpers for conferences, communities and recurring series."""
import secrets
from django.conf import settings
from django.utils import timezone
from django.utils.text import slugify

from core.models import ConferenceProfile, PlatformSetting


def conference_is_enabled():
    try:
        return bool(PlatformSetting.get_solo().conferences_enabled)
    except Exception:
        return False


def communities_is_enabled():
    try:
        return bool(PlatformSetting.get_solo().communities_enabled)
    except Exception:
        return False


def recurring_is_enabled():
    try:
        return bool(PlatformSetting.get_solo().recurring_events_enabled)
    except Exception:
        return False


def feature_flags():
    setting = PlatformSetting.get_solo()
    return {
        'voting': bool(setting.voting_enabled),
        'conferences': bool(setting.conferences_enabled),
        'communities': bool(setting.communities_enabled),
        'recurring': bool(setting.recurring_events_enabled),
    }


def new_token():
    return secrets.token_urlsafe(24)[:40]


def unique_slug(model, value, fallback='item', exclude_id=None):
    base = slugify(value or fallback)[:190] or fallback
    slug = base
    qs = model.objects.all()
    if exclude_id:
        qs = qs.exclude(pk=exclude_id)
    i = 2
    while qs.filter(slug=slug).exists():
        suffix = f'-{i}'
        slug = f'{base[:190 - len(suffix)]}{suffix}'
        i += 1
    return slug


def frontend_url(path=''):
    base = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    return f'{base}{path}'


def parse_dt(value):
    from django.utils.dateparse import parse_datetime
    if not value:
        return None
    if isinstance(value, str):
        parsed = parse_datetime(value.replace('Z', '+00:00'))
    else:
        parsed = value
    if parsed is None:
        return None
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


def get_or_create_profile(event):
    profile, _ = ConferenceProfile.objects.get_or_create(event=event)
    return profile
