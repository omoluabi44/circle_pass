"""Tracking API endpoints (Part 2 item 74 / Attachment B)."""
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Event, Order
from core.utils.tracking import (
    TRACKING_EVENT_SET,
    is_bot_user_agent,
    link_visitor_to_user,
    normalize_source,
    record_tracking_event,
)


class TrackEventView(APIView):
    """POST /api/tracking/events/ - record one anonymous or signed-in event."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        from rest_framework_simplejwt.authentication import JWTAuthentication

        name = str(request.data.get('name') or '').strip()
        if name not in TRACKING_EVENT_SET:
            return Response({'detail': 'Unknown tracking event.'}, status=status.HTTP_400_BAD_REQUEST)

        ua = request.META.get('HTTP_USER_AGENT', '')
        if is_bot_user_agent(ua):
            return Response({'recorded': False, 'reason': 'bot'}, status=status.HTTP_200_OK)

        user = None
        try:
            auth_result = JWTAuthentication().authenticate(request)
            if auth_result:
                user = auth_result[0]
        except Exception:
            user = None

        event = None
        event_id = request.data.get('event_id')
        if event_id not in (None, ''):
            try:
                event = Event.objects.filter(pk=int(event_id)).only('id', 'organizer_id').first()
            except (ValueError, TypeError):
                event = None

        order = None
        order_id = request.data.get('order_id')
        if order_id not in (None, ''):
            try:
                order = Order.objects.filter(pk=int(order_id)).only('id', 'event_id').first()
            except (ValueError, TypeError):
                order = None

        metadata = request.data.get('metadata')
        if not isinstance(metadata, dict):
            metadata = {}

        source_raw = request.data.get('source') or request.query_params.get('src') or ''
        referrer = request.data.get('referrer') or request.META.get('HTTP_REFERER') or ''
        campaign = request.data.get('campaign') or request.query_params.get('c') or ''

        recorded = record_tracking_event(
            request,
            name,
            event=event,
            user=user,
            order=order,
            visitor_id=str(request.data.get('visitor_id') or ''),
            session_id=str(request.data.get('session_id') or ''),
            device_type=str(request.data.get('device_type') or ''),
            source=str(source_raw),
            campaign=str(campaign),
            path=str(request.data.get('path') or ''),
            referrer=str(referrer),
            metadata=metadata,
        )
        return Response(
            {'recorded': bool(recorded), 'source': normalize_source(str(source_raw), str(referrer))},
            status=status.HTTP_200_OK,
        )


class IdentifyVisitorView(APIView):
    """POST /api/tracking/identify/ - link anonymous visitor ID to the account."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        visitor_id = str(request.data.get('visitor_id') or '').strip()
        if not visitor_id:
            return Response({'detail': 'visitor_id is required.'}, status=status.HTTP_400_BAD_REQUEST)
        link_visitor_to_user(visitor_id, request.user)
        return Response({'linked': True}, status=status.HTTP_200_OK)
