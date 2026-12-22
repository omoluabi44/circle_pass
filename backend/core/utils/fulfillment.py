"""
Fulfillment logic for completing or failing orders.
Extracted to be reused by checkout, webhook, and verify endpoints.
"""
import logging
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from core.models import Order, Ticket, TicketType, OrganizerWallet, WalletTransaction
from core.utils.qr import generate_secure_qr_token
from core.utils.notifications import send_purchase_receipt, send_organizer_sales_notification

_log = logging.getLogger(__name__)

def fulfill_order(order, payment=None):
    """
    Atomically issue tickets for a completed order.
    Idempotent: if order.status is already COMPLETED, returns existing tickets.
    """
    if order.status == 'COMPLETED':
        return order.tickets.all()

    with transaction.atomic():
        # Lock the order to prevent concurrent fulfillments
        order_fresh = Order.objects.select_for_update().get(pk=order.pk)
        if order_fresh.status == 'COMPLETED':
            return order_fresh.tickets.all()

        tickets = []
        buyer_name = order_fresh.guest_name or (
            order_fresh.attendee.user.get_full_name() if order_fresh.attendee else ''
        )
        buyer_email = order_fresh.guest_email or (
            order_fresh.attendee.user.email if order_fresh.attendee else ''
        )

        # One attendee entry per ticket, grouped by ticket type. Anything not
        # supplied falls back to the buyer (toggle-off behaviour).
        attendees_by_type = {}
        for holder in order_fresh.attendees or []:
            if isinstance(holder, dict):
                attendees_by_type.setdefault(holder.get('ticket_type_id'), []).append(holder)

        # select_related to avoid N+1 queries during loop
        for item in order_fresh.items.select_related('ticket_type').all():
            holders = attendees_by_type.pop(item.ticket_type_id, [])
            for index in range(item.quantity):
                holder = holders[index] if index < len(holders) else None
                if holder:
                    holder_name = (
                        f"{holder.get('first_name', '').strip()} {holder.get('last_name', '').strip()}"
                    ).strip()
                    holder_email = (holder.get('email') or '').strip()
                else:
                    holder_name, holder_email = buyer_name, buyer_email

                ticket = Ticket.objects.create(
                    order=order_fresh,
                    ticket_type=item.ticket_type,
                    attendee_name=holder_name or buyer_name,
                    attendee_email=holder_email or buyer_email,
                    status='ACTIVE',
                    qr_token=generate_secure_qr_token(),
                    issued_at=timezone.now(),
                )
                tickets.append(ticket)
        
        # Atomically increment quantity_sold only upon verified payment / fulfillment
        for item in order_fresh.items.select_related('ticket_type').all():
            TicketType.objects.filter(pk=item.ticket_type_id).update(
                quantity_sold=F('quantity_sold') + item.quantity
            )

        order_fresh.status = 'COMPLETED'
        order_fresh.save(update_fields=['status', 'updated_at'])

        # Credit organizer wallet: 95% of the actual amount Paystack collected.
        # CirclePass keeps its 5% commission, and pays Paystack's 1.5%+100 fee from that 5%.
        # We never credit from pending; funds go straight to available_balance.
        pmt = payment or getattr(order_fresh, 'payment', None)

        # Fall back to order.total_amount if payment object is missing/unlinked.
        # This ensures the wallet is ALWAYS credited as long as money was collected.
        gross_amount = (pmt.amount if pmt and pmt.amount else None) or order_fresh.total_amount

        if gross_amount and gross_amount > 0:
            if order_fresh.fee_amount > 0:
                # Buyer paid the fee. CirclePass takes exactly what was charged as the fee.
                cp_fee = order_fresh.fee_amount
                organizer_credit = gross_amount - cp_fee
                fee_payer = 'paid by buyer'
            else:
                # Organizer absorbed the fee. CirclePass takes 5% of the final payment.
                cp_fee = int(gross_amount * 0.05)
                organizer_credit = gross_amount - cp_fee
                fee_payer = 'paid by you'

            if not pmt:
                _log.warning(
                    f'fulfill_order: Order #{order_fresh.pk} has no payment object. '
                    f'Crediting wallet from order.total_amount ({gross_amount} kobo).'
                )

            wallet, _ = OrganizerWallet.objects.get_or_create(organizer=order_fresh.event.organizer)
            OrganizerWallet.objects.filter(pk=wallet.pk).update(
                available_balance=F('available_balance') + organizer_credit,
                total_earnings=F('total_earnings') + organizer_credit,
            )
            wallet.refresh_from_db()

            WalletTransaction.objects.create(
                wallet=wallet,
                type='CREDIT',
                amount=organizer_credit,
                balance_after=wallet.available_balance,
                reference=f'Order #{order_fresh.pk}',
                description=(
                    f'Ticket sale: ₦{gross_amount / 100:,.2f} paid, '
                    f'₦{cp_fee / 100:,.2f} CirclePass fee ({fee_payer}), '
                    f'you received ₦{organizer_credit / 100:,.2f}'
                ),
            )
        else:
            _log.warning(f'fulfill_order: Order #{order_fresh.pk} has zero gross amount - wallet NOT credited.')

        # Record promoter commission obligations and reserve them against proceeds.
        try:
            from api.views_promoters import record_promoter_commissions
            record_promoter_commissions(order_fresh, tickets)
        except Exception as e:
            _log.error(f"Failed to record promoter commissions for order #{order_fresh.pk}: {e}", exc_info=True)

        # Complete linked waitlist entries if any
        order_fresh.waitlist_entries.filter(status='ACCEPTED').update(status='COMPLETED')

        # Check if sold out to notify organizer
        try:
            from api.tasks import check_sold_out_and_notify
            check_sold_out_and_notify.delay(order_fresh.event_id)
        except Exception:
            pass

        try:
            send_purchase_receipt(order_fresh, tickets)
        except Exception as e:
            _log.error(f"Failed to send purchase receipt for order #{order_fresh.pk}: {e}", exc_info=True)
        try:
            send_organizer_sales_notification(order_fresh, tickets)
        except Exception as e:
            pass

        # Server-side conversion tracking (one order_paid event per order).
        try:
            from core.utils.tracking import record_order_paid
            record_order_paid(order_fresh)
        except Exception:
            pass

    return tickets

def fail_order(order):
    """
    Fail a PENDING order.
    Idempotent.
    """
    with transaction.atomic():
        order_fresh = Order.objects.select_for_update().get(pk=order.pk)
        if order_fresh.status != 'PENDING':
            return  # Already transitioned (maybe to COMPLETED or already FAILED)
        
        # Restore discount redemption usage if applicable
        from core.models import DiscountRedemption
        redemptions = DiscountRedemption.objects.filter(order=order_fresh)
        for red in redemptions:
            discount = red.discount
            discount.usage_count = F('usage_count') - 1
            discount.save(update_fields=['usage_count'])

        order_fresh.status = 'FAILED'
        order_fresh.save(update_fields=['status', 'updated_at'])

        try:
            from core.utils.tracking import record_payment_failed
            record_payment_failed(order_fresh)
        except Exception:
            pass

        # Expire linked waitlist entries if any
        order_fresh.waitlist_entries.filter(status='ACCEPTED').update(status='EXPIRED')
