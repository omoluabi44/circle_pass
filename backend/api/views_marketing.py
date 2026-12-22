"""Marketing engine for organisers (Part 4 items 46 and 48).

One contact list per organiser that fills itself from buyers, interest-list
sign-ups, followers and manual/CSV imports. Campaigns resolve a saved segment
into live recipients, show clear counts, support test sends and scheduling, and
report recipients, delivered and link visits. Email sends now; WhatsApp and SMS
can be drafted and will send once the provider is connected.
"""
import csv
import io
from datetime import timedelta
from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import is_admin_user
from core.models import (
    AttendeeProfile, Event, EmailOptOut, FollowedOrganizer, MarketingCampaign,
    MarketingContact, MarketingSuppression, MarketingTemplate, Order,
    OrganizerProfile, TicketType,
)
from core.utils.email_prefs import is_email_opted_out, unsubscribe_url


SEGMENT_LABELS = {
    'ALL': 'All contacts',
    'PREVIOUS_ATTENDEES': 'Previous attendees',
    'FOLLOWERS': 'Organiser followers',
    'INTEREST_LIST': 'Interest list',
    'RECENT_90': 'Joined in the last 90 days',
    'EVENT_ATTENDEES': 'Attendees of an event',
    'EVENT_TIER': 'Bought a ticket tier',
    'EVENT_INTEREST': 'Interest list for an event',
}

DEFAULT_TEMPLATES = [
    {
        'name': 'Tickets on sale',
        'subject': 'Tickets are live for {{event}}',
        'body': (
            'Hello {{first_name}},\n\n'
            'Tickets for {{event}} are now on sale. Grab yours before they sell out.\n\n'
            'See you there,\n{{organizer}}'
        ),
    },
    {
        'name': 'Early bird reminder',
        'subject': 'Last chance for early bird tickets',
        'body': (
            'Hello {{first_name}},\n\n'
            'Early bird tickets for {{event}} end soon. Lock in your spot today.\n\n'
            '{{organizer}}'
        ),
    },
    {
        'name': 'Final call',
        'subject': 'Final tickets left for {{event}}',
        'body': (
            'Hello {{first_name}},\n\n'
            'Only a few tickets are left for {{event}}. Get yours now so you do not miss out.\n\n'
            '{{organizer}}'
        ),
    },
]


def _clean_email(value):
    return (value or '').strip().lower()


def organizer_for(user):
    return OrganizerProfile.objects.filter(user=user).first()


def organizer_events(organizer):
    return Event.objects.filter(organizer=organizer).order_by('-start_time', '-id')


def build_contacts(organizer):
    """Merge buyers, interest-list sign-ups, followers and manual contacts.

    Returns ``{email: contact_dict}`` where contact_dict carries name, phone,
    city, sources, event/tier ids, consent flags and created_at.
    """
    contacts = {}

    def ensure(email, **kwargs):
        email = _clean_email(email)
        if not email or '@' not in email:
            return None
        entry = contacts.get(email)
        if entry is None:
            entry = {
                'email': email,
                'name': '',
                'phone': '',
                'city': '',
                'sources': set(),
                'buyer_event_ids': set(),
                'tier_ids': set(),
                'interest_event_ids': set(),
                'email_opt_in': True,
                'whatsapp_opt_in': False,
                'created_at': kwargs.get('created_at') or timezone.now(),
            }
            contacts[email] = entry
        name = (kwargs.get('name') or '').strip()
        if name and not entry['name']:
            entry['name'] = name[:255]
        phone = (kwargs.get('phone') or '').strip()
        if phone and not entry['phone']:
            entry['phone'] = phone[:30]
        city = (kwargs.get('city') or '').strip()
        if city and not entry['city']:
            entry['city'] = city[:120]
        for key in kwargs.get('sources', ()):
            entry['sources'].add(key)
        if kwargs.get('buyer_event_id'):
            entry['buyer_event_ids'].add(kwargs['buyer_event_id'])
        if kwargs.get('interest_event_id'):
            entry['interest_event_ids'].add(kwargs['interest_event_id'])
        for tier_id in kwargs.get('tier_ids', ()) or ():
            if tier_id:
                entry['tier_ids'].add(tier_id)
        if kwargs.get('email_opt_in') is False:
            entry['email_opt_in'] = False
        if kwargs.get('whatsapp_opt_in'):
            entry['whatsapp_opt_in'] = True
        created = kwargs.get('created_at')
        if created and created < entry['created_at']:
            entry['created_at'] = created
        return entry

    events = list(organizer_events(organizer))
    event_ids = [e.id for e in events]

    # 1. Buyers from completed orders (guest and signed-in).
    orders = (
        Order.objects.filter(event__organizer=organizer, status='COMPLETED')
        .select_related('attendee__user', 'attendee__user__attendeeprofile')
        .prefetch_related('items', 'tickets')
        .order_by('created_at')
    )
    for order in orders:
        tier_ids = [item.ticket_type_id for item in order.items.all()]
        base = {
            'buyer_event_id': order.event_id,
            'tier_ids': tier_ids,
            'sources': ('buyer',),
            'created_at': order.created_at,
        }
        buyer_profile = None
        if order.attendee_id and order.attendee and order.attendee.user_id:
            user = order.attendee.user
            buyer_profile = getattr(user, 'attendeeprofile', None)
            ensure(
                user.email,
                name=order.guest_name or user.get_full_name() or getattr(user, 'username', ''),
                phone=order.guest_phone or (buyer_profile.phone_number if buyer_profile else '') or (buyer_profile.whatsapp_number if buyer_profile else ''),
                whatsapp_opt_in=bool(buyer_profile and buyer_profile.whatsapp_opt_in),
                **base,
            )
        if order.guest_email:
            ensure(
                order.guest_email,
                name=order.guest_name,
                phone=order.guest_phone,
                **base,
            )
        for ticket in order.tickets.all():
            if ticket.attendee_email:
                ensure(ticket.attendee_email, name=ticket.attendee_name, **base)

    # 2. Interest-list sign-ups.
    from core.models import EventInterestSignup

    for signup in EventInterestSignup.objects.filter(event__organizer=organizer).order_by('created_at'):
        ensure(
            signup.email,
            name=signup.name,
            phone=signup.phone,
            city=signup.city,
            interest_event_id=signup.event_id,
            sources=('interest',),
            created_at=signup.created_at,
        )

    # 3. Organiser followers.
    for follow in FollowedOrganizer.objects.filter(organizer=organizer).select_related('user').order_by('created_at'):
        profile = getattr(follow.user, 'attendeeprofile', None)
        ensure(
            follow.user.email,
            name=follow.user.get_full_name() or getattr(follow.user, 'username', ''),
            phone=(profile.phone_number if profile else '') or (profile.whatsapp_number if profile else ''),
            whatsapp_opt_in=bool(profile and profile.whatsapp_opt_in),
            sources=('follower',),
            created_at=follow.created_at,
        )

    # 4. Manual additions and imports.
    for contact in MarketingContact.objects.filter(organizer=organizer).order_by('created_at'):
        if not contact.email:
            continue
        ensure(
            contact.email,
            name=contact.name,
            phone=contact.phone,
            city=contact.city,
            sources=('contact',),
            created_at=contact.created_at,
            email_opt_in=contact.email_opt_in and not contact.unsubscribed,
            whatsapp_opt_in=contact.whatsapp_opt_in,
        )

    return contacts


def _suppressed_emails():
    suppressed = set(
        e.lower() for e in EmailOptOut.objects.values_list('email', flat=True)
    )
    suppressed.update(
        e.lower() for e in MarketingSuppression.objects.values_list('email', flat=True)
    )
    return suppressed


def resolve_segment(organizer, segment, segment_event=None, segment_tier=None):
    """Return the list of contact dicts matching a segment, minus suppressed."""
    contacts = build_contacts(organizer)
    cutoff = timezone.now() - timedelta(days=90)
    results = []
    for contact in contacts.values():
        sources = contact['sources']
        if segment == 'ALL':
            matched = True
        elif segment == 'PREVIOUS_ATTENDEES':
            matched = 'buyer' in sources
        elif segment == 'FOLLOWERS':
            matched = 'follower' in sources
        elif segment == 'INTEREST_LIST':
            matched = 'interest' in sources
        elif segment == 'RECENT_90':
            matched = contact['created_at'] and contact['created_at'] >= cutoff
        elif segment == 'EVENT_ATTENDEES':
            matched = bool(segment_event and segment_event.id in contact['buyer_event_ids'])
        elif segment == 'EVENT_TIER':
            matched = bool(segment_tier and segment_tier.id in contact['tier_ids'])
            if matched and segment_event:
                matched = segment_event.id in contact['buyer_event_ids']
        elif segment == 'EVENT_INTEREST':
            matched = bool(segment_event and segment_event.id in contact['interest_event_ids'])
        else:
            matched = False
        if matched:
            results.append(contact)
    return results


def campaign_recipients(campaign):
    candidates = resolve_segment(
        campaign.organizer, campaign.segment, campaign.segment_event, campaign.segment_tier,
    )
    suppressed = _suppressed_emails()
    recipients = []
    for contact in candidates:
        email = contact['email']
        if not email or email in suppressed:
            continue
        if not contact.get('email_opt_in', True):
            continue
        if is_email_opted_out(email):
            continue
        recipients.append(contact)
    return recipients


def _template_replace(text, campaign, contact):
    organizer = campaign.organizer
    event = campaign.event or campaign.segment_event
    first_name = (contact.get('name') or '').strip().split(' ')[0] if contact.get('name') else 'there'
    values = {
        '{{first_name}}': first_name or 'there',
        '{{name}}': contact.get('name') or 'there',
        '{{event}}': event.title if event else 'our next event',
        '{{organizer}}': organizer.company_name or 'The organiser',
    }
    out = text or ''
    for key, value in values.items():
        out = out.replace(key, value)
    return out


def campaign_click_url(campaign):
    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    api_base = getattr(settings, 'BACKEND_URL', frontend).rstrip('/')
    token = signing.dumps({'c': campaign.id}, salt='circlepass.marketing.click')
    return f'{api_base}/api/marketing/click/{quote(token)}/'


def render_campaign_html(campaign, contact):
    from api.views_presale import _send_presale_email  # noqa: F401  (same branding helpers)

    frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    organizer = campaign.organizer
    event = campaign.event or campaign.segment_event
    subject = _template_replace(campaign.subject or campaign.name, campaign, contact) or campaign.name
    body = _template_replace(campaign.body, campaign, contact)
    first_name = (contact.get('name') or '').strip().split(' ')[0] if contact.get('name') else ''
    greeting = f'Hello {first_name},' if first_name and first_name.lower() != 'there' else 'Hello there,'

    paragraphs = ''.join(
        f'<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#374151;">{line}</p>'
        for line in body.split('\n') if line.strip()
    )
    banner = ''
    if event and getattr(event, 'cover_image', ''):
        banner = (
            f'<img src="{event.cover_image}" alt="" width="600" '
            'style="display:block;width:100%;max-width:600px;height:auto;border:0;" />'
        )
    button = ''
    if event:
        event_url = f'{frontend}/e/{event.slug}'
        button = (
            '<div style="text-align:center;margin:28px 0;">'
            f'<a href="{campaign_click_url(campaign)}" style="display:inline-block;background:#5046E5;color:#ffffff;'
            'font-weight:700;text-decoration:none;padding:14px 28px;border-radius:12px;font-size:15px;">'
            'Get my ticket</a></div>'
        )
    else:
        event_url = frontend
    unsub = unsubscribe_url(contact['email'])
    logo = f'{frontend}/logo.png'
    return subject, f"""<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f3f4f6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="padding:22px 28px;border-bottom:1px solid #eef0f4;font-family:Arial,sans-serif;">
<img src="{logo}" alt="CirclePass" height="36" style="height:36px;width:auto;display:block;" />
</td></tr>
{('<tr><td style="padding:0;line-height:0;font-size:0;">' + banner + '</td></tr>') if banner else ''}
<tr><td style="padding:28px;font-family:Arial,sans-serif;">
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;color:#111827;">{subject}</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:#374151;">{greeting}</p>
{paragraphs}
{button}
</td></tr>
<tr><td style="padding:18px 28px;background:#f9fafb;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;line-height:1.8;text-align:center;">
Sent by {organizer.company_name or 'your organiser'} on CirclePass.<br/>
<a href="{unsub}" style="color:#5046E5;">Stop promotions</a> &middot;
<a href="{event_url}" style="color:#5046E5;">thecirclepass.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body></html>"""


def _seed_templates(organizer):
    if MarketingTemplate.objects.filter(organizer=organizer).exists():
        return
    for item in DEFAULT_TEMPLATES:
        MarketingTemplate.objects.create(
            organizer=organizer,
            name=item['name'],
            channel='EMAIL',
            subject=item['subject'],
            body=item['body'],
        )


def _serialize_campaign(campaign):
    return {
        'id': campaign.id,
        'name': campaign.name,
        'channel': campaign.channel,
        'segment': campaign.segment,
        'segment_label': SEGMENT_LABELS.get(campaign.segment, campaign.segment),
        'segment_event': campaign.segment_event_id,
        'segment_tier': campaign.segment_tier_id,
        'event': campaign.event_id,
        'subject': campaign.subject,
        'body': campaign.body,
        'status': campaign.status,
        'recipients_count': campaign.recipients_count,
        'delivered_count': campaign.delivered_count,
        'failed_count': campaign.failed_count,
        'visits_count': campaign.visits_count,
        'scheduled_for': campaign.scheduled_for,
        'sent_at': campaign.sent_at,
        'error_message': campaign.error_message,
        'created_at': campaign.created_at,
    }


def _serialize_template(template):
    return {
        'id': template.id,
        'name': template.name,
        'channel': template.channel,
        'subject': template.subject,
        'body': template.body,
        'updated_at': template.updated_at,
    }


def _serialize_contact(contact):
    sources = sorted(contact['sources'])
    return {
        'email': contact['email'],
        'name': contact['name'],
        'phone': contact['phone'],
        'city': contact['city'],
        'sources': sources,
        'email_opt_in': contact.get('email_opt_in', True),
        'whatsapp_opt_in': contact.get('whatsapp_opt_in', False),
        'created_at': contact['created_at'],
    }


class OrganizerMarketingContactsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        contacts = build_contacts(organizer)
        search = (request.query_params.get('search') or '').strip().lower()
        source = (request.query_params.get('source') or '').strip().lower()
        email_filter = (request.query_params.get('email') or '').strip().lower()
        rows = []
        for contact in contacts.values():
            if search and not any(
                search in (contact.get(k) or '').lower()
                for k in ('name', 'email', 'phone', 'city')
            ):
                continue
            if source and source != 'all' and source not in contact['sources']:
                continue
            if email_filter and contact['email'] != email_filter:
                continue
            rows.append(contact)
        rows.sort(key=lambda c: c['created_at'], reverse=True)

        if (request.query_params.get('format') or '').lower() == 'csv':
            response = HttpResponse(content_type='text/csv; charset=utf-8')
            response['Content-Disposition'] = 'attachment; filename="circlepass-contacts.csv"'
            writer = csv.writer(response)
            writer.writerow(['name', 'email', 'phone', 'city', 'sources', 'email_opt_in', 'whatsapp_opt_in', 'joined_at'])
            for c in rows:
                writer.writerow([
                    c['name'], c['email'], c['phone'], c['city'],
                    ','.join(sorted(c['sources'])),
                    'yes' if c.get('email_opt_in', True) else 'no',
                    'yes' if c.get('whatsapp_opt_in') else 'no',
                    c['created_at'].isoformat() if c['created_at'] else '',
                ])
            return response

        counts = {'all': len(contacts)}
        for key in ('buyer', 'interest', 'follower', 'contact'):
            counts[key] = sum(1 for c in contacts.values() if key in c['sources'])
        return Response({
            'contacts': [_serialize_contact(c) for c in rows[:2000]],
            'total': len(rows),
            'counts': counts,
        })

    def post(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        email = _clean_email(request.data.get('email'))
        if not email or '@' not in email:
            return Response({'error': 'Please enter a valid email address.'}, status=400)
        contact = MarketingContact.objects.filter(
            organizer=organizer, email__iexact=email,
        ).first()
        if contact:
            contact.name = str(request.data.get('name') or contact.name).strip()[:255]
            contact.phone = str(request.data.get('phone') or contact.phone).strip()[:30]
            contact.city = str(request.data.get('city') or contact.city).strip()[:120]
            contact.email_opt_in = bool(request.data.get('email_opt_in', contact.email_opt_in))
            contact.whatsapp_opt_in = bool(request.data.get('whatsapp_opt_in', contact.whatsapp_opt_in))
            contact.save()
        else:
            contact = MarketingContact.objects.create(
                organizer=organizer,
                name=str(request.data.get('name') or '').strip()[:255],
                email=email,
                phone=str(request.data.get('phone') or '').strip()[:30],
                city=str(request.data.get('city') or '').strip()[:120],
                email_opt_in=bool(request.data.get('email_opt_in', True)),
                whatsapp_opt_in=bool(request.data.get('whatsapp_opt_in', False)),
                source='MANUAL',
            )
        return Response({
            'id': contact.id,
            'email': contact.email,
            'name': contact.name,
            'phone': contact.phone,
            'city': contact.city,
        }, status=201)


class OrganizerMarketingContactDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, contact_id):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        try:
            contact = MarketingContact.objects.get(pk=contact_id, organizer=organizer)
        except MarketingContact.DoesNotExist:
            return Response({'error': 'Contact not found.'}, status=404)
        if 'name' in request.data:
            contact.name = str(request.data.get('name') or '').strip()[:255]
        if 'phone' in request.data:
            contact.phone = str(request.data.get('phone') or '').strip()[:30]
        if 'city' in request.data:
            contact.city = str(request.data.get('city') or '').strip()[:120]
        if 'email_opt_in' in request.data:
            contact.email_opt_in = bool(request.data.get('email_opt_in'))
        if 'whatsapp_opt_in' in request.data:
            contact.whatsapp_opt_in = bool(request.data.get('whatsapp_opt_in'))
        contact.save()
        return Response({'success': True})

    def delete(self, request, contact_id):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        deleted, _ = MarketingContact.objects.filter(pk=contact_id, organizer=organizer).delete()
        if not deleted:
            return Response({'error': 'Contact not found.'}, status=404)
        return Response({'success': True})


class OrganizerMarketingContactImportView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        rows = []
        if isinstance(request.data.get('rows'), list):
            rows = [r for r in request.data['rows'] if isinstance(r, dict)]
        else:
            text = request.data.get('csv') or ''
            if not isinstance(text, str) or not text.strip():
                return Response({'error': 'Provide a CSV file or rows to import.'}, status=400)
            reader = csv.DictReader(io.StringIO(text.strip()))
            for row in reader:
                rows.append({(k or '').strip().lower(): (v or '').strip() for k, v in row.items() if k})
        added = 0
        updated = 0
        skipped = 0
        for row in rows:
            email = _clean_email(row.get('email'))
            if not email or '@' not in email:
                skipped += 1
                continue
            _obj, created = MarketingContact.objects.update_or_create(
                organizer=organizer,
                email__iexact=email,
                defaults={
                    'email': email,
                    'name': str(row.get('name') or row.get('full name') or '').strip()[:255],
                    'phone': str(row.get('phone') or row.get('phone number') or '').strip()[:30],
                    'city': str(row.get('city') or '').strip()[:120],
                    'source': 'IMPORT',
                },
            )
            if created:
                added += 1
            else:
                updated += 1
        return Response({'added': added, 'updated': updated, 'skipped': skipped})


class OrganizerMarketingSegmentsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        event_id = request.query_params.get('event_id')
        segment_event = None
        if event_id:
            segment_event = Event.objects.filter(pk=event_id, organizer=organizer).first()
        tier_id = request.query_params.get('tier_id')
        segment_tier = None
        if tier_id:
            segment_tier = TicketType.objects.filter(pk=tier_id, event__organizer=organizer).first()
        segments = []
        for key, label in SEGMENT_LABELS.items():
            if key in ('EVENT_ATTENDEES', 'EVENT_TIER', 'EVENT_INTEREST') and not segment_event:
                continue
            if key == 'EVENT_TIER' and not segment_tier:
                continue
            matched = resolve_segment(organizer, key, segment_event, segment_tier)
            suppressed = _suppressed_emails()
            reachable = sum(
                1 for c in matched
                if c['email'] not in suppressed and c.get('email_opt_in', True)
            )
            segments.append({'key': key, 'label': label, 'count': reachable})
        events = [
            {'id': e.id, 'title': e.title, 'tiers': list(e.ticket_types.values('id', 'name'))}
            for e in organizer_events(organizer)
        ]
        return Response({'segments': segments, 'events': events})


class OrganizerMarketingCampaignsView(APIView):
    permission_classes = [IsAuthenticated]

    def _campaign_payload(self, request, organizer):
        data = request.data
        name = str(data.get('name') or '').strip()
        body = str(data.get('body') or '').strip()
        channel = str(data.get('channel') or 'EMAIL').upper()
        segment = str(data.get('segment') or 'ALL').upper()
        subject = str(data.get('subject') or '').strip()
        if not name:
            return None, Response({'error': 'Campaign name is required.'}, status=400)
        if not body:
            return None, Response({'error': 'Message is required.'}, status=400)
        if channel not in ('EMAIL', 'WHATSAPP', 'SMS'):
            return None, Response({'error': 'Choose Email, WhatsApp or SMS.'}, status=400)
        if channel == 'EMAIL' and not subject:
            return None, Response({'error': 'Subject is required for email campaigns.'}, status=400)
        if segment not in SEGMENT_LABELS:
            return None, Response({'error': 'Choose a valid audience segment.'}, status=400)

        event = None
        event_id = data.get('event')
        if event_id:
            event = Event.objects.filter(pk=event_id, organizer=organizer).first()
            if not event:
                return None, Response({'error': 'Event not found.'}, status=404)

        segment_event = None
        if data.get('segment_event'):
            segment_event = Event.objects.filter(pk=data.get('segment_event'), organizer=organizer).first()
        elif event:
            segment_event = event

        segment_tier = None
        if data.get('segment_tier'):
            segment_tier = TicketType.objects.filter(
                pk=data.get('segment_tier'), event__organizer=organizer,
            ).first()

        if segment in ('EVENT_ATTENDEES', 'EVENT_TIER', 'EVENT_INTEREST') and not segment_event:
            return None, Response({'error': 'Choose the event for this audience.'}, status=400)
        if segment == 'EVENT_TIER' and not segment_tier:
            return None, Response({'error': 'Choose the ticket tier for this audience.'}, status=400)

        scheduled_for = None
        raw_schedule = data.get('scheduled_for')
        if raw_schedule:
            from django.utils.dateparse import parse_datetime
            scheduled_for = parse_datetime(str(raw_schedule))
            if scheduled_for is None:
                return None, Response({'error': 'Enter a valid schedule date and time.'}, status=400)
            if timezone.is_naive(scheduled_for):
                scheduled_for = timezone.make_aware(scheduled_for, timezone.get_current_timezone())

        return {
            'name': name[:255],
            'channel': channel,
            'segment': segment,
            'event': event,
            'segment_event': segment_event,
            'segment_tier': segment_tier,
            'subject': subject[:255],
            'body': body,
            'scheduled_for': scheduled_for,
        }, None

    def get(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        campaigns = MarketingCampaign.objects.filter(organizer=organizer).select_related('event')
        return Response([_serialize_campaign(c) for c in campaigns[:200]])

    def post(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        payload, error = self._campaign_payload(request, organizer)
        if error:
            return error
        status_value = 'DRAFT'
        if payload.get('scheduled_for'):
            status_value = 'SCHEDULED'
        if request.data.get('send_now'):
            status_value = 'DRAFT'  # sending happens right after create below
        campaign = MarketingCampaign.objects.create(
            organizer=organizer,
            created_by=request.user if request.user.is_authenticated else None,
            status=status_value,
            **payload,
        )
        if request.data.get('send_now'):
            from api.tasks import send_marketing_campaign
            dispatch_result = send_marketing_campaign(campaign.id, raise_errors=True)
            campaign.refresh_from_db()
            if dispatch_result and dispatch_result.get('error'):
                return Response({'campaign': _serialize_campaign(campaign), 'error': dispatch_result['error']}, status=201)
        return Response(_serialize_campaign(campaign), status=201)


class OrganizerMarketingCampaignDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get(self, request, campaign_id):
        organizer = organizer_for(request.user)
        if not organizer:
            return None
        return MarketingCampaign.objects.filter(pk=campaign_id, organizer=organizer).first()

    def get(self, request, campaign_id):
        campaign = self._get(request, campaign_id)
        if not campaign:
            return Response({'error': 'Campaign not found.'}, status=404)
        return Response(_serialize_campaign(campaign))

    def patch(self, request, campaign_id):
        campaign = self._get(request, campaign_id)
        if not campaign:
            return Response({'error': 'Campaign not found.'}, status=404)
        if campaign.status in ('SENDING', 'SENT'):
            return Response({'error': 'A sent campaign cannot be edited.'}, status=400)
        organizer = campaign.organizer
        payload, error = OrganizerMarketingCampaignsView()._campaign_payload(request, organizer)
        if error:
            return error
        for key, value in payload.items():
            setattr(campaign, key, value)
        if request.data.get('scheduled_for'):
            campaign.status = 'SCHEDULED'
        campaign.save()
        return Response(_serialize_campaign(campaign))

    def delete(self, request, campaign_id):
        campaign = self._get(request, campaign_id)
        if not campaign:
            return Response({'error': 'Campaign not found.'}, status=404)
        if campaign.status == 'SENDING':
            return Response({'error': 'This campaign is sending right now.'}, status=400)
        campaign.delete()
        return Response({'success': True})

    def post(self, request, campaign_id):
        campaign = self._get(request, campaign_id)
        if not campaign:
            return Response({'error': 'Campaign not found.'}, status=404)
        action = str(request.data.get('action') or '').lower()
        if action == 'send':
            if campaign.status in ('SENDING', 'SENT'):
                return Response({'error': 'This campaign has already been sent.'}, status=400)
            from api.tasks import send_marketing_campaign
            result = send_marketing_campaign(campaign.id, raise_errors=True)
            campaign.refresh_from_db()
            if result and result.get('error'):
                return Response({'error': result['error'], 'campaign': _serialize_campaign(campaign)}, status=400)
            return Response(_serialize_campaign(campaign))
        if action == 'test':
            email = _clean_email(request.data.get('email') or getattr(request.user, 'email', ''))
            if not email or '@' not in email:
                return Response({'error': 'Enter a test email address.'}, status=400)
            from api.tasks import send_marketing_test_email
            try:
                send_marketing_test_email(campaign.id, email)
            except Exception as exc:
                return Response({'error': f'Could not send the test email: {exc}'}, status=400)
            return Response({'success': True})
        if action == 'cancel':
            if campaign.status in ('SENT', 'SENDING'):
                return Response({'error': 'A sent campaign cannot be cancelled.'}, status=400)
            campaign.status = 'CANCELLED'
            campaign.save(update_fields=['status'])
            return Response(_serialize_campaign(campaign))
        if action == 'pause':
            if campaign.status == 'SCHEDULED':
                campaign.status = 'PAUSED'
                campaign.save(update_fields=['status'])
                return Response(_serialize_campaign(campaign))
            return Response({'error': 'Only scheduled campaigns can be paused.'}, status=400)
        if action == 'resume':
            if campaign.status == 'PAUSED':
                campaign.status = 'SCHEDULED'
                campaign.save(update_fields=['status'])
                return Response(_serialize_campaign(campaign))
            return Response({'error': 'Only paused campaigns can be resumed.'}, status=400)
        return Response({'error': 'Unknown action.'}, status=400)


class OrganizerMarketingTemplatesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        _seed_templates(organizer)
        templates = MarketingTemplate.objects.filter(organizer=organizer)
        return Response([_serialize_template(t) for t in templates])

    def post(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        name = str(request.data.get('name') or '').strip()
        body = str(request.data.get('body') or '').strip()
        channel = str(request.data.get('channel') or 'EMAIL').upper()
        subject = str(request.data.get('subject') or '').strip()
        if not name or not body:
            return Response({'error': 'Template name and message are required.'}, status=400)
        if channel not in ('EMAIL', 'WHATSAPP', 'SMS'):
            channel = 'EMAIL'
        template = MarketingTemplate.objects.create(
            organizer=organizer,
            name=name[:150],
            channel=channel,
            subject=subject[:255],
            body=body,
        )
        return Response(_serialize_template(template), status=201)


class OrganizerMarketingTemplateDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, template_id):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        template = MarketingTemplate.objects.filter(pk=template_id, organizer=organizer).first()
        if not template:
            return Response({'error': 'Template not found.'}, status=404)
        if 'name' in request.data:
            template.name = str(request.data.get('name') or template.name).strip()[:150]
        if 'subject' in request.data:
            template.subject = str(request.data.get('subject') or '').strip()[:255]
        if 'body' in request.data:
            template.body = str(request.data.get('body') or template.body).strip()
        if 'channel' in request.data and str(request.data.get('channel')).upper() in ('EMAIL', 'WHATSAPP', 'SMS'):
            template.channel = str(request.data.get('channel')).upper()
        template.save()
        return Response(_serialize_template(template))

    def delete(self, request, template_id):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        deleted, _ = MarketingTemplate.objects.filter(pk=template_id, organizer=organizer).delete()
        if not deleted:
            return Response({'error': 'Template not found.'}, status=404)
        return Response({'success': True})


class OrganizerMarketingReportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organizer = organizer_for(request.user)
        if not organizer:
            return Response({'error': 'Organiser profile not found.'}, status=404)
        campaigns = list(MarketingCampaign.objects.filter(organizer=organizer).select_related('event')[:200])
        sent = [c for c in campaigns if c.status == 'SENT']
        contacts = build_contacts(organizer)
        source_counts = {'buyer': 0, 'interest': 0, 'follower': 0, 'contact': 0}
        for contact in contacts.values():
            for key in source_counts:
                if key in contact['sources']:
                    source_counts[key] += 1
        return Response({
            'totals': {
                'campaigns': len(campaigns),
                'sent_campaigns': len(sent),
                'recipients': sum(c.recipients_count for c in sent),
                'delivered': sum(c.delivered_count for c in sent),
                'visits': sum(c.visits_count for c in sent),
                'contacts': len(contacts),
            },
            'source_counts': source_counts,
            'campaigns': [_serialize_campaign(c) for c in campaigns],
        })


class MarketingClickView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        from django.http import HttpResponseRedirect
        try:
            payload = signing.loads(token, salt='circlepass.marketing.click', max_age=60 * 60 * 24 * 90)
            campaign = MarketingCampaign.objects.select_related('event', 'segment_event').get(pk=payload.get('c'))
        except Exception:
            return Response({'error': 'Invalid link.'}, status=404)
        MarketingCampaign.objects.filter(pk=campaign.pk).update(visits_count=campaign.visits_count + 1)
        frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
        event = campaign.event or campaign.segment_event
        target = f'{frontend}/e/{event.slug}' if event else frontend
        return HttpResponseRedirect(target)
