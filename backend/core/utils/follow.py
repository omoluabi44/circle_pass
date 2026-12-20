"""Signed per-organiser unsubscribe helpers for follower emails (Part 3 item 35)."""
from django.conf import settings
from django.core import signing

FOLLOW_UNSUB_SALT = 'circlepass.follow.unsubscribe'


def follow_unsubscribe_token(user_id, organizer_id):
    return signing.dumps({'u': int(user_id), 'o': int(organizer_id)}, salt=FOLLOW_UNSUB_SALT)


def read_follow_unsubscribe_token(token):
    if not token:
        return None
    try:
        data = signing.loads(token, salt=FOLLOW_UNSUB_SALT, max_age=60 * 60 * 24 * 365 * 3)
    except signing.BadSignature:
        return None
    except Exception:
        return None
    try:
        return int(data.get('u')), int(data.get('o'))
    except Exception:
        return None


def follow_unsubscribe_url(user_id, organizer_id):
    from urllib.parse import quote
    base = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    return f"{base}/unsubscribe?follow={quote(follow_unsubscribe_token(user_id, organizer_id))}"
