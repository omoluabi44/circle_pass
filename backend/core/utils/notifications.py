import logging
from django.core.mail import send_mail
from django.conf import settings
from django.utils import timezone
from core.models import EmailLog, Order

logger = logging.getLogger(__name__)

def _send_and_log_email(subject, message, recipient_list, from_email=None, html_message=None):
    if from_email is None:
        from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com')
        
    for recipient in recipient_list:
        try:
            kwargs = {'fail_silently': False}
            if html_message:
                kwargs['html_message'] = html_message
            send_mail(
                subject,
                message,
                from_email,
                [recipient],
                **kwargs,
            )
            EmailLog.objects.create(
                recipient=recipient,
                subject=subject,
                status='Sent'
            )
        except Exception as e:
            logger.error(f"Failed to send email to {recipient}: {e}", exc_info=True)
            EmailLog.objects.create(
                recipient=recipient,
                subject=subject,
                status='Failed'
            )

def group_tickets_by_recipient(tickets, buyer_email=''):
    """Group tickets by the email address each one should be delivered to.

    Tickets issued to a named attendee go to that attendee's email; anything
    without one falls back to the buyer (toggle-off / legacy orders).
    """
    buyer_email = (buyer_email or '').strip().lower()
    groups = {}
    for ticket in tickets:
        email = (getattr(ticket, 'attendee_email', '') or '').strip().lower() or buyer_email
        if not email:
            continue
        groups.setdefault(email, []).append(ticket)
    return groups


def _send_ticket_email(order, tickets, recipient, name):
    """Render and send the digital-ticket email to a single recipient."""
    from django.template.loader import render_to_string

    recipient = (recipient or '').strip().lower()
    if not recipient or not tickets:
        return

    subject = f"Your Tickets for {order.event.title}"
    first_name = (name or 'there').split(' ')[0] or 'there'
    order_number = f"CP-{str(order.id).zfill(8)}"

    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    buyer_email = (
        order.guest_email or (order.attendee.user.email if order.attendee else '')
    )
    is_buyer = (buyer_email or '').strip().lower() == recipient
    is_guest = not order.attendee or not is_buyer

    if is_buyer and not is_guest:
        ticket_link = f"{frontend_url}/dashboard/tickets"
    else:
        ticket_link = f"{frontend_url}/t/{tickets[0].qr_token}"

    signup_link = f"{frontend_url}/register?email={recipient}"
    event = order.event

    # Format location string
    if getattr(event, 'is_online', False):
        event_location = "Online Event"
    elif getattr(event, 'venue', None) and event.venue.name:
        if getattr(event, 'city', None):
            event_location = f"{event.venue.name}, {event.city}"
        else:
            event_location = event.venue.name
    elif getattr(event, 'location_name', None):
        if getattr(event, 'city', None):
            event_location = f"{event.location_name}, {event.city}"
        else:
            event_location = event.location_name
    elif getattr(event, 'city', None):
        if getattr(event, 'country', None):
            event_location = f"{event.city}, {event.country}"
        else:
            event_location = event.city
    else:
        event_location = "Location TBA"

    cover_image_url = getattr(event, 'cover_image', None)
    if cover_image_url and not str(cover_image_url).startswith(('http://', 'https://')):
        base_api = getattr(settings, 'API_BASE_URL', 'https://api.thecirclepass.com')
        if not str(cover_image_url).startswith('/'):
            cover_image_url = f"{base_api}/media/{cover_image_url}"
        else:
            cover_image_url = f"{base_api}{cover_image_url}"

    meeting_link = ''
    meeting_platform = ''
    meeting_passcode = ''
    meeting_notes = ''
    try:
        from core.utils.meeting import is_link_released
        if getattr(event, 'is_online', False) and is_link_released(event):
            meeting_link = event.meeting_link or ''
            meeting_platform = event.meeting_platform or ''
            meeting_passcode = event.meeting_passcode or ''
            meeting_notes = event.meeting_notes or ''
    except Exception:
        pass

    context = {
        'meeting_link': meeting_link,
        'meeting_platform': meeting_platform,
        'meeting_passcode': meeting_passcode,
        'meeting_notes': meeting_notes,
        'first_name': first_name,
        'name': name,
        'email': recipient,
        'order_number': order_number,
        'ticket_link': ticket_link,
        'is_guest': is_guest,
        'signup_link': signup_link,
        'event': event,
        'event_location': event_location,
        'cover_image_url': cover_image_url,
        'tickets': tickets,
        'frontend_url': frontend_url,
    }

    message = f"""Hello {first_name},

Thank you for purchasing your ticket with CirclePass. Your ticket has been successfully confirmed.

Your Ticket Details
Name: {name}
Email: {recipient}
Order Number: {order_number}

You can view and download your digital ticket QR code anytime by clicking the link below:
{ticket_link}
{chr(10) + 'Joining link (' + (meeting_platform or 'Online') + '): ' + meeting_link + chr(10) + (('Passcode: ' + meeting_passcode + chr(10)) if meeting_passcode else '') if meeting_link else ''}
The CirclePass Team"""

    try:
        html_message = render_to_string('email/order_receipt.html', context)
        send_mail(
            subject,
            message,
            getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com'),
            [recipient],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Sent')
    except Exception as e:
        logger.error(f"Failed to send email to {recipient}: {e}")
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Failed')


def send_purchase_receipt(order, tickets):
    """
    Sends each digital ticket only to the email address it was issued to.

    When no per-attendee emails were supplied (toggle off), every ticket is
    issued to the buyer and they receive a single email. When tickets were
    bought for other people, those people are the only recipients - the buyer
    does not get a copy.
    """
    if not tickets:
        return

    buyer_email = (
        order.guest_email or (order.attendee.user.email if order.attendee else '')
    )
    buyer_email = (buyer_email or '').strip().lower()
    if not buyer_email:
        return

    groups = group_tickets_by_recipient(tickets, buyer_email)

    for recipient, group in groups.items():
        holder_name = next(
            (t.attendee_name for t in group if getattr(t, 'attendee_name', '')), ''
        )
        name = holder_name or order.guest_name or (
            order.attendee.user.get_full_name() if order.attendee else ''
        ) or 'Guest'
        _send_ticket_email(order, group, recipient, name)

def event_notification_recipient(event, organizer=None):
    """Where event-scoped notifications go.

    Each event can name its own inbox, which keeps e.g. a festival and a
    workshop out of the same mailbox. Falls back to the organizer's contact
    email (or sign-in email) for events created before the field existed.
    """
    if event is None:
        return None
    email = (getattr(event, 'notification_email', '') or '').strip()
    if email:
        return email
    organizer = organizer or getattr(event, 'organizer', None)
    if not organizer:
        return None
    return (organizer.contact_email or '').strip() or (
        organizer.user.email if organizer.user_id else None
    )


def send_organizer_sales_notification(order, tickets):
    """
    Notifies the organizer that tickets have been purchased for their event,
    respecting their sales_notifications preference.

    One order produces one "new sale" email, ever. A ticket that is re-sent
    because the buyer never received it is not a new sale, so re-running this
    for the same order does nothing.
    """
    if getattr(order, 'organizer_sale_notified_at', None):
        logger.info(
            "Skipping sales notification for order %s: already sent at %s.",
            order.id, order.organizer_sale_notified_at,
        )
        return
    if getattr(order, 'status', '') != 'COMPLETED':
        return

    organizer = getattr(order.event, 'organizer', None)
    if not organizer:
        return

    # Check notification preference (default True)
    if not getattr(organizer, 'sales_notifications', True):
        logger.info(f"Skipping sales notification for organizer {organizer.id}: sales_notifications is disabled.")
        return

    recipient = event_notification_recipient(order.event, organizer)
    if not recipient:
        return

    event = order.event
    event_title = event.title
    total_qty = sum(item.quantity for item in order.items.all()) or len(tickets)
    amount_in_naira = (order.total_amount or 0) / 100
    gross_amount_formatted = f"₦{amount_in_naira:,.2f}" if amount_in_naira > 0 else "Free (₦0)"
    buyer_name = order.guest_name or (order.attendee.user.get_full_name() if order.attendee else 'A guest attendee')
    buyer_email = order.guest_email or (order.attendee.user.email if order.attendee else '')
    order_number = f"CP-{str(order.id).zfill(8)}"
    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    dashboard_url = f"{frontend_url}/organizer/events/{event.id}/overview"

    subject = f"New Ticket Sale! {total_qty} ticket{'s' if total_qty != 1 else ''} sold for {event_title}"

    message = f"""Hello {organizer.company_name or 'Organizer'},

Great news! You have a new ticket sale for "{event_title}".

Order Details:
Order Number: {order_number}
Buyer: {buyer_name} ({buyer_email})
Tickets Sold: {total_qty}
Total Amount: {gross_amount_formatted}

You can view your real-time sales and attendee list in your Organizer Dashboard:
{dashboard_url}

Keep up the great work!
The CirclePass Team
"""

    html_message = f"""
    <div style="font-family: 'Roboto', Arial, sans-serif; background-color: #f9fafb; padding: 40px 20px; color: #111827;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; border: 1px solid #e5e7eb; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
        <div style="background-color: #6366f1; padding: 32px 24px; text-align: center; color: #ffffff;">
          <h1 style="margin: 0; font-family: 'Fredoka', Arial, sans-serif; font-size: 26px; font-weight: 700;">New Ticket Sale! 🎉</h1>
          <p style="margin: 8px 0 0 0; font-size: 15px; opacity: 0.9;">You just sold tickets for <strong>{event_title}</strong></p>
        </div>
        <div style="padding: 32px 24px;">
          <p style="font-size: 16px; margin-top: 0;">Hi <strong>{organizer.company_name or 'Organizer'}</strong>,</p>
          <p style="font-size: 15px; color: #4b5563; line-height: 1.6;">A new order was just confirmed on CirclePass. Here is a quick summary:</p>
          
          <div style="background-color: #f3f4f6; border-radius: 12px; padding: 20px; margin: 24px 0;">
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <tr>
                <td style="padding: 8px 0; color: #6b7280;">Order ID:</td>
                <td style="padding: 8px 0; font-weight: 600; text-align: right; color: #111827;">{order_number}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #6b7280;">Attendee:</td>
                <td style="padding: 8px 0; font-weight: 600; text-align: right; color: #111827;">{buyer_name}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #6b7280;">Tickets:</td>
                <td style="padding: 8px 0; font-weight: 600; text-align: right; color: #111827;">{total_qty}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #6b7280; border-top: 1px solid #e5e7eb;">Total Amount:</td>
                <td style="padding: 8px 0; font-weight: 700; text-align: right; color: #4f46e5; border-top: 1px solid #e5e7eb; font-size: 16px;">{gross_amount_formatted}</td>
              </tr>
            </table>
          </div>

          <div style="text-align: center; margin: 32px 0 16px 0;">
            <a href="{dashboard_url}" style="background-color: #6366f1; color: #ffffff; padding: 14px 28px; border-radius: 10px; font-weight: 700; text-decoration: none; display: inline-block; font-size: 15px;">View Event Dashboard</a>
          </div>
        </div>
        <div style="background-color: #f9fafb; padding: 20px; text-align: center; font-size: 12px; color: #9ca3af; border-top: 1px solid #f3f4f6;">
          <p style="margin: 0;">You received this because Sales Notifications are enabled in your CirclePass organizer settings.</p>
        </div>
      </div>
    </div>
    """

    try:
        send_mail(
            subject,
            message,
            getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com'),
            [recipient],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Sent')
        Order.objects.filter(pk=order.pk).update(
            organizer_sale_notified_at=timezone.now()
        )
        order.organizer_sale_notified_at = timezone.now()
    except Exception as e:
        logger.error(f"Failed to send organizer sales notification to {recipient}: {e}")
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Failed')

def send_event_status_update(event):
    """
    Notifies an organizer that their event has been approved or rejected.
    Uses the event's own notification inbox when it has one.
    """
    recipient = event_notification_recipient(event)
    if not recipient:
        return
    subject = f"Event Status Update: {event.title}"
    
    message = f"Hello {event.organizer.company_name},\n\n"
    message += f"The status of your event '{event.title}' has been updated to: {event.get_status_display()}.\n"
    
    if event.status == 'CHANGES_REQUIRED':
        message += "Please log in to your dashboard to make the necessary changes.\n"
    
    _send_and_log_email(subject, message, [recipient])

def send_organizer_verification_update(organizer_verification):
    """
    Notifies an organizer of their verification status update.
    """
    recipient = organizer_verification.organizer.user.email
    subject = "CirclePass Verification Update"
    
    message = f"Hello {organizer_verification.organizer.company_name},\n\n"
    message += f"Your verification request status has been updated to: {organizer_verification.status}.\n"
    
    _send_and_log_email(subject, message, [recipient])

def send_bank_account_added_email(bank_account):
    """
    Notifies an organizer that a new bank account was added to their profile.
    """
    user = bank_account.organizer.user
    recipient = user.email
    subject = "Your bank account has been added"
    
    frontend_url = settings.FRONTEND_URL if hasattr(settings, 'FRONTEND_URL') else 'https://thecirclepass.com'
    
    first_name = user.first_name or user.username or 'There'
    
    # Mask account number: e.g. "•••• 4821"
    acc_num = bank_account.account_number
    masked_account = f"•••• {acc_num[-4:]}" if len(acc_num) >= 4 else f"•••• {acc_num}"
    
    context = {
        'first_name': first_name,
        'bank_name': bank_account.bank_name,
        'masked_account_number': masked_account,
        'frontend_url': frontend_url,
    }
    
    from django.template.loader import render_to_string
    html_message = render_to_string('email/bank_account_added.html', context)
    
    message = f"Hi {first_name},\n\nGreat news! You've successfully added a new bank account ({bank_account.bank_name}, {masked_account}) to your Circlepass profile."
    
    try:
        send_mail(
            subject,
            message,
            getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com'),
            [recipient],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Sent')
    except Exception as e:
        logger.error(f"Failed to send email to {recipient}: {e}")
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Failed')

def send_event_reminder_email(order, hours=24):
    """Send an upcoming-event reminder to every ticket holder on this order.

    Includes the event name, Lagos time, venue with a map link (or the meeting
    link when released), the ticket QR, dress code and any organiser notes.
    """
    from datetime import timedelta
    from urllib.parse import quote
    from zoneinfo import ZoneInfo
    from django.utils import timezone
    from django.template.loader import render_to_string
    from core.models import Ticket
    from core.utils.meeting import is_link_released

    event = order.event
    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')

    now = timezone.now()
    try:
        start_local = event.start_time.astimezone(ZoneInfo('Africa/Lagos')) if event.start_time else None
    except Exception:
        start_local = None
    if start_local:
        try:
            from django.utils import timezone as _tz
            start_local = _tz.localtime(event.start_time, ZoneInfo('Africa/Lagos'))
        except Exception:
            pass
        when_text = start_local.strftime('%a, %d %b %Y, %I:%M %p').replace(' 0', ' ')
        if event.end_time:
            try:
                end_local = timezone.localtime(event.end_time, ZoneInfo('Africa/Lagos'))
                when_text += ' - ' + end_local.strftime('%I:%M %p').replace(' 0', ' ')
            except Exception:
                pass
        when_text += ' (WAT)'
    else:
        when_text = 'Date to be announced'

    if event.is_online:
        venue_text = event.meeting_platform or 'Online event'
        map_url = ''
    else:
        venue_name = (event.venue.name if event.venue_id else '') or event.location_name or ''
        venue_address = (event.venue.location if event.venue_id else '') or ''
        venue_text = ', '.join([part.strip() for part in [venue_name, venue_address] if part and part.strip()]) or 'Venue to be announced'
        map_url = ''
        if event.venue_id and getattr(event.venue, 'latitude', None) and getattr(event.venue, 'longitude', None):
            map_url = f"https://www.google.com/maps/search/?api=1&query={event.venue.latitude},{event.venue.longitude}"
        elif venue_text and venue_text != 'Venue to be announced':
            map_url = f"https://www.google.com/maps/search/?api=1&query={quote(venue_text)}"

    meeting_link = ''
    if event.is_online and is_link_released(event, now):
        meeting_link = (event.meeting_link or '').strip()
        if meeting_link and event.meeting_passcode:
            meeting_link += f" (passcode: {event.meeting_passcode})"

    custom_text = ((event.reminder_3h_text if int(hours) <= 3 else event.reminder_24h_text) or '').strip()
    hours_label = '3 hours' if int(hours) <= 3 else '24 hours'

    # Every distinct ticket holder gets their own QR (falls back to the buyer).
    holders = {}
    for ticket in Ticket.objects.filter(order=order).select_related('ticket_type').order_by('id'):
        email = (ticket.attendee_email or '').strip().lower()
        if not email:
            email = (order.guest_email or (order.attendee.user.email if order.attendee_id and order.attendee.user_id else '') or '').strip().lower()
        if not email:
            continue
        if email not in holders:
            holders[email] = {
                'name': (ticket.attendee_name or order.guest_name or (order.attendee.user.get_full_name() if order.attendee_id else '') or 'There').strip(),
                'qr_token': ticket.qr_token,
                'ticket_type': ticket.ticket_type.name if ticket.ticket_type_id else '',
            }
    if not holders:
        fallback = (order.guest_email or (order.attendee.user.email if order.attendee_id and order.attendee.user_id else '') or '').strip().lower()
        if fallback:
            holders[fallback] = {
                'name': (order.guest_name or (order.attendee.user.get_full_name() if order.attendee_id else '') or 'There').strip(),
                'qr_token': '',
                'ticket_type': '',
            }

    sent = 0
    for email, holder in holders.items():
        name = holder['name'] or 'There'
        first_name = name.split(' ')[0] if name else 'There'
        qr_token = holder['qr_token']
        ticket_url = f"{frontend_url}/t/{qr_token}" if qr_token else f"{frontend_url}/dashboard/tickets"
        qr_url = f"https://api.qrserver.com/v1/create-qr-code/?size=200x200&data={quote(qr_token)}" if qr_token else ''

        subject = f"{event.title} starts in {hours_label}"
        context = {
            'first_name': first_name,
            'event': event,
            'frontend_url': frontend_url,
            'hours': int(hours),
            'hours_label': hours_label,
            'when_text': when_text,
            'venue_text': venue_text,
            'map_url': map_url,
            'meeting_link': meeting_link,
            'dress_code': (event.dress_code or '').strip(),
            'notes': (event.meeting_notes or '').strip() if event.is_online else '',
            'custom_message': custom_text,
            'qr_token': qr_token,
            'qr_url': qr_url,
            'ticket_url': ticket_url,
            'ticket_type': holder['ticket_type'],
        }
        html_message = render_to_string('email/event_reminder.html', context)
        plain_lines = [
            f"Hi {first_name},",
            '',
            f"{event.title} starts in about {hours_label}.",
            '',
            f"When: {when_text}",
            f"Where: {venue_text}",
        ]
        if map_url:
            plain_lines.append(f"Map: {map_url}")
        if meeting_link:
            plain_lines.append(f"Join online: {meeting_link}")
        if context['dress_code']:
            plain_lines.append(f"Dress code: {context['dress_code']}")
        if context['notes']:
            plain_lines.append(f"Notes: {context['notes']}")
        if custom_text:
            plain_lines += ['', custom_text]
        if qr_token:
            plain_lines += ['', f"Your ticket QR: {ticket_url}"]
        plain_lines += ['', 'See you there,', 'CirclePass Team']
        message = '\n'.join(plain_lines)

        try:
            send_mail(
                subject,
                message,
                getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com'),
                [email],
                html_message=html_message,
                fail_silently=False,
            )
            EmailLog.objects.create(recipient=email, subject=subject, status='Sent')
            sent += 1
        except Exception as e:
            logger.error(f"Failed to send reminder email to {email}: {e}")
            EmailLog.objects.create(recipient=email, subject=subject, status='Failed')
    return sent

def send_waitlist_organizer_notification(entry):
    """
    Notifies the organizer whenever a new waitlist request is submitted.
    """
    try:
        organizer = entry.event.organizer
        recipient = event_notification_recipient(entry.event, organizer)
        if not recipient:
            return

        frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
        manage_url = f"{frontend_url}/organizer/events/{entry.event.id}/waitlist"

        subject = f"New Sold Out List Request - {entry.event.title}"
        organizer_name = organizer.company_name or organizer.user.get_full_name() or 'Organizer'
        tier_name = entry.ticket_type.name if entry.ticket_type else 'GENERAL ADMISSION'

        context = {
            'organizer_name': organizer_name,
            'event': entry.event,
            'attendee_name': entry.name or 'Attendee',
            'attendee_email': entry.email,
            'attendee_phone': entry.phone,
            'tier_name': tier_name,
            'quantity': entry.quantity,
            'frontend_url': frontend_url,
            'manage_url': manage_url,
        }

        from django.template.loader import render_to_string
        html_message = render_to_string('email/waitlist_new_request.html', context)
        message = (
            f"Hi {organizer_name},\n\n"
            f"A new attendee ({entry.name or 'Attendee'}, {entry.email}) has joined the sold out list for '{entry.event.title}' "
            f"requesting {entry.quantity}x {tier_name}.\n\n"
            f"Manage sold out list applications here: {manage_url}\n\n"
            f"CirclePass Team"
        )

        send_mail(
            subject,
            message,
            getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com'),
            [recipient],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Sent')
    except Exception as e:
        logger.error(f"Failed to send waitlist organizer notification: {e}")
        if recipient:
            EmailLog.objects.create(recipient=recipient, subject=subject, status='Failed')


def send_waitlist_accepted_notification(entry):
    """
    Notifies an attendee that their waitlist request was approved and tickets are reserved.
    """
    try:
        recipient = entry.email
        if not recipient:
            return

        frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
        event_slug = getattr(entry.event, 'slug', entry.event.id)
        checkout_url = f"{frontend_url}/events/{event_slug}/checkout?waitlist_token={entry.access_token}"

        subject = f"Your Sold Out List Request Was Accepted! - {entry.event.title}"
        attendee_name = entry.name or 'There'
        tier_name = entry.ticket_type.name if entry.ticket_type else 'GENERAL ADMISSION'

        # Format price
        unit_price = entry.ticket_type.price if entry.ticket_type else 0
        total_kobo = unit_price * entry.quantity
        if total_kobo == 0:
            formatted_price = "Free (₦0)"
        else:
            formatted_price = f"₦{(total_kobo / 100):,.2f}"

        # Format expiration
        expires_at_formatted = entry.reserved_until.strftime('%A, %b %d, %Y at %I:%M %p') if entry.reserved_until else 'Within 2 hours'

        context = {
            'attendee_name': attendee_name,
            'event': entry.event,
            'tier_name': tier_name,
            'quantity': entry.quantity,
            'formatted_price': formatted_price,
            'expires_at_formatted': expires_at_formatted,
            'checkout_url': checkout_url,
            'frontend_url': frontend_url,
        }

        from django.template.loader import render_to_string
        html_message = render_to_string('email/waitlist_accepted.html', context)
        message = (
            f"Hi {attendee_name},\n\n"
            f"Great news! Your sold out list request for {entry.event.title} has been accepted!\n"
            f"Reserved: {entry.quantity}x {tier_name}\n"
            f"Total: {formatted_price}\n"
            f"Reserved Until: {expires_at_formatted}\n\n"
            f"Complete your payment now before your reservation expires: {checkout_url}\n\n"
            f"CirclePass Team"
        )

        send_mail(
            subject,
            message,
            getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com'),
            [recipient],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(recipient=recipient, subject=subject, status='Sent')
    except Exception as e:
        logger.error(f"Failed to send waitlist accepted notification: {e}")
        if recipient:
            EmailLog.objects.create(recipient=recipient, subject=subject, status='Failed')


def _admin_recipients():
    from core.models import User
    return list(
        User.objects.filter(role='ADMIN')
        .exclude(email='')
        .values_list('email', flat=True)
    )


PAYOUT_ADMIN_NOTIFICATION_EMAIL = 'thebigcirclebg@gmail.com'


def _payout_friendly_reason(payout):
    """Never put raw provider errors into organiser-facing messages."""
    reason = (getattr(payout, 'failure_reason', '') or '').strip()
    if not reason:
        return "Your payout is delayed. We're on it and will update you shortly."
    lowered = reason.lower()
    if any(token in lowered for token in (
        'transfer initiation failed', 'timeout', 'insufficient', 'provider',
        'gateway', 'network', 'error', 'failed', 'reversed',
    )):
        return "Your payout is delayed. We're on it and will update you shortly."
    return reason


def _payout_email_context(payout, mode='requested'):
    from zoneinfo import ZoneInfo
    from django.utils import timezone as _tz

    wallet = payout.wallet
    organizer = wallet.organizer
    user = getattr(organizer, 'user', None)
    organizer_name = organizer.company_name or (user.get_full_name() if user else '') or (user.email if user else 'Organizer')
    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    amount_kobo = getattr(payout, 'amount', 0) or 0
    bank = getattr(payout, 'bank_account', None)
    bank_display = ''
    if bank is not None:
        bank_display = f"{bank.bank_name} ••••{str(bank.account_number)[-4:]}"
    when = getattr(payout, 'created_at', None) or _tz.now()
    try:
        when = _tz.localtime(when, ZoneInfo('Africa/Lagos'))
    except Exception:
        pass
    date_display = when.strftime('%d %b %Y, %I:%M %p')

    ctx = {
        'frontend_url': frontend_url,
        'organizer_name': organizer_name,
        'amount_display': f"₦{amount_kobo / 100:,.0f}",
        'bank_display': bank_display or 'Payout account',
        'reference': payout.reference,
        'date_display': date_display,
        'status_display': '',
        'reason': '',
        'cta_url': '',
        'cta_label': '',
    }

    if mode == 'requested':
        ctx.update({
            'heading': 'Payout Request Received',
            'subheading': 'A new withdrawal request is waiting for processing.',
            'recipient_name': 'Team',
            'intro_text': f"{organizer_name} has requested a payout from their CirclePass wallet.",
            'cta_url': f"{frontend_url}/admin/payouts",
            'cta_label': 'Review Payout',
            'footer_note': 'You are receiving this because you manage payouts for CirclePass.',
        })
    elif mode == 'successful':
        ctx.update({
            'heading': 'Payout Successful',
            'subheading': 'Your money is on its way.',
            'recipient_name': (user.get_full_name() if user else '') or organizer_name,
            'intro_text': f"Your payout of {ctx['amount_display']} has been processed successfully.",
            'status_display': 'Successful',
            'cta_url': f"{frontend_url}/organizer/payouts",
            'cta_label': 'View Payouts',
            'footer_note': 'Depending on your bank, the funds may take a few minutes to reflect in your account.',
        })
    else:
        ctx.update({
            'heading': 'Payout Failed',
            'subheading': 'We could not complete this payout.',
            'recipient_name': (user.get_full_name() if user else '') or organizer_name,
            'intro_text': f"Your payout of {ctx['amount_display']} did not go through, and the amount has been returned to your available balance.",
            'status_display': 'Failed',
            'reason': _payout_friendly_reason(payout),
            'cta_url': f"{frontend_url}/organizer/wallet",
            'cta_label': 'Check Wallet',
            'footer_note': 'You can request the payout again from your wallet, or reply to support if you need help. We will keep you updated.',
        })
    return ctx


def _send_payout_template(template_name, context, subject, recipient, plain_message):
    from django.template.loader import render_to_string
    try:
        html_message = render_to_string(f'email/{template_name}', context)
    except Exception:
        html_message = None
    _send_and_log_email(subject, plain_message, [recipient], html_message=html_message)


def notify_admins_payout(payout, event_kind='requested'):
    """Email + in-dashboard notification for admins on every payout event.

    event_kind is one of: requested, completed, failed.
    Also sends the organiser a styled Payout Successful / Payout Failed email.
    """
    from core.models import Notification, User

    organizer = payout.wallet.organizer
    organizer_name = organizer.company_name or organizer.user.get_full_name() or organizer.user.email
    amount_display = f"₦{payout.amount / 100:,.0f}"
    labels = {
        'requested': 'Payout requested',
        'completed': 'Payout completed',
        'failed': 'Payout failed',
    }
    label = labels.get(event_kind, 'Payout update')
    title = f"{label}: {organizer_name}"
    message = (
        f"Organizer: {organizer_name}. Event: Wallet withdrawal. "
        f"Amount: {amount_display}. Status: {label}. Reference: {payout.reference}."
    )

    for admin in User.objects.filter(role='ADMIN'):
        try:
            Notification.objects.create(user=admin, type='SYSTEM', title=title, message=message)
        except Exception:
            logger.exception('Failed to create admin payout notification')

    # Payout emails: approval/completion and failure only (Part 4 item 15).
    # The old "Payout Request Received" email is intentionally not sent; the
    # request still appears in the admin payouts list and notification bell.
    admin_recipient = PAYOUT_ADMIN_NOTIFICATION_EMAIL
    if event_kind in ('completed', 'failed'):
        try:
            ctx = _payout_email_context(payout, 'successful' if event_kind == 'completed' else 'failed')
            subject = f"Payout {('Successful' if event_kind == 'completed' else 'Failed')} - {organizer_name}"
            _send_payout_template('payout_base.html', ctx, subject, admin_recipient, message)
        except Exception:
            logger.exception('Failed to email admin payout notification')

    # Organiser confirmation / failure emails.
    organizer_email = ''
    try:
        organizer_email = (organizer.user.email or '').strip().lower()
    except Exception:
        organizer_email = ''
    if organizer_email and event_kind in ('completed', 'failed'):
        try:
            mode = 'successful' if event_kind == 'completed' else 'failed'
            ctx = _payout_email_context(payout, mode)
            subject = (
                f"Payout Successful - {amount_display}"
                if mode == 'successful'
                else f"Payout Failed - {amount_display}"
            )
            plain = (
                ctx.get('intro_text', '') + "\n\n" +
                f"Amount: {amount_display}\nReference: {payout.reference}\n" +
                (f"Reason: {ctx.get('reason')}\n" if ctx.get('reason') else '') +
                "\nCirclePass Team"
            )
            _send_payout_template('payout_base.html', ctx, subject, organizer_email, plain)
        except Exception:
            logger.exception('Failed to email organiser payout update')


def send_checkin_confirmation(ticket, checkin):
    """Short 'You're checked in' email sent on every successful scan."""
    from django.utils import timezone as _tz
    from zoneinfo import ZoneInfo

    order = ticket.order
    event = order.event
    recipient = (ticket.attendee_email or order.guest_email or '').strip().lower()
    if not recipient and order.attendee_id:
        try:
            recipient = (order.attendee.user.email or '').strip().lower()
        except Exception:
            recipient = ''
    if not recipient:
        return

    name = ticket.attendee_name or order.guest_name or (order.attendee.user.get_full_name() if order.attendee_id else '') or 'there'
    first_name = name.split(' ')[0] or 'there'
    scanned = checkin.scanned_at or _tz.now()
    time_str = _tz.localtime(scanned).astimezone(ZoneInfo('Africa/Lagos')).strftime('%I:%M %p').lstrip('0')
    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com')
    pass_link = f"{frontend_url}/t/{ticket.qr_token}"

    subject = f"You're checked in - {event.title}"
    message = (
        f"Hi {first_name},\n\n"
        f"You're checked in for {event.title} at {time_str}.\n"
        f"Show this live pass inside the venue if an usher asks: {pass_link}\n\n"
        f"Enjoy the experience!\nCirclePass Team"
    )
    try:
        when = _tz.localtime(scanned, ZoneInfo('Africa/Lagos')) if hasattr(scanned, 'tzinfo') else scanned
        try:
            when = scanned.astimezone(ZoneInfo('Africa/Lagos'))
        except Exception:
            pass
        checkin_display = when.strftime('%d %b %Y, %I:%M %p')
        start = getattr(event, 'start_time', None)
        if start:
            try:
                start_display = start.astimezone(ZoneInfo('Africa/Lagos')).strftime('%d %b %Y, %I:%M %p')
            except Exception:
                start_display = start.strftime('%d %b %Y, %I:%M %p')
        else:
            start_display = ''
        venue_obj = getattr(event, 'venue', None)
        venue_name = 'Online event' if getattr(event, 'is_online', False) else ((getattr(venue_obj, 'name', '') if venue_obj else '') or getattr(event, 'location_name', '') or 'Venue to be announced')
        cover = getattr(event, 'cover_image', '') or ''
        if cover and not cover.startswith('http'):
            cover = f"{frontend_url}/{cover.lstrip('/')}"
        org = getattr(event, 'organizer', None)
        org_name = (getattr(org, 'company_name', '') if org else '') or ''
        org_logo = (getattr(org, 'logo', '') if org else '') or ''
        if org_logo and not org_logo.startswith('http'):
            org_logo = f"{frontend_url}/{org_logo.lstrip('/')}"
        tier_name = (ticket.ticket_type.name if getattr(ticket, 'ticket_type', None) else '') or ''
        guest_display = ticket.attendee_name or order.guest_name or name
        flyer_html = f'<img src="{cover}" alt="{event.title}" style="width:100%;max-height:240px;object-fit:cover;border-radius:12px;margin:0 0 20px 0;" />' if cover else ''
        org_html = ''
        if org_name:
            logo_img = f'<img src="{org_logo}" alt="{org_name}" style="width:28px;height:28px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:8px;" />' if org_logo else ''
            org_html = f'<p style="margin:14px 0 0 0;font-size:13px;color:#6b7280;">Organised by {logo_img}<strong style="color:#374151;">{org_name}</strong></p>'
        html = f"""<div style="font-family:'Roboto',Arial,sans-serif;background:#f9fafb;padding:32px 16px;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="padding:24px 28px;border-bottom:1px solid #e5e7eb;text-align:center;">
      <a href="{frontend_url}" style="text-decoration:none;font-family:'Fredoka',Arial,sans-serif;font-size:26px;font-weight:600;color:#5046E5;">CirclePass</a>
    </div>
    <div style="padding:28px;">
      <div style="width:64px;height:64px;border-radius:50%;background:#dcfce7;margin:0 auto 14px auto;text-align:center;line-height:64px;font-size:34px;color:#16a34a;">&#10003;</div>
      <h1 style="text-align:center;font-size:24px;color:#111827;margin:0 0 6px 0;">You're checked in</h1>
      <p style="text-align:center;font-size:14px;color:#6b7280;margin:0 0 22px 0;">Checked in at <strong style="color:#111827;">{checkin_display}</strong></p>
      {flyer_html}
      <h2 style="font-size:18px;color:#111827;margin:0 0 4px 0;">{event.title}</h2>
      <p style="font-size:14px;color:#4b5563;margin:0 0 4px 0;">{start_display}</p>
      <p style="font-size:14px;color:#6b7280;margin:0 0 18px 0;">{venue_name}</p>
      <div style="background:#f5f3ff;border:1px solid #ede9fe;border-radius:12px;padding:16px;margin:0 0 18px 0;">
        <p style="margin:0 0 4px 0;font-size:12px;font-weight:700;color:#5046E5;text-transform:uppercase;letter-spacing:0.05em;">Ticket</p>
        <p style="margin:0 0 2px 0;font-size:15px;font-weight:700;color:#111827;">{guest_display}</p>
        <p style="margin:0;font-size:13px;color:#4b5563;">{tier_name.upper() if tier_name else ''}</p>
      </div>
      <div style="text-align:center;margin:0 0 10px 0;">
        <a href="{pass_link}" style="display:inline-block;background:#6366f1;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:10px;">View live pass</a>
      </div>
      <p style="text-align:center;font-size:12px;color:#6b7280;margin:0;">Show this live pass inside the venue if an usher asks.</p>
      {org_html}
      <p style="text-align:center;font-size:12px;color:#9ca3af;margin:22px 0 0 0;">CirclePass - Your Pass to the Next Experience</p>
    </div>
  </div>
</div>"""
        _send_and_log_email(subject, message, [recipient], html_message=html)
    except Exception:
        logger.exception('Failed to send check-in email')


def notify_followers_new_event(event):
    """Email + in-app notification for followers when an organiser publishes a new event."""
    from core.models import FollowedOrganizer, Notification
    from core.utils.email_prefs import is_email_opted_out, unsubscribe_url
    from urllib.parse import quote

    try:
        followers = list(
            FollowedOrganizer.objects.filter(organizer=event.organizer)
            .select_related('user')
            .order_by('id')
        )
    except Exception:
        logger.exception('Could not load followers for new event notification')
        return

    if not followers:
        return

    organizer_name = event.organizer.company_name or 'An organiser you follow'
    frontend_url = getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
    slug = getattr(event, 'slug', '') or ''
    event_url = f"{frontend_url}/e/{slug}?src=follower" if slug else f"{frontend_url}/events"
    start = getattr(event, 'start_time', None)
    try:
        from zoneinfo import ZoneInfo
        start_local = timezone.localtime(start, ZoneInfo('Africa/Lagos')) if start else None
    except Exception:
        start_local = start
    date_display = start_local.strftime('%a %d %b %Y, %I:%M %p').replace(' 0', ' ') if start_local else 'Date to be announced'

    venue = ''
    if getattr(event, 'is_online', False):
        venue = 'Online event'
    else:
        venue_obj = getattr(event, 'venue', None)
        if venue_obj is not None:
            venue = getattr(venue_obj, 'name', '') or ''
        venue = venue or getattr(event, 'location_name', '') or ''

    title = f"New event from {organizer_name}: {event.title}"
    plain = (
        f"Hi there,\n\n"
        f"{organizer_name}, an organiser you follow on CirclePass, just published a new event.\n\n"
        f"{event.title}\n{date_display}\n{venue}\n\n"
        f"See the event: {event_url}\n\n"
        f"Manage who you follow: {frontend_url}/dashboard/following\n"
        f"Unsubscribe from emails: {{unsub}}\n\n"
        f"CirclePass - Your Pass to the Next Experience"
    )

    for follow in followers:
        user = follow.user
        if not user or not user.email:
            continue
        if getattr(follow, 'notify_in_app', True):
            try:
                Notification.objects.create(
                    user=user,
                    type='EVENT',
                    title=title,
                    message=f"{event.title} - {date_display}" + (f" - {venue}" if venue else ""),
                )
            except Exception:
                logger.exception('Could not create follower notification')

        if not getattr(follow, 'notify_email', True):
            continue
        email = (user.email or '').strip()
        if not email or is_email_opted_out(email):
            continue
        first_name = (user.first_name or '').strip() or 'there'
        try:
            from core.utils.follow import follow_unsubscribe_url
            unsub = follow_unsubscribe_url(user.id, event.organizer_id)
        except Exception:
            unsub = unsubscribe_url(email)
        try:
            image_html = ''
            cover = getattr(event, 'cover_image', '') or ''
            if cover:
                img_url = cover if cover.startswith('http') else f"{frontend_url}/{cover.lstrip('/')}"
                image_html = (
                    f'<img src="{img_url}" alt="{event.title}" '
                    f'style="width:100%;max-height:280px;object-fit:cover;border-radius:12px;margin-bottom:20px;" />'
                )
            html = f"""<div style="font-family:'Roboto',Arial,sans-serif;background:#f9fafb;padding:40px 20px;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:40px 32px;border:1px solid #e5e7eb;">
    <div style="text-align:center;margin-bottom:24px;">
      <a href="{frontend_url}" style="text-decoration:none;font-family:'Fredoka',Arial,sans-serif;font-size:28px;font-weight:600;color:#5046E5;">CirclePass</a>
    </div>
    {image_html}
    <h1 style="text-align:center;font-size:22px;font-weight:700;color:#1f2937;margin:0 0 8px 0;">New event from {organizer_name}</h1>
    <p style="color:#1f2937;font-size:15px;margin:0 0 16px 0;line-height:1.6;">Hi {first_name},</p>
    <p style="color:#4b5563;font-size:15px;margin:0 0 20px 0;line-height:1.6;">An organiser you follow just published a new event on CirclePass.</p>
    <div style="background-color:#f5f3ff;border:1px solid #ede9fe;border-radius:12px;padding:20px;margin-bottom:24px;">
      <h3 style="margin:0 0 8px 0;font-size:17px;color:#111827;">{event.title}</h3>
      <p style="margin:0 0 4px 0;font-size:14px;color:#374151;">{date_display}</p>
      <p style="margin:0;font-size:14px;color:#6b7280;">{venue}</p>
    </div>
    <div style="text-align:center;margin-bottom:24px;">
      <a href="{event_url}" style="display:inline-block;background-color:#6366f1;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:14px 28px;border-radius:10px;">View Event</a>
    </div>
    <p style="color:#4b5563;font-size:13px;margin:0 0 18px 0;line-height:1.6;text-align:center;">You are receiving this because you follow {organizer_name}. <a href="{frontend_url}/dashboard/following" style="color:#6366f1;">Manage your follows</a> or <a href="{unsub}" style="color:#6366f1;">unsubscribe</a>.</p>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;line-height:1.6;">CirclePass - Your Pass to the Next Experience<br/>
    <a href="https://x.com/thecirclepass" style="color:#5046E5;text-decoration:none;">X</a> ·
    <a href="https://www.instagram.com/thecircle.pass" style="color:#5046E5;text-decoration:none;">Instagram</a> ·
    <a href="https://www.tiktok.com/@thecirclepass" style="color:#5046E5;text-decoration:none;">TikTok</a><br/>
    Questions? Contact <a href="mailto:support@thecirclepass.com" style="color:#6366f1;text-decoration:none;">support@thecirclepass.com</a></p>
  </div>
</div>"""
            _send_and_log_email(
                f"New event from {organizer_name}: {event.title}",
                plain.format(unsub=unsub),
                [email],
                html_message=html,
            )
        except Exception:
            logger.exception('Failed to send follower new-event email')
