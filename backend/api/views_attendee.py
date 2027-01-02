from rest_framework import generics, permissions, serializers
from rest_framework.views import APIView
from rest_framework.response import Response
from django.utils import timezone
from django.db.models import Q
from core.models import AttendeeProfile, User, Ticket, SavedEvent, FollowedOrganizer, Event, WaitlistEntry, OrderItem
from core.utils.score import score_badge_for

class AttendeeProfileSerializer(serializers.ModelSerializer):
    first_name = serializers.CharField(source='user.first_name', required=False)
    last_name = serializers.CharField(source='user.last_name', required=False)
    email = serializers.EmailField(source='user.email', read_only=True)

    whatsapp_opt_in = serializers.BooleanField(required=False)
    circle_level = serializers.SerializerMethodField()
    circle_points = serializers.SerializerMethodField()
    circle_hidden = serializers.SerializerMethodField()

    class Meta:
        model = AttendeeProfile
        fields = ('first_name', 'last_name', 'email', 'phone_number', 'whatsapp_number', 'whatsapp_opt_in', 'whatsapp_opt_in_at',
                  'circle_level', 'circle_points', 'circle_hidden')
        read_only_fields = ('whatsapp_opt_in_at', 'circle_level', 'circle_points', 'circle_hidden')

    def _badge(self, obj):
        return score_badge_for(obj.user, respect_hide=False)

    def get_circle_level(self, obj):
        return (self._badge(obj) or {}).get('level') or ''

    def get_circle_points(self, obj):
        badge = self._badge(obj)
        return badge.get('points') if badge else None

    def get_circle_hidden(self, obj):
        badge = self._badge(obj)
        return bool(badge and badge.get('hidden'))

    def update(self, instance, validated_data):
        user_data = validated_data.pop('user', {})
        user = instance.user
        
        if 'first_name' in user_data:
            user.first_name = user_data['first_name']
        if 'last_name' in user_data:
            user.last_name = user_data['last_name']
        user.save()

        if 'whatsapp_opt_in' in validated_data:
            instance.whatsapp_opt_in_at = timezone.now() if validated_data.get('whatsapp_opt_in') else None
        return super().update(instance, validated_data)


class AttendeeProfileView(generics.RetrieveUpdateAPIView):
    """
    GET/PATCH /api/attendee/profile/
    Returns or updates the authenticated attendee's profile.
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AttendeeProfileSerializer

    def get_object(self):
        profile, _ = AttendeeProfile.objects.get_or_create(user=self.request.user)
        return profile


class AttendeeDashboardView(APIView):
    """
    GET /api/attendee/dashboard/
    Returns summary metrics and the next upcoming ticket for the attendee dashboard.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        now = timezone.now()

        # Tickets logic: bought with this account, plus guest purchases made with
        # the same email, so a guest who later signs up sees their passes.
        conditions = Q(order__attendee__user=user)
        email = (user.email or '').strip()
        if email:
            conditions |= Q(order__guest_email__iexact=email)
            conditions |= Q(attendee_email__iexact=email)
        tickets = Ticket.objects.filter(
            conditions, status__in=['ISSUED', 'ACTIVE']
        )
        upcoming_tickets = tickets.filter(order__event__start_time__gte=now).select_related('order__event', 'ticket_type').order_by('order__event__start_time')
        
        # Count only the attendee's own upcoming events, not tickets.
        upcoming_count = upcoming_tickets.values('order__event_id').distinct().count()
        next_ticket = upcoming_tickets.first()
        from zoneinfo import ZoneInfo as _ZoneInfo
        lagos_tz = _ZoneInfo('Africa/Lagos')

        def _lagos_str(dt, fmt):
            if not dt:
                return ''
            return timezone.localtime(dt).astimezone(lagos_tz).strftime(fmt)

        next_event_data = None
        if next_ticket:
            ev = next_ticket.order.event
            
            image_url = None
            if ev.cover_image:
                cover_str = str(ev.cover_image)
                if not cover_str.startswith(('http://', 'https://')):
                    if not cover_str.startswith('/'):
                        cover_str = '/media/' + cover_str if not cover_str.startswith('media/') else '/' + cover_str
                image_url = request.build_absolute_uri(cover_str)

            next_event_data = {
                "ticket_id": next_ticket.qr_token or next_ticket.id,
                "title": ev.title,
                "date": _lagos_str(ev.start_time, "%b %d, %Y - %I:%M %p"),
                "location": ev.venue.name if ev.venue else "Online",
                "ticket_type": next_ticket.ticket_type.name or next_ticket.ticket_type.tier,
                "image": image_url
            }

        # Saved events & Followed organizers
        saved_count = SavedEvent.objects.filter(user=user).count()
        following_count = FollowedOrganizer.objects.filter(user=user).count()

        # Suggested events (3 upcoming events)
        suggested = Event.objects.filter(status='PUBLISHED', start_time__gte=now).exclude(
            id__in=tickets.values_list('order__event_id', flat=True)
        ).order_by('start_time')[:3]

        suggested_data = []
        for ev in suggested:
            img = None
            if ev.cover_image:
                cover_str = str(ev.cover_image)
                if not cover_str.startswith(('http://', 'https://')):
                    if not cover_str.startswith('/'):
                        cover_str = '/media/' + cover_str if not cover_str.startswith('media/') else '/' + cover_str
                img = request.build_absolute_uri(cover_str)
            suggested_data.append({
                "id": ev.id,
                "slug": ev.slug,
                "title": ev.title,
                "date": _lagos_str(ev.start_time, "%b %d, %Y"),
                "image": img
            })

        profile = AttendeeProfile.objects.filter(user=user).first()
        first_name = (
            (user.first_name or '').strip()
            or (getattr(profile, 'first_name', '') or '').strip()
            or (user.get_full_name() or '').strip().split(' ')[0]
            or ''
        )

        badge = score_badge_for(user, respect_hide=False)
        return Response({
            "first_name": first_name,
            "circle_level": (badge or {}).get('level') or '',
            "circle_points": (badge or {}).get('points'),
            "circle_hidden": bool(badge and badge.get('hidden')),
            "upcoming_tickets": upcoming_count,
            "saved_events": saved_count,
            "following": following_count,
            "next_event": next_event_data,
            "suggested_events": suggested_data,
            "whatsapp_number": getattr(profile, 'whatsapp_number', '') or '',
            "whatsapp_opt_in": bool(getattr(profile, 'whatsapp_opt_in', False)),
            "waitlist_entries": self._get_waitlist_entries(request, user, now),
            "waitlist_count": self._waitlist_queryset(user).filter(
                status__in=['PENDING', 'ACCEPTED']
            ).count()
        })

    @staticmethod
    def _waitlist_queryset(user):
        """Waitlist requests that belong to this attendee.

        Matches the account link (set when the request was made while signed
        in) as well as the email on the request, so older entries and requests
        made with the same address still show up.
        """
        from django.db.models import Q

        lookup = Q(user=user)
        email = (getattr(user, 'email', '') or '').strip()
        if email:
            lookup |= Q(email__iexact=email)
        return WaitlistEntry.objects.filter(lookup).distinct()

    def _get_waitlist_entries(self, request, user, now):
        from django.db.models import Sum
        entries = (
            self._waitlist_queryset(user)
            .select_related('event', 'ticket_type', 'order')
            .order_by('-created_at')
        )
        waitlist_data = []
        for entry in entries:
            ev = entry.event
            # Auto-sync COMPLETED if linked order is completed
            if entry.status == 'ACCEPTED' and entry.order and entry.order.status == 'COMPLETED':
                entry.status = 'COMPLETED'
                entry.save(update_fields=['status', 'updated_at'])
            # Auto-expire if reservation window has passed
            elif entry.status == 'ACCEPTED' and entry.reserved_until and now > entry.reserved_until:
                entry.status = 'EXPIRED'
                entry.save(update_fields=['status', 'updated_at'])
                if entry.order and entry.order.status == 'PENDING':
                    entry.order.status = 'CANCELLED'
                    entry.order.save(update_fields=['status'])
                if entry.ticket_type:
                    completed_sold = OrderItem.objects.filter(
                        ticket_type=entry.ticket_type,
                        order__status='COMPLETED'
                    ).aggregate(total=Sum('quantity'))['total']
                    sold = max(int(completed_sold or 0), int(entry.ticket_type.quantity_sold or 0))
                    entry.ticket_type.quantity_sold = sold
                    entry.ticket_type.save(update_fields=['quantity_sold'])

            img = None
            if ev and ev.cover_image:
                cover_str = str(ev.cover_image)
                if not cover_str.startswith(('http://', 'https://')):
                    if not cover_str.startswith('/'):
                        cover_str = '/media/' + cover_str if not cover_str.startswith('media/') else '/' + cover_str
                img = request.build_absolute_uri(cover_str)

            checkout_url = None
            if entry.status == 'ACCEPTED' and ev and entry.access_token:
                checkout_url = f"/events/{ev.slug or ev.id}/checkout?waitlist_token={entry.access_token}"

            waitlist_data.append({
                "id": entry.id,
                "event_id": ev.id if ev else None,
                "event_slug": (ev.slug or str(ev.id)) if ev else "",
                "event_title": ev.title if ev else "Event",
                "event_date": ev.start_time.strftime("%b %d, %Y - %I:%M %p") if ev and ev.start_time else "",
                "event_image": img,
                "ticket_type_name": entry.ticket_type.name if entry.ticket_type else "GENERAL ADMISSION",
                "ticket_price": entry.ticket_type.price if entry.ticket_type else 0,
                "quantity": entry.quantity,
                "status": entry.status,
                "access_token": entry.access_token,
                "reserved_until": entry.reserved_until.isoformat() if entry.reserved_until else None,
                "created_at": entry.created_at.isoformat() if entry.created_at else None,
                "checkout_url": checkout_url,
            })
        return waitlist_data
