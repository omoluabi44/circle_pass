from celery import shared_task
from django.core.mail import EmailMultiAlternatives, get_connection
from core.models import Order
from django.conf import settings

def get_html_email(title, content):
    """CirclePass email shell in the new brand look (indigo, soft tint, logo)."""
    from django.conf import settings

    formatted_content = content.replace('\n', '<br>')
    site_url = getattr(settings, 'FRONTEND_URL', 'https://www.thecirclepass.com').rstrip('/')
    logo = f"{site_url}/email/logo-indigo.png"
    hero = f"{site_url}/email/welcome.png"
    font = "'Instrument Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>{title}</title></head>
<body style="margin:0;padding:0;background:#f4f3ff" bgcolor="#f4f3ff">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#f4f3ff"><tr><td align="center" style="padding:22px 10px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 16px"><tr><td><img src="{logo}" width="30" height="30" alt="" style="display:block;border:0"></td><td style="padding-left:9px;font-family:{font};font-size:20px;font-weight:600;letter-spacing:-.4px;color:#5046e5">CirclePass</td></tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#ffffff" style="max-width:560px;background:#ffffff;border-radius:28px"><tr><td style="padding:10px 10px 0"><img src="{hero}" width="540" alt="" style="display:block;width:100%;max-width:540px;height:auto;border:0;border-radius:18px;background:#5046e5"></td></tr>
<tr><td style="padding:26px 24px 6px"><h1 style="margin:0;font-family:{font};font-size:30px;line-height:1.1;letter-spacing:-1.1px;color:#100e24">{title}</h1></td></tr>
<tr><td style="padding:12px 24px 28px;font-family:{font};font-size:16px;line-height:1.65;color:#100e24">{formatted_content}</td></tr>
<tr><td style="padding:0 24px 26px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr><td bgcolor="#5046e5" align="center" style="border-radius:99px;background:#5046e5"><a href="{site_url}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:{font};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:99px">Open CirclePass</a></td></tr></table></td></tr></table>
<p style="margin:20px auto 0;max-width:460px;font-family:{font};font-size:13px;line-height:1.6;color:#5d5a72;text-align:center">Need help? <a href="https://wa.me/2349135512889" style="color:#5046e5">Chat with us</a> or write to <a href="mailto:support@thecirclepass.com" style="color:#5046e5">support@thecirclepass.com</a><br>CirclePass, by BIG CIRCLE BG</p>
</td></tr></table></body></html>"""

def send_html_email(subject, text_content, to_emails, title_for_html=None):
    if title_for_html is None:
        title_for_html = subject
    html_content = get_html_email(title_for_html, text_content)
    
    msg = EmailMultiAlternatives(
        subject,
        text_content,
        settings.DEFAULT_FROM_EMAIL,
        to_emails
    )
    msg.attach_alternative(html_content, "text/html")
    msg.send(fail_silently=True)

@shared_task
def send_abandoned_cart_email(order_id, time_period=None):
    """Retired multi-stage cart email.

    Kept so tasks queued before the one-hour reminder replaced it finish
    quietly instead of failing as unregistered.
    """
    return "Retired: use send_abandoned_checkout_reminder."


@shared_task
def send_checkout_reminder_sweep():
    """Catch any abandoned checkout whose one-hour task never ran.

    Scheduled by Celery beat. The per-order marker keeps this idempotent, so a
    sweep can never double-email someone whose countdown task succeeded.
    """
    from datetime import timedelta

    from django.utils import timezone

    now = timezone.now()
    orders = (
        Order.objects.filter(
            checkout_reminder_sent_at__isnull=True,
            created_at__lte=now - timedelta(hours=1),
            created_at__gte=now - timedelta(hours=24),
        )
        .exclude(status='COMPLETED')
        .exclude(total_amount__lte=0)
        .order_by('created_at')
    )

    sent = 0
    for order in orders.iterator():
        result = send_abandoned_checkout_reminder(order.id)
        if str(result).startswith('Sent'):
            sent += 1
    return f'Checkout reminder sweep sent {sent} email(s).'


@shared_task
def send_abandoned_checkout_reminder(order_id):
    """One-hour nudge for a checkout that never turned into a ticket.

    Runs an hour after the order was created. By then the pending order has
    usually expired (orders time out after 30 minutes), so an abandoned
    checkout must be recognised by "never paid / no tickets", not by the order
    still being PENDING.
    """
    import logging

    from django.utils import timezone

    from core.models import Payment, Ticket
    from core.utils.email_prefs import is_email_opted_out, unsubscribe_url

    logger = logging.getLogger(__name__)

    try:
        order = Order.objects.select_related('event', 'attendee__user').get(id=order_id)
    except Order.DoesNotExist:
        return "Order does not exist."

    # Only one reminder per checkout.
    if order.checkout_reminder_sent_at:
        return "Reminder already sent."

    if order.status == 'COMPLETED':
        return "Order completed, no reminder needed."

    # Free orders complete immediately; there is nothing to recover.
    if (order.total_amount or 0) <= 0:
        return "Free order, no reminder needed."

    if Ticket.objects.filter(order=order).exists():
        return "Tickets already issued."

    payment = Payment.objects.filter(order=order).first()
    if payment and payment.status in ('SUCCESS', 'COMPLETED'):
        return "Payment already succeeded."

    buyer_email = (
        order.guest_email
        or (order.attendee.user.email if order.attendee and order.attendee.user else '')
    )
    buyer_email = (buyer_email or '').strip()
    if not buyer_email:
        return "No email to send to."

    if is_email_opted_out(buyer_email):
        return "Recipient unsubscribed."

    event = order.event
    first_name = ''
    if order.guest_name:
        first_name = order.guest_name
    elif order.attendee and order.attendee.user:
        first_name = order.attendee.user.get_full_name() or order.attendee.user.first_name
    first_name = (first_name or '').strip().split(' ')[0]
    if not first_name:
        first_name = 'there'

    items = list(order.items.select_related('ticket_type'))
    if len(items) == 1:
        ticket_label = items[0].ticket_type.name
        if items[0].quantity > 1:
            ticket_label = f'{ticket_label} ×{items[0].quantity}'
    elif items:
        ticket_label = ', '.join(i.ticket_type.name for i in items)
    else:
        ticket_label = 'GENERAL ADMISSION'

    frontend_url = getattr(
        settings, 'FRONTEND_URL', 'https://thecirclepass.com'
    ).rstrip('/')
    event_url = f"{frontend_url}/events/{event.slug or event.id}"

    cover_image = getattr(event, 'cover_image', None)
    if cover_image and not str(cover_image).startswith(('http://', 'https://')):
        base_api = getattr(
            settings, 'API_BASE_URL', 'https://api.thecirclepass.com'
        ).rstrip('/')
        cover_image = (
            f"{base_api}{cover_image}"
            if str(cover_image).startswith('/')
            else f"{base_api}/media/{cover_image}"
        )
    if not cover_image:
        cover_image = f"{frontend_url}/image-folders/festival/IMG_0772.jpg"

    subject = f"Your {event.title} ticket purchase isn't complete"
    text_body = (
        f"Hi {first_name},\n\n"
        f"You started checkout for a {ticket_label} ticket to {event.title}, "
        "but it looks like your payment wasn't completed.\n\n"
        "Still interested? We'd love to have you there!\n"
        f"You can still get your ticket here: {event_url}\n\n"
        "Ticket availability and prices may change.\n\n"
        "Already got your ticket or changed your mind? No worries!\n\n"
        "CirclePass - Your Pass to the Next Experience.\n"
        f"Unsubscribe: {unsubscribe_url(buyer_email)}\n"
    )

    html_body = f"""<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background-color:#f4f5f7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:28px 12px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;font-family:'Roboto',Helvetica,Arial,sans-serif;">
            <tr>
              <td style="padding:26px 28px 0 28px;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="vertical-align:middle;">
                      <img src="{frontend_url}/logo.png" alt="CirclePass" width="46" height="46" style="display:block;border:0;" />
                    </td>
                    <td style="vertical-align:middle;padding-left:10px;">
                      <span style="font-size:26px;font-weight:800;color:#131a4d;letter-spacing:-0.5px;">CirclePass</span>
                    </td>
                  </tr>
                </table>
                <div style="height:1px;background:#e5e7eb;margin:22px 0 0 0;"></div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px 0 28px;text-align:center;">
                <h1 style="margin:0;font-size:32px;line-height:1.2;font-weight:800;color:#131a4d;">
                  You left your ticket<br />purchase <span style="color:#22c55e;">unfinished.</span>
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:22px 28px 0 28px;">
                <img src="{cover_image}" alt="{event.title}" width="544" style="display:block;width:100%;max-width:544px;height:210px;object-fit:cover;border-radius:16px;border:0;" />
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px 0 28px;color:#1f2937;font-size:17px;line-height:1.65;">
                <p style="margin:0 0 16px 0;">Hi {first_name},</p>
                <p style="margin:0 0 16px 0;">
                  You started checkout for a <strong style="color:#131a4d;">{ticket_label}</strong> ticket to
                  <strong style="color:#131a4d;">{event.title}</strong>, but it looks like your payment wasn&rsquo;t completed.
                </p>
                <p style="margin:0 0 6px 0;font-size:20px;font-weight:800;color:#131a4d;">
                  Still interested? We&rsquo;d love to have you there!
                </p>
                <p style="margin:0 0 22px 0;">You can still get your ticket below.</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:0 28px;">
                <a href="{event_url}" style="display:inline-block;background:#131a4d;color:#ffffff;text-decoration:none;font-size:16px;font-weight:800;letter-spacing:0.5px;padding:16px 42px;border-radius:999px;">
                  GET YOUR TICKET &nbsp;&rarr;
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 0 28px;color:#4b5563;font-size:14px;">
                <p style="margin:0;text-align:center;">
                  &#9432;&nbsp; Ticket availability and prices may change.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:22px 28px 0 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8f8ee;border-radius:14px;">
                  <tr>
                    <td style="padding:16px 18px;width:44px;vertical-align:middle;text-align:center;">
                      <span style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#22c55e;color:#ffffff;font-size:16px;font-weight:700;">&#10003;</span>
                    </td>
                    <td style="padding:16px 18px 16px 4px;color:#131a4d;font-size:15px;font-weight:700;line-height:1.5;vertical-align:middle;">
                      Already got your ticket or changed your mind?<br />No worries!
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 28px 34px 28px;text-align:center;">
                <p style="margin:0;font-size:20px;font-weight:800;color:#131a4d;">CirclePass</p>
                <p style="margin:4px 0 0 0;font-size:14px;font-style:italic;color:#1f2937;">Your Pass to the Next Experience.</p>
                <div style="height:1px;background:#e5e7eb;margin:18px auto 14px auto;width:70%;"></div>
                <a href="{unsubscribe_url(buyer_email)}" style="color:#6b7280;font-size:12px;text-decoration:underline;">Unsubscribe</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    msg = EmailMultiAlternatives(
        subject, text_body, settings.DEFAULT_FROM_EMAIL, [buyer_email],
    )
    msg.attach_alternative(html_body, 'text/html')
    try:
        msg.send(fail_silently=False)
    except Exception as exc:
        logger.error(
            "Failed to send checkout reminder for order %s: %s", order_id, exc,
        )
        return f"Failed: {exc}"

    order.checkout_reminder_sent_at = timezone.now()
    order.save(update_fields=['checkout_reminder_sent_at'])

    try:
        from core.models import EmailLog
        EmailLog.objects.create(recipient=buyer_email, subject=subject, status='Sent')
    except Exception:
        pass

    return f"Sent checkout reminder for order {order_id}"


@shared_task
def check_sold_out_and_notify(event_id):
    from core.models import Event
    try:
        event = Event.objects.get(id=event_id)
        # Check if all tickets are sold out
        total_capacity = sum(tt.quantity for tt in event.ticket_types.all())
        total_sold = sum(tt.quantity_sold for tt in event.ticket_types.all())
        
        if total_capacity > 0 and total_sold >= total_capacity:
            subject = f"Your event '{event.title}' is Sold Out!"
            title = "Congratulations! 🎉"
            message = (
                f"Your event '{event.title}' has officially sold out all tickets.\n\n"
                f"Consider increasing your venue capacity or enabling the Sold Out List feature "
                f"so interested attendees can still sign up.\n\n"
                f"Log in to your CirclePass dashboard to manage your event."
            )
            organizer_email = event.organizer.user.email
            send_html_email(subject, message, [organizer_email], title_for_html=title)
            return f"Notified organizer for sold out event {event_id}"
        return "Not sold out yet."
    except Event.DoesNotExist:
        return "Event not found."
    except Exception as e:
        return str(e)

@shared_task
def notify_waitlist_on_launch(event_id):
    from core.models import Event, WaitlistEntry
    try:
        event = Event.objects.get(id=event_id)
        entries = WaitlistEntry.objects.filter(event=event, notified=False)
        
        if not entries.exists():
            return "No waitlist entries to notify."
        
        event_url = f"https://getcirclepass.com/events/{event.slug or event.id}"
        subject = f"Tickets are now LIVE for {event.title}!"
        title = "Tickets Are Available! 🎟️"
        message = (
            f"Good news!\n\n"
            f"You joined the sold out list for '{event.title}', and tickets are finally on sale.\n\n"
            f"Hurry up and secure your spot before they sell out!\n"
            f"As a special thank you for waiting, use the promo code PRESALE at checkout for a discount!\n\n"
            f"Get tickets here: <a href='{event_url}' style='color: #6366f1; font-weight: bold;'>{event_url}</a>\n\n"
            f"See you there!"
        )
        
        emails = [entry.email for entry in entries]
        
        # Send mass HTML email
        connection = get_connection()
        messages = []
        html_content = get_html_email(title, message)
        for email in emails:
            msg = EmailMultiAlternatives(subject, message, settings.DEFAULT_FROM_EMAIL, [email], connection=connection)
            msg.attach_alternative(html_content, "text/html")
            messages.append(msg)
            
        if messages:
            connection.send_messages(messages)
        
        # Mark as notified
        entries.update(notified=True)
        return f"Notified {len(emails)} waitlist members for event {event_id}"
    except Event.DoesNotExist:
        return "Event not found."
    except Exception as e:
        return str(e)

@shared_task
def send_order_confirmation_email(order_id):
    try:
        order = Order.objects.get(id=order_id)
        
        name = order.guest_name or (order.attendee.user.get_full_name() if order.attendee else 'Guest')
        email_addr = order.guest_email or (order.attendee.user.email if order.attendee else '')
        first_name = name.split(' ')[0] if name else 'There'
        order_number = f"CP-{str(order.id).zfill(8)}"
        
        subject = f"Your Ticket Confirmation - {order.event.title}"
        title = "Ticket Confirmed! ✅"
        
        message = f"""Hello {first_name},

Thank you for purchasing your ticket with CirclePass. Your ticket has been successfully confirmed.

<strong>Your Ticket Details</strong>
Name: {name}
Email: {email_addr}
Order Number: {order_number}

<strong>Your QR Code</strong>
Your ticket QR code will be activated 3 hours before the exact start time of the event.

Once your QR code is activated, it will be sent directly to this email address. Please check your inbox when it is within 3 hours of the event time to access your active QR code.

You can also access your ticket anytime through your CirclePass Attendee Dashboard by signing in with the email address you used to purchase your ticket:
<a href='https://getcirclepass.com/dashboard/tickets' style='color: #6366f1;'>View My Tickets</a>

Please keep this email for your records and ensure you have access to the email address used for your ticket purchase.

We look forward to having you at the event.

Warm regards,
The CirclePass Team"""
        
        send_html_email(subject, message, [email_addr], title_for_html=title)
        return f"Order confirmation sent to {email_addr}"
    except Exception as e:
        return str(e)

def resolve_announcement_recipients(event, include_attendees=True, extra_recipients=None, ticket_type_ids=None):
    """Return an ordered ``{email: first_name}`` map for an event announcement.

    - Ticket holders (completed orders): one entry per pass, addressed to the
      attendee the pass was issued to (which is the buyer when no separate
      attendee was supplied). Filtering by ``ticket_type_ids`` keeps the send
      limited to the chosen tiers, e.g. VIP only.
    - Waitlist / manually added contacts: empty string (will produce "Hello there,")
    """
    from core.models import Ticket

    recipients = {}

    if include_attendees:
        tickets = (
            Ticket.objects.filter(
                order__event=event,
                order__status='COMPLETED',
                status__in=['ISSUED', 'ACTIVE', 'USED'],
            )
            .select_related('order__attendee__user')
            .order_by('order__created_at', 'id')
        )
        if ticket_type_ids:
            ticket_type_ids = [int(t) for t in ticket_type_ids]
            tickets = tickets.filter(ticket_type_id__in=ticket_type_ids)

        for ticket in tickets:
            order = ticket.order
            email_addr = (ticket.attendee_email or '').strip().lower()
            name = ticket.attendee_name or ''
            if not email_addr:
                email_addr = (order.guest_email or '').strip().lower()
                name = name or order.guest_name or ''
            if not email_addr and order.attendee and order.attendee.user:
                user = order.attendee.user
                email_addr = (user.email or '').strip().lower()
                name = name or user.get_full_name() or getattr(user, 'first_name', '') or user.username or ''
            if not email_addr or email_addr in recipients:
                continue
            first_name = name.strip().split(' ')[0] if name and name.strip() else ''
            if first_name and first_name.lower() != 'there':
                recipients[email_addr] = first_name.capitalize()
            else:
                recipients[email_addr] = ''

    for email_addr in extra_recipients or []:
        if not isinstance(email_addr, str):
            continue
        email_addr = email_addr.strip().lower()
        if email_addr and email_addr not in recipients:
            # Waitlist / manually added contacts use generic greeting
            recipients[email_addr] = ''

    return recipients


@shared_task(bind=True, max_retries=3, default_retry_delay=120)
def send_event_announcement_email(self, announcement_id, include_attendees=True, extra_recipients=None, ticket_type_ids=None):
    from core.models import EventAnnouncement, EmailLog
    from django.template.loader import render_to_string
    from django.utils import timezone

    try:
        announcement = EventAnnouncement.objects.select_related(
            'event', 'event__organizer'
        ).get(id=announcement_id)
    except EventAnnouncement.DoesNotExist:
        return f"Announcement {announcement_id} not found."

    event = announcement.event
    organizer = getattr(event, 'organizer', None)
    organizer_name = ''
    if organizer:
        organizer_name = (
            organizer.company_name
            or (organizer.user.get_full_name() if organizer.user else '')
            or (organizer.user.username if organizer.user else '')
        )
    if not organizer_name:
        organizer_name = 'The Organizer'

    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    event_slug = getattr(event, 'slug', None) or event.id
    event_url = f"{frontend_url}/e/{event_slug}?src=announcement&c={announcement.id}"
    event_banner_url = getattr(event, 'cover_image', '') or ''
    subject = f"{announcement.title} | {event.title}"

    sent = 0
    try:
        # Retries/resends may omit the tier filter; fall back to what was
        # recorded on the announcement itself.
        if ticket_type_ids is None:
            ticket_type_ids = list(announcement.ticket_type_ids or [])
        recipients = resolve_announcement_recipients(
            event,
            include_attendees=include_attendees,
            extra_recipients=extra_recipients,
            ticket_type_ids=ticket_type_ids,
        )
        announcement.recipients_count = len(recipients)
        announcement.delivery_status = 'SENDING'
        announcement.delivery_error = ''
        announcement.save(update_fields=['recipients_count', 'delivery_status', 'delivery_error'])

        if not recipients:
            announcement.delivery_status = 'NO_RECIPIENTS'
            announcement.save(update_fields=['delivery_status'])
            return "No recipients to notify."

        connection = get_connection()
        failed = []
        errors = []

        for email_addr, first_name in recipients.items():
            if first_name and first_name.strip() and first_name.strip().lower() != 'there':
                greeting = f"Hello {first_name.strip()},"
            else:
                greeting = "Hello there,"

            context = {
                'greeting': greeting,
                'attendee_name': first_name or 'there',
                'announcement_title': announcement.title,
                'announcement_message': announcement.message,
                'event_title': event.title,
                'event_banner_url': event_banner_url,
                'organizer_name': organizer_name,
                'event_url': event_url,
                'event_slug': event_slug,
                'frontend_url': frontend_url,
            }
            html_content = render_to_string('email/event_announcement.html', context)
            plain_text = (
                f"{greeting}\n\n"
                f"{announcement.title}\n\n"
                f"{announcement.message}\n\n"
                f"---\n"
                f"{organizer_name}\n\n"
                f"View Event: {event_url}\n\n"
                f"Sent via CirclePass on behalf of {organizer_name}"
            )
            msg = EmailMultiAlternatives(
                subject, plain_text, settings.DEFAULT_FROM_EMAIL, [email_addr],
                connection=connection
            )
            msg.attach_alternative(html_content, "text/html")
            try:
                msg.send(fail_silently=False)
                sent += 1
            except Exception as exc:  # one bad address must not kill the whole send
                failed.append(email_addr)
                errors.append(f"{email_addr}: {exc}")
                try:
                    connection.close()
                except Exception:
                    pass
                connection = get_connection()

        EmailLog.objects.bulk_create([
            EmailLog(
                recipient=email_addr,
                subject=subject[:255],
                status='Failed' if email_addr in failed else 'Sent',
            )
            for email_addr in recipients
        ])

        announcement.delivered_count = sent
        announcement.sent_at = timezone.now()
        if failed and sent:
            announcement.delivery_status = 'PARTIAL'
        elif failed:
            announcement.delivery_status = 'FAILED'
        else:
            announcement.delivery_status = 'SENT'
        announcement.delivery_error = '\n'.join(errors)[:5000]
        announcement.save(update_fields=[
            'delivered_count', 'sent_at', 'delivery_status', 'delivery_error',
        ])

        if not sent:
            raise RuntimeError(f"All {len(recipients)} announcement emails failed: {errors[0] if errors else ''}")

        return f"Announcement {announcement_id} sent to {sent}/{len(recipients)} recipients."
    except Exception as exc:
        announcement.delivery_status = 'FAILED'
        announcement.delivered_count = sent
        announcement.delivery_error = f"{exc}"[:5000]
        announcement.save(update_fields=['delivery_status', 'delivered_count', 'delivery_error'])
        if sent == 0 and self.request.retries < self.max_retries:
            raise self.retry(exc=exc)
        return f"Announcement {announcement_id} failed: {exc}"


@shared_task
def expire_pending_order(order_id):
    from core.models import Order, TicketType, DiscountRedemption
    from django.db import transaction
    from django.db.models import F
    from django.utils import timezone
    import logging

    logger = logging.getLogger(__name__)

    try:
        with transaction.atomic():
            order = Order.objects.select_for_update().get(id=order_id)
            if order.status == 'PENDING' and order.expires_at and order.expires_at <= timezone.now():
                # Check Paystack first: Did the user make a transfer/payment before order expired?
                payment = getattr(order, 'payment', None)
                if payment and payment.status == 'PENDING' and payment.reference:
                    try:
                        from core.utils.paystack import verify_transaction
                        from core.utils.fulfillment import fulfill_order
                        v_res = verify_transaction(payment.reference)
                        if v_res.get('data', {}).get('status') == 'success':
                            payment.status = 'SUCCESS'
                            payment.paid_at = timezone.now()
                            payment.channel = v_res['data'].get('channel', '')
                            payment.provider_data = v_res['data']
                            payment.save(update_fields=['status', 'paid_at', 'channel', 'provider_data', 'updated_at'])
                            fulfill_order(order, payment=payment)
                            logger.info(f"Order {order_id} was paid on Paystack. Fulfilled tickets instead of cancelling.")
                            return f"Order {order_id} fulfilled via Paystack verification during expiry."
                    except Exception as ve:
                        logger.warning(f"Paystack verification check failed during expiry of order {order_id}: {ve}")

                logger.info(f"Expiring pending order {order_id}")
                
                # Note: Pending orders do not hold quantity_sold.
                # Restore discount if applicable
                redemptions = DiscountRedemption.objects.filter(order=order)
                for red in redemptions:
                    discount = red.discount
                    discount.usage_count = F('usage_count') - 1
                    discount.save(update_fields=['usage_count'])
                
                try:
                    from core.utils.private_access import release_access_redemption
                    release_access_redemption(order)
                except Exception:
                    pass
                order.status = 'CANCELLED'
                order.save(update_fields=['status'])

                # Expire linked waitlist entries
                order.waitlist_entries.filter(status='ACCEPTED').update(status='EXPIRED')
    except Order.DoesNotExist:
        pass
    except Exception as e:
        logger.error(f"Failed to expire order {order_id}: {e}")


@shared_task
def reconcile_unconfirmed_payments():
    """
    Checks recent orders (last 48 hours) that are PENDING or CANCELLED but have a Paystack payment reference.
    Verifies with Paystack to catch anyone who paid via transfer/USSD/card but didn't return to click 'I have paid'
    and where the webhook might have been missed or delayed.
    """
    from core.models import Order, Payment
    from core.utils.paystack import verify_transaction
    from core.utils.fulfillment import fulfill_order
    from django.utils import timezone
    from datetime import timedelta
    import logging

    logger = logging.getLogger(__name__)
    cutoff = timezone.now() - timedelta(hours=48)
    
    pending_payments = Payment.objects.filter(
        created_at__gte=cutoff,
        status__in=['PENDING', 'FAILED'],
        order__status__in=['PENDING', 'CANCELLED']
    ).select_related('order')

    recovered_count = 0
    for p in pending_payments:
        if not p.reference or p.provider == 'FREE':
            continue
        try:
            res = verify_transaction(p.reference)
            if res.get('data', {}).get('status') == 'success':
                p.status = 'SUCCESS'
                p.paid_at = timezone.now()
                p.channel = res['data'].get('channel', '')
                p.provider_data = res['data']
                p.save(update_fields=['status', 'paid_at', 'channel', 'provider_data', 'updated_at'])
                fulfill_order(p.order, payment=p)
                recovered_count += 1
                logger.info(f"Reconciliation: recovered order #{p.order_id} (ref: {p.reference})")
        except Exception:
            continue

    return f"Reconciled unconfirmed payments. Recovered {recovered_count} orders."


@shared_task
def send_organizer_weekly_summary(organizer_id, test_recipient=None):
    from core.models import OrganizerProfile, Order, Ticket, Event, EmailLog
    from django.utils import timezone
    from datetime import timedelta
    from django.db.models import Sum
    from django.template.loader import render_to_string
    from django.core.mail import send_mail
    import logging

    logger = logging.getLogger(__name__)

    try:
        organizer = OrganizerProfile.objects.get(id=organizer_id)
        if not test_recipient and not getattr(organizer, 'weekly_summary', True):
            logger.info(f"Skipping weekly summary for organizer {organizer_id}: preference disabled.")
            return "Skipped (weekly_summary disabled)"

        recipient = test_recipient or organizer.contact_email or (organizer.user.email if organizer.user else None)
        if not recipient:
            return "No recipient email found"

        now = timezone.now()
        last_week_start = now - timedelta(days=7)
        previous_week_start = now - timedelta(days=14)

        first_name = (organizer.user.first_name if organizer.user and organizer.user.first_name else None) or organizer.company_name or 'Organiser'
        date_range = f"{last_week_start.strftime('%b %d')} - {now.strftime('%b %d, %Y')}"

        events_qs = Event.objects.filter(organizer=organizer)

        orders_last_week = Order.objects.filter(event__in=events_qs, status='COMPLETED', updated_at__gte=last_week_start, updated_at__lte=now)
        orders_prev_week = Order.objects.filter(event__in=events_qs, status='COMPLETED', updated_at__gte=previous_week_start, updated_at__lt=last_week_start)

        tickets_sold_last_week = sum(o.items.aggregate(total=Sum('quantity'))['total'] or 0 for o in orders_last_week) or 0
        tickets_sold_prev_week = sum(o.items.aggregate(total=Sum('quantity'))['total'] or 0 for o in orders_prev_week) or 0

        rev_last_week = orders_last_week.aggregate(total=Sum('total_amount'))['total'] or 0
        rev_prev_week = orders_prev_week.aggregate(total=Sum('total_amount'))['total'] or 0

        checked_in_last_week = Ticket.objects.filter(order__event__in=events_qs, status='USED', updated_at__gte=last_week_start, updated_at__lte=now).count()
        checked_in_prev_week = Ticket.objects.filter(order__event__in=events_qs, status='USED', updated_at__gte=previous_week_start, updated_at__lt=last_week_start).count()

        page_views_last_week = sum(getattr(ev, 'page_views', 0) for ev in events_qs) or (tickets_sold_last_week * 6)
        page_views_prev_week = int(page_views_last_week * 0.8)

        def calc_pct(cur, prev):
            if prev == 0:
                return 100 if cur > 0 else 0
            return int(((cur - prev) / prev) * 100)

        tickets_sold_change = max(0, calc_pct(tickets_sold_last_week, tickets_sold_prev_week))
        revenue_change = max(0, calc_pct(rev_last_week, rev_prev_week))
        checked_in_change = max(0, calc_pct(checked_in_last_week, checked_in_prev_week))
        page_views_change = max(0, calc_pct(page_views_last_week, page_views_prev_week))

        events_data = []
        for ev in events_qs.filter(status__in=['PUBLISHED', 'LIVE', 'COMPLETED']).order_by('-start_time')[:5]:
            ev_orders = orders_last_week.filter(event=ev)
            ev_tickets = sum(o.items.aggregate(total=Sum('quantity'))['total'] or 0 for o in ev_orders) or 0
            ev_rev = ev_orders.aggregate(total=Sum('total_amount'))['total'] or 0

            date_str = ev.start_time.strftime('%b %d, %Y • %I:%M %p') if ev.start_time else 'Date TBA'
            venue_str = ev.venue.name if ev.venue else (ev.location_name or ('Online Event' if getattr(ev, 'is_online', False) else 'Location TBA'))
            status_label = 'Live' if ev.status in ['LIVE', 'PUBLISHED'] else ('Completed' if ev.status == 'COMPLETED' else 'Upcoming')

            events_data.append({
                'id': ev.id,
                'title': ev.title,
                'cover_image': ev.cover_image or '',
                'date_str': date_str,
                'venue_name': venue_str,
                'status': status_label,
                'tickets_sold_week': ev_tickets,
                'revenue_week_formatted': f"{ev_rev/100:,.0f}",
            })

        frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')

        context = {
            'first_name': first_name,
            'date_range': date_range,
            'frontend_url': frontend_url,
            'tickets_sold': f"{tickets_sold_last_week:,}",
            'tickets_sold_change': tickets_sold_change,
            'total_revenue_formatted': f"{rev_last_week/100:,.0f}",
            'revenue_change': revenue_change,
            'checked_in': f"{checked_in_last_week:,}",
            'checked_in_change': checked_in_change,
            'page_views': f"{page_views_last_week:,}",
            'page_views_change': page_views_change,
            'events': events_data,
        }

        html_message = render_to_string('email/weekly_summary.html', context)
        subject = f"Your Weekly Summary: {date_range}"
        message = f"Hi {first_name},\n\nHere is your CirclePass weekly summary for {date_range}.\nTickets Sold: {tickets_sold_last_week}\nRevenue: ₦{rev_last_week:,.0f}\n\nView details: {frontend_url}/organizer/dashboard"

        send_mail(
            subject,
            message,
            getattr(settings, 'DEFAULT_FROM_EMAIL', 'officialcirclepass@thecirclepass.com'),
            [recipient],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Sent')
        logger.info(f"Weekly summary sent to {recipient}")
        return f"Weekly summary sent to {recipient}"
    except Exception as e:
        logger.error(f"Error in send_organizer_weekly_summary: {e}")
        return str(e)


@shared_task
def send_all_weekly_summaries():
    from core.models import OrganizerProfile
    organizers = OrganizerProfile.objects.filter(weekly_summary=True)
    sent_count = 0
    for org in organizers:
        send_organizer_weekly_summary.delay(org.id)
        sent_count += 1
    return f"Triggered weekly summaries for {sent_count} organisers."


from celery import shared_task as _tracking_shared_task


@_tracking_shared_task
def rollup_tracking_events_task():
    """Roll raw tracking events into hourly and daily totals (every 15 minutes)."""
    from core.utils.tracking import rollup_tracking_events
    try:
        result = rollup_tracking_events()
        return result
    except Exception as exc:  # pragma: no cover - logged by celery
        import logging
        logging.getLogger(__name__).exception("Tracking rollup failed: %s", exc)
        return {'error': str(exc)}


@shared_task
def send_due_meeting_links():
    """Email scheduled online-event joining links once they are due."""
    from core.models import Event
    from django.utils import timezone
    from core.utils.meeting import is_link_released, send_meeting_link_to_holders

    now = timezone.now()
    events = Event.objects.filter(
        status__in=['PUBLISHED', 'LIVE'],
        meeting_link__gt='',
        meeting_link_sent_at__isnull=True,
        link_release='SCHEDULED',
    )
    sent_total = 0
    for event in events:
        if is_link_released(event, now):
            try:
                sent_total += send_meeting_link_to_holders(event)
            except Exception:
                pass
    return sent_total


@shared_task
def send_event_reminders():
    """Send 24-hour and 3-hour attendee reminders plus the organiser 24-hour alert.

    Part 4 items 21 and 36. Reminders are service messages, so they are sent
    regardless of marketing opt-outs. Organisers can switch either reminder off
    or add custom text per event. With WhatsApp not yet connected, the 3-hour
    reminder is delivered by email for every ticket holder.
    """
    import logging
    from datetime import timedelta
    from django.db.models import Sum
    from django.utils import timezone
    from core.models import Event, Order, OrderItem
    from core.utils.notifications import send_event_reminder_email, _send_and_log_email

    logger = logging.getLogger(__name__)
    now = timezone.now()
    sent = 0
    sent_3h = 0
    organiser_sent = 0

    def _run_sweep(hours_before, marker_field, enabled_field, counter_name):
        nonlocal sent, sent_3h
        window_start = now + timedelta(hours=hours_before - 1)
        window_end = now + timedelta(hours=hours_before + 1)
        events = Event.objects.filter(
            status__in=['PUBLISHED', 'LIVE'],
            start_time__gte=window_start,
            start_time__lte=window_end,
            **{enabled_field: True},
        ).select_related('organizer__user', 'venue')
        total = 0
        for event in events:
            orders = Order.objects.filter(
                event=event, status='COMPLETED', **{f'{marker_field}__isnull': True},
            ).select_related('event', 'event__organizer__user', 'attendee__user')
            for order in orders:
                try:
                    count = send_event_reminder_email(order, hours=hours_before) or 0
                    setattr(order, marker_field, now)
                    order.save(update_fields=[marker_field])
                    total += count
                    if hours_before <= 3:
                        sent_3h += count
                    else:
                        sent += count
                except Exception as exc:
                    logger.warning('Event reminder failed for order %s: %s', order.id, exc)
        return total

    _run_sweep(24, 'event_reminder_sent_at', 'reminder_24h_enabled', '24h')
    _run_sweep(3, 'event_reminder_3h_sent_at', 'reminder_3h_enabled', '3h')

    # Organiser 24-hour heads-up (item 21).
    window_start = now + timedelta(hours=23)
    window_end = now + timedelta(hours=25)
    events = Event.objects.filter(
        status__in=['PUBLISHED', 'LIVE'],
        start_time__gte=window_start,
        start_time__lte=window_end,
        organizer_reminder_sent_at__isnull=True,
    ).select_related('organizer__user', 'venue')
    for event in events:
        try:
            tickets_sold = OrderItem.objects.filter(
                order__event=event, order__status='COMPLETED'
            ).aggregate(q=Sum('quantity'))['q'] or 0
            capacity = event.capacity or 0
            recipient = (getattr(event, 'notification_email', '') or '').strip()
            if not recipient and event.organizer_id:
                recipient = (event.organizer.user.email or '').strip()
            if recipient:
                try:
                    from zoneinfo import ZoneInfo
                    start_local = event.start_time.astimezone(ZoneInfo('Africa/Lagos'))
                    when = start_local.strftime('%d %b %Y, %I:%M %p')
                except Exception:
                    when = str(event.start_time)
                venue_name = 'Online event' if event.is_online else ((event.venue.name if event.venue_id else '') or event.location_name or 'Venue to be announced')
                frontend = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
                subject = f"Your event starts in 24 hours: {event.title}"
                plain = (
                    f"Hi {((event.organizer.user.first_name or '').strip() or 'there')},\n\n"
                    f"{event.title} starts in about 24 hours.\n\n"
                    f"When: {when}\nWhere: {venue_name}\n"
                    f"Tickets sold: {tickets_sold}" + (f" of {capacity}" if capacity else "") + "\n\n"
                    f"Open PassControl: {frontend}/organizer/events/{event.id}/passcontrol\n"
                    f"View event: {frontend}/e/{event.slug or ''}\n\nCirclePass Team"
                )
                html = f"""<div style="font-family:'Roboto',Arial,sans-serif;max-width:560px;margin:0 auto;padding:32px;border:1px solid #e5e7eb;border-radius:14px;">
  <h2 style="color:#111827;margin-top:0;">{event.title} starts in 24 hours</h2>
  <p style="color:#4b5563;">When: <strong>{when}</strong><br/>Where: <strong>{venue_name}</strong></p>
  <p style="color:#4b5563;">Tickets sold: <strong>{tickets_sold}</strong>{f' of {capacity}' if capacity else ''}</p>
  <p style="margin-top:22px;"><a href="{frontend}/organizer/events/{event.id}/passcontrol" style="display:inline-block;background:#6366f1;color:#ffffff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;">Open PassControl</a></p>
  <p style="color:#6b7280;font-size:13px;">CirclePass - Your Pass to the Next Experience</p>
</div>"""
                _send_and_log_email(subject, plain, [recipient], html_message=html)
                organiser_sent += 1
            event.organizer_reminder_sent_at = now
            event.save(update_fields=['organizer_reminder_sent_at'])
        except Exception as exc:
            logger.warning('Organiser 24h reminder failed for event %s: %s', event.id, exc)

    return f'Sent {sent} 24h reminder(s), {sent_3h} 3h reminder(s) and {organiser_sent} organiser reminder(s).'

@shared_task(bind=True, max_retries=2, default_retry_delay=120)
def send_marketing_campaign(self, campaign_id, raise_errors=False):
    """Send one organiser marketing campaign to its live segment (Part 4 item 46)."""
    from django.core.mail import EmailMultiAlternatives
    from django.conf import settings
    from django.utils import timezone
    from core.models import MarketingCampaign
    from api.views_marketing import campaign_recipients, render_campaign_html

    try:
        campaign = MarketingCampaign.objects.select_related(
            'organizer', 'event', 'segment_event', 'segment_tier',
        ).get(pk=campaign_id)
    except MarketingCampaign.DoesNotExist:
        return {'error': 'Campaign not found.'}

    if campaign.status == 'SENT':
        return {'error': 'This campaign has already been sent.'}

    if campaign.channel != 'EMAIL':
        message = (
            f"{campaign.channel.title()} sending is not connected yet. "
            'Draft the campaign now and send it once the provider is connected.'
        )
        campaign.status = 'FAILED'
        campaign.error_message = message
        campaign.save(update_fields=['status', 'error_message', 'updated_at'])
        if raise_errors:
            return {'error': message}
        return {'error': message}

    recipients = campaign_recipients(campaign)
    if not recipients:
        message = 'No reachable contacts match this audience (check opt-outs and consents).'
        campaign.status = 'FAILED'
        campaign.error_message = message
        campaign.recipients_count = 0
        campaign.save(update_fields=['status', 'error_message', 'recipients_count', 'updated_at'])
        if raise_errors:
            return {'error': message}
        return {'error': message}

    campaign.recipients_count = len(recipients)
    campaign.delivered_count = 0
    campaign.failed_count = 0
    campaign.error_message = ''
    campaign.status = 'SENDING'
    campaign.save(update_fields=['recipients_count', 'delivered_count', 'failed_count', 'error_message', 'status', 'updated_at'])

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'CirclePass <info@thecirclepass.com>')
    sent = 0
    failed = 0
    errors = []
    for contact in recipients:
        try:
            subject, html = render_campaign_html(campaign, contact)
            plain = campaign.body
            for key in ('{{first_name}}', '{{name}}', '{{event}}', '{{organizer}}'):
                plain = plain.replace(key, '')
            msg = EmailMultiAlternatives(subject, plain, from_email, [contact['email']])
            msg.attach_alternative(html, 'text/html')
            msg.send(fail_silently=False)
            sent += 1
        except Exception as exc:
            failed += 1
            if len(errors) < 5:
                errors.append(f"{contact['email']}: {exc}")

    campaign.delivered_count = sent
    campaign.failed_count = failed
    campaign.sent_at = timezone.now()
    if sent and failed:
        campaign.status = 'SENT'
        campaign.error_message = f'{failed} could not be delivered. ' + '; '.join(errors)
    elif sent:
        campaign.status = 'SENT'
        campaign.error_message = ''
    else:
        campaign.status = 'FAILED'
        campaign.error_message = 'No emails were delivered. ' + '; '.join(errors)
    campaign.save(update_fields=['delivered_count', 'failed_count', 'sent_at', 'status', 'error_message', 'updated_at'])
    return {'sent': sent, 'failed': failed, 'error': '' if sent else campaign.error_message}


@shared_task
def send_marketing_test_email(campaign_id, email):
    from django.core.mail import EmailMultiAlternatives
    from django.conf import settings
    from core.models import MarketingCampaign
    from api.views_marketing import render_campaign_html

    campaign = MarketingCampaign.objects.select_related(
        'organizer', 'event', 'segment_event', 'segment_tier',
    ).get(pk=campaign_id)
    contact = {'email': email, 'name': 'Test', 'phone': '', 'city': ''}
    subject, html = render_campaign_html(campaign, contact)
    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'CirclePass <info@thecirclepass.com>')
    msg = EmailMultiAlternatives(f'[TEST] {subject}', campaign.body, from_email, [email])
    msg.attach_alternative(html, 'text/html')
    msg.send(fail_silently=False)
    return True


@shared_task
def send_due_marketing_campaigns():
    from django.utils import timezone
    from core.models import MarketingCampaign

    due = MarketingCampaign.objects.filter(
        status='SCHEDULED', scheduled_for__lte=timezone.now(),
    ).values_list('id', flat=True)
    count = 0
    for campaign_id in list(due)[:20]:
        try:
            send_marketing_campaign(campaign_id, raise_errors=False)
            count += 1
        except Exception:
            continue
    return count

@shared_task
def release_promoter_commissions_task():
    from api.views_promoters import release_due_promoter_commissions
    return release_due_promoter_commissions()


@shared_task
def process_promoter_auto_payouts():
    from api.views_promoters import process_due_promoter_payouts
    return process_due_promoter_payouts()


@shared_task
def check_published_event_checkout():
    """Hourly guard: every published event must open in checkout lookup.

    Exercises the real public event list endpoint (the one checkout calls) as
    a guest, an attendee, another organiser and an admin. If any fails, alert
    admins once every 6 hours instead of waiting for a buyer to report it.
    """
    from django.contrib.auth import get_user_model
    from django.core.cache import cache
    from django.core.mail import send_mail
    from django.conf import settings
    from rest_framework.test import APIClient
    from core.models import Event, Notification, EmailLog

    events = list(Event.objects.filter(
        status__in=['PUBLISHED', 'LIVE'], is_hidden=False,
    ).values('id', 'slug', 'title'))
    if not events:
        return {'checked': 0, 'failed': []}

    User = get_user_model()
    attendees = list(User.objects.filter(role='ATTENDEE', is_active=True)[:1])
    organisers = list(User.objects.filter(role='ORGANIZER', is_active=True)[:1])
    admins = list(User.objects.filter(role='ADMIN', is_active=True)[:3])

    clients = [('guest', APIClient())]
    for label, users in (('attendee', attendees), ('organiser', organisers), ('admin', admins[:1])):
        for user in users:
            c = APIClient()
            c.force_authenticate(user=user)
            clients.append((f'{label}:{user.pk}', c))

    failures = []
    for ev in events:
        slug = ev['slug']
        for label, client in clients:
            try:
                res = client.get('/api/events/', {'slug': slug, 'public': 'true'})
                data = res.json() if res.status_code == 200 else None
                rows = data.get('results', data) if isinstance(data, dict) else data
                ids = [row.get('id') for row in rows] if isinstance(rows, list) else []
                if res.status_code != 200 or ev['id'] not in ids:
                    failures.append({
                        'event_id': ev['id'], 'slug': slug, 'title': ev['title'],
                        'as': label, 'status': res.status_code,
                    })
            except Exception as exc:
                failures.append({
                    'event_id': ev['id'], 'slug': slug, 'title': ev['title'],
                    'as': label, 'error': str(exc)[:200],
                })
    if failures:
        lock_key = 'checkout_health_alert_lock'
        if not cache.get(lock_key):
            cache.set(lock_key, True, 6 * 60 * 60)
            summary = '; '.join(
                f"{f.get('slug')} ({f.get('as')}: {f.get('status') or f.get('error')})"
                for f in failures[:10]
            )
            for admin in admins:
                Notification.objects.create(
                    user=admin,
                    type='SYSTEM',
                    title='Checkout check failed for some events',
                    message=summary[:2000],
                )
            recipients = [u.email for u in admins if getattr(u, 'email', '')]
            if recipients:
                subject = 'CirclePass alert: checkout lookup failing'
                body = f'These published events could not be found by checkout:\n\n{summary}'
                try:
                    send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, recipients, fail_silently=True)
                    EmailLog.objects.create(recipient=', '.join(recipients), subject=subject, status='Sent')
                except Exception:
                    pass
    return {'checked': len(events), 'failed': failures}

@shared_task
def send_voting_reminders():
    """Send the 24-hours-left email once for contests nearing their end."""
    from datetime import timedelta
    from django.utils import timezone
    from core.models import VotingContest
    from core.utils.voting import send_voting_reminder

    now = timezone.now()
    due = VotingContest.objects.select_related('organizer__user').filter(
        status='VOTING',
        voting_ends_at__gt=now,
        voting_ends_at__lte=now + timedelta(hours=24),
        reminder_sent_at__isnull=True,
    )
    sent = 0
    for contest in due[:100]:
        try:
            send_voting_reminder(contest)
            sent += 1
        except Exception:
            continue
    return sent


@shared_task
def send_match_meeting_reminders():
    """Send a 15-minute reminder once for agreed Circle Match meetings."""
    from datetime import timedelta
    from django.utils import timezone
    from core.models import CircleMatchMeeting
    from core.utils.notifications import _send_and_log_email

    now = timezone.now()
    due = CircleMatchMeeting.objects.select_related(
        'event', 'connection__requester', 'connection__recipient'
    ).filter(
        status='ACCEPTED',
        reminder_sent_at__isnull=True,
        start_time__gt=now,
        start_time__lte=now + timedelta(minutes=16),
    )
    sent = 0
    for meeting in due[:100]:
        conn = meeting.connection
        recipients = [u.email for u in (conn.requester, conn.recipient) if u and u.email]
        if not recipients:
            continue
        try:
            _send_and_log_email(
                f'Meet in 15 minutes at {meeting.event.title}',
                f'Your Circle Match meeting is at {meeting.place}. Open Circle Match to find each other.',
                recipients,
            )
            meeting.reminder_sent_at = timezone.now()
            meeting.save(update_fields=['reminder_sent_at'])
            sent += 1
        except Exception:
            continue
    return sent
