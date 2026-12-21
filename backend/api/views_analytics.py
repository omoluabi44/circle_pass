from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db.models import Sum, Count, Q
from django.db.models.functions import TruncDate
from django.utils import timezone
from datetime import timedelta

from api.permissions import IsOrganizerOrAdmin
from core.models import Event, Order, Ticket

class OrganizerAnalyticsView(APIView):
    """
    GET /api/organizer/analytics/
    Returns analytics metrics, 7-day revenue trend, and top events.
    """
    permission_classes = [permissions.IsAuthenticated, IsOrganizerOrAdmin]

    def get(self, request):
        user = request.user
        events = Event.objects.filter(
            Q(organizer__user=user) |
            Q(event_team_members__user=user, event_team_members__status='ACTIVE', event_team_members__role__in=['CO_HOST', 'ORGANIZER_ADMIN'])
        ).distinct()

        # Base tickets and orders
        completed_orders = Order.objects.filter(event__in=events, status='COMPLETED')
        tickets = Ticket.objects.filter(order__in=completed_orders)

        # 1. Total Ticket Volume
        total_tickets = tickets.count()

        # 2. Total Revenue (in kobo - Organizer Net Revenue excluding CirclePass platform fee)
        total_revenue = 0
        for o in completed_orders.select_related('event'):
            net = o.subtotal - o.discount_amount
            if o.event.absorb_fees and net > 0:
                net = int(net * 0.95)
            total_revenue += max(0, net)

        # 3. Avg Check-in Rate + checked-in attendees
        checkins = tickets.filter(status='USED').count()
        checkin_rate = round((checkins / total_tickets) * 100) if total_tickets > 0 else 0

        # 4. Distinct attendees who hold tickets, and those already checked in
        total_attendees = tickets.values('attendee_email').distinct().count()
        checked_in_attendees = tickets.filter(status='USED').values('attendee_email').distinct().count()

        # 5. Revenue Trends (7 days / 30 days / all time)
        from zoneinfo import ZoneInfo
        from django.db.models.functions import TruncMonth
        lagos_tz = ZoneInfo('Africa/Lagos')
        today = timezone.localtime(timezone.now(), lagos_tz).date()
        range_key = (request.query_params.get('range') or '7d').lower()
        if range_key not in ('7d', '30d', 'all'):
            range_key = '7d'
        paid_orders = completed_orders.filter(total_amount__gt=0)

        def _net(order):
            net = order.subtotal - order.discount_amount
            if order.event.absorb_fees and net > 0:
                net = int(net * 0.95)
            return max(0, net)

        trend_data = []
        if range_key == 'all':
            orders_all = list(paid_orders.select_related('event').order_by('created_at'))
            if orders_all:
                start = timezone.localtime(orders_all[0].created_at, lagos_tz).date().replace(day=1)
                months = []
                cursor = start
                while cursor <= today.replace(day=1):
                    months.append(cursor)
                    cursor = (cursor.replace(day=28) + timedelta(days=4)).replace(day=1)
                totals = {m: 0 for m in months}
                for o in orders_all:
                    d = timezone.localtime(o.created_at, lagos_tz).date().replace(day=1)
                    if d in totals:
                        totals[d] += _net(o)
                trend_data = [
                    {"day": m.strftime("%b %y"), "revenue": totals[m]} for m in months
                ]
        else:
            days = 7 if range_key == '7d' else 30
            start_date = today - timedelta(days=days - 1)
            orders_in_range = list(paid_orders.filter(
                created_at__date__gte=start_date
            ).select_related('event'))
            totals = {}
            for o in orders_in_range:
                d = timezone.localtime(o.created_at, lagos_tz).date()
                totals[d] = totals.get(d, 0) + _net(o)
            for i in range(days):
                d = start_date + timedelta(days=i)
                label = d.strftime("%a") if days == 7 else d.strftime("%d %b")
                trend_data.append({"day": label, "revenue": totals.get(d, 0)})

        # 6. Top Performing Events (Top 3 by ticket sales)
        top_events_qs = events.annotate(
            sales=Count('orders__tickets', filter=Q(orders__status='COMPLETED'))
        ).order_by('-sales')[:3]

        top_events = [
            {"name": e.title, "sales": e.sales} for e in top_events_qs if e.sales > 0
        ]

        return Response({
            "metrics": {
                "total_tickets": total_tickets,
                "total_revenue": total_revenue,
                "checkin_rate": checkin_rate,
                "total_attendees": total_attendees,
                "checked_in_attendees": checked_in_attendees,
            },
            "range": range_key,
            "trends": trend_data,
            "top_events": top_events
        })
