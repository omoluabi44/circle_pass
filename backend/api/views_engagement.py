"""
Engagement API views: Save Events & Follow Organizers.
Toggle-based endpoints with list views for the attendee dashboard.
"""
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Event, OrganizerProfile, SavedEvent, FollowedOrganizer


class SaveEventToggleView(APIView):
    """
    POST /api/events/<id>/save/
    Toggles save state. If already saved → unsave. Returns { saved: bool }.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            event = Event.objects.get(pk=pk)
        except Event.DoesNotExist:
            return Response(
                {'detail': 'Event not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        saved, created = SavedEvent.objects.get_or_create(
            user=request.user, event=event,
        )

        if not created:
            # Already saved → unsave
            saved.delete()
            return Response({'saved': False, 'detail': 'Event unsaved.'})

        return Response({'saved': True, 'detail': 'Event saved.'}, status=status.HTTP_201_CREATED)


class SavedEventListView(APIView):
    """
    GET /api/saved-events/
    Returns authenticated user's saved events.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from api.serializers import SavedEventSerializer
        saved = SavedEvent.objects.filter(
            user=request.user
        ).select_related(
            'event__organizer', 'event__category', 'event__venue'
        ).prefetch_related('event__ticket_types')

        serializer = SavedEventSerializer(saved, many=True)
        return Response(serializer.data)


class FollowOrganizerToggleView(APIView):
    """
    POST /api/organizers/<id>/follow/
    Toggles follow state. Returns { following: bool }.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            organizer = OrganizerProfile.objects.get(pk=pk)
        except OrganizerProfile.DoesNotExist:
            return Response(
                {'detail': 'Organiser not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        followed, created = FollowedOrganizer.objects.get_or_create(
            user=request.user, organizer=organizer,
        )

        if not created:
            followed.delete()
            return Response({'following': False, 'detail': 'Unfollowed organizer.'})

        return Response({'following': True, 'detail': 'Now following organizer.'}, status=status.HTTP_201_CREATED)


class FollowPreferencesView(APIView):
    """PATCH /api/organizers/<id>/follow-prefs/ - choose what a follow sends you."""
    permission_classes = [permissions.IsAuthenticated]

    def patch(self, request, pk):
        follow = FollowedOrganizer.objects.filter(user=request.user, organizer_id=pk).first()
        if not follow:
            return Response({'detail': 'You are not following this organiser.'}, status=status.HTTP_404_NOT_FOUND)
        for field in ('notify_email', 'notify_in_app', 'notify_whatsapp'):
            if field in request.data:
                setattr(follow, field, bool(request.data.get(field)))
        follow.save(update_fields=['notify_email', 'notify_in_app', 'notify_whatsapp'])
        return Response({
            'following': True,
            'notify_email': follow.notify_email,
            'notify_in_app': follow.notify_in_app,
            'notify_whatsapp': follow.notify_whatsapp,
        })

    def delete(self, request, pk):
        deleted, _ = FollowedOrganizer.objects.filter(user=request.user, organizer_id=pk).delete()
        return Response({'following': False, 'deleted': bool(deleted)})


class FollowUnsubscribeView(APIView):
    """GET/POST /api/follow/unsubscribe/?token=... - stop following one organiser."""
    permission_classes = [permissions.AllowAny]

    def _resolve(self, data):
        from core.utils.follow import read_follow_unsubscribe_token
        token = data.get('token', '')
        parsed = read_follow_unsubscribe_token(token)
        if not parsed:
            return None, None
        user_id, organizer_id = parsed
        return FollowedOrganizer.objects.filter(user_id=user_id, organizer_id=organizer_id).select_related('organizer').first(), organizer_id

    def get(self, request):
        follow, _ = self._resolve(request.query_params)
        if not follow:
            return Response({'detail': 'This unfollow link is invalid or has expired.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response({
            'following': True,
            'organizer_name': follow.organizer.company_name or 'this organiser',
            'organizer_id': follow.organizer_id,
        })

    def post(self, request):
        follow, org_id = self._resolve(request.data)
        if not follow:
            return Response({'detail': 'This unfollow link is invalid or has expired.'}, status=status.HTTP_400_BAD_REQUEST)
        name = follow.organizer.company_name or 'This organiser'
        follow.delete()
        return Response({'following': False, 'organizer_id': org_id, 'organizer_name': name, 'detail': f'You are no longer following {name}.'})


class FollowedOrganizerListView(APIView):
    """
    GET /api/followed-organizers/
    Returns authenticated user's followed organizers.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from api.serializers import FollowedOrganizerSerializer
        followed = FollowedOrganizer.objects.filter(
            user=request.user
        ).select_related('organizer__user')

        serializer = FollowedOrganizerSerializer(followed, many=True)
        return Response(serializer.data)
