"""Pre-sale / interest list (Part 4 item 47).

Public sign-up on the event page while tickets have not opened yet, plus the
organiser's list tools: search, add, CSV import/export, email all, email all
except buyers, open sales (automatic or manual) and a small conversion report.
"""
import csv
import io
from collections import Counter

from django.conf import settings
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import is_admin_user, user_can_manage_event
from core.models import Discount, Event, EventInterestSignup, Order


ALLOWED_FIELDS = ('name', 'phone', 'city')


def _clean_email(value):
    return (value or '').strip().lower()


def _normalise_event_fields(raw_fields):
    if not isinstance(raw_fields, list):
        return []
    cleaned = []
    for item in raw_fields:
        key = str(item or '').strip().lower()
        if key in ALLOWED_FIELDS and key not in cleaned:
            cleaned.append(key)
    return cleaned


def _normalise_questions(raw_questions):
    if not isinstance(raw_questions, list):
        return []
    cleaned = []
    for item in raw_questions:
        if isinstance(item, dict):
            q = str(item.get('question') or item.get('label') or '').strip()
        else:
            q = str(item or '').strip()
        if q and q not in cleaned:
            cleaned.append(q[:300])
    return cleaned[:3]


def _signup_payload(signup):
    return {
        'id': signup.id,
        'name': signup.name,
        'email': signup.email,
        'phone': signup.phone,
        'city': signup.city,
        'answers': signup.answers or [],
        'source': signup.source,
        'created_at': signup.created_at,
    }


def _buyer_emails(event):
    """Lower-case emails of everyone who has a completed order for this event."""
    emails = set()
    orders = Order.objects.filter(event=event, status='COMPLETED').select_related(
        'attendee__user'
    ).prefetch_related('tickets')
    for order in orders:
        candidates = [
            order.guest_email,
            getattr(order.attendee, 'user', None).email if order.attendee and order.attendee.user else '',
        ]
        for ticket in order.tickets.all():
            candidates.append(ticket.attendee_email)
        for value in candidates:
            addr = _clean_email(value)
            if addr:
                emails.add(addr)
    return emails


def _send_presale_email(event, to_email, name, subject, message, cta_url, discount_code=''):
    from api.tasks import send_html_email

    first_name = (name or '').strip().split(' ')[0] if name else 'there'
    greeting = f'Hello {first_name},'
    safe_message = (message or '').replace('\n', '<br/>')
    discount_line = ''
    if discount_code:
        discount_line = (
            f'<p style="margin:16px 0;padding:12px 16px;background:#eef2ff;'
            f'border-radius:10px;font-size:16px;"><strong>Your code:</strong> '
            f'<span style="font-family:monospace;font-size:18px;">{discount_code}</span></p>'
        )
    body = (
        f'<p>{greeting}</p>'
        f'<p>{safe_message}</p>'
        f'{discount_line}'
        f'<p style="margin:24px 0;"><a href="{cta_url}" '
        f'style="background:#6366f1;color:#ffffff;padding:12px 24px;border-radius:8px;'
        f'text-decoration:none;font-weight:bold;">Get your tickets</a></p>'
        f'<p style="font-size:13px;color:#6b7280;">You joined the interest list for '
        f'{event.title}. CirclePass never shares your email.</p>'
    )
    send_html_email(subject or f"Tickets are open for {event.title}", body, [to_email], title_for_html=event.title)


def _ensure_presale_discount(event):
    """Create (or refresh) the shared pre-sale discount code for the event."""
    if not event.pre_sale_discount_percent:
        return None
    percent = max(1, min(100, int(event.pre_sale_discount_percent)))
    hours = max(1, int(event.pre_sale_discount_hours or 48))
    code = f'PRESALE{event.id}'
    now = timezone.now()
    discount, _created = Discount.objects.update_or_create(
        event=event,
        code=code,
        defaults={
            'type': 'PERCENTAGE',
            'value': percent,
            'usage_limit': 0,
            'valid_from': now,
            'valid_until': now + timezone.timedelta(hours=hours),
            'is_active': True,
        },
    )
    event.pre_sale_discount = discount
    return discount


class EventInterestPublicView(APIView):
    """GET/POST /api/events/<slug>/interest/"""

    permission_classes = [permissions.AllowAny]

    def get(self, request, slug):
        try:
            event = Event.objects.get(slug=slug)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        if event.is_hidden:
            return Response({'error': 'Event not found'}, status=404)
        return Response({
            'enabled': bool(event.interest_list_enabled),
            'fields': _normalise_event_fields(event.interest_list_fields),
            'custom_questions': _normalise_questions(event.interest_custom_questions),
            'discount_percent': int(event.pre_sale_discount_percent or 0),
            'signups_count': EventInterestSignup.objects.filter(event=event).count(),
        })

    def post(self, request, slug):
        try:
            event = Event.objects.get(slug=slug)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        if event.is_hidden:
            return Response({'error': 'Event not found'}, status=404)
        if not event.interest_list_enabled:
            return Response({'error': 'The interest list is closed for this event.'}, status=400)

        email = _clean_email(request.data.get('email'))
        if not email or '@' not in email or '.' not in email.split('@')[-1]:
            return Response({'error': 'Please enter a valid email address.'}, status=400)

        fields = _normalise_event_fields(event.interest_list_fields)
        name = str(request.data.get('name') or '').strip()[:255]
        phone = str(request.data.get('phone') or '').strip()[:30]
        city = str(request.data.get('city') or '').strip()[:120]
        if 'name' in fields and not name:
            return Response({'error': 'Please enter your name.'}, status=400)
        if 'phone' in fields and not phone:
            return Response({'error': 'Please enter your phone number.'}, status=400)
        if 'city' in fields and not city:
            return Response({'error': 'Please enter your city.'}, status=400)
        # Always keep whatever optional details were supplied.
        questions = _normalise_questions(event.interest_custom_questions)
        raw_answers = request.data.get('answers') or {}
        answers = []
        for q in questions:
            if isinstance(raw_answers, dict):
                value = raw_answers.get(q, '')
            elif isinstance(raw_answers, list):
                match = next((a for a in raw_answers if isinstance(a, dict) and a.get('question') == q), None)
                value = match.get('answer', '') if match else ''
            else:
                value = ''
            value = str(value or '').strip()[:500]
            if value:
                answers.append({'question': q, 'answer': value})

        user = request.user if getattr(request.user, 'is_authenticated', False) else None
        signup, created = EventInterestSignup.objects.update_or_create(
            event=event,
            email=email,
            defaults={
                'name': name,
                'phone': phone,
                'city': city,
                'answers': answers,
                'source': 'EVENT_PAGE',
                'user': user or None,
            },
        )
        return Response(
            {
                'success': True,
                'created': created,
                'message': "You're on the list. We'll let you know when tickets open.",
            },
            status=201 if created else 200,
        )


class OrganizerInterestListView(APIView):
    """GET/POST /api/organizer/events/<event_id>/interest-list/"""

    permission_classes = [permissions.IsAuthenticated]

    def _get_event(self, request, event_id):
        try:
            return Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return None

    def get(self, request, event_id):
        event = self._get_event(request, event_id)
        if not event:
            return Response({'error': 'Event not found'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage this event.'}, status=403)

        qs = EventInterestSignup.objects.filter(event=event)
        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(
                models_q(search)
            )
        signups = list(qs[:2000])
        buyers = _buyer_emails(event)
        converted = sum(1 for s in signups if s.email in buyers)

        cities = Counter(
            (s.city or '').strip() for s in signups if (s.city or '').strip()
        )
        over_time = Counter(s.created_at.date().isoformat() for s in signups)
        answers_map = {}
        for signup in signups:
            for answer in signup.answers or []:
                if not isinstance(answer, dict):
                    continue
                question = answer.get('question') or ''
                value = answer.get('answer') or ''
                if not question or not value:
                    continue
                answers_map.setdefault(question, Counter())[value] += 1

        total = EventInterestSignup.objects.filter(event=event).count()
        return Response({
            'event': {
                'id': event.id,
                'title': event.title,
                'slug': event.slug,
                'interest_list_enabled': event.interest_list_enabled,
                'interest_list_fields': _normalise_event_fields(event.interest_list_fields),
                'interest_custom_questions': _normalise_questions(event.interest_custom_questions),
                'pre_sale_mode': event.pre_sale_mode,
                'pre_sale_discount_percent': event.pre_sale_discount_percent,
                'pre_sale_discount_hours': event.pre_sale_discount_hours,
                'pre_sale_opened_at': event.pre_sale_opened_at,
                'pre_sale_notified_at': event.pre_sale_notified_at,
                'pre_sale_discount_code': event.pre_sale_discount.code if event.pre_sale_discount else '',
            },
            'signups': [_signup_payload(s) for s in signups],
            'total': total,
            'converted': converted,
            'conversion_rate': round((converted / total) * 100, 1) if total else 0,
            'signups_over_time': [
                {'date': d, 'count': c} for d, c in sorted(over_time.items())
            ],
            'top_cities': [
                {'city': c, 'count': n} for c, n in cities.most_common(10)
            ],
            'question_answers': [
                {
                    'question': q,
                    'answers': [{'answer': a, 'count': n} for a, n in counter.most_common(20)],
                }
                for q, counter in answers_map.items()
            ],
        })

    def post(self, request, event_id):
        event = self._get_event(request, event_id)
        if not event:
            return Response({'error': 'Event not found'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage this event.'}, status=403)

        email = _clean_email(request.data.get('email'))
        if not email or '@' not in email:
            return Response({'error': 'Please enter a valid email address.'}, status=400)
        signup, created = EventInterestSignup.objects.update_or_create(
            event=event,
            email=email,
            defaults={
                'name': str(request.data.get('name') or '').strip()[:255],
                'phone': str(request.data.get('phone') or '').strip()[:30],
                'city': str(request.data.get('city') or '').strip()[:120],
                'source': 'MANUAL',
            },
        )
        return Response(_signup_payload(signup), status=201 if created else 200)


class OrganizerInterestSignupDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, event_id, signup_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage this event.'}, status=403)
        deleted, _ = EventInterestSignup.objects.filter(event=event, pk=signup_id).delete()
        if not deleted:
            return Response({'error': 'Sign-up not found'}, status=404)
        return Response({'success': True})


class OrganizerInterestImportView(APIView):
    """POST /api/organizer/events/<event_id>/interest-list/import/

    Accepts either ``{"csv": "email,name,...\\n..."}`` or ``{"rows": [...]}``.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, event_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage this event.'}, status=403)

        rows = []
        if isinstance(request.data.get('rows'), list):
            rows = [r for r in request.data['rows'] if isinstance(r, dict)]
        else:
            text = request.data.get('csv') or ''
            if not isinstance(text, str) or not text.strip():
                return Response({'error': 'Provide a CSV file or rows to import.'}, status=400)
            reader = csv.DictReader(io.StringIO(text.strip()))
            for row in reader:
                rows.append({(k or '').strip().lower(): (v or '').strip() for k, v in row.items()})

        added = 0
        updated = 0
        skipped = 0
        for row in rows:
            email = _clean_email(row.get('email'))
            if not email or '@' not in email:
                skipped += 1
                continue
            _signup, created = EventInterestSignup.objects.update_or_create(
                event=event,
                email=email,
                defaults={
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


class OrganizerInterestExportView(APIView):
    """GET /api/organizer/events/<event_id>/interest-list/export/"""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, event_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage this event.'}, status=403)

        questions = _normalise_questions(event.interest_custom_questions)
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(['email', 'name', 'phone', 'city', 'source', 'joined_at'] + questions)
        for signup in EventInterestSignup.objects.filter(event=event).order_by('created_at'):
            answer_map = {
                a.get('question'): a.get('answer')
                for a in (signup.answers or [])
                if isinstance(a, dict)
            }
            writer.writerow(
                [
                    signup.email,
                    signup.name,
                    signup.phone,
                    signup.city,
                    signup.source,
                    signup.created_at.isoformat(),
                ]
                + [answer_map.get(q, '') for q in questions]
            )
        from django.http import HttpResponse

        safe_title = ''.join(ch if ch.isalnum() else '-' for ch in event.title.lower())[:40]
        response = HttpResponse(output.getvalue(), content_type='text/csv')
        response['Content-Disposition'] = f'attachment; filename="interest-list-{safe_title or event.id}.csv"'
        return response


class OrganizerInterestEmailView(APIView):
    """POST /api/organizer/events/<event_id>/interest-list/email/

    body: {subject, message, exclude_buyers: bool, include_discount: bool}
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, event_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage this event.'}, status=403)

        subject = str(request.data.get('subject') or '').strip()
        message = str(request.data.get('message') or '').strip()
        if not subject or not message:
            return Response({'error': 'Subject and message are required.'}, status=400)

        exclude_buyers = bool(request.data.get('exclude_buyers'))
        include_discount = bool(request.data.get('include_discount'))
        signups = list(EventInterestSignup.objects.filter(event=event))
        buyers = _buyer_emails(event) if exclude_buyers else set()
        recipients = [s for s in signups if s.email not in buyers]
        if not recipients:
            return Response({'error': 'No recipients match this selection.'}, status=400)

        discount_code = ''
        if include_discount:
            discount = _ensure_presale_discount(event) if event.pre_sale_discount_percent else event.pre_sale_discount
            if discount:
                event.save(update_fields=['pre_sale_discount'])
                discount_code = discount.code

        frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
        cta_url = f'{frontend_url}/e/{event.slug}'
        sent = 0
        for signup in recipients:
            try:
                _send_presale_email(
                    event, signup.email, signup.name, subject, message, cta_url,
                    discount_code=discount_code if include_discount else '',
                )
                sent += 1
            except Exception:
                continue
        return Response({'sent': sent, 'recipients': len(recipients)})


class OrganizerInterestOpenSalesView(APIView):
    """POST /api/organizer/events/<event_id>/interest-list/open-sales/

    Closes the interest list and, in Automatic mode, emails everyone on it
    with the event link and the pre-sale discount code (if any). Manual mode
    just closes the list; the organiser emails from here or from Marketing.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, event_id):
        try:
            event = Event.objects.get(pk=event_id)
        except Event.DoesNotExist:
            return Response({'error': 'Event not found'}, status=404)
        if not user_can_manage_event(request.user, event):
            return Response({'error': 'You do not have permission to manage this event.'}, status=403)

        mode = event.pre_sale_mode or 'AUTOMATIC'
        send_now = mode == 'AUTOMATIC' if 'send_now' not in request.data else bool(request.data.get('send_now'))
        discount_code = ''
        if send_now:
            discount = _ensure_presale_discount(event) if event.pre_sale_discount_percent else None
            if discount:
                discount_code = discount.code

        event.interest_list_enabled = False
        open_fields = ['interest_list_enabled', 'pre_sale_opened_at']
        if not event.pre_sale_opened_at:
            event.pre_sale_opened_at = timezone.now()
            open_fields.append('pre_sale_opened_at')

        sent = 0
        if send_now:
            signups = list(EventInterestSignup.objects.filter(event=event))
            frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
            cta_url = f'{frontend_url}/e/{event.slug}'
            subject = f'Tickets are open for {event.title}'
            message = (
                f'Tickets for {event.title} are now on sale. '
                'You are on the interest list, so grab yours before they go.'
            )
            if discount_code:
                message += (
                    f' Use your pre-sale code {discount_code} for '
                    f'{event.pre_sale_discount_percent}% off.'
                )
            for signup in signups:
                try:
                    _send_presale_email(
                        event, signup.email, signup.name, subject, message, cta_url,
                        discount_code=discount_code,
                    )
                    sent += 1
                except Exception:
                    continue
            event.pre_sale_notified_at = timezone.now()
            open_fields.append('pre_sale_notified_at')
            if discount:
                open_fields.append('pre_sale_discount')
        event.save(update_fields=list(dict.fromkeys(open_fields)))
        return Response({
            'success': True,
            'sent': sent,
            'discount_code': discount_code,
            'mode': mode,
        })


def models_q(search):
    from django.db.models import Q

    return (
        Q(email__icontains=search)
        | Q(name__icontains=search)
        | Q(phone__icontains=search)
        | Q(city__icontains=search)
    )
