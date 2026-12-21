import csv
import io as _io
from urllib.parse import quote

from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import NewsletterCampaign, NewsletterSubscriber
from core.utils.email_prefs import mask_email, unsubscribe_url
from core.utils.notifications import _send_and_log_email
from .permissions import IsAdmin


def _from_email():
    return getattr(settings, 'NEWSLETTER_FROM_EMAIL', 'info@thecirclepass.com')


def build_newsletter_html(subject, body_text, banner_url='', button_text='', button_url='', recipient_email=''):
    """Branded newsletter HTML with a one-click unsubscribe link."""
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    unsub = unsubscribe_url(recipient_email) if recipient_email else f'{frontend}/unsubscribe'
    paragraphs = ''.join(
        f'<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#374151;">{line}</p>'
        for line in (body_text or '').split('\n') if line.strip()
    )
    banner = (
        f'<img src="{banner_url}" alt="" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;margin:0;" />'
        if banner_url else ''
    )
    button = ''
    if button_text and button_url:
        button = (
            f'<div style="text-align:center;margin:28px 0;">'
            f'<a href="{button_url}" style="display:inline-block;background:#5046E5;color:#ffffff;'
            f'font-weight:700;text-decoration:none;padding:14px 28px;border-radius:12px;font-size:15px;">'
            f'{button_text}</a></div>'
        )
    logo = f'{frontend}/logo.png'
    socials = (
        f'<a href="https://x.com/thecirclepass" style="color:#5046E5;text-decoration:none;margin:0 6px;">X</a>'
        f'<a href="https://instagram.com/thecirclepass" style="color:#5046E5;text-decoration:none;margin:0 6px;">Instagram</a>'
        f'<a href="https://tiktok.com/@thecirclepass" style="color:#5046E5;text-decoration:none;margin:0 6px;">TikTok</a>'
    )
    return f"""<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f3f4f6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="padding:22px 28px;background:#ffffff;border-bottom:1px solid #eef0f4;font-family:Arial,sans-serif;">
<img src="{logo}" alt="CirclePass" height="36" style="height:36px;width:auto;display:block;" />
</td></tr>
{('<tr><td style="padding:0;line-height:0;font-size:0;">' + banner + '</td></tr>') if banner else ''}
<tr><td style="padding:28px;font-family:Arial,sans-serif;">
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;color:#111827;">{subject}</h1>
{paragraphs}
{button}
</td></tr>
<tr><td style="padding:18px 28px;background:#f9fafb;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;line-height:1.8;text-align:center;">
<div style="margin-bottom:8px;">{socials}</div>
You are receiving this because you subscribed to CirclePass updates.<br/>
<a href="{unsub}" style="color:#5046E5;">Unsubscribe</a> &middot; <a href="{frontend}" style="color:#5046E5;">thecirclepass.com</a>
</td></tr>
</table>
</td></tr></table>
</body></html>"""


def build_newsletter_text(subject, body_text, button_text='', button_url='', recipient_email=''):
    lines = [subject, '', body_text or '']
    if button_text and button_url:
        lines += ['', f'{button_text}: {button_url}']
    if recipient_email:
        lines += ['', 'Unsubscribe:', unsubscribe_url(recipient_email)]
    return '\n'.join(lines)


class NewsletterSubscribeView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        from core.utils.email_validation import normalise_email
        email = normalise_email(request.data.get('email', '')).strip().lower()
        source_page = str(request.data.get('source_page') or '').strip()[:255]
        if not email or '@' not in email:
            return Response({'error': 'Valid email is required'}, status=400)
        subscriber, created = NewsletterSubscriber.objects.get_or_create(email=email)
        changed = False
        if created:
            subscriber.source_page = source_page
            subscriber.is_active = True
            changed = True
        elif not subscriber.is_active:
            # Someone who unsubscribed can subscribe again explicitly.
            subscriber.is_active = True
            subscriber.unsubscribed_at = None
            subscriber.source_page = source_page or subscriber.source_page
            changed = True
        elif source_page and not subscriber.source_page:
            subscriber.source_page = source_page
            changed = True
        if changed:
            subscriber.save()

        if not created:
            return Response({'message': 'You are already subscribed.'}, status=200)

        # Send the short "You're subscribed" email.
        try:
            frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
            html = f"""<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:#5046E5;padding:22px 28px;color:#ffffff;font-size:20px;font-weight:800;">CirclePass</td></tr>
<tr><td style="padding:28px;">
<h1 style="margin:0 0 14px;font-size:24px;color:#111827;">You're subscribed</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#374151;">Thanks for subscribing to CirclePass updates. You'll hear from us about new events, features and experiences.</p>
<p style="margin:0;font-size:16px;line-height:1.6;color:#374151;">See you at the next experience.</p>
</td></tr>
<tr><td style="padding:18px 28px;background:#f9fafb;font-size:12px;color:#6b7280;line-height:1.6;">
<a href="{unsubscribe_url(email)}" style="color:#5046E5;">Unsubscribe</a> · <a href="{frontend}" style="color:#5046E5;">thecirclepass.com</a>
</td></tr>
</table>
</td></tr></table>
</body></html>"""
            text = f"You're subscribed\n\nThanks for subscribing to CirclePass updates.\n\nUnsubscribe: {unsubscribe_url(email)}"
            _send_and_log_email(
                "You're subscribed to CirclePass",
                text,
                [email],
                from_email=_from_email(),
                html_message=html,
            )
        except Exception:
            pass

        return Response({'message': "You're subscribed! Check your inbox."}, status=201)


class AdminNewsletterSubscribersView(APIView):
    """GET /api/admin/newsletter/subscribers/ - list/count/export subscribers."""

    permission_classes = [IsAdmin]

    def get(self, request):
        qs = NewsletterSubscriber.objects.all().order_by('-subscribed_at')
        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(email__icontains=search)
        active = request.query_params.get('status')
        if active == 'active':
            qs = qs.filter(is_active=True)
        elif active == 'inactive':
            qs = qs.filter(is_active=False)

        if request.query_params.get('export') == 'csv':
            from django.http import HttpResponse
            buf = _io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(['Email', 'Subscribed At', 'Source Page', 'Status'])
            for sub in qs.iterator():
                writer.writerow([
                    sub.email,
                    timezone.localtime(sub.subscribed_at).strftime('%d %b %Y, %I:%M %p') if sub.subscribed_at else '',
                    sub.source_page or '',
                    'Active' if sub.is_active else 'Unsubscribed',
                ])
            response = HttpResponse(buf.getvalue().encode('utf-8-sig'), content_type='text/csv; charset=utf-8')
            response['Content-Disposition'] = 'attachment; filename="circlepass-newsletter-subscribers.csv"'
            return response

        total_count = NewsletterSubscriber.objects.count()
        active_count = NewsletterSubscriber.objects.filter(is_active=True).count()
        return Response({
            'count': total_count,
            'active_count': active_count,
            'unsubscribed_count': total_count - active_count,
            'results': [
                {
                    'id': sub.id,
                    'email': sub.email,
                    'subscribed_at': sub.subscribed_at,
                    'source_page': sub.source_page or '',
                    'is_active': sub.is_active,
                    'unsubscribed_at': sub.unsubscribed_at,
                }
                for sub in qs[:500]
            ],
        })


class AdminNewsletterCampaignsView(APIView):
    """GET list campaigns; POST preview/test/send a newsletter."""

    permission_classes = [IsAdmin]

    def get(self, request):
        return Response([
            {
                'id': c.id,
                'subject': c.subject,
                'status': c.status,
                'recipients_count': c.recipients_count,
                'sent_count': c.sent_count,
                'failed_count': c.failed_count,
                'sent_at': c.sent_at,
                'created_at': c.created_at,
            }
            for c in NewsletterCampaign.objects.all()[:50]
        ])

    def post(self, request):
        subject = str(request.data.get('subject') or '').strip()[:255]
        body_text = str(request.data.get('body_text') or '').strip()
        banner_url = str(request.data.get('banner_url') or '').strip()
        button_text = str(request.data.get('button_text') or '').strip()[:100]
        button_url = str(request.data.get('button_url') or '').strip()
        mode = str(request.data.get('mode') or 'send').strip().lower()
        test_email = str(request.data.get('test_email') or '').strip().lower()

        if not subject or not body_text:
            return Response({'detail': 'Subject and message text are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if mode == 'preview':
            html = build_newsletter_html(subject, body_text, banner_url, button_text, button_url, request.user.email or '')
            return Response({'html': html})

        if mode == 'test':
            recipient = test_email or (request.user.email or '').strip().lower()
            if not recipient:
                return Response({'detail': 'No test email address is available.'}, status=400)
            html = build_newsletter_html(subject, body_text, banner_url, button_text, button_url, recipient)
            text = build_newsletter_text(subject, body_text, button_text, button_url, recipient)
            try:
                from core.models import EmailLog
                _send_and_log_email(subject, text, [recipient], from_email=_from_email(), html_message=html)
                logged = EmailLog.objects.filter(recipient__iexact=recipient, subject=subject).order_by('-created_at').first()
                if logged and logged.status != 'Sent':
                    return Response({'detail': 'The email provider rejected the test message.'}, status=502)
            except Exception as exc:
                return Response({'detail': f'Test send failed: {exc}'}, status=502)
            return Response({'detail': f'Test email sent to {mask_email(recipient)}.', 'sent': 1})

        if mode == 'send':
            subscribers = list(NewsletterSubscriber.objects.filter(is_active=True).order_by('id'))
            if not subscribers:
                return Response({'detail': 'There are no active subscribers yet.'}, status=400)
            campaign = NewsletterCampaign.objects.create(
                subject=subject,
                banner_url=banner_url,
                body_text=body_text,
                button_text=button_text,
                button_url=button_url,
                status='SENDING',
                recipients_count=len(subscribers),
                created_by=request.user if request.user.is_authenticated else None,
            )
            sent = 0
            failed = 0
            for sub in subscribers:
                html = build_newsletter_html(subject, body_text, banner_url, button_text, button_url, sub.email)
                text = build_newsletter_text(subject, body_text, button_text, button_url, sub.email)
                try:
                    from core.models import EmailLog
                    _send_and_log_email(subject, text, [sub.email], from_email=_from_email(), html_message=html)
                    logged = EmailLog.objects.filter(recipient__iexact=sub.email, subject=subject).order_by('-created_at').first()
                    if logged and logged.status == 'Sent':
                        sent += 1
                    else:
                        failed += 1
                except Exception:
                    failed += 1
            campaign.sent_count = sent
            campaign.failed_count = failed
            campaign.sent_at = timezone.now()
            campaign.status = 'SENT' if sent > 0 else 'FAILED'
            if sent == 0:
                campaign.error_message = 'The email provider rejected every message.'
            campaign.save()
            return Response({
                'detail': f'Newsletter sent to {sent} subscriber{"s" if sent != 1 else ""}.',
                'sent': sent,
                'failed': failed,
                'campaign_id': campaign.id,
            })

        return Response({'detail': 'Unknown mode.'}, status=400)
