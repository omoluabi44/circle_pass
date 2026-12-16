from django.utils import timezone

# Legacy statuses that behaved like a live/published event.
LIVE_STATUSES = ('PUBLISHED', 'LIVE', 'APPROVED')
ACTIVE_PUBLIC_STATUSES = ('PUBLISHED', 'LIVE', 'APPROVED', 'UNDER_REVIEW', 'SUBMITTED')


def auto_complete_events():
    """Move live events whose end time has passed to COMPLETED.

    Returns the number of rows updated. Cheap enough to call before reading
    event lists/dashboards because it only touches overdue rows.
    """
    from core.models import Event

    now = timezone.now()
    return Event.objects.filter(
        status__in=LIVE_STATUSES, end_time__isnull=False, end_time__lt=now
    ).update(status='COMPLETED')


def is_event_completed(event):
    if not event:
        return False
    if event.status == 'COMPLETED':
        return True
    if event.status in LIVE_STATUSES and event.end_time and event.end_time < timezone.now():
        return True
    return False
