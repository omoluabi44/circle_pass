from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status, viewsets, serializers, permissions
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from djoser.views import UserViewSet
from djoser import utils
from django.contrib.auth.tokens import default_token_generator
from core.models import OrganizerProfile, User
from .serializers import OrganizerProfileSerializer
from .permissions import IsOrganizer, IsAttendee, IsOrganizerOrAdmin, is_admin_user, user_can_manage_event
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny

import logging

logger = logging.getLogger(__name__)


def _get_or_create_google_user(email, role):
    """Fetch or create a user for a Google sign-in without ever raising a 500.

    Usernames are unique (and MySQL's default collation is case-insensitive), so
    the naive ``get_or_create(email=...)`` used to blow up with an IntegrityError
    whenever two different emails shared a local-part (or an account already
    used that username). We retry with a unique suffix in that case.
    """
    from django.db import IntegrityError
    import uuid

    user = User.objects.filter(email__iexact=email).first()
    if user:
        return user, False

    base = (email.split('@')[0] or 'user').strip()[:120]
    for candidate in (base, f"{base}-{uuid.uuid4().hex[:8]}"):
        try:
            return User.objects.create(
                email=email,
                username=candidate,
                role=role,
                is_active=True,
            ), True
        except IntegrityError:
            # Possibly created concurrently, or the username is taken - look again.
            existing = User.objects.filter(email__iexact=email).first()
            if existing:
                return existing, False
            continue

    # Last resort: guaranteed-unique username.
    return User.objects.create(
        email=email,
        username=f"user-{uuid.uuid4().hex[:12]}",
        role=role,
        is_active=True,
    ), True


@api_view(['POST'])
@permission_classes([AllowAny])
def google_auth(request):
    email = request.data.get('email')
    role = request.data.get('role', 'ATTENDEE')
    
    if role not in ['ATTENDEE', 'ORGANIZER']:
        role = 'ATTENDEE'
        
    if not email:
        return Response({"detail": "Email is required"}, status=status.HTTP_400_BAD_REQUEST)

    user, created = _get_or_create_google_user(email, role)

    if created:
        try:
            from api.views_legal import record_signup_consent, client_ip
            record_signup_consent(
                user,
                context='google_signup',
                version='2026-12',
                ip_address=client_ip(request),
            )
        except Exception:
            pass

    # A user was found by email but an earlier sign-in may have failed before the
    # account was fully set up, so fall through to the normalisation below.
    
    # If the user registered manually but didn't verify their email,
    # and then logs in via Google, Google has verified their email. So activate them automatically!
    if not created and getattr(user, 'is_suspended', False):
        return Response(
            {'detail': 'This account has been suspended. Contact support@thecirclepass.com for help.'},
            status=403,
        )

    needs_save = False
    if not created:
        if not user.is_active:
            user.is_active = True
            needs_save = True
        if role == 'ORGANIZER' and user.role == 'ATTENDEE':
            user.role = 'ORGANIZER'
            needs_save = True

    # Store the Google account holder's name as the user's personal name. Payout
    # bank-account validation checks this (the person's legal name) before the
    # organization name, so it must be populated for Google sign-ins.
    google_name = (request.data.get('name') or '').strip()
    if google_name and not (user.first_name or user.last_name):
        parts = google_name.split(None, 1)
        user.first_name = parts[0][:150]
        user.last_name = (parts[1] if len(parts) > 1 else '')[:150]
        needs_save = True

    if needs_save:
        user.save()

    # Ensure organizer dependencies exist if role is ORGANIZER
    if user.role == 'ORGANIZER':
        from core.models import OrganizerProfile, OrganizerWallet, OrganizerVerification
        org_profile, _ = OrganizerProfile.objects.get_or_create(
            user=user,
            defaults={'company_name': f"{user.username} Events"}
        )
        OrganizerWallet.objects.get_or_create(organizer=org_profile)
        OrganizerVerification.objects.get_or_create(organizer=org_profile)
    
    try:
        from api.views_auth import is_admin_two_factor_required, issue_admin_two_factor
        if is_admin_two_factor_required(user):
            sent = issue_admin_two_factor(user)
            return Response({
                'two_factor_required': True,
                'email': user.email,
                'code_sent': sent,
                'detail': 'We sent a 6-digit code to your email. Enter it to finish signing in.' if sent else 'We could not send the code email.',
            })
    except Exception:
        pass

    refresh = RefreshToken.for_user(user)
    return Response({
        'id': user.id,
        'email': user.email,
        'username': user.username,
        'role': user.role,
        'access': str(refresh.access_token),
        'refresh': str(refresh),
    })

from rest_framework.decorators import action
import random
from core.models import EmailVerificationCode
from rest_framework.throttling import ScopedRateThrottle


class RegistrationRateThrottle(ScopedRateThrottle):
    """Caps signups per IP; keeps bots from mass-creating accounts."""

    def allow_request(self, request, view):
        view.throttle_scope = 'registration'
        return super().allow_request(request, view)


class CustomUserViewSet(UserViewSet):
    def get_throttles(self):
        if self.action in ('create', 'resend_activation'):
            return [RegistrationRateThrottle()]
        return super().get_throttles()

    def _generate_code(self, user):
        """Issue a fresh 4-digit code, replacing any previous one.

        The row is recreated rather than updated: ``created_at`` is
        ``auto_now_add`` and drives ``is_expired()``, so reusing the old row
        would hand out a code that is already expired.
        """
        code = str(random.randint(1000, 9999))
        EmailVerificationCode.objects.filter(user=user).delete()
        EmailVerificationCode.objects.create(user=user, code=code)
        return code

    def create(self, request, *args, **kwargs):
        # Keep the user table free of accounts that never verified. Runs on the
        # signup path so no scheduler is required.
        from api.spam_guard import purge_stale_unverified_users
        purge_stale_unverified_users()

        email = request.data.get('email')
        if email:
            try:
                # If the user exists but hasn't verified their email yet,
                # delete the stale account so they can cleanly re-register
                # with fresh details (like fixing a typo'd password).
                user = User.objects.get(email=email)
                if not user.is_active:
                    user.delete()
            except User.DoesNotExist:
                pass
                
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer, *args, **kwargs):
        user = serializer.save(*args, **kwargs)
        self._generate_code(user)

        try:
            accepted = str(self.request.data.get('accepted_terms', '')).lower() in ('true', '1', 'yes', 'on')
            if accepted:
                from api.views_legal import record_signup_consent, client_ip
                record_signup_consent(
                    user,
                    context='registration',
                    version=str(self.request.data.get('terms_version') or '2026-12')[:40],
                    ip_address=client_ip(self.request),
                )
        except Exception:
            pass
        
        from djoser import signals
        from djoser.compat import get_user_email
        from djoser.conf import settings as djoser_settings
        
        signals.user_registered.send(
            sender=self.__class__, user=user, request=self.request
        )

        context = {"user": user}
        to = [get_user_email(user)]
        if djoser_settings.SEND_ACTIVATION_EMAIL:
            djoser_settings.EMAIL.activation(self.request, context).send(to)
        elif djoser_settings.SEND_CONFIRMATION_EMAIL:
            djoser_settings.EMAIL.confirmation(self.request, context).send(to)

    @action(["post"], detail=False)
    def resend_activation(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.get_user(is_active=False)

        from djoser.conf import settings as djoser_settings
        from djoser.compat import get_user_email

        if not djoser_settings.SEND_ACTIVATION_EMAIL:
            return Response(status=status.HTTP_400_BAD_REQUEST)

        if user:
            self._generate_code(user)
            context = {"user": user}
            to = [get_user_email(user)]
            djoser_settings.EMAIL.activation(self.request, context).send(to)

        return Response({"message": "Activation resent"}, status=status.HTTP_200_OK)

    @staticmethod
    def _claim_guest_account(email):
        """Give a guest buyer an account so a password reset can reach them.

        Guest checkout intentionally does not create a user, so "forgot
        password" used to answer "User with given email does not exist" to
        people who had paid for tickets. Only emails that actually appear on an
        order are claimed, and the random password is never shared - the reset
        link is what sets the real one.
        """
        if not email or User.objects.filter(email__iexact=email).exists():
            return

        from core.models import Order
        if not Order.objects.filter(guest_email__iexact=email).exclude(
            status='FAILED'
        ).exists():
            return

        import uuid
        base = (email.split('@')[0] or 'user').strip()[:120] or 'user'
        username, suffix = base, 1
        while User.objects.filter(username__iexact=username).exists():
            suffix += 1
            username = f"{base}-{suffix}"

        user = User(
            email=email, username=username, role='ATTENDEE', is_active=True,
        )
        user.set_password(uuid.uuid4().hex)
        user.save()

    @action(["post"], detail=False)
    def reset_password(self, request, *args, **kwargs):
        email = str(request.data.get("email") or "").strip().lower()
        self._claim_guest_account(email)

        response = super().reset_password(request, *args, **kwargs)
        if response.status_code == 204:
            from django.conf import settings
            # The token used to be returned in the response body, which let
            # anyone reset any account by email. Only reveal it in DEBUG.
            if settings.DEBUG:
                user = User.objects.filter(email__iexact=email).first()
                if user:
                    uid = utils.encode_uid(user.pk)
                    token = default_token_generator.make_token(user)
                    return Response({
                        "message": "Password reset sent",
                        "reset_url": f"https://thecirclepass.com/reset-password/{uid}/{token}",
                    }, status=status.HTTP_200_OK)
            return Response(
                {"message": "If that email has an account, a reset link is on its way."},
                status=status.HTTP_200_OK,
            )
        return response

    @action(["delete", "post"], detail=False, permission_classes=[permissions.IsAuthenticated])
    def delete_account(self, request, *args, **kwargs):
        """Delete the account's personal data while keeping financial records.

        Organisers with events are asked to contact support first so event
        records, payouts and attendee tickets are not orphaned. Attendee
        accounts are anonymised (login disabled) rather than hard-deleted,
        because deleting the user would cascade through AttendeeProfile into
        paid orders and tickets.
        """
        from core.models import Event, SavedEvent, FollowedOrganizer, Notification, WaitlistEntry, AttendeeProfile

        user = request.user
        if Event.objects.filter(organizer__user=user).exists():
            return Response(
                {"detail": "This account manages events. Please contact support@thecirclepass.com to delete it."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from django.db import transaction as db_transaction
        with db_transaction.atomic():
            SavedEvent.objects.filter(user=user).delete()
            FollowedOrganizer.objects.filter(user=user).delete()
            Notification.objects.filter(user=user).delete()
            WaitlistEntry.objects.filter(user=user).delete()
            AttendeeProfile.objects.filter(user=user).update(phone_number="")
            user.email = f"deleted-{user.id}@deleted.circlepass.com"
            user.username = f"deleted-{user.id}"
            user.first_name = ""
            user.last_name = ""
            user.is_active = False
            for attr in ("phone", "phone_number"):
                if hasattr(user, attr):
                    setattr(user, attr, "")
            user.set_unusable_password()
            user.save()
        return Response({"message": "Account successfully deleted."}, status=status.HTTP_200_OK)

class StubView(APIView):
    def get(self, request, *args, **kwargs):
        return Response({"message": "501 Not Implemented"}, status=status.HTTP_501_NOT_IMPLEMENTED)
        
    def post(self, request, *args, **kwargs):
        return Response({"message": "501 Not Implemented"}, status=status.HTTP_501_NOT_IMPLEMENTED)

class OrganizerProfileViewSet(viewsets.ModelViewSet):
    serializer_class = OrganizerProfileSerializer
    permission_classes = [IsOrganizer]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        # Organizer can only see and edit their own profile
        return OrganizerProfile.objects.filter(user=self.request.user)


class OrganizerOnboardingView(APIView):
    """Capture the organizer's full name and phone number after sign-up.

    GET  /api/organizer/profile/onboarding/ -> what the popup needs (and whether
         it is still required).
    POST /api/organizer/profile/onboarding/ -> save both, complete onboarding.

    The full name is written to the user account because payout bank-account
    validation already compares against it, and it is locked from then on.
    """
    permission_classes = [IsOrganizer]

    def _profile(self, request):
        from core.models import OrganizerProfile

        profile, created = OrganizerProfile.objects.get_or_create(
            user=request.user,
            defaults={'company_name': ''},
        )
        return profile

    def get(self, request):
        # Admins can preview the organizer dashboard; never prompt them and
        # never create an organizer profile on their behalf.
        if getattr(request.user, 'role', '') == 'ADMIN':
            return Response({
                'needs_onboarding': False,
                'full_name': (request.user.get_full_name() or '').strip(),
                'phone_number': '',
                'name_locked': bool((request.user.get_full_name() or '').strip()),
            })
        profile = self._profile(request)
        full_name = (request.user.get_full_name() or '').strip()
        return Response({
            'needs_onboarding': not profile.onboarding_completed,
            'full_name': full_name,
            'phone_number': profile.phone_number or '',
            'name_locked': bool(full_name),
        })

    def post(self, request):
        import re

        if getattr(request.user, 'role', '') == 'ADMIN':
            return Response({'error': 'Not available for admin accounts.'}, status=403)
        profile = self._profile(request)
        if profile.onboarding_completed:
            return Response(
                {'error': 'Your profile is already complete.'}, status=400,
            )

        full_name = ' '.join((request.data.get('full_name') or '').split())
        phone_number = re.sub(r'[^0-9+]', '', (request.data.get('phone_number') or ''))

        if not full_name:
            return Response({'error': 'Full name is required.'}, status=400)
        if len(full_name.split()) < 2:
            return Response(
                {'error': 'Enter your first and last name.'}, status=400,
            )

        digits = re.sub(r'\D', '', phone_number)
        if len(digits) < 7 or len(digits) > 15:
            return Response(
                {'error': 'Enter a valid phone number.'}, status=400,
            )

        parts = full_name.split(None, 1)
        user = request.user
        user.first_name = parts[0][:150]
        user.last_name = (parts[1] if len(parts) > 1 else '')[:150]
        user.save(update_fields=['first_name', 'last_name'])

        profile.phone_number = phone_number
        profile.onboarding_completed = True
        profile.save(update_fields=['phone_number', 'onboarding_completed'])

        return Response({
            'needs_onboarding': False,
            'full_name': user.get_full_name(),
            'phone_number': profile.phone_number,
            'name_locked': True,
        })

class PublicOrganizerProfileView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        try:
            profile = OrganizerProfile.objects.get(pk=pk)
        except OrganizerProfile.DoesNotExist:
            return Response({'error': 'Organiser not found'}, status=404)
            
        # Get active events (Upcoming)
        from core.models import Event, FollowedOrganizer
        from django.utils import timezone
        
        events_qs = Event.objects.filter(
            organizer=profile,
            status__in=['PUBLISHED', 'LIVE', 'COMPLETED'],
            visibility='PUBLIC',
            is_hidden=False,
        ).order_by('start_time', 'id')
        upcoming_events = []
        past_events = []
        
        now = timezone.now()
        for e in events_qs:
            event_data = {
                'id': e.id,
                'slug': e.slug,
                'title': e.title,
                'start_time': e.start_time,
                'end_time': e.end_time,
                'is_online': e.is_online,
                'venue_name': (e.venue.name if e.venue_id else '') or e.location_name or ('Online' if e.is_online else 'Venue to be announced'),
            }
            cover = (e.cover_image.url if hasattr(e.cover_image, 'url') else str(e.cover_image)) if e.cover_image else None
            if cover and not cover.startswith(('http://', 'https://')):
                if not cover.startswith('/'):
                    cover = '/media/' + cover if not cover.startswith('media/') else '/' + cover
                cover = request.build_absolute_uri(cover)
            event_data['cover_image'] = cover
            # For simplicity we treat events starting after now as upcoming
            if e.end_time and e.end_time < now:
                event_data['status'] = 'past'
                past_events.append(event_data)
            elif e.status == 'COMPLETED' or (e.start_time and e.start_time < now and not (e.end_time and e.end_time >= now)):
                event_data['status'] = 'past'
                past_events.append(event_data)
            else:
                event_data['status'] = 'upcoming'
                upcoming_events.append(event_data)
                
        is_followed = False
        if request.user.is_authenticated:
            is_followed = FollowedOrganizer.objects.filter(organizer=profile, user=request.user).exists()
            
        follower_count = FollowedOrganizer.objects.filter(organizer=profile).count()

        return Response({
            'id': profile.id,
            'name': profile.company_name,
            'logo': profile.logo,
            'bio': profile.bio,
            'follower_count': follower_count,
            'is_followed': is_followed,
            'is_verified': profile.is_verified,
            'instagram': profile.instagram_handle,
            'website': profile.website,
            'upcoming_events': upcoming_events,
            'past_events': past_events,
        })

from .serializers import OrganizerVerificationSerializer
from core.models import OrganizerVerification

class OrganizerVerificationView(APIView):
    permission_classes = [IsOrganizerOrAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def get_object(self):
        # Gracefully handle Admin users previewing the organizer dashboard
        # by creating a profile if one doesn't exist, or just fetching it.
        profile, _ = OrganizerProfile.objects.get_or_create(user=self.request.user)
        obj, created = OrganizerVerification.objects.get_or_create(organizer=profile)
        return obj

    def get(self, request, *args, **kwargs):
        obj = self.get_object()
        serializer = OrganizerVerificationSerializer(obj)
        return Response(serializer.data)

    def post(self, request, *args, **kwargs):
        obj = self.get_object()
        serializer = OrganizerVerificationSerializer(obj, data=request.data, partial=True)
        if serializer.is_valid():
            # Automatically verify organizers instead of requiring admin approval
            serializer.save(status='Verified')
            obj.organizer.is_verified = True
            obj.organizer.save(update_fields=['is_verified'])
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticatedOrReadOnly, AllowAny
from core.models import Event, EventCategory
from .serializers import EventSerializer, EventCreateUpdateSerializer, EventCategorySerializer
from core.utils.screening import screen_event
from django.db.models import Q, F, ExpressionWrapper, FloatField
from django.db.models.functions import Cos, Sin, ASin, Sqrt, Radians, Power, Coalesce
from django.db.models import Sum, Value, IntegerField

class EventCategoryViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    queryset = EventCategory.objects.all()
    serializer_class = EventCategorySerializer

class EventViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticatedOrReadOnly]
    
    def get_serializer_class(self):
        if self.action in ['create', 'update', 'partial_update']:
            return EventCreateUpdateSerializer
        return EventSerializer

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        
        # Track page views when a specific event is viewed publicly
        slug = request.query_params.get('slug')
        is_public = request.query_params.get('public') == 'true'
        
        if slug and is_public:
            Event.objects.filter(slug=slug).update(page_views=F('page_views') + 1)
            
        return response

    def get_queryset(self):
        from core.utils.lifecycle import auto_complete_events
        from django.utils import timezone
        auto_complete_events()
        user = self.request.user
        is_public = self.request.query_params.get('public') == 'true'
        slug = self.request.query_params.get('slug')
        private_code = (self.request.query_params.get('private_code') or '').strip()
        public_visibility = Q(visibility='PUBLIC')
        if private_code:
            from core.models import PrivateAccessCode as _PAC, PrivateAccessLink as _PAL
            _now = timezone.now()
            _token_event_ids = set(
                _PAL.objects.filter(token=private_code, is_active=True)
                .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=_now))
                .values_list('event_id', flat=True)
            )
            _token_event_ids.update(
                _PAC.objects.filter(code=private_code.upper(), is_active=True)
                .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=_now))
                .values_list('event_id', flat=True)
            )
            public_visibility = public_visibility | Q(visibility='PRIVATE', private_code=private_code)
            if _token_event_ids:
                public_visibility = public_visibility | Q(visibility='PRIVATE', id__in=list(_token_event_ids))
        invite_token = (self.request.query_params.get('invite_token') or '').strip()
        if invite_token:
            from core.models import PrivateInvitation as _PI
            _now = timezone.now()
            invited_event_ids = list(
                _PI.objects.filter(token=invite_token)
                .exclude(status__in=['REVOKED', 'EXPIRED'])
                .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=_now))
                .values_list('event_id', flat=True)
            )
            if invited_event_ids:
                public_visibility = public_visibility | Q(visibility='PRIVATE', id__in=invited_event_ids)
        # Password-protected private event page: return metadata only when looked up
        # by its slug so the event page can show the password gate.
        if slug:
            public_visibility = public_visibility | Q(visibility='PRIVATE', private_password__gt='')

        # Detail actions (retrieve, overview, analytics, update, partial_update, destroy, submit, etc.)
        if getattr(self, 'detail', False) or self.action in ['retrieve', 'overview', 'analytics', 'update', 'partial_update', 'destroy', 'submit']:
            if user.is_authenticated:
                # Personal scope for everyone: events you own or actively help
                # run, plus public events (so any event page still opens).
                # Admins moderate through /api/admin/*, not here.
                from core.models import TeamMember
                return Event.objects.filter(
                    Q(organizer__user=user) |
                    Q(event_team_members__user=user, event_team_members__status='ACTIVE') |
                    (Q(status__in=['PUBLISHED', 'LIVE', 'COMPLETED']) & Q(is_hidden=False) & public_visibility)
                ).distinct()
            return Event.objects.filter(status__in=['PUBLISHED', 'LIVE', 'COMPLETED'], is_hidden=False).filter(public_visibility)

        if user.is_authenticated and not is_public:
            # The organizer workspace is personal: it only ever lists events you
            # own or actively help run. Admins get the platform-wide view in
            # /api/admin/events/, not here.
            from core.models import TeamMember
            qs = Event.objects.filter(
                Q(organizer__user=user) |
                Q(event_team_members__user=user, event_team_members__status='ACTIVE')
            ).distinct().order_by('-id')
        else:
            if user.is_authenticated and (is_admin_user(user) or getattr(user, 'role', '') == 'ORGANIZER'):
                # If public request but authenticated as organizer/admin, let them see public events PLUS their own drafts
                qs = Event.objects.filter(
                    (Q(status__in=['PUBLISHED', 'LIVE', 'COMPLETED']) & Q(is_hidden=False) & public_visibility) | Q(organizer__user=user)
                ).order_by(F('start_time').asc(nulls_last=True), 'id')
            else:
                qs = Event.objects.filter(status__in=['PUBLISHED', 'LIVE', 'COMPLETED'], is_hidden=False).filter(public_visibility).order_by(
                    F('start_time').asc(nulls_last=True), 'id'
                )

        # Simple Filtering & Searching
        q = self.request.query_params.get('q', None)
        category_slug = self.request.query_params.get('category', None)
        is_online = self.request.query_params.get('is_online', None)
        slug = self.request.query_params.get('slug', None)

        if q:
            qs = qs.filter(
                Q(title__icontains=q) | 
                Q(description__icontains=q) |
                Q(venue__name__icontains=q) |
                Q(venue__location__icontains=q)
            )
        
        if category_slug:
            qs = qs.filter(category__slug=category_slug)
            
        if slug:
            from django.db.models import Q as _Q
            alias_ids = Event.objects.filter(slug_aliases__old_slug=slug).values_list('id', flat=True)
            qs = qs.filter(_Q(slug=slug) | _Q(id__in=list(alias_ids)))
            
        if is_online is not None:
            is_online_bool = is_online.lower() == 'true'
            qs = qs.filter(is_online=is_online_bool)

        tag = self.request.query_params.get('tag', None)
        if tag:
            qs = qs.filter(tags__contains=[tag.strip()])

        upcoming = self.request.query_params.get('upcoming', None)
        if upcoming and upcoming.lower() == 'true':
            from django.utils import timezone
            # "Upcoming" means not ended yet (Part 2 item 5).
            qs = qs.filter(end_time__gte=timezone.now())

        location = self.request.query_params.get('location', None)
        if location and location.lower() != 'any':
            qs = qs.filter(venue__location__icontains=location)
            
        date_param = self.request.query_params.get('date', None)
        if date_param and date_param.lower() != 'any':
            from django.utils import timezone
            import datetime
            now = timezone.now()
            
            if date_param == 'today':
                qs = qs.filter(start_time__date=now.date())
            elif date_param == 'this_weekend':
                weekday = now.weekday()
                if weekday == 4:
                    friday = now
                elif weekday == 5:
                    friday = now - datetime.timedelta(days=1)
                elif weekday == 6:
                    friday = now - datetime.timedelta(days=2)
                else:
                    friday = now + datetime.timedelta(days=(4 - weekday))
                
                friday = friday.replace(hour=0, minute=0, second=0, microsecond=0)
                sunday = friday + datetime.timedelta(days=2)
                sunday = sunday.replace(hour=23, minute=59, second=59, microsecond=999999)
                qs = qs.filter(start_time__gte=friday, start_time__lte=sunday)
            elif date_param == 'this_month':
                qs = qs.filter(start_time__year=now.year, start_time__month=now.month)
            elif date_param == 'past':
                qs = qs.filter(start_time__lt=now)

        # Location-based Radius Search (Haversine formula in km)
        lat_param = self.request.query_params.get('lat', None)
        lng_param = self.request.query_params.get('lng', None)
        radius_param = self.request.query_params.get('radius', 50) # default 50km

        if lat_param and lng_param:
            try:
                lat = float(lat_param)
                lng = float(lng_param)
                radius = float(radius_param)

                lat_rad = Radians(lat)
                lng_rad = Radians(lng)
                v_lat_rad = Radians('venue__latitude')
                v_lng_rad = Radians('venue__longitude')

                dlat = v_lat_rad - lat_rad
                dlng = v_lng_rad - lng_rad

                a = Power(Sin(dlat / 2.0), 2) + Cos(lat_rad) * Cos(v_lat_rad) * Power(Sin(dlng / 2.0), 2)
                c = 2 * ASin(Sqrt(a))
                distance = 6371.0 * c # Earth radius in km

                qs = qs.exclude(venue__latitude__isnull=True, venue__longitude__isnull=True)
                qs = qs.annotate(distance=ExpressionWrapper(distance, output_field=FloatField()))
                qs = qs.filter(distance__lte=radius).order_by('distance')
            except ValueError:
                pass # ignore invalid lat/lng/radius

        ordering_param = self.request.query_params.get('ordering', '').strip().lower()
        if ordering_param in ('trending', 'most_purchased'):
            from datetime import timedelta
            seven_days_ago = timezone.now() - timedelta(days=7)
            qs = qs.annotate(
                tickets_sold_total=Coalesce(
                    Sum(
                        'orders__items__quantity',
                        filter=Q(orders__status='COMPLETED')
                    ),
                    Value(0),
                    output_field=IntegerField()
                ),
                tickets_sold_7d=Coalesce(
                    Sum(
                        'orders__items__quantity',
                        filter=Q(orders__status='COMPLETED', orders__created_at__gte=seven_days_ago)
                    ),
                    Value(0),
                    output_field=IntegerField()
                )
            ).order_by('-tickets_sold_7d', '-page_views', '-id')
        elif ordering_param == 'most_visited':
            qs = qs.annotate(
                tickets_sold_total=Coalesce(
                    Sum(
                        'orders__items__quantity',
                        filter=Q(orders__status='COMPLETED')
                    ),
                    Value(0),
                    output_field=IntegerField()
                )
            ).order_by('-page_views', '-tickets_sold_total', '-id')

        return qs

    @action(detail=True, methods=['post'], permission_classes=[IsOrganizerOrAdmin], url_path='duplicate')
    def duplicate(self, request, pk=None):
        """Create a new draft copied from this event (Part 2 item 31).

        Copies event details, flyer, ticket tiers and custom fields. Clears the
        dates, sales and attendee data. With as_new_edition=true the copy joins
        the same series so editions can be compared later.
        """
        from core.models import Event as EventModel, TicketType, EventCustomField
        from api.serializers import normalize_event_slug, next_available_slug

        source = self.get_object()
        as_new_edition = bool(request.data.get('as_new_edition'))
        series_name = (source.series_name or '').strip()
        edition_number = 1
        if as_new_edition:
            if not series_name:
                series_name = source.title
                source.series_name = series_name
                source.edition_number = source.edition_number or 1
                source.save(update_fields=['series_name', 'edition_number'])
            last = (
                EventModel.objects.filter(series_name=series_name)
                .order_by('-edition_number')
                .values_list('edition_number', flat=True)
                .first()
            ) or 1
            edition_number = max(int(last or 1), int(source.edition_number or 1)) + 1

        base_slug = normalize_event_slug(source.slug or source.title)
        new_slug = next_available_slug(base_slug)
        if as_new_edition:
            title = f"{source.title} - Edition {edition_number}"
        else:
            title = f"{source.title} (Copy)"

        new_event = EventModel.objects.create(
            organizer=source.organizer,
            category=source.category,
            venue=source.venue,
            title=title[:255],
            slug=new_slug,
            description=source.description,
            cover_image=source.cover_image,
            event_type=source.event_type,
            country=source.country,
            state=source.state,
            city=source.city,
            start_time=None,
            end_time=None,
            capacity=source.capacity,
            organizer_contact=source.organizer_contact,
            notification_email=source.notification_email,
            instagram_handle=source.instagram_handle,
            tiktok_handle=source.tiktok_handle,
            whatsapp_group_link=source.whatsapp_group_link,
            location_name=source.location_name,
            emergency_contact=source.emergency_contact,
            age_restriction=source.age_restriction,
            dress_code=source.dress_code,
            lineup=source.lineup,
            tags=list(source.tags or []),
            series_name=series_name,
            edition_number=edition_number,
            status='DRAFT',
            is_online=source.is_online,
            absorb_fees=source.absorb_fees,
            personalized_dp_enabled=source.personalized_dp_enabled,
            sales_paused=False,
            waitlist_enabled=source.waitlist_enabled,
            has_onsite_services=source.has_onsite_services,
            page_views=0,
        )

        for tt in source.ticket_types.all():
            TicketType.objects.create(
                event=new_event,
                tier=tt.tier,
                name=tt.name,
                description=tt.description,
                price=tt.price,
                quantity=tt.quantity,
                quantity_sold=0,
                sale_start=None,
                sale_end=None,
                sale_start_on_previous_sellout=tt.sale_start_on_previous_sellout,
                is_active=tt.is_active,
                sort_order=tt.sort_order,
            )

        from core.models import EventLineupMember
        for member in source.lineup_members.all():
            EventLineupMember.objects.create(
                event=new_event,
                section_name=member.section_name,
                role=member.role,
                name=member.name,
                bio=member.bio,
                photo=member.photo,
                x_url=member.x_url,
                instagram_url=member.instagram_url,
                linkedin_url=member.linkedin_url,
                facebook_url=member.facebook_url,
                whatsapp_url=member.whatsapp_url,
                website_url=member.website_url,
                sort_order=member.sort_order,
            )

        for field in source.custom_fields.all():
            EventCustomField.objects.create(
                event=new_event,
                label=field.label,
                field_type=field.field_type,
                options=list(field.options or []),
                required=field.required,
                position=field.position,
            )

        from api.serializers import EventSerializer
        data = EventSerializer(new_event, context={'request': request}).data
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], permission_classes=[IsOrganizerOrAdmin], url_path='copy-data')
    def copy_data(self, request, pk=None):
        """Return selected parts of an event for Create Event -> Copy from another event."""
        source = self.get_object()
        parts = {
            part.strip()
            for part in (request.query_params.get('parts') or '').split(',')
            if part.strip()
        }
        data = {'id': source.id, 'title': source.title}
        if 'flyer_banner' in parts:
            data['cover_image'] = source.cover_image or ''
        if 'description' in parts:
            data['description'] = source.description or ''
        if 'lineup' in parts:
            data['lineup'] = source.lineup or ''
            data['lineup_members'] = [
                {
                    'section_name': m.section_name,
                    'role': m.role,
                    'name': m.name,
                    'bio': m.bio,
                    'photo': m.photo,
                    'x_url': m.x_url,
                    'instagram_url': m.instagram_url,
                    'linkedin_url': m.linkedin_url,
                    'facebook_url': m.facebook_url,
                    'whatsapp_url': m.whatsapp_url,
                    'website_url': m.website_url,
                }
                for m in source.lineup_members.all()
            ]
        if 'event_tags' in parts:
            data['age_restriction'] = source.age_restriction or ''
            data['dress_code'] = source.dress_code or ''
            data['tags'] = list(source.tags or [])
        if 'social_links' in parts:
            data['instagram_handle'] = source.instagram_handle or ''
            data['tiktok_handle'] = source.tiktok_handle or ''
            data['whatsapp_group_link'] = source.whatsapp_group_link or ''
        if 'faqs' in parts:
            data['faqs'] = []
        if 'tickets' in parts:
            data['ticket_types'] = [
                {
                    'name': tt.name,
                    'tier': tt.tier,
                    'description': tt.description,
                    'price': tt.price,
                    'quantity': tt.quantity,
                    'sort_order': tt.sort_order,
                    'sale_start_on_previous_sellout': tt.sale_start_on_previous_sellout,
                    'is_active': tt.is_active,
                }
                for tt in source.ticket_types.all()
            ]
        if 'settings' in parts:
            venue = source.venue
            data['settings'] = {
                'category': source.category_id,
                'event_type': source.event_type,
                'is_online': source.is_online,
                'capacity': source.capacity,
                'absorb_fees': source.absorb_fees,
                'personalized_dp_enabled': source.personalized_dp_enabled,
                'waitlist_enabled': source.waitlist_enabled,
                'has_onsite_services': source.has_onsite_services,
                'venue': (
                    {
                        'name': venue.name,
                        'location': venue.location,
                        'latitude': float(venue.latitude) if venue.latitude is not None else None,
                        'longitude': float(venue.longitude) if venue.longitude is not None else None,
                    }
                    if venue else None
                ),
                'city': source.city,
                'state': source.state,
                'country': source.country,
                'location_name': source.location_name,
            }
        return Response(data)

    @action(detail=False, methods=['get'], permission_classes=[AllowAny], url_path='check-slug')
    def check_slug(self, request):
        """Real-time availability for the custom event link box."""
        from api.serializers import normalize_event_slug, is_reserved_slug, next_available_slug
        raw = request.query_params.get('slug', '')
        slug = normalize_event_slug(raw)
        if not slug:
            return Response({'slug': '', 'available': False, 'reason': 'invalid', 'suggestion': ''})
        if is_reserved_slug(slug):
            return Response({'slug': slug, 'available': False, 'reason': 'reserved', 'suggestion': next_available_slug(slug)})
        from core.models import EventSlugAlias
        exclude_pk = request.query_params.get('exclude')
        exclude_id = int(exclude_pk) if exclude_pk and str(exclude_pk).isdigit() else None
        taken = Event.objects.filter(slug=slug)
        alias_taken = EventSlugAlias.objects.filter(old_slug=slug)
        if exclude_id:
            taken = taken.exclude(pk=exclude_id)
            alias_taken = alias_taken.exclude(event_id=exclude_id)
        if taken.exists() or alias_taken.exists():
            return Response({'slug': slug, 'available': False, 'reason': 'taken', 'suggestion': next_available_slug(slug, exclude_pk=exclude_id)})
        return Response({'slug': slug, 'available': True, 'reason': '', 'suggestion': ''})

    def perform_create(self, serializer):
        if not getattr(self.request.user, 'is_active', True):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('Verify your email address before creating an event.')
        try:
            organizer = OrganizerProfile.objects.get(user=self.request.user)
        except OrganizerProfile.DoesNotExist:
            if self.request.user.role in ['ADMIN', 'ORGANIZER']:
                from core.models import OrganizerWallet, OrganizerVerification
                organizer = OrganizerProfile.objects.create(
                    user=self.request.user,
                    company_name=f"{self.request.user.username} Events" if self.request.user.role == 'ORGANIZER' else "CirclePass Admin",
                    is_verified=(self.request.user.role == 'ADMIN')
                )
                OrganizerWallet.objects.get_or_create(organizer=organizer)
                OrganizerVerification.objects.get_or_create(organizer=organizer)
            else:
                raise serializers.ValidationError("User is not an organizer.")
                
        serializer.save(organizer=organizer, status='DRAFT')

    def perform_update(self, serializer):
        event = self.get_object()
        old_status = event.status
        updated_event = serializer.save()

        # If event goes LIVE or PUBLISHED, trigger Waitlist presale emails
        if old_status not in ['LIVE', 'PUBLISHED'] and updated_event.status in ['LIVE', 'PUBLISHED']:
            from .tasks import notify_waitlist_on_launch
            notify_waitlist_on_launch.delay(updated_event.id)

    def get_object(self):
        obj = super().get_object()
        user = self.request.user
        manage_only_actions = {'overview', 'analytics', 'copy_data'}
        if user.is_authenticated and (
            self.request.method not in permissions.SAFE_METHODS
            or getattr(self, 'action', None) in manage_only_actions
        ):
            if not user_can_manage_event(user, obj):
                from rest_framework.exceptions import PermissionDenied
                raise PermissionDenied("You do not have permission to modify this event.")
        return obj

    @action(detail=True, methods=['post'], permission_classes=[IsOrganizerOrAdmin])
    def send_meeting_link(self, request, pk=None):
        event = self.get_object()
        if not (event.meeting_link or '').strip():
            return Response({'detail': 'Add a meeting link first.'}, status=status.HTTP_400_BAD_REQUEST)
        if event.status not in ['PUBLISHED', 'LIVE']:
            return Response({'detail': 'Publish the event before sending the link.'}, status=status.HTTP_400_BAD_REQUEST)
        event.meeting_link_sent_at = None
        event.save(update_fields=['meeting_link_sent_at'])
        from core.utils.meeting import send_meeting_link_to_holders, is_link_released
        sent = send_meeting_link_to_holders(event)
        return Response({'detail': f'Meeting link sent to {sent} ticket holder(s).', 'sent': sent})

    @action(detail=True, methods=['post'], permission_classes=[IsOrganizerOrAdmin])
    def submit(self, request, pk=None):
        if not getattr(request.user, 'is_active', True):
            return Response(
                {'code': 'email_unverified', 'detail': 'Verify your email address before publishing an event.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        event = self.get_object()
        
        if event.status not in ['DRAFT', 'CHANGES_REQUIRED']:
            return Response(
                {"detail": "Only events in DRAFT or CHANGES_REQUIRED can be published."},
                status=status.HTTP_400_BAD_REQUEST
            )
            
        # Basic validation before publishing
        if not event.title or not event.start_time or not event.end_time:
            return Response(
                {"detail": "All required fields must be filled before publishing."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not (event.cover_image or '').strip():
            return Response(
                {"detail": "Upload a flyer before publishing your event."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not event.category_id:
            return Response(
                {"detail": "Select a category before publishing your event."},
                status=status.HTTP_400_BAD_REQUEST
            )

        was_draft = event.status == 'DRAFT'
        event.status = 'PUBLISHED'
        event.save(update_fields=['status'])

        if was_draft:
            try:
                from core.utils.notifications import notify_followers_new_event
                notify_followers_new_event(event)
            except Exception:
                logger.exception('Follower notification failed')

        return Response({
            "detail": "Event published successfully.",
            "status": "PUBLISHED"
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['get'], permission_classes=[IsOrganizerOrAdmin])
    def overview(self, request, pk=None):
        event = self.get_object()
        from core.models import Ticket, CheckIn
        
        # Calculate stats
        total_capacity = event.capacity
        tickets_sold = Ticket.objects.filter(ticket_type__event=event, status__in=['ISSUED', 'ACTIVE', 'USED']).count()
        # Same source as PassControl: a ticket checked in === status USED.
        check_ins = Ticket.objects.filter(ticket_type__event=event, status='USED').count()
        
        # We can also calculate revenue if needed, but for now we'll stick to basic stats
        
        return Response({
            "id": event.id,
            "title": event.title,
            "slug": event.slug,
            "start_time": event.start_time,
            "status": event.status,
            "total_capacity": total_capacity,
            "tickets_sold": tickets_sold,
            "check_ins": check_ins,
            "sales_paused": event.sales_paused,
            "waitlist_enabled": event.waitlist_enabled,
            "event_type": event.event_type,
            "is_online": event.is_online,
            "meeting_link": event.meeting_link,
            "meeting_platform": event.meeting_platform,
            "meeting_link_sent_at": event.meeting_link_sent_at,
            "link_release": event.link_release,
            "cover_image": event.cover_image,
        })

    @action(detail=True, methods=['get'], permission_classes=[IsOrganizerOrAdmin])
    def analytics(self, request, pk=None):
        event = self.get_object()
        from core.models import Ticket, Order
        from django.db.models import Sum

        # Basic stats
        tickets = Ticket.objects.filter(ticket_type__event=event, status__in=['ISSUED', 'ACTIVE', 'USED'])
        tickets_sold = tickets.count()
        check_ins = tickets.filter(status='USED').count()

        # Total revenue (kobo) - Organizer net revenue excluding CirclePass fee
        # Orders that are completed for this event
        completed_orders = Order.objects.filter(event=event, status='COMPLETED')
        revenue_aggr = completed_orders.aggregate(
            subtotal_sum=Sum('subtotal'),
            discount_sum=Sum('discount_amount')
        )
        subtotal = revenue_aggr['subtotal_sum'] or 0
        discount = revenue_aggr['discount_sum'] or 0
        if getattr(event, 'absorb_fees', False):
            total_revenue = int((subtotal - discount) * 0.95)
        else:
            total_revenue = subtotal - discount

        # Ticket tiers breakdown
        tiers = []
        for tt in event.ticket_types.all():
            tier_sold = Ticket.objects.filter(ticket_type=tt, status__in=['ISSUED', 'ACTIVE', 'USED']).count()
            tiers.append({
                "id": tt.id,
                "name": tt.name,
                "tier": tt.tier,
                "quantity": tt.quantity,
                "sold": tier_sold
            })

        return Response({
            "total_revenue": total_revenue,
            "tickets_sold": tickets_sold,
            "page_views": event.page_views,
            "check_ins": check_ins,
            "ticket_tiers": tiers
        })

from .views_waitlist import WaitlistEntryCreateView

from core.models import SupportTicket
from api.serializers import SupportTicketSerializer

from rest_framework.permissions import IsAuthenticated

class SupportTicketViewSet(viewsets.ModelViewSet):
    serializer_class = SupportTicketSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if user.is_staff or user.role == 'ADMIN':
            return SupportTicket.objects.all().order_by('-created_at')
        return SupportTicket.objects.filter(user=user).order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def update(self, request, *args, **kwargs):
        # We override update to manually handle 'status' because it's read_only in the serializer
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        
        old_status = instance.status
        new_status = request.data.get('status')
        
        # Only Admins can change status (or you could allow anyone)
        if new_status and (request.user.is_staff or request.user.role == 'ADMIN'):
            instance.status = new_status
            
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        
        if old_status != instance.status:
            from core.models import Notification
            status_display = dict(instance.STATUS_CHOICES).get(instance.status, instance.status)
            title = f"Support Ticket Update: {status_display}"
            message = f"Your support ticket regarding '{instance.issue_type}' is now marked as {status_display}."
            
            Notification.objects.create(
                user=instance.user,
                type='SYSTEM',
                title=title,
                message=message
            )
            
            # Send email to the organizer/user
            try:
                from .tasks import send_html_email
                from django.conf import settings
                send_html_email(
                    subject=title,
                    text_content=message,
                    to_emails=[instance.user.email],
                    title_for_html=title
                )
            except Exception as e:
                import logging
                logging.getLogger(__name__).error(f"Failed to send support ticket email: {e}")
            
        if getattr(instance, '_prefetched_objects_cache', None):
            instance._prefetched_objects_cache = {}

        return Response(serializer.data)


class VerifyCodeView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        email = request.data.get('email')
        code = request.data.get('code')
        
        if not email or not code:
            return Response({"detail": "Email and code are required."}, status=status.HTTP_400_BAD_REQUEST)
            
        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
            
        if user.is_active:
            return Response({"detail": "User is already active."}, status=status.HTTP_400_BAD_REQUEST)
            
        try:
            verification = user.verification_code
        except EmailVerificationCode.DoesNotExist:
            return Response({"detail": "No verification code found."}, status=status.HTTP_400_BAD_REQUEST)
            
        if verification.is_expired():
            return Response({"detail": "Code has expired. Please request a new one."}, status=status.HTTP_400_BAD_REQUEST)
            
        if verification.code != code:
            return Response({"detail": "Invalid code."}, status=status.HTTP_400_BAD_REQUEST)
            
        # Success
        user.is_active = True
        user.save(update_fields=['is_active'])
        verification.delete()
        
        # Generate JWT tokens
        from rest_framework_simplejwt.tokens import RefreshToken
        refresh = RefreshToken.for_user(user)
        
        return Response({
            "detail": "Email verified successfully.",
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": {
                "id": user.id,
                "email": user.email,
                "role": user.role,
                "username": user.username
            }
        }, status=status.HTTP_200_OK)


class PrivateEventAccessView(APIView):
    """POST /api/events/<slug>/private-access/ {password} - unlock a password-protected private event."""
    permission_classes = [AllowAny]

    def post(self, request, slug):
        event = Event.objects.filter(slug=slug).first()
        if not event or event.visibility != 'PRIVATE' or event.status not in ('PUBLISHED', 'LIVE', 'COMPLETED'):
            return Response({'detail': 'Event not found.'}, status=404)
        password = str(request.data.get('password') or '')
        if not event.private_password or password != event.private_password:
            return Response({'detail': 'That password is not correct.'}, status=400)
        return Response({'ok': True, 'private_code': event.private_code or ''})
