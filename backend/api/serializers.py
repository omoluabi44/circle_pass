from django.db.models import Sum
from rest_framework import serializers
from djoser.serializers import UserCreateSerializer as BaseUserCreateSerializer, UserSerializer as BaseUserSerializer
from core.models import (
    User, OrganizerProfile, Event, TicketType, Order, OrderItem, Ticket, EventCategory, Venue,
    OrganizerWallet, WalletTransaction, Payout, SavedEvent, FollowedOrganizer, EventLineupMember
)


# ==========================================
# AUTH SERIALIZERS
# ==========================================
class UserCreateSerializer(BaseUserCreateSerializer):
    phone_number = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta(BaseUserCreateSerializer.Meta):
        model = User
        fields = ('id', 'username', 'email', 'password', 'role', 'phone_number')

    def validate(self, attrs):
        phone_number = attrs.pop('phone_number', None)
        # A mistyped domain (…@gmail.con) means the verification mail and every
        # future ticket silently disappears, so correct it before saving. If
        # the corrected address already belongs to someone, leave the typed one
        # alone and let the normal unique-email check speak.
        from core.utils.email_validation import normalise_email
        email = (attrs.get('email') or '').strip()
        if email:
            corrected = normalise_email(email)
            if corrected != email and not User.objects.filter(email__iexact=corrected).exists():
                attrs['email'] = corrected
        attrs = super().validate(attrs)

        from api.spam_guard import registration_problem
        blocker = registration_problem(attrs.get('email'), attrs.get('username'))
        if blocker:
            raise serializers.ValidationError({'email': blocker})

        if phone_number is not None:
            attrs['phone_number'] = phone_number
        return attrs

    def create(self, validated_data):
        phone_number = validated_data.pop('phone_number', '')
        user = super().create(validated_data)
        
        if user.role == 'ATTENDEE':
            from core.models import AttendeeProfile
            profile, _ = AttendeeProfile.objects.get_or_create(user=user)
            if phone_number:
                profile.phone_number = phone_number
                profile.save()
        elif user.role == 'ORGANIZER':
            if phone_number:
                profile, _ = OrganizerProfile.objects.get_or_create(user=user)
                # Organizer profile doesn't have phone_number field explicitly, maybe save in contact_email or just ignore
                pass
                
        return user

class UserSerializer(BaseUserSerializer):
    role = serializers.SerializerMethodField()

    class Meta(BaseUserSerializer.Meta):
        model = User
        fields = ('id', 'username', 'email', 'role')

    def get_role(self, obj):
        if getattr(obj, 'is_superuser', False) or getattr(obj, 'is_staff', False):
            return 'ADMIN'
        return getattr(obj, 'role', 'ATTENDEE')

class OrganizerProfileSerializer(serializers.ModelSerializer):
    # Legal / account-holder name lives on the user account. Payout bank-account
    # validation compares against this before the organization name.
    first_name = serializers.CharField(source='user.first_name', required=False, allow_blank=True)
    last_name = serializers.CharField(source='user.last_name', required=False, allow_blank=True)
    organizer_name = serializers.CharField(required=False, allow_blank=True)
    full_name = serializers.SerializerMethodField()
    name_locked = serializers.SerializerMethodField()
    contact_email_locked = serializers.SerializerMethodField()
    contact_email_next_change_at = serializers.SerializerMethodField()

    CONTACT_EMAIL_COOLDOWN_DAYS = 7

    class Meta:
        model = OrganizerProfile
        fields = ('id', 'company_name', 'organizer_name', 'full_name', 'first_name', 'last_name', 'name_locked', 'phone_number', 'onboarding_completed', 'is_verified', 'contact_email', 'contact_email_locked', 'contact_email_next_change_at', 'bio', 'website', 'instagram_handle', 'logo', 'sales_notifications', 'weekly_summary')

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        user = getattr(instance, 'user', None)
        if user:
            full = (user.get_full_name() or '').strip()
            ret['organizer_name'] = full or getattr(user, 'username', '')
            ret['full_name'] = full
            # The contact email always starts as the sign-in address; it is only
            # stored separately once the organizer changes it.
            ret['contact_email'] = (instance.contact_email or user.email or '').strip()
        else:
            ret['organizer_name'] = ''
            ret['full_name'] = ''
        return ret

    def get_full_name(self, instance):
        return (instance.user.get_full_name() or '').strip()

    def get_name_locked(self, instance):
        # The personal/legal name is captured once on the post-sign-up popup and
        # is then locked, because payout verification depends on it.
        return instance.has_locked_name

    def _next_contact_email_change(self, instance):
        from datetime import timedelta

        if not instance.contact_email_updated_at:
            return None
        return instance.contact_email_updated_at + timedelta(
            days=self.CONTACT_EMAIL_COOLDOWN_DAYS
        )

    def get_contact_email_locked(self, instance):
        from django.utils import timezone

        next_change = self._next_contact_email_change(instance)
        return bool(next_change and next_change > timezone.now())

    def get_contact_email_next_change_at(self, instance):
        next_change = self._next_contact_email_change(instance)
        return next_change.isoformat() if next_change else None

    def update(self, instance, validated_data):
        user_data = validated_data.pop('user', {})
        organizer_name = validated_data.pop('organizer_name', None)

        # ── Contact email: one change every 7 days ────────────────────────────
        submitted_contact = validated_data.get('contact_email', None)
        if submitted_contact is not None:
            from django.utils import timezone

            submitted_contact = (submitted_contact or '').strip()
            effective_current = (
                instance.contact_email or (instance.user.email or '')
            ).strip()
            if not submitted_contact:
                # Blank means "keep the current address" rather than erase it.
                validated_data.pop('contact_email', None)
            elif submitted_contact.lower() != effective_current.lower():
                next_change = self._next_contact_email_change(instance)
                if next_change and next_change > timezone.now():
                    raise serializers.ValidationError({
                        'contact_email': (
                            'You can only change your contact email once every 7 days. '
                            f'Next change available on {next_change:%d %b %Y}.'
                        ),
                    })
                instance.contact_email_updated_at = timezone.now()

        current_name = (instance.user.get_full_name() or '').strip()
        requested_name = None
        if organizer_name is not None:
            requested_name = organizer_name.strip()
        elif 'first_name' in user_data or 'last_name' in user_data:
            requested_name = (
                f"{user_data.get('first_name', instance.user.first_name)} "
                f"{user_data.get('last_name', instance.user.last_name)}"
            ).strip()

        if requested_name is not None:
            if current_name and requested_name != current_name:
                raise serializers.ValidationError({
                    'organizer_name': 'Your full name is locked and cannot be changed.',
                })
            if not current_name:
                parts = requested_name.split(None, 1)
                user_data['first_name'] = parts[0] if parts else ''
                user_data['last_name'] = parts[1] if len(parts) > 1 else ''

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if user_data:
            user = instance.user
            for attr, value in user_data.items():
                setattr(user, attr, value)
            user.save(update_fields=list(user_data.keys()))

        return instance

from core.models import OrganizerVerification

class OrganizerVerificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizerVerification
        fields = ('id', 'status', 'cac_document', 'id_document', 'address', 'address_document', 'updated_at')
        read_only_fields = ('id', 'status', 'updated_at')


# ==========================================
# TICKET TYPE SERIALIZERS
# ==========================================
class TicketTypeSerializer(serializers.ModelSerializer):
    quantity_sold = serializers.SerializerMethodField()
    quantity_remaining = serializers.SerializerMethodField()
    is_sold_out = serializers.SerializerMethodField()

    class Meta:
        model = TicketType
        fields = (
            'id', 'tier', 'name', 'description', 'price',
            'quantity', 'quantity_sold', 'quantity_remaining', 'is_sold_out',
            'sale_start', 'sale_end', 'sale_start_on_previous_sellout', 'is_active', 'sort_order',
            'is_private', 'design_category',
        )
        read_only_fields = ('quantity_sold',)

    def get_quantity_sold(self, obj):
        # Authoritative count of tickets sold is based on completed/paid orders.
        # This prevents uncompleted/abandoned checkouts from falsely inflating the sold count.
        completed_sold = OrderItem.objects.filter(
            ticket_type=obj,
            order__status='COMPLETED'
        ).aggregate(total=Sum('quantity'))['total']
        # Respect an upward manual inventory adjustment (e.g. tickets sold outside
        # the platform) while never falling below the real completed orders.
        return max(int(completed_sold or 0), int(obj.quantity_sold or 0))

    def get_quantity_remaining(self, obj):
        sold = self.get_quantity_sold(obj)
        return max((obj.quantity or 0) - sold, 0)

    def get_is_sold_out(self, obj):
        from django.utils import timezone
        if obj.sale_end and timezone.now() > obj.sale_end:
            return True
        return self.get_quantity_remaining(obj) <= 0


class TicketTypeCreateSerializer(serializers.ModelSerializer):
    """Used when creating/updating ticket types within an event."""
    id = serializers.IntegerField(required=False)
    sale_start = serializers.DateTimeField(required=False, allow_null=True)
    sale_end = serializers.DateTimeField(required=False, allow_null=True)

    def to_internal_value(self, data):
        if isinstance(data, dict):
            data = dict(data)
            if not data.get('sale_start'):
                data['sale_start'] = None
            if not data.get('sale_end'):
                data['sale_end'] = None
        return super().to_internal_value(data)

    class Meta:
        model = TicketType
        fields = (
            'id', 'tier', 'name', 'description', 'price',
            'quantity', 'sale_start', 'sale_end', 'sale_start_on_previous_sellout', 'is_active', 'sort_order',
            'is_private',
        )

    def validate(self, data):
        tier = data.get('tier', 'REGULAR')
        price = data.get('price', 0)
        if tier == 'FREE' and price != 0:
            raise serializers.ValidationError({'price': 'Free-tier tickets must have a price of ₦0.'})
        if tier != 'FREE' and price <= 0:
            raise serializers.ValidationError({'price': 'Paid ticket tiers must have a price greater than ₦0.'})
        return data


class EventCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = EventCategory
        fields = ('id', 'name', 'slug', 'icon_name', 'image_url')

class VenueSerializer(serializers.ModelSerializer):
    class Meta:
        model = Venue
        fields = ('id', 'name', 'location', 'latitude', 'longitude')

# ==========================================
# EVENT SERIALIZERS
# ==========================================
class EventLineupMemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = EventLineupMember
        fields = (
            'id', 'section_name', 'role', 'name', 'bio', 'photo',
            'x_url', 'instagram_url', 'linkedin_url', 'facebook_url',
            'whatsapp_url', 'website_url', 'sort_order',
        )


class EventSerializer(serializers.ModelSerializer):
    organizer_name = serializers.CharField(source='organizer.company_name', read_only=True)
    organizer_instagram = serializers.CharField(source='organizer.instagram_handle', read_only=True)
    organizer_website = serializers.CharField(source='organizer.website', read_only=True)
    organizer_logo = serializers.URLField(source='organizer.logo', read_only=True)
    ticket_types = TicketTypeSerializer(many=True, read_only=True)
    category = EventCategorySerializer(read_only=True)
    venue = VenueSerializer(read_only=True)
    tickets_sold_count = serializers.SerializerMethodField()
    tickets_sold_7d = serializers.SerializerMethodField()
    notification_email = serializers.SerializerMethodField()
    co_hosts = serializers.SerializerMethodField()
    meeting_link = serializers.SerializerMethodField()
    meeting_passcode = serializers.SerializerMethodField()
    meeting_notes = serializers.SerializerMethodField()

    is_followed = serializers.SerializerMethodField()
    follower_count = serializers.SerializerMethodField()
    lineup_members = serializers.SerializerMethodField()
    requires_password = serializers.SerializerMethodField()
    private_code = serializers.SerializerMethodField()
    private_password = serializers.SerializerMethodField()

    def get_requires_password(self, obj):
        return bool(getattr(obj, 'private_password', ''))

    def get_private_code(self, obj):
        return (getattr(obj, 'private_code', '') or '') if self._is_event_manager(obj) else ''

    def get_private_password(self, obj):
        return (getattr(obj, 'private_password', '') or '') if self._is_event_manager(obj) else ''

    def get_lineup_members(self, obj):
        from core.models import EventLineupMember
        qs = EventLineupMember.objects.filter(event=obj).order_by('sort_order', 'id')
        return EventLineupMemberSerializer(qs, many=True).data

    class Meta:
        model = Event
        fields = (
            'id', 'organizer', 'organizer_name', 'organizer_logo', 'organizer_instagram', 'organizer_website', 'category', 'venue',
            'title', 'slug', 'description', 'cover_image', 'capacity', 'event_type',
            'country', 'state', 'city', 'location_name', 'organizer_contact', 'emergency_contact', 
            'instagram_handle', 'tiktok_handle', 'whatsapp_group_link', 'age_restriction', 'dress_code', 'lineup', 'tags', 'series_name', 'edition_number', 'personalized_dp_enabled',
            'buyer_referral_reward_type', 'buyer_referral_reward_value',
            'interest_list_enabled', 'interest_list_fields', 'interest_custom_questions',
            'pre_sale_mode', 'pre_sale_discount_percent', 'pre_sale_discount_hours',
            'reminder_24h_enabled', 'reminder_3h_enabled', 'reminder_24h_text', 'reminder_3h_text',
            'is_online', 'status', 'absorb_fees', 'start_time', 'end_time', 'ticket_types',
            'sales_paused', 'waitlist_enabled', 'is_followed', 'follower_count',
            'page_views', 'tickets_sold_count', 'tickets_sold_7d', 'notification_email', 'co_hosts',
            'meeting_platform', 'link_release', 'link_release_hours', 'meeting_link', 'meeting_passcode', 'meeting_notes',
            'lineup_members', 'visibility', 'requires_password', 'private_code', 'private_password', 'gallery_extends_until',
            'reminder_24h_enabled', 'reminder_3h_enabled', 'reminder_24h_text', 'reminder_3h_text'
        )

    def _is_event_manager(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not getattr(user, 'is_authenticated', False):
            return False
        try:
            if getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False) or getattr(user, 'role', '') == 'ADMIN':
                return True
            if getattr(obj, 'organizer', None) and obj.organizer.user_id == user.id:
                return True
            from core.models import TeamMember
            return TeamMember.objects.filter(organizer=obj.organizer, user=user, status='ACTIVE').exists()
        except Exception:
            return False

    def get_meeting_link(self, obj):
        return (obj.meeting_link or '') if self._is_event_manager(obj) else ''

    def get_meeting_passcode(self, obj):
        return (obj.meeting_passcode or '') if self._is_event_manager(obj) else ''

    def get_meeting_notes(self, obj):
        return (obj.meeting_notes or '') if self._is_event_manager(obj) else ''

    def get_co_hosts(self, obj):
        try:
            from core.models import TeamMember
            qs = TeamMember.objects.filter(
                organizer=obj.organizer,
                status='ACTIVE',
                role__in=['CO_HOST', 'ORGANIZER_ADMIN'],
            ).filter(
                __import__('django.db.models', fromlist=['Q']).Q(event=obj) |
                __import__('django.db.models', fromlist=['Q']).Q(event__isnull=True)
            ).select_related('user')
            names = []
            for m in qs:
                if m.user:
                    names.append((m.user.get_full_name() or '').strip() or m.user.username or m.email)
                else:
                    names.append(m.email)
            return list(dict.fromkeys(names))
        except Exception:
            return []

    def get_notification_email(self, obj):
        """Only the event owner (or an admin) sees the notification inbox."""
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not (user and user.is_authenticated):
            return None
        is_owner = obj.organizer_id and obj.organizer.user_id == user.id
        is_admin = getattr(user, 'role', '') == 'ADMIN' or user.is_staff
        return obj.notification_email if (is_owner or is_admin) else None

    cover_image = serializers.SerializerMethodField()

    def get_cover_image(self, obj):
        cover = obj.cover_image
        if not cover:
            return None
        if cover.startswith(('http://', 'https://')):
            return cover
            
        # Ensure it has the /media/ prefix if it's a relative path
        if not cover.startswith('/'):
            if not cover.startswith('media/'):
                cover = f'/media/{cover}'
            else:
                cover = f'/{cover}'
                
        request = self.context.get('request')
        if request:
            return request.build_absolute_uri(cover)
        
        # Fallback if no request context
        from django.conf import settings
        return f"http://127.0.0.1:8000{cover}"

    def get_is_followed(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            from core.models import FollowedOrganizer
            return FollowedOrganizer.objects.filter(organizer=obj.organizer, user=request.user).exists()
        return False

    def get_follower_count(self, obj):
        from core.models import FollowedOrganizer
        return FollowedOrganizer.objects.filter(organizer=obj.organizer).count()

    def get_tickets_sold_7d(self, obj):
        if hasattr(obj, 'tickets_sold_7d') and obj.tickets_sold_7d is not None:
            return int(obj.tickets_sold_7d)
        return 0

    def get_tickets_sold_count(self, obj):
        if hasattr(obj, 'tickets_sold_total') and obj.tickets_sold_total is not None:
            return int(obj.tickets_sold_total)
        sold = OrderItem.objects.filter(
            order__event=obj,
            order__status='COMPLETED'
        ).aggregate(total=Sum('quantity'))['total']
        return int(sold or 0)


RESERVED_EVENT_SLUGS = {
    'admin', 'login', 'register', 'events', 'event', 'dashboard', 'organizer',
    'organizers', 'api', 'pricing', 'about', 'privacy', 'terms', 'blog',
    'checkout', 'payment', 'staff', 'invite', 'findticket', 'find-ticket',
    'how-it-works', 'coming-soon', 'support', 'tickets', 'wallet', 'payouts',
    'voting', 'nominations', 'auth', 'e', 't', 'cart', 'saved', 'account',
    'settings', 'profile', 'new', 'create', 'edit',
}


def normalize_event_slug(value):
    """Lowercase letters and numbers only: no dashes, no spaces."""
    import re
    return re.sub(r'[^a-z0-9]', '', (value or '').lower())


def is_reserved_slug(slug):
    return slug in RESERVED_EVENT_SLUGS or slug.isdigit()


def next_available_slug(base, exclude_pk=None):
    from core.models import Event, EventSlugAlias
    base = normalize_event_slug(base) or 'myevent'
    if is_reserved_slug(base):
        base = f'{base}1'
    candidate = base
    n = 2
    while (
        Event.objects.filter(slug=candidate).exclude(pk=exclude_pk).exists()
        or EventSlugAlias.objects.filter(old_slug=candidate).exists()
        or is_reserved_slug(candidate)
    ):
        candidate = f'{base}{n}'
        n += 1
    return candidate


class EventCreateUpdateSerializer(serializers.ModelSerializer):
    ticket_types = TicketTypeCreateSerializer(many=True, required=False)
    venue_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    category_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    category = serializers.PrimaryKeyRelatedField(
        queryset=EventCategory.objects.all(), required=False, allow_null=True
    )
    start_time = serializers.DateTimeField(required=False, allow_null=True)
    end_time = serializers.DateTimeField(required=False, allow_null=True)
    slug = serializers.CharField(required=False, allow_blank=True, max_length=100)
    latitude = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True, write_only=True)
    longitude = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True, write_only=True)
    lineup_members = serializers.JSONField(write_only=True, required=False)

    class Meta:
        model = Event
        fields = (
            'id', 'category', 'category_name', 'venue', 'venue_name', 'latitude', 'longitude', 'title', 'slug', 'description', 'cover_image', 'capacity',
            'event_type', 'country', 'state', 'city', 'location_name', 'organizer_contact', 'notification_email', 'emergency_contact', 
            'instagram_handle', 'tiktok_handle', 'whatsapp_group_link', 'has_onsite_services',
            'age_restriction', 'dress_code', 'lineup', 'tags', 'series_name', 'edition_number',
            'personalized_dp_enabled', 'sales_paused', 'waitlist_enabled',
            'buyer_referral_reward_type', 'buyer_referral_reward_value',
            'interest_list_enabled', 'interest_list_fields', 'interest_custom_questions',
            'pre_sale_mode', 'pre_sale_discount_percent', 'pre_sale_discount_hours',
            'is_online', 'status', 'absorb_fees', 'start_time', 'end_time', 'ticket_types',
            'meeting_link', 'meeting_platform', 'meeting_passcode', 'meeting_notes',
            'link_release', 'link_release_hours', 'lineup_members',
            'visibility', 'private_password', 'gallery_extends_until',
        )

    def validate_meeting_link(self, value):
        value = (value or '').strip()
        if value and not value.startswith(('http://', 'https://')):
            raise serializers.ValidationError('Enter a valid meeting link starting with http:// or https://.')
        return value

    def update(self, instance, validated_data):
        if validated_data.get('meeting_link'):
            if not validated_data.get('meeting_platform'):
                from core.utils.meeting import detect_meeting_platform
                validated_data['meeting_platform'] = detect_meeting_platform(validated_data['meeting_link'])
        old_link = instance.meeting_link or ''
        old_pass = instance.meeting_passcode or ''
        event = super().update(instance, validated_data)
        new_link = event.meeting_link or ''
        if new_link and (new_link != old_link or (event.meeting_passcode or '') != old_pass) and event.meeting_link_sent_at:
            try:
                from core.utils.meeting import send_meeting_link_to_holders
                send_meeting_link_to_holders(event)
            except Exception:
                pass
        return event

    def create(self, validated_data):
        if validated_data.get('meeting_link') and not validated_data.get('meeting_platform'):
            from core.utils.meeting import detect_meeting_platform
            validated_data['meeting_platform'] = detect_meeting_platform(validated_data['meeting_link'])
        return super().create(validated_data)

    def validate_notification_email(self, value):
        """Each event sends its sale notifications here, so it is compulsory."""
        value = (value or '').strip().lower()
        if not value:
            raise serializers.ValidationError(
                'An event notification email is required.'
            )
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        # Compulsory when creating an event. On edits we only reject an explicit
        # attempt to clear it, so events created before the field existed can
        # still be edited normally.
        if self.instance is None:
            if not (attrs.get('notification_email') or '').strip():
                raise serializers.ValidationError({
                    'notification_email': 'An event notification email is required.',
                })
        elif 'notification_email' in attrs and not (attrs['notification_email'] or '').strip():
            raise serializers.ValidationError({
                'notification_email': 'An event notification email is required.',
            })

        if 'title' in attrs:
            attrs['title'] = ' '.join((attrs['title'] or '').split()).strip(' .')

        if 'tags' in attrs:
            raw_tags = attrs.get('tags') or []
            if isinstance(raw_tags, str):
                import json
                try:
                    raw_tags = json.loads(raw_tags)
                except Exception:
                    raw_tags = [t.strip() for t in raw_tags.split(',')]
            if not isinstance(raw_tags, list):
                raw_tags = []
            cleaned = []
            seen = set()
            for tag in raw_tags:
                text = ' '.join(str(tag or '').split()).strip()[:40]
                if not text:
                    continue
                key = text.lower()
                if key in seen:
                    continue
                seen.add(key)
                cleaned.append(text)
                if len(cleaned) >= 20:
                    break
            attrs['tags'] = cleaned

        # Pre-sale / interest list (Part 4 item 47): sanitise the field list and
        # custom questions, allow at most three questions, clamp the discount.
        import json as _json

        def _as_list(value):
            if isinstance(value, str):
                try:
                    value = _json.loads(value)
                except Exception:
                    value = []
            return value if isinstance(value, list) else []

        if 'interest_list_fields' in attrs:
            cleaned_fields = []
            for item in _as_list(attrs.get('interest_list_fields')):
                key = str(item or '').strip().lower()
                if key in ('name', 'phone', 'city') and key not in cleaned_fields:
                    cleaned_fields.append(key)
            attrs['interest_list_fields'] = cleaned_fields

        if 'interest_custom_questions' in attrs:
            cleaned_questions = []
            for item in _as_list(attrs.get('interest_custom_questions')):
                if isinstance(item, dict):
                    q = str(item.get('question') or item.get('label') or '').strip()
                else:
                    q = str(item or '').strip()
                if q and q not in cleaned_questions:
                    cleaned_questions.append(q[:300])
                if len(cleaned_questions) >= 3:
                    break
            attrs['interest_custom_questions'] = cleaned_questions

        if attrs.get('pre_sale_mode') not in (None, 'AUTOMATIC', 'MANUAL'):
            attrs['pre_sale_mode'] = 'AUTOMATIC'

        if 'pre_sale_discount_percent' in attrs:
            try:
                attrs['pre_sale_discount_percent'] = max(0, min(100, int(attrs.get('pre_sale_discount_percent') or 0)))
            except (TypeError, ValueError):
                attrs['pre_sale_discount_percent'] = 0

        if 'pre_sale_discount_hours' in attrs:
            try:
                attrs['pre_sale_discount_hours'] = max(1, min(720, int(attrs.get('pre_sale_discount_hours') or 48)))
            except (TypeError, ValueError):
                attrs['pre_sale_discount_hours'] = 48

        # Four simple statuses for organisers: Draft, Published, Completed, Cancelled.
        if 'visibility' in attrs and attrs['visibility'] not in ('PUBLIC', 'PRIVATE'):
            raise serializers.ValidationError({'visibility': 'Choose Public or Private.'})

        if 'status' in attrs:
            new_status = attrs['status']
            allowed = {'DRAFT', 'PUBLISHED', 'COMPLETED', 'CANCELLED'}
            if new_status not in allowed:
                raise serializers.ValidationError({'status': 'Choose Draft, Published, Completed or Cancelled.'})

        # Completed events are read-only for sales-related settings (item 23).
        if self.instance is not None and self.instance.status == 'COMPLETED':
            locked = {'status', 'sales_paused', 'waitlist_enabled', 'ticket_types', 'absorb_fees'}
            if locked.intersection(attrs.keys()):
                raise serializers.ValidationError(
                    'This event has ended. Ticket sales, waitlist and promo settings are locked.'
                )

        if 'slug' in attrs:
            raw_slug = attrs.get('slug') or ''
            if raw_slug.strip():
                slug = normalize_event_slug(raw_slug)
                if not slug:
                    raise serializers.ValidationError({'slug': 'Use letters and numbers only.'})
                if is_reserved_slug(slug):
                    raise serializers.ValidationError({'slug': 'That link is reserved. Please choose another.'})
                qs = Event.objects.filter(slug=slug)
                if self.instance is not None:
                    qs = qs.exclude(pk=self.instance.pk)
                from core.models import EventSlugAlias
                if qs.exists() or EventSlugAlias.objects.filter(old_slug=slug).exclude(event=self.instance).exists():
                    raise serializers.ValidationError({'slug': 'That event link is taken. Try adding a number.'})
                attrs['slug'] = slug
            else:
                attrs.pop('slug', None)

        return attrs

    def validate_title(self, value):
        """Clean extra spacing; duplicate names get a numbered link instead of failing."""
        return ' '.join((value or '').split())

    def to_internal_value(self, data):
        # In multipart/form-data requests, data is often a QueryDict
        if hasattr(data, 'dict'):
            clean_data = data.dict()
        elif hasattr(data, 'copy'):
            clean_data = dict(data.copy())
        else:
            clean_data = dict(data)

        # Handle venue string (if not a foreign key integer)
        venue_val = clean_data.pop('venue', None)
        if venue_val:
            if isinstance(venue_val, list):
                venue_val = venue_val[0] if venue_val else ''
            if isinstance(venue_val, str) and not venue_val.isdigit():
                cleaned_venue = ' '.join(str(venue_val).split()).strip(' .')
                clean_data['venue_name'] = cleaned_venue
            elif isinstance(venue_val, (int, str)) and str(venue_val).isdigit():
                clean_data['venue'] = int(venue_val)
                
        # Handle category string
        category_val = clean_data.pop('category', None)
        if category_val:
            if isinstance(category_val, list):
                category_val = category_val[0] if category_val else ''
            if isinstance(category_val, str) and not category_val.isdigit():
                clean_data['category_name'] = category_val.strip()
            elif isinstance(category_val, (int, str)) and str(category_val).isdigit():
                clean_data['category'] = int(category_val)

        # Handle multipart/form-data where ticket_types is sent as a JSON string
        ticket_types_val = clean_data.get('ticket_types')
        if ticket_types_val and isinstance(ticket_types_val, str):
            import json
            try:
                clean_data['ticket_types'] = json.loads(ticket_types_val)
            except json.JSONDecodeError:
                pass

        lineup_val = clean_data.get('lineup_members')
        if lineup_val is not None and isinstance(lineup_val, str):
            import json
            try:
                clean_data['lineup_members'] = json.loads(lineup_val)
            except json.JSONDecodeError:
                clean_data.pop('lineup_members', None)

        return super().to_internal_value(clean_data)

    def _sync_lineup_members(self, event, members):
        from core.models import EventLineupMember
        EventLineupMember.objects.filter(event=event).delete()
        if not isinstance(members, list):
            return
        url_fields = ('photo', 'x_url', 'instagram_url', 'linkedin_url', 'facebook_url', 'whatsapp_url', 'website_url')
        created = 0
        for m in members:
            if not isinstance(m, dict):
                continue
            name = ' '.join(str(m.get('name') or '').split()).strip()[:150]
            if not name:
                continue
            data = {
                'event': event,
                'section_name': (' '.join(str(m.get('section_name') or '').split()) or 'Lineup')[:80],
                'role': ' '.join(str(m.get('role') or '').split()).strip()[:80],
                'name': name,
                'bio': str(m.get('bio') or '').strip()[:2000],
                'sort_order': created,
            }
            for field in url_fields:
                data[field] = str(m.get(field) or '').strip()[:500]
            EventLineupMember.objects.create(**data)
            created += 1
            if created >= 100:
                break

    def create(self, validated_data):
        ticket_types_data = validated_data.pop('ticket_types', [])
        lineup_members_data = validated_data.pop('lineup_members', None)
        venue_name = validated_data.pop('venue_name', None)
        if validated_data.get('visibility') == 'PRIVATE' and not validated_data.get('private_code'):
            import secrets
            validated_data['private_code'] = secrets.token_urlsafe(12)
        category_name = validated_data.pop('category_name', None)
        latitude = validated_data.pop('latitude', None)
        longitude = validated_data.pop('longitude', None)
        
        if venue_name:
            venue, _ = Venue.objects.get_or_create(
                name=venue_name, 
                defaults={'location': venue_name}
            )
            changed = []
            if latitude is not None:
                venue.latitude = latitude
                changed.append('latitude')
            if longitude is not None:
                venue.longitude = longitude
                changed.append('longitude')
            if changed:
                venue.save(update_fields=changed)
            validated_data['venue'] = venue
            
        if category_name:
            from django.utils.text import slugify
            cat, _ = EventCategory.objects.get_or_create(slug=slugify(category_name), defaults={'name': category_name.title()})
            validated_data['category'] = cat
            
        # Generate slug - event name only, no random suffix.
        #
        # Existing events keep whatever slug they already have; this only
        # affects newly created ones. Because the URL is now purely the event
        # name, a duplicate name is rejected (see validate_title) rather than
        # hidden behind a suffix.
        # Short link: lowercase letters and numbers only (no dashes / "event").
        if not validated_data.get('slug'):
            title = validated_data.get('title', '')
            validated_data['slug'] = next_available_slug(title or 'myevent')

        event = Event.objects.create(**validated_data)
        for idx, ticket_data in enumerate(ticket_types_data):
            ticket_data.setdefault('sort_order', idx)
            TicketType.objects.create(event=event, **ticket_data)
        if lineup_members_data is not None:
            self._sync_lineup_members(event, lineup_members_data)
        return event

    def update(self, instance, validated_data):
        ticket_types_data = validated_data.pop('ticket_types', None)
        lineup_members_data = validated_data.pop('lineup_members', None)
        venue_name = validated_data.pop('venue_name', None)
        if validated_data.get('visibility') == 'PRIVATE' and not (instance.private_code or '').strip():
            import secrets
            validated_data['private_code'] = secrets.token_urlsafe(12)
        category_name = validated_data.pop('category_name', None)
        latitude = validated_data.pop('latitude', None)
        longitude = validated_data.pop('longitude', None)
        
        if venue_name:
            venue, _ = Venue.objects.get_or_create(
                name=venue_name, 
                defaults={'location': venue_name}
            )
            changed = []
            if latitude is not None:
                venue.latitude = latitude
                changed.append('latitude')
            if longitude is not None:
                venue.longitude = longitude
                changed.append('longitude')
            if changed:
                venue.save(update_fields=changed)
            validated_data['venue'] = venue
            
        if category_name:
            from django.utils.text import slugify
            cat, _ = EventCategory.objects.get_or_create(slug=slugify(category_name), defaults={'name': category_name.title()})
            validated_data['category'] = cat

        old_slug = instance.slug
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if instance.title:
            instance.title = ' '.join(instance.title.split())
        if not instance.slug:
            instance.slug = next_available_slug(instance.title or 'myevent', exclude_pk=instance.pk)
        instance.save()
        if old_slug and instance.slug and old_slug != instance.slug:
            from core.models import EventSlugAlias
            EventSlugAlias.objects.get_or_create(old_slug=old_slug, defaults={'event': instance})

        if ticket_types_data is not None:
            # Only delete ticket types that have zero sales.
            # Ticket types with sales are preserved to protect existing orders.
            existing_ids = set(instance.ticket_types.values_list('id', flat=True))
            incoming_ids = {t.get('id') for t in ticket_types_data if t.get('id')}

            # IDs to delete: exist in DB but not in incoming data AND have 0 sales
            ids_to_remove = existing_ids - incoming_ids
            removable = instance.ticket_types.filter(id__in=ids_to_remove, quantity_sold=0)
            protected_count = instance.ticket_types.filter(id__in=ids_to_remove).exclude(quantity_sold=0).count()
            removable.delete()

            if protected_count > 0:
                # We don't fail the entire update; we just skip deleting sold ticket types.
                pass

            # Upsert remaining ticket types
            for idx, ticket_data in enumerate(ticket_types_data):
                ticket_id = ticket_data.pop('id', None)
                ticket_data.setdefault('sort_order', idx)
                if ticket_id and ticket_id in existing_ids:
                    instance.ticket_types.filter(id=ticket_id).update(**ticket_data)
                else:
                    TicketType.objects.create(event=instance, **ticket_data)

        if lineup_members_data is not None:
            self._sync_lineup_members(instance, lineup_members_data)

        return instance


# ==========================================
# CHECKOUT SERIALIZERS
# ==========================================
class CheckoutItemSerializer(serializers.Serializer):
    """A single line item in the checkout request."""
    ticket_type_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=10)


class CheckoutAttendeeSerializer(serializers.Serializer):
    """A single ticket holder supplied at checkout (one per ticket)."""
    ticket_type_id = serializers.IntegerField()
    first_name = serializers.CharField(max_length=100)
    last_name = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=''
    )
    email = serializers.EmailField()

    def validate_email(self, value):
        from core.utils.email_validation import normalise_email
        return normalise_email(value)


class CheckoutRequestSerializer(serializers.Serializer):
    """Payload for the checkout endpoint."""
    event_id = serializers.IntegerField()
    items = CheckoutItemSerializer(many=True, min_length=1)
    # Optional guest checkout fields
    guest_name = serializers.CharField(required=False, allow_blank=True, default='')
    guest_email = serializers.EmailField(required=False, allow_blank=True, default='')
    guest_phone = serializers.CharField(required=False, allow_blank=True, default='')

    # Optional per-ticket holders. When omitted, every ticket is issued to the
    # buyer (the payment email).
    attendees = CheckoutAttendeeSerializer(many=True, required=False, default=list)

    # Discounts & Referrals
    discount_code = serializers.CharField(required=False, allow_blank=True, default='')
    waitlist_token = serializers.CharField(required=False, allow_blank=True, default='')
    access_code = serializers.CharField(required=False, allow_blank=True, default='')
    invitation_token = serializers.CharField(required=False, allow_blank=True, default='')
    access_password = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_guest_email(self, value):
        from core.utils.email_validation import normalise_email
        return normalise_email(value)


class OrderItemSerializer(serializers.ModelSerializer):
    ticket_type_name = serializers.SerializerMethodField()
    ticket_type_tier = serializers.CharField(source='ticket_type.tier', read_only=True)

    def get_ticket_type_name(self, obj):
        return (obj.ticket_type.name or '').upper() if obj.ticket_type_id else ''

    class Meta:
        model = OrderItem
        fields = ('id', 'ticket_type', 'ticket_type_name', 'ticket_type_tier',
                  'quantity', 'unit_price', 'line_total')


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = (
            'id', 'event', 'subtotal', 'discount_amount', 'fee_amount',
            'total_amount', 'status', 'items', 'created_at',
        )


class TicketSerializer(serializers.ModelSerializer):
    ticket_type_name = serializers.SerializerMethodField()

    def get_ticket_type_name(self, obj):
        return (obj.ticket_type.name or '').upper() if obj.ticket_type_id else ''
    ticket_type_tier = serializers.CharField(source='ticket_type.tier', read_only=True)
    ticket_type_design = serializers.SerializerMethodField()
    event_title = serializers.CharField(source='order.event.title', read_only=True)
    event_start_time = serializers.DateTimeField(source='order.event.start_time', read_only=True)
    event_end_time = serializers.DateTimeField(source='order.event.end_time', read_only=True)
    event_is_online = serializers.BooleanField(source='order.event.is_online', read_only=True)
    event_image = serializers.SerializerMethodField()
    event_venue = serializers.SerializerMethodField()
    checked_in_at = serializers.SerializerMethodField()
    checked_in_by = serializers.SerializerMethodField()
    order_id = serializers.IntegerField(read_only=True)
    order_reference = serializers.SerializerMethodField()
    event_meeting_link = serializers.SerializerMethodField()
    event_meeting_platform = serializers.SerializerMethodField()
    event_meeting_passcode = serializers.SerializerMethodField()
    event_meeting_notes = serializers.SerializerMethodField()
    circle_level = serializers.SerializerMethodField()

    def get_circle_level(self, obj):
        try:
            from core.utils.score import score_badge_for
            order = obj.order
            user = order.attendee.user if order.attendee_id and order.attendee.user_id else None
            if not user:
                email = obj.attendee_email or order.guest_email
                if email:
                    user = User.objects.filter(email__iexact=email).first()
            badge = score_badge_for(user, respect_hide=True) if user else None
            return (badge or {}).get('level') or ''
        except Exception:
            return ''

    def get_ticket_type_design(self, obj):
        try:
            return obj.ticket_type.design_category or 'GENERAL_ADMISSION'
        except Exception:
            return 'GENERAL_ADMISSION'

    def _meeting_event(self, obj):
        try:
            return obj.order.event
        except Exception:
            return None

    def get_event_meeting_link(self, obj):
        from core.utils.meeting import is_link_released
        event = self._meeting_event(obj)
        if event and is_link_released(event):
            return event.meeting_link or ''
        return ''

    def get_event_meeting_platform(self, obj):
        event = self._meeting_event(obj)
        return (event.meeting_platform or '') if event else ''

    def get_event_meeting_passcode(self, obj):
        from core.utils.meeting import is_link_released
        event = self._meeting_event(obj)
        if event and is_link_released(event):
            return event.meeting_passcode or ''
        return ''

    def get_event_meeting_notes(self, obj):
        from core.utils.meeting import is_link_released
        event = self._meeting_event(obj)
        if event and is_link_released(event):
            return event.meeting_notes or ''
        return ''

    def get_order_reference(self, obj):
        order = obj.order
        if not order:
            return ''
        payment = getattr(order, 'payment', None)
        return payment.reference if payment else f'ORD-{order.id}'

    class Meta:
        model = Ticket
        fields = (
            'id', 'order_id', 'order_reference', 'ticket_type_name', 'ticket_type_tier', 'ticket_type_design', 'event_title',
            'event_start_time', 'event_end_time', 'event_is_online', 'event_image', 'event_venue',
            'attendee_name', 'attendee_email', 'status', 'qr_token',
            'checked_in_at', 'checked_in_by',
            'issued_at', 'created_at',
            'event_meeting_link', 'event_meeting_platform', 'event_meeting_passcode', 'event_meeting_notes',
            'circle_level',
        )

    def _valid_checkin(self, obj):
        checkins = getattr(obj, '_serializer_valid_checkins', None)
        if checkins is None:
            checkins = list(
                obj.checkins.filter(status='Valid').select_related('scanned_by').order_by('-scanned_at')
            )
            obj._serializer_valid_checkins = checkins
        return checkins[0] if checkins else None

    def get_checked_in_at(self, obj):
        checkin = self._valid_checkin(obj)
        return checkin.scanned_at if checkin else None

    def get_checked_in_by(self, obj):
        checkin = self._valid_checkin(obj)
        if not checkin or not checkin.scanned_by:
            return ''
        user = checkin.scanned_by
        return (user.get_full_name() or '').strip() or user.username or user.email

    def get_event_venue(self, obj):
        venue = obj.order.event.venue
        return venue.name if venue else None
        
    def get_event_image(self, obj):
        cover = obj.order.event.cover_image
        if not cover:
            return None
        # cover_image is a URLField (plain string), not a FileField
        # If it's already an absolute URL, return it directly
        if cover.startswith(('http://', 'https://')):
            return cover
            
        # Ensure it has the /media/ prefix if it's a relative path
        if not cover.startswith('/'):
            if not cover.startswith('media/'):
                cover = f'/media/{cover}'
            else:
                cover = f'/{cover}'
                
        # Build an absolute URI from the request
        request = self.context.get('request')
        if request:
            return request.build_absolute_uri(cover)
        return cover


# ==========================================
# WALLET & PAYOUT SERIALIZERS
# ==========================================

from core.models import OrganizerBankAccount

class OrganizerBankAccountSerializer(serializers.ModelSerializer):
    masked_number = serializers.SerializerMethodField()
    name_matches_organizer = serializers.SerializerMethodField()
    expected_account_name = serializers.SerializerMethodField()

    class Meta:
        model = OrganizerBankAccount
        fields = (
            'id', 'bank_name', 'bank_code', 'account_number',
            'masked_number', 'account_name', 'is_default', 'created_at',
            'name_matches_organizer', 'expected_account_name',
        )
        read_only_fields = fields

    def get_masked_number(self, obj):
        num = obj.account_number
        return f'••••{num[-4:]}' if len(num) >= 4 else num

    def get_name_matches_organizer(self, obj):
        """Whether the saved account name still matches the organizer's current
        name. Accounts saved before a name change can drift out of sync, so the
        payout UI re-validates instead of trusting the save-time check."""
        from core.utils.transfers import is_bank_name_valid_for_organizer

        organizer = getattr(obj, 'organizer', None)
        if organizer is None:
            return False
        return is_bank_name_valid_for_organizer(organizer, obj.account_name)

    def get_expected_account_name(self, obj):
        from core.utils.transfers import get_organizer_name_for_display

        organizer = getattr(obj, 'organizer', None)
        return get_organizer_name_for_display(organizer) if organizer else ''


class OrganizerWalletSerializer(serializers.ModelSerializer):
    pending_payout = serializers.SerializerMethodField()
    default_bank_account = serializers.SerializerMethodField()

    class Meta:
        model = OrganizerWallet
        fields = (
            'available_balance', 'total_earnings', 'total_payouts',
            'pending_payout', 'updated_at',
            'default_bank_account',
            'bank_name', 'bank_code', 'account_number', 'account_name',
        )
        read_only_fields = fields

    def get_default_bank_account(self, obj):
        """The bank account payouts actually use. Payouts read from
        OrganizerBankAccount, so the wallet summary must expose the same row
        instead of the legacy single-slot fields."""
        accounts = getattr(obj.organizer, 'bank_accounts', None)
        if accounts is None:
            return None
        account = accounts.filter(is_default=True).first() or accounts.first()
        if account is None:
            return None
        return OrganizerBankAccountSerializer(account).data

    def get_pending_payout(self, obj):
        """Sum of amounts reserved by PROCESSING payouts."""
        from django.db.models import Sum
        from core.models import Payout
        result = Payout.objects.filter(
            wallet=obj, status='PROCESSING'
        ).aggregate(total=Sum('amount'))
        return result['total'] or 0


class WalletTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = WalletTransaction
        fields = ('id', 'type', 'amount', 'balance_after', 'reference', 'description', 'created_at')
        read_only_fields = fields


FRIENDLY_PAYOUT_FAILED = "Your payout is delayed. We're on it and will update you shortly."


class PayoutSerializer(serializers.ModelSerializer):
    masked_account_number = serializers.SerializerMethodField()
    failure_reason = serializers.SerializerMethodField()

    class Meta:
        model = Payout
        fields = (
            'id', 'amount', 'payout_charge', 'amount_received',
            'status', 'provider', 'reference', 'bank_name',
            'account_number', 'masked_account_number', 'account_name',
            'failure_reason', 'requested_at', 'processed_at',
        )
        read_only_fields = fields

    def get_failure_reason(self, obj):
        if obj.status in ('FAILED', 'REVERSED') and (obj.failure_reason or '').strip():
            return FRIENDLY_PAYOUT_FAILED
        return ''

    def get_masked_account_number(self, obj):
        num = obj.account_number
        return f'••••{num[-4:]}' if len(num) >= 4 else num


class PayoutRequestSerializer(serializers.Serializer):
    """Validates an organizer's payout withdrawal request."""
    amount = serializers.IntegerField(min_value=10_000, help_text='Amount in kobo. Minimum 100.')
    bank_account_id = serializers.IntegerField(help_text='ID of a saved OrganizerBankAccount.')


class AdminPayoutSerializer(serializers.ModelSerializer):
    organizer_name = serializers.CharField(source='wallet.organizer.company_name', read_only=True)
    organizer_email = serializers.EmailField(source='wallet.organizer.user.email', read_only=True)

    class Meta:
        model = Payout
        fields = (
            'id', 'amount', 'payout_charge', 'amount_received',
            'status', 'reference', 'bank_name',
            'account_number', 'account_name', 'bank_code',
            'organizer_name', 'organizer_email',
            'failure_reason', 'paystack_transfer_code',
            'admin_resolved',
            'requested_at', 'processed_at',
        )
        read_only_fields = fields


# ==========================================
# FIND TICKET SERIALIZERS
# ==========================================
class FindTicketRequestSerializer(serializers.Serializer):
    """At least one lookup field is required."""
    reference = serializers.CharField(required=False, allow_blank=True, default='')
    order_reference = serializers.CharField(required=False, allow_blank=True, default='')
    email = serializers.EmailField(required=False, allow_blank=True, default='')
    phone = serializers.CharField(required=False, allow_blank=True, default='')
    phone_number = serializers.CharField(required=False, allow_blank=True, default='')

    def validate(self, data):
        ref = data.get('reference') or data.get('order_reference') or ''
        em = data.get('email') or ''
        ph = data.get('phone') or data.get('phone_number') or ''
        data['reference'] = ref
        data['phone'] = ph
        data['email'] = em
        if not any([ref, em, ph]):
            raise serializers.ValidationError('At least one of reference, email, or phone is required.')
        return data


class FindTicketResultSerializer(serializers.Serializer):
    event_title = serializers.CharField()
    ticket_type_name = serializers.CharField()
    attendee_name_masked = serializers.CharField()
    attendee_email_masked = serializers.CharField()
    status = serializers.CharField()
    order_reference = serializers.CharField()
    ticket_count = serializers.IntegerField()
    ticket_type = serializers.CharField(required=False)
    attendee_name = serializers.CharField(required=False)
    quantity = serializers.IntegerField(required=False)
    # NOTE: the QR token is deliberately NOT exposed here. This endpoint is
    # public, so including it let anyone who knew a buyer's email fetch a
    # live, scannable pass. Pass links are resolved through the
    # authenticated /api/tickets/access/ and /api/tickets/public/<token>/
    # endpoints instead, which check the caller's permissions.


# ==========================================
# ENGAGEMENT SERIALIZERS (Save / Follow)
# ==========================================
class SavedEventSerializer(serializers.ModelSerializer):
    event = EventSerializer(read_only=True)
    saved_at = serializers.DateTimeField(source='created_at', read_only=True)

    class Meta:
        model = SavedEvent
        fields = ('id', 'event', 'saved_at')
        read_only_fields = fields


class FollowedOrganizerSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source='organizer.company_name', read_only=True)
    is_verified = serializers.BooleanField(source='organizer.is_verified', read_only=True)
    organizer_id = serializers.IntegerField(source='organizer.id', read_only=True)
    follower_count = serializers.SerializerMethodField()
    upcoming_event_count = serializers.SerializerMethodField()
    followed_at = serializers.DateTimeField(source='created_at', read_only=True)

    class Meta:
        model = FollowedOrganizer
        fields = ('id', 'organizer_id', 'company_name', 'is_verified', 'follower_count', 'upcoming_event_count', 'followed_at', 'notify_email', 'notify_in_app', 'notify_whatsapp')
        read_only_fields = fields

    def get_follower_count(self, obj):
        return obj.organizer.followers.count()

    def get_upcoming_event_count(self, obj):
        from django.utils import timezone
        return Event.objects.filter(
            organizer=obj.organizer,
            status__in=['PUBLISHED', 'LIVE'],
            start_time__gte=timezone.now()
        ).count()

from core.models import SupportTicket

class SupportTicketSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source='user.email', read_only=True)
    user_name = serializers.CharField(source='user.get_full_name', read_only=True)
    
    class Meta:
        model = SupportTicket
        fields = '__all__'
        read_only_fields = ('user', 'status', 'created_at', 'updated_at')


from core.models import WaitlistEntry

class WaitlistEntrySerializer(serializers.ModelSerializer):
    ticket_type_name = serializers.CharField(source='ticket_type.name', read_only=True)
    ticket_type_price = serializers.IntegerField(source='ticket_type.price', read_only=True)
    ticket_type_tier = serializers.CharField(source='ticket_type.tier', read_only=True)
    available_inventory = serializers.SerializerMethodField()

    class Meta:
        model = WaitlistEntry
        fields = (
            'id', 'event', 'ticket_type', 'ticket_type_name', 'ticket_type_price',
            'ticket_type_tier', 'name', 'email', 'phone', 'quantity', 'status',
            'access_token', 'reserved_until', 'order', 'notified', 'created_at',
            'available_inventory'
        )
        read_only_fields = ('id', 'status', 'access_token', 'reserved_until', 'order', 'notified', 'created_at')

    def get_available_inventory(self, obj):
        if not obj.ticket_type:
            return 0
        from django.db.models import Sum
        completed_sold = OrderItem.objects.filter(
            ticket_type=obj.ticket_type,
            order__status='COMPLETED'
        ).aggregate(total=Sum('quantity'))['total']
        sold = max(int(completed_sold or 0), int(obj.ticket_type.quantity_sold or 0))
        return max(0, obj.ticket_type.quantity - sold)
