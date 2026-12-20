"""Online-event meeting link helpers (Part 3 item 30)."""
from urllib.parse import urlparse


def detect_meeting_platform(url):
    host = (urlparse((url or '').strip()).netloc or '').lower()
    if 'zoom.' in host:
        return 'Zoom'
    if 'meet.google.' in host:
        return 'Google Meet'
    if 'teams.microsoft.' in host or 'teams.live.' in host:
        return 'Microsoft Teams'
    if 'youtube.' in host or 'youtu.be' in host:
        return 'YouTube Live'
    if host:
        return 'Online'
    return ''


def is_link_released(event, now=None):
    from django.utils import timezone
    if not getattr(event, 'meeting_link', ''):
        return False
    if now is None:
        now = timezone.now()
    mode = getattr(event, 'link_release', 'IMMEDIATE') or 'IMMEDIATE'
    if mode == 'IMMEDIATE':
        return True
    if mode == 'MANUAL':
        return bool(getattr(event, 'meeting_link_sent_at', None))
    hours = max(int(getattr(event, 'link_release_hours', 1) or 1), 0)
    start = getattr(event, 'start_time', None)
    if not start:
        return False
    from datetime import timedelta
    return now >= (start - timedelta(hours=hours))


def send_meeting_link_to_holders(event, only_if_due=False):
    """Email the event's meeting link to every ticket holder once (or again on change)."""
    from core.models import Ticket
    from core.utils.notifications import _send_and_log_email
    from django.conf import settings
    from django.utils import timezone
    from zoneinfo import ZoneInfo

    if event.status not in ('PUBLISHED', 'LIVE', 'COMPLETED'):
        return 0
    if only_if_due and is_link_released(event):
        # Already released previously; nothing scheduled to send.
        if getattr(event, 'meeting_link_sent_at', None):
            return 0
    link = (event.meeting_link or '').strip()
    if not link:
        return 0

    tickets = (
        Ticket.objects.filter(ticket_type__event=event, status__in=['ISSUED', 'ACTIVE', 'USED'])
        .select_related('ticket_type')
    )
    recipients = {}
    for t in tickets:
        email = (t.attendee_email or '').strip().lower()
        if email and email not in recipients:
            recipients[email] = (t.attendee_name or '').strip()
    if not recipients:
        return 0

    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    start = event.start_time
    try:
        start_text = timezone.localtime(start, ZoneInfo('Africa/Lagos')).strftime('%a %d %b %Y, %I:%M %p').replace(' 0', ' ') if start else ''
    except Exception:
        start_text = ''
    platform = event.meeting_platform or detect_meeting_platform(link) or 'Online'
    passcode = (event.meeting_passcode or '').strip()
    notes = (event.meeting_notes or '').strip()
    pass_url = f"{frontend_url}/dashboard/tickets"

    sent = 0
    for email, name in recipients.items():
        first = (name.split()[0] if name else 'there') or 'there'
        plain = (
            f"Hi {first},\n\n"
            f"Your joining link for {event.title} is ready.\n\n"
            f"Platform: {platform}\n"
            f"Joining link: {link}\n"
            + (f"Passcode: {passcode}\n" if passcode else "")
            + (f"Notes: {notes}\n" if notes else "")
            + (f"Starts: {start_text} WAT\n" if start_text else "")
            + f"\nYour digital pass: {pass_url}\n"
            + "\nNever share this link publicly.\n\nCirclePass - Your Pass to the Next Experience"
        )
        html = f"""<div style="font-family:'Roboto',Arial,sans-serif;background:#f9fafb;padding:40px 20px;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:40px 32px;border:1px solid #e5e7eb;">
    <div style="text-align:center;margin-bottom:24px;">
      <span style="font-family:'Fredoka',Arial,sans-serif;font-size:28px;font-weight:600;color:#5046E5;">CirclePass</span>
    </div>
    <h1 style="text-align:center;font-size:22px;font-weight:700;color:#1f2937;margin:0 0 8px 0;">Your joining link is ready</h1>
    <p style="color:#1f2937;font-size:15px;margin:0 0 16px 0;line-height:1.6;">Hi {first},</p>
    <p style="color:#4b5563;font-size:15px;margin:0 0 20px 0;line-height:1.6;">Here is your joining link for <strong>{event.title}</strong>.</p>
    <div style="background-color:#f5f3ff;border:1px solid #ede9fe;border-radius:12px;padding:20px;margin-bottom:24px;font-size:14px;color:#374151;line-height:1.7;">
      <div><strong>Platform:</strong> {platform}</div>
      {f'<div><strong>Passcode:</strong> {passcode}</div>' if passcode else ''}
      {f'<div><strong>Starts:</strong> {start_text} WAT</div>' if start_text else ''}
      {f'<div><strong>Notes:</strong> {notes}</div>' if notes else ''}
    </div>
    <div style="text-align:center;margin-bottom:24px;">
      <a href="{link}" style="display:inline-block;background-color:#6366f1;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:14px 28px;border-radius:10px;">Join Event</a>
    </div>
    <p style="color:#6b7280;font-size:13px;line-height:1.6;">You can also open the link any time from your Digital Pass: <a href="{pass_url}" style="color:#6366f1;">{pass_url}</a>. Please do not share this link publicly.</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:20px 0 0;line-height:1.6;">CirclePass - Your Pass to the Next Experience<br/>
    <a href="https://x.com/thecirclepass" style="color:#5046E5;text-decoration:none;">X</a> ·
    <a href="https://www.instagram.com/thecircle.pass" style="color:#5046E5;text-decoration:none;">Instagram</a> ·
    <a href="https://www.tiktok.com/@thecirclepass" style="color:#5046E5;text-decoration:none;">TikTok</a><br/>
    Questions? Contact <a href="mailto:support@thecirclepass.com" style="color:#6366f1;text-decoration:none;">support@thecirclepass.com</a></p>
  </div>
</div>"""
        try:
            _send_and_log_email(f"Joining link for {event.title}", plain, [email], html_message=html)
            sent += 1
        except Exception:
            pass
    event.meeting_link_sent_at = timezone.now()
    event.save(update_fields=['meeting_link_sent_at'])
    return sent
