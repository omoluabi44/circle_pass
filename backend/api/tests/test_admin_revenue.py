"""Platform revenue by reporting period, and total event visits.

The 5% ticketing fee is shown split as Nomba's 1.4% processing fee and
CirclePass's 3.6% share. Fees the organizer absorbed still count, even though
they are not stored on the order; free tickets never carry a fee.
"""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import (
    Event, Order, OrganizerProfile, Payment, User,
)


class AdminRevenueTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='revadmin', email='revadmin@example.com',
            password='password', role='ADMIN', is_staff=True,
        )
        org_user = User.objects.create_user(
            username='revorg', email='revorg@example.com',
            password='password', role='ORGANIZER',
        )
        self.organizer, _ = OrganizerProfile.objects.get_or_create(
            user=org_user, defaults={'company_name': 'Revenue Org'},
        )
        self.event = Event.objects.create(
            organizer=self.organizer, title='Revenue Event',
            slug='revenue-event', capacity=100,
            start_time=timezone.now(), end_time=timezone.now(),
            status='PUBLISHED', page_views=120,
        )
        self.past_event = Event.objects.create(
            organizer=self.organizer, title='Past Event',
            slug='past-event', capacity=100,
            start_time=timezone.now() - timedelta(days=200),
            end_time=timezone.now() - timedelta(days=200),
            status='COMPLETED', page_views=45,
        )

        self.client_api = APIClient()
        self.client_api.force_authenticate(user=self.admin)
        self.revenue_url = reverse('admin_revenue')

    def _order(self, *, subtotal, fee, total, status='COMPLETED', created_at=None, paid=True):
        order = Order.objects.create(
            event=self.event, guest_name='Buyer', guest_email='buyer@example.com',
            subtotal=subtotal, fee_amount=fee, total_amount=total, status=status,
        )
        if paid and total > 0:
            Payment.objects.create(
                order=order, reference=f'REF-{order.pk}', amount=total,
                status='SUCCESS', provider='NOMBA', paid_at=timezone.now(),
            )
        if created_at is not None:
            Order.objects.filter(pk=order.pk).update(created_at=created_at)
        return order

    def _sales(self):
        # Buyer pays the fee: order stores it (5,000 kobo).
        self._order(subtotal=100000, fee=5000, total=105000)
        # Organizer absorbs the fee: order stores 0, platform still keeps 5%.
        self._order(subtotal=100000, fee=0, total=100000)
        # Free ticket: no fee, no Nomba charge.
        self._order(subtotal=0, fee=0, total=0)
        # Abandoned order: never counted.
        self._order(subtotal=50000, fee=2500, total=52500, status='PENDING')

    # ── Split ──────────────────────────────────────────────────────────────
    def test_all_time_split(self):
        self._sales()

        response = self.client_api.get(self.revenue_url, {'period': 'all'})

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['label'], 'All time')
        self.assertEqual(response.data['paid_orders'], 2)
        # 5,000 (buyer-paid) + 5% of 100,000 (absorbed)
        self.assertEqual(response.data['total_fees'], 10000)
        self.assertEqual(response.data['gross_sales'], 205000)
        self.assertEqual(response.data['nomba_fees'], 2800)
        self.assertEqual(response.data['circlepass_fees'], 7200)
        self.assertEqual(response.data['nomba_percent'], 1.4)
        self.assertEqual(response.data['circlepass_percent'], 3.6)

    def test_overview_uses_the_same_total(self):
        self._sales()

        response = self.client_api.get(reverse('admin_overview'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['platform_revenue'], 10000)

    # ── Reporting periods ──────────────────────────────────────────────────
    def test_daily_only_counts_today(self):
        self._sales()
        old_order = self._order(subtotal=200000, fee=10000, total=210000)
        Order.objects.filter(pk=old_order.pk).update(
            created_at=timezone.now() - timedelta(days=2),
        )

        response = self.client_api.get(self.revenue_url, {'period': 'daily'})

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['total_fees'], 10000)

    def test_custom_range_is_inclusive(self):
        self._sales()
        today = datetime.now(ZoneInfo('Africa/Lagos')).date()
        response = self.client_api.get(self.revenue_url, {
            'period': 'custom',
            'start': str(today),
            'end': str(today),
        })

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['total_fees'], 10000)
        self.assertIn(today.strftime('%d %b %Y'), response.data['label'])

    def test_custom_range_excludes_older_orders(self):
        self._sales()
        yesterday = datetime.now(ZoneInfo('Africa/Lagos')).date() - timedelta(days=1)
        response = self.client_api.get(self.revenue_url, {
            'period': 'custom',
            'start': str(yesterday),
            'end': str(yesterday),
        })

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['total_fees'], 0)

    def test_custom_range_needs_both_dates(self):
        response = self.client_api.get(self.revenue_url, {'period': 'custom'})
        self.assertEqual(response.status_code, 400)

    def test_custom_range_rejects_end_before_start(self):
        response = self.client_api.get(self.revenue_url, {
            'period': 'custom', 'start': '2026-12-10', 'end': '2026-12-01',
        })
        self.assertEqual(response.status_code, 400)

    def test_unknown_period_is_rejected(self):
        response = self.client_api.get(self.revenue_url, {'period': 'hourly'})
        self.assertEqual(response.status_code, 400)

    def test_non_admins_are_refused(self):
        org_user = self.organizer.user
        client = APIClient()
        client.force_authenticate(user=org_user)

        response = client.get(self.revenue_url, {'period': 'all'})

        self.assertEqual(response.status_code, 403)

    # ── Event visits ───────────────────────────────────────────────────────
    def test_total_event_visits_sums_past_and_present_events(self):
        response = self.client_api.get(reverse('admin_overview'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['total_event_visits'], 165)
