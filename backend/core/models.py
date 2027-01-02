from django.db import models
from django.contrib.auth.models import AbstractUser

# ==========================================
# AUTHENTICATION & PROFILES
# ==========================================
class User(AbstractUser):
    ROLE_CHOICES = (
        ('ADMIN', 'Admin'),
        ('ORGANIZER', 'Organiser'),
        ('ATTENDEE', 'Attendee'),
    )
    ADMIN_ROLE_CHOICES = (
        ('SUPER_ADMIN', 'Super admin'),
        ('FINANCE', 'Finance'),
        ('SUPPORT', 'Support'),
        ('CONTENT', 'Content'),
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='ATTENDEE')
    email = models.EmailField(unique=True)
    is_suspended = models.BooleanField(default=False)
    admin_role = models.CharField(max_length=20, choices=ADMIN_ROLE_CHOICES, default='SUPER_ADMIN')
    two_factor_enabled = models.BooleanField(default=True)
    two_factor_code = models.CharField(max_length=10, blank=True, default='')
    two_factor_expires_at = models.DateTimeField(null=True, blank=True)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username']



class EmailVerificationCode(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='verification_code')
    code = models.CharField(max_length=4)
    created_at = models.DateTimeField(auto_now_add=True)

    def is_expired(self):
        # Expires in 30 minutes (mail relays can delay delivery)
        from django.utils import timezone
        import datetime
        return timezone.now() > self.created_at + datetime.timedelta(minutes=30)

class AttendeeProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    phone_number = models.CharField(max_length=20, blank=True)
    whatsapp_number = models.CharField(max_length=30, blank=True, default='')
    whatsapp_opt_in = models.BooleanField(default=False)
    whatsapp_opt_in_at = models.DateTimeField(null=True, blank=True)
    # Additional fields can go here

class OrganizerProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    company_name = models.CharField(max_length=255)
    is_verified = models.BooleanField(default=False)
    contact_email = models.EmailField(blank=True)
    contact_email_updated_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text='When the organizer last changed their contact email. Used to enforce the 7-day change limit.',
    )
    bio = models.TextField(blank=True)
    website = models.URLField(blank=True)
    instagram_handle = models.CharField(max_length=100, blank=True)
    logo = models.URLField(max_length=500, null=True, blank=True)
    sales_notifications = models.BooleanField(default=True, help_text="Receive an email every time a ticket is sold.")
    weekly_summary = models.BooleanField(default=True, help_text="Receive a weekly digest of all sales and check-ins.")
    phone_number = models.CharField(
        max_length=20,
        blank=True,
        default='',
        help_text='Organizer WhatsApp number. Editable at any time from Profile Settings.',
    )
    onboarding_completed = models.BooleanField(
        default=False,
        help_text=(
            'Set once the organizer has supplied their full name and phone '
            'number after sign-up. Full name is locked from then on.'
        ),
    )

    @property
    def has_locked_name(self):
        """True once a personal name has been recorded (it can never change)."""
        user = self.user
        return bool((user.get_full_name() or '').strip())

class OrganizerVerification(models.Model):
    organizer = models.OneToOneField(OrganizerProfile, on_delete=models.CASCADE)
    status = models.CharField(max_length=50, default='Unverified') # Unverified, Verification Submitted, Under Review, Verified, Rejected
    cac_document = models.FileField(upload_to='verifications/cac/', null=True, blank=True)
    id_document = models.FileField(upload_to='verifications/id/', null=True, blank=True)
    address = models.TextField(blank=True, default='')
    address_document = models.FileField(upload_to='verifications/address/', null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

# ==========================================
# EVENTS & VENUES
# ==========================================
class EventCategory(models.Model):
    name = models.CharField(max_length=100)
    slug = models.SlugField(unique=True, blank=True, max_length=100)
    icon_name = models.CharField(max_length=50, blank=True, help_text="Lucide icon name, e.g., 'Music'")
    image_url = models.URLField(blank=True, help_text="URL to background cover image")

class Venue(models.Model):
    name = models.CharField(max_length=255)
    location = models.CharField(max_length=255)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)

class Event(models.Model):
    STATUS_CHOICES = (
        ('DRAFT', 'Draft'),
        ('SUBMITTED', 'Submitted'),
        ('UNDER_REVIEW', 'Under Review'),
        ('APPROVED', 'Approved'),
        ('CHANGES_REQUIRED', 'Changes Required'),
        ('REJECTED', 'Rejected'),
        ('PUBLISHED', 'Published'),
        ('LIVE', 'Live'),
        ('COMPLETED', 'Completed'),
        ('CANCELLED', 'Cancelled'),
        ('ARCHIVED', 'Archived'),
    )

    EVENT_TYPE_CHOICES = (
        ('PHYSICAL', 'Physical'),
        ('ONLINE', 'Online'),
        ('HYBRID', 'Hybrid'),
    )

    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE)
    category = models.ForeignKey(EventCategory, on_delete=models.SET_NULL, null=True)
    venue = models.ForeignKey(Venue, on_delete=models.SET_NULL, null=True, blank=True)
    
    # Basic Info
    title = models.CharField(max_length=255)
    slug = models.SlugField(unique=True, blank=True, max_length=255)
    description = models.TextField(blank=True)
    cover_image = models.URLField(max_length=500, null=True, blank=True)
    event_type = models.CharField(max_length=50, choices=EVENT_TYPE_CHOICES, default='PHYSICAL')
    
    # Location details (if physical/hybrid)
    country = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    city = models.CharField(max_length=100, blank=True)
    
    # Timing & Capacity
    start_time = models.DateTimeField(null=True, blank=True)
    end_time = models.DateTimeField(null=True, blank=True)
    capacity = models.IntegerField(default=0)
    
    # Additional Details
    organizer_contact = models.CharField(max_length=255, blank=True, help_text="Email or phone for attendee inquiries.")
    notification_email = models.EmailField(
        blank=True,
        default='',
        help_text=(
            'Event-specific inbox for ticket sale and event notifications. '
            'Each event can point at a different address.'
        ),
    )
    instagram_handle = models.CharField(max_length=100, blank=True, help_text="Instagram handle for the event")
    tiktok_handle = models.CharField(max_length=100, blank=True, help_text="TikTok handle for the event")
    whatsapp_group_link = models.URLField(max_length=500, blank=True, default="", help_text="WhatsApp group invite link for the event")
    location_name = models.CharField(max_length=255, blank=True, help_text="Optional name of the location")
    emergency_contact = models.CharField(max_length=255, blank=True, help_text="Emergency contact info.")
    age_restriction = models.CharField(max_length=50, blank=True, help_text="e.g., '18+', 'None', '21 and over'")
    dress_code = models.CharField(max_length=100, blank=True, help_text="e.g., 'Casual', 'Black Tie', 'No specific dress code'")
    lineup = models.TextField(blank=True, help_text="Lineup or artists where applicable")
    # Event tags (Part 2 item 32): age limit, dress code, Outdoor, Free drinks, Parking...
    tags = models.JSONField(default=list, blank=True, help_text="Event tags for display, search and filters.")
    # Event series (Part 2 item 31): links repeated editions for Event Intelligence.
    series_name = models.CharField(max_length=255, blank=True, default='')
    edition_number = models.PositiveIntegerField(default=1)
    
    # Settings & Status
    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='DRAFT')
    is_online = models.BooleanField(default=False) # Keep for backward compatibility or replace logic with event_type
    meeting_link = models.URLField(max_length=500, blank=True, default='')
    meeting_platform = models.CharField(max_length=40, blank=True, default='')
    meeting_passcode = models.CharField(max_length=100, blank=True, default='')
    meeting_notes = models.TextField(blank=True, default='')
    LINK_RELEASE_CHOICES = (
        ('IMMEDIATE', 'Immediately'),
        ('SCHEDULED', 'Scheduled'),
        ('MANUAL', 'Manual'),
    )
    link_release = models.CharField(max_length=20, choices=LINK_RELEASE_CHOICES, default='IMMEDIATE')
    link_release_hours = models.PositiveIntegerField(default=1)
    meeting_link_sent_at = models.DateTimeField(null=True, blank=True)
    self_checkin_enabled = models.BooleanField(default=False)
    is_hidden = models.BooleanField(default=False, help_text='Hidden from public lists and pages by CirclePass admin')
    VISIBILITY_CHOICES = (
        ('PUBLIC', 'Public'),
        ('PRIVATE', 'Private'),
    )
    visibility = models.CharField(max_length=10, choices=VISIBILITY_CHOICES, default='PUBLIC')
    private_code = models.CharField(max_length=64, blank=True, default='', db_index=True)
    private_password = models.CharField(max_length=128, blank=True, default='')
    gallery_extends_until = models.DateTimeField(null=True, blank=True)
    organizer_reminder_sent_at = models.DateTimeField(null=True, blank=True)
    reminder_24h_enabled = models.BooleanField(default=True, help_text='Send the 24-hour attendee reminder email.')
    reminder_3h_enabled = models.BooleanField(default=True, help_text='Send the 3-hour attendee reminder.')
    reminder_24h_text = models.TextField(blank=True, default='', help_text='Optional custom note for the 24-hour reminder.')
    reminder_3h_text = models.TextField(blank=True, default='', help_text='Optional custom note for the 3-hour reminder.')
    # Pre-sale / interest list (Part 4 item 47). While this is on, the public
    # page offers "Join the interest list" instead of Get Tickets.
    interest_list_enabled = models.BooleanField(
        default=False,
        help_text='Show the interest list instead of Get Tickets until sales open.',
    )
    interest_list_fields = models.JSONField(
        default=list,
        blank=True,
        help_text="Extra sign-up fields beyond email: name, phone, city.",
    )
    interest_custom_questions = models.JSONField(
        default=list,
        blank=True,
        help_text='Up to three custom questions asked on the interest form.',
    )
    PRE_SALE_MODE_CHOICES = (
        ('AUTOMATIC', 'Automatic'),
        ('MANUAL', 'Manual'),
    )
    pre_sale_mode = models.CharField(max_length=20, choices=PRE_SALE_MODE_CHOICES, default='AUTOMATIC')
    pre_sale_discount_percent = models.PositiveIntegerField(
        default=0,
        help_text='Optional pre-sale discount percentage for everyone on the list. 0 = no discount.',
    )
    pre_sale_discount_hours = models.PositiveIntegerField(
        default=48,
        help_text='How long the pre-sale discount stays valid after sales open.',
    )
    pre_sale_discount = models.ForeignKey(
        'Discount',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='+',
        help_text='Discount code created for the interest list when sales open.',
    )
    pre_sale_opened_at = models.DateTimeField(null=True, blank=True)
    pre_sale_notified_at = models.DateTimeField(null=True, blank=True)
    buyer_referral_reward_type = models.CharField(
        max_length=20, blank=True, default='NONE',
        choices=(('NONE', 'No reward'), ('CASH', 'Cash per ticket'), ('FREE_TICKET', 'Free ticket after set sales')),
    )
    buyer_referral_reward_value = models.PositiveIntegerField(default=0, help_text='Kobo per ticket for CASH, or number of sales for FREE_TICKET.')
    absorb_fees = models.BooleanField(
        default=False,
        help_text='If True, organizer absorbs the 5% CirclePass fee. If False, buyer pays it.',
    )
    personalized_dp_enabled = models.BooleanField(
        default=False, 
        help_text="Organizer can enable/disable Personalized DP for the event"
    )
    sales_paused = models.BooleanField(default=False, help_text="If True, ticket sales are paused.")
    waitlist_enabled = models.BooleanField(default=False, help_text="If True, waitlist is enabled for sold out tickets.")
    has_onsite_services = models.BooleanField(default=False, help_text="Charges 13% of ticket price if enabled.")
    page_views = models.PositiveIntegerField(default=0, help_text="Total number of page views")

    def __str__(self):
        return self.title

    @property
    def location(self):
        """Returns the formatted location string for the event."""
        if getattr(self, 'is_online', False) or getattr(self, 'event_type', '') == 'ONLINE':
            return "Online Event"
        if getattr(self, 'venue', None) and self.venue.name:
            if getattr(self, 'city', None):
                return f"{self.venue.name}, {self.city}"
            return self.venue.name
        if getattr(self, 'location_name', None):
            if getattr(self, 'city', None):
                return f"{self.location_name}, {self.city}"
            return self.location_name
        if getattr(self, 'city', None):
            if getattr(self, 'country', None):
                return f"{self.city}, {self.country}"
            return self.city
        return "Location TBA"

class EventLineupMember(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='lineup_members')
    section_name = models.CharField(max_length=80, default='Lineup')
    role = models.CharField(max_length=80, blank=True, default='')
    name = models.CharField(max_length=150)
    bio = models.TextField(blank=True, default='')
    photo = models.URLField(max_length=500, blank=True, default='')
    x_url = models.URLField(max_length=500, blank=True, default='')
    instagram_url = models.URLField(max_length=500, blank=True, default='')
    linkedin_url = models.URLField(max_length=500, blank=True, default='')
    facebook_url = models.URLField(max_length=500, blank=True, default='')
    whatsapp_url = models.URLField(max_length=500, blank=True, default='')
    website_url = models.URLField(max_length=500, blank=True, default='')
    sort_order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['sort_order', 'id']

    def __str__(self):
        return f'{self.name} ({self.event_id})'


class EventGalleryItem(models.Model):
    MEDIA_TYPE_CHOICES = (
        ('IMAGE', 'Photo'),
        ('VIDEO', 'Video'),
    )
    STATUS_CHOICES = (
        ('PENDING', 'Pending approval'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
    )
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='gallery_items')
    uploader_user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='gallery_uploads')
    uploader_name = models.CharField(max_length=150, blank=True, default='')
    uploader_email = models.EmailField(blank=True, default='')
    media_url = models.URLField(max_length=600)
    thumbnail_url = models.URLField(max_length=600, blank=True, default='')
    media_type = models.CharField(max_length=10, choices=MEDIA_TYPE_CHOICES, default='IMAGE')
    caption = models.CharField(max_length=300, blank=True, default='')
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    is_reported = models.BooleanField(default=False)
    report_reason = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'{self.event_id} gallery item {self.id}'


class EventSlugAlias(models.Model):
    """Old event links that should keep resolving after a slug change."""
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='slug_aliases')
    old_slug = models.CharField(max_length=255, unique=True)

    def __str__(self):
        return f'{self.old_slug} -> {self.event_id}'


class EventScreening(models.Model):
    event = models.OneToOneField(Event, on_delete=models.CASCADE)
    ai_status = models.CharField(max_length=50) # Auto-Approve, Changes Required, Human Admin Review
    confidence_score = models.IntegerField(default=0)

# ==========================================
# TICKETS & ORDERS
# ==========================================
class TicketType(models.Model):
    TIER_CHOICES = (
        ('FREE', 'Free'),
        ('EARLY_BIRD', 'Early Bird'),
        ('REGULAR', 'Regular'),
        ('VIP', 'VIP'),
        ('VVIP', 'VVIP'),
        ('CUSTOM', 'Custom'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='ticket_types')
    tier = models.CharField(max_length=20, choices=TIER_CHOICES, default='REGULAR')
    name = models.CharField(max_length=100, help_text='Display name, e.g. "Super Early Bird", "Gold Table"')
    description = models.TextField(blank=True)
    price = models.IntegerField(default=0, help_text='Price in kobo. Must be 0 for FREE tier.')
    quantity = models.IntegerField(default=0, help_text='Total inventory for this ticket type.')
    quantity_sold = models.IntegerField(default=0, help_text='Number of tickets sold. Updated atomically.')
    sale_start = models.DateTimeField(null=True, blank=True, help_text='When this ticket goes on sale.')
    sale_end = models.DateTimeField(null=True, blank=True, help_text='When this ticket stops selling.')
    sale_start_on_previous_sellout = models.BooleanField(
        default=False,
        help_text='Start selling automatically when the ticket tier above sells out.',
    )
    is_active = models.BooleanField(default=True)
    is_private = models.BooleanField(
        default=False,
        help_text='Requires a private access link, code or personal invitation to buy.',
    )
    design_category = models.CharField(
        max_length=30,
        choices=(
            ('GENERAL_ADMISSION', 'General Admission'),
            ('VIP', 'VIP'),
            ('VVIP', 'VVIP'),
            ('SPECIAL_GUEST', 'Special Guest'),
            ('COMPLIMENTARY', 'Complimentary'),
        ),
        default='GENERAL_ADMISSION',
        help_text='Automatic ticket design selected from the ticket category.',
    )
    sort_order = models.IntegerField(default=0, help_text='Display ordering within the event.')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['sort_order', 'price']

    def resolve_design_category(self):
        name = ' '.join(str(self.name or '').split()).upper()
        tier = (self.tier or '').upper()
        if 'SPECIAL GUEST' in name or 'SPECIALGUEST' in name or tier == 'SPECIAL_GUEST':
            return 'SPECIAL_GUEST'
        if 'COMPLIMENTARY' in name or 'COMP' in name.split() or tier == 'COMPLIMENTARY':
            return 'COMPLIMENTARY'
        if 'VVIP' in name or tier == 'VVIP':
            return 'VVIP'
        if 'VIP' in name or tier == 'VIP':
            return 'VIP'
        return 'GENERAL_ADMISSION'

    def save(self, *args, **kwargs):
        if self.name:
            self.name = ' '.join(str(self.name).split()).upper()
        self.design_category = self.resolve_design_category()
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name} - {self.event.title}'

    @property
    def quantity_remaining(self):
        return max(self.quantity - self.quantity_sold, 0)

    @property
    def is_sold_out(self):
        from django.utils import timezone
        if self.sale_end and timezone.now() > self.sale_end:
            return True
        return self.quantity_remaining <= 0

    def clean(self):
        from django.core.exceptions import ValidationError
        from django.db.models import Sum

        # Enforce FREE tier must have price = 0
        if self.tier == 'FREE' and self.price != 0:
            raise ValidationError({'price': 'Free-tier tickets must have a price of ₦0 (0 kobo).'})

        # Enforce non-FREE tier must have price > 0
        if self.tier != 'FREE' and self.price <= 0:
            raise ValidationError({'price': 'Paid ticket tiers must have a price greater than ₦0.'})

        # Ensure total ticket quantity across all types does not exceed event capacity
        other_tickets = TicketType.objects.filter(event=self.event)
        if self.pk:
            other_tickets = other_tickets.exclude(pk=self.pk)

        current_total = other_tickets.aggregate(total=Sum('quantity'))['total'] or 0
        if current_total + self.quantity > self.event.capacity:
            raise ValidationError({
                'quantity': f'Total ticket quantity ({current_total + self.quantity}) '
                            f'cannot exceed event capacity ({self.event.capacity}).'
            })

class Order(models.Model):
    ORDER_STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
        ('CANCELLED', 'Cancelled'),
    )

    attendee = models.ForeignKey(AttendeeProfile, on_delete=models.CASCADE, null=True, blank=True)
    guest_email = models.EmailField(blank=True, help_text='For guest checkout when attendee is null.')
    guest_name = models.CharField(max_length=255, blank=True)
    guest_phone = models.CharField(max_length=20, blank=True, help_text='For guest checkout phone number.')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='orders')
    subtotal = models.IntegerField(default=0, help_text='Sum of ticket prices in kobo, before fees/discounts.')
    discount_amount = models.IntegerField(default=0, help_text='Discount amount in kobo.')
    fee_amount = models.IntegerField(default=0, help_text='CirclePass 5% service fee in kobo. 0 if free or absorbed.')
    total_amount = models.IntegerField(default=0, help_text='Final amount charged in kobo: subtotal - discount + fee.')
    status = models.CharField(max_length=50, choices=ORDER_STATUS_CHOICES, default='PENDING')
    private_access_type = models.CharField(max_length=20, blank=True, default='')
    private_access_id = models.IntegerField(null=True, blank=True)
    private_access_label = models.CharField(max_length=255, blank=True, default='')
    referral_code = models.CharField(max_length=100, blank=True, help_text='Code of the promoter or affiliate')
    expires_at = models.DateTimeField(null=True, blank=True, help_text='For PENDING paid orders. Null for free orders.')
    custom_field_responses = models.JSONField(default=dict, blank=True, help_text='Attendee answers: {field_id: value}')
    attendees = models.JSONField(
        default=list, blank=True,
        help_text='Per-ticket holders: [{ticket_type_id, first_name, last_name, email}]',
    )
    checkout_reminder_sent_at = models.DateTimeField(
        null=True, blank=True,
        help_text='When the "you left your ticket purchase unfinished" reminder was emailed.',
    )
    organizer_sale_notified_at = models.DateTimeField(
        null=True, blank=True,
        help_text='When the organizer was told about this sale. Resends never repeat it.',
    )
    event_reminder_sent_at = models.DateTimeField(
        null=True, blank=True,
        help_text='When the 24-hour attendee event reminder was sent for this order.',
    )
    event_reminder_3h_sent_at = models.DateTimeField(
        null=True, blank=True,
        help_text='When the 3-hour attendee event reminder was sent for this order.',
    )
    # Tracking attribution (Part 2 item 74): first and last touch source.
    first_source = models.CharField(max_length=50, blank=True, default='')
    last_source = models.CharField(max_length=50, blank=True, default='')
    source_campaign = models.CharField(max_length=100, blank=True, default='')
    visitor_id = models.CharField(max_length=64, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Order #{self.pk} - {self.event.title}'

class OrderItem(models.Model):
    """Individual line item within an order, linking to a specific ticket type."""
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='items')
    ticket_type = models.ForeignKey(TicketType, on_delete=models.PROTECT)
    quantity = models.IntegerField(default=1)
    unit_price = models.IntegerField(help_text='Price per ticket in kobo at time of purchase.')
    line_total = models.IntegerField(help_text='unit_price * quantity in kobo.')

    def __str__(self):
        return f'{self.quantity}x {self.ticket_type.name}'

class Ticket(models.Model):
    TICKET_STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('ISSUED', 'Issued'),
        ('ACTIVE', 'Active'),
        ('USED', 'Used'),
        ('EXPIRED', 'Expired'),
        ('INVALIDATED', 'Invalidated'),
    )

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='tickets')
    ticket_type = models.ForeignKey(TicketType, on_delete=models.PROTECT)
    attendee_name = models.CharField(max_length=255, blank=True, help_text='Name on ticket (supports buying for others).')
    attendee_email = models.EmailField(blank=True)
    status = models.CharField(max_length=50, choices=TICKET_STATUS_CHOICES, default='PENDING')
    qr_token = models.CharField(max_length=255, unique=True)
    issued_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'Ticket {self.qr_token[:8]}... - {self.ticket_type.name}'

# ==========================================
# CHECK-INS & OPERATIONS
# ==========================================
class CheckIn(models.Model):
    METHOD_CHOICES = (
        ('SCAN', 'QR scan'),
        ('MANUAL', 'Manual search'),
        ('SELF', 'Self check-in'),
    )
    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name='checkins')
    scanned_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=50) # Valid, Already Used, Invalid
    scanned_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='scans_performed')
    method = models.CharField(max_length=20, choices=METHOD_CHOICES, default='SCAN')

class TeamMember(models.Model):
    ROLE_CHOICES = (
        ('CO_HOST', 'Co-host'),
        ('SCANNER', 'Scanner'),
        ('ORGANIZER_ADMIN', 'Co-host'),
        ('SCANNER_STAFF', 'Scanner'),
    )
    STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('ACTIVE', 'Active'),
    )
    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='team_members')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, null=True, blank=True, related_name='event_team_members')
    user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True, related_name='team_roles')
    email = models.EmailField()
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='SCANNER_STAFF')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    token = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('organizer', 'email', 'event')

# ==========================================
# PAYMENTS & FINANCE
# ==========================================
class Payment(models.Model):
    PAYMENT_STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('SUCCESS', 'Success'),
        ('FAILED', 'Failed'),
    )
    PROVIDER_CHOICES = (
        ('PAYSTACK', 'Paystack'),
        ('NOMBA', 'Nomba'),
        ('FREE', 'Free'),
    )

    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name='payment')
    reference = models.CharField(max_length=255, unique=True, db_index=True)
    amount = models.IntegerField(help_text='Amount in kobo.')
    status = models.CharField(max_length=50, choices=PAYMENT_STATUS_CHOICES, default='PENDING')
    provider = models.CharField(max_length=20, choices=PROVIDER_CHOICES, default='PAYSTACK')
    channel = models.CharField(max_length=50, blank=True, help_text='e.g. card, bank, ussd')
    paid_at = models.DateTimeField(null=True, blank=True)
    provider_data = models.JSONField(default=dict, blank=True, help_text='Raw response from the payment gateway.')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

class PaymentEvent(models.Model):
    """Append-only log of Paystack webhook deliveries. Ensures idempotent processing."""
    payment = models.ForeignKey(Payment, on_delete=models.CASCADE, related_name='events')
    event_id = models.CharField(max_length=255, unique=True, help_text='Paystack event ID for idempotency.')
    event_type = models.CharField(max_length=100, help_text='e.g. charge.success')
    raw_body = models.JSONField(help_text='Full webhook payload.')
    processed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)


class PlatformSetting(models.Model):
    """Singleton row holding platform-wide switches controlled by root admins.

    Checkout reads ``payment_gateway`` to decide which processor to use.
    Paystack and Nomba both remain fully configured; only the active one is
    used for new paid checkouts.
    """

    GATEWAY_CHOICES = (
        ('PAYSTACK', 'Paystack'),
        ('NOMBA', 'Nomba'),
    )

    payment_gateway = models.CharField(
        max_length=20,
        choices=GATEWAY_CHOICES,
        default='PAYSTACK',
        help_text='Active gateway for new paid checkouts.',
    )
    voting_enabled = models.BooleanField(
        default=False,
        help_text='When on, public Voting pages are open and /coming-soon sends people to Voting.',
    )
    conferences_enabled = models.BooleanField(
        default=False,
        help_text='When on, public conference programme, attendee and live features are open.',
    )
    communities_enabled = models.BooleanField(
        default=False,
        help_text='When on, public community pages and joining are open.',
    )
    recurring_events_enabled = models.BooleanField(
        default=False,
        help_text='When on, public recurring series pages are open.',
    )
    circle_match_enabled = models.BooleanField(
        default=False,
        help_text='When on, Circle Match is available for events that switch it on.',
    )
    circle_score_enabled = models.BooleanField(
        default=False,
        help_text='When on, Circle Score points, levels and rewards are shown.',
    )
    circle_ai_enabled = models.BooleanField(
        default=False,
        help_text='When on, Circle AI is available to attendees and organisers.',
    )
    fee_percent = models.IntegerField(default=5)
    max_tickets_per_order = models.IntegerField(default=10)
    support_email = models.EmailField(default='info@thecirclepass.com')
    support_phone_attendee = models.CharField(max_length=30, default='2349135512889')
    support_phone_organiser = models.CharField(max_length=30, default='2348075003645')
    whatsapp_support = models.CharField(max_length=30, default='2349135512889')
    x_url = models.CharField(max_length=300, blank=True, default='')
    instagram_url = models.CharField(max_length=300, blank=True, default='')
    facebook_url = models.CharField(max_length=300, blank=True, default='')
    tiktok_url = models.CharField(max_length=300, blank=True, default='')
    event_tags = models.JSONField(default=list, blank=True)
    updated_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name='+'
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Platform Setting'
        verbose_name_plural = 'Platform Settings'

    def save(self, *args, **kwargs):
        # Enforce a single row so settings can never diverge.
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def get_solo(cls):
        setting, _ = cls.objects.get_or_create(pk=1)
        return setting

    def __str__(self):
        return f'Platform settings (gateway: {self.payment_gateway})'

class OrganizerWallet(models.Model):
    organizer = models.OneToOneField(OrganizerProfile, on_delete=models.CASCADE, related_name='wallet')
    pending_balance = models.IntegerField(default=0, help_text='Funds clearing (kobo). Released 24h after event ends.')
    available_balance = models.IntegerField(default=0, help_text='Funds ready for withdrawal (kobo).')
    total_earnings = models.IntegerField(default=0, help_text='Lifetime credited revenue (kobo).')
    total_payouts = models.IntegerField(default=0, help_text='Lifetime withdrawn amount (kobo).')

    # Banking Details (legacy single-slot, kept for backward compat)
    bank_name = models.CharField(max_length=100, blank=True)
    bank_code = models.CharField(max_length=20, blank=True)
    account_number = models.CharField(max_length=20, blank=True)
    account_name = models.CharField(max_length=255, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Wallet - {self.organizer.company_name}'


class OrganizerBankAccount(models.Model):
    """Multiple verified bank accounts per organizer with stored Paystack recipient codes."""
    organizer = models.ForeignKey(
        OrganizerProfile, on_delete=models.CASCADE, related_name='bank_accounts'
    )
    bank_name = models.CharField(max_length=100)
    bank_code = models.CharField(max_length=20)
    account_number = models.CharField(max_length=20)
    account_name = models.CharField(max_length=255)
    paystack_recipient_code = models.CharField(max_length=100, blank=True)
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = [('organizer', 'account_number', 'bank_code')]

    def __str__(self):
        return f"{self.bank_name} {self.account_number} - {self.organizer.company_name}"


class Payout(models.Model):
    PAYOUT_STATUS_CHOICES = (
        ('PROCESSING', 'Processing'),
        ('SUCCESSFUL', 'Successful'),
        ('FAILED', 'Failed'),
        ('REVERSED', 'Reversed'),
    )
    wallet = models.ForeignKey(OrganizerWallet, on_delete=models.CASCADE, related_name='payouts')
    bank_account = models.ForeignKey(
        OrganizerBankAccount, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='payouts'
    )
    # Financial fields
    amount = models.IntegerField(help_text='Total amount deducted from available_balance (kobo).')
    payout_charge = models.IntegerField(default=0, help_text='Paystack transfer fee in kobo.')
    amount_received = models.IntegerField(default=0, help_text='amount - payout_charge: what organizer actually receives (kobo).')
    status = models.CharField(max_length=50, choices=PAYOUT_STATUS_CHOICES, default='PROCESSING')
    provider = models.CharField(max_length=20, default='PAYSTACK', help_text='Gateway used to settle this payout.')
    reference = models.CharField(max_length=100, unique=True, db_index=True, help_text='CirclePass payout reference.')
    # Bank snapshot (stored at request time)
    bank_name = models.CharField(max_length=100)
    account_number = models.CharField(max_length=20)
    account_name = models.CharField(max_length=255)
    bank_code = models.CharField(max_length=10)
    # Paystack transfer tracking
    paystack_recipient_code = models.CharField(max_length=100, blank=True)
    paystack_transfer_code = models.CharField(max_length=100, blank=True, db_index=True)
    failure_reason = models.TextField(blank=True)
    admin_resolved = models.BooleanField(
        default=False,
        help_text='Set by an admin once a failed payout has been checked and cleared from Needs Attention.',
    )
    requested_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Payout {self.reference} - ₦{self.amount / 100:,.2f} ({self.status})'


class WalletTransaction(models.Model):
    """Append-only ledger of all wallet balance changes for audit trail."""
    TYPE_CHOICES = (
        ('CREDIT', 'Credit'),       # Revenue from completed order
        ('RELEASE', 'Release'),     # pending_balance → available_balance
        ('PAYOUT', 'Payout'),       # Withdrawal to bank
        ('REVERSAL', 'Reversal'),   # Correction / refund
    )
    wallet = models.ForeignKey(OrganizerWallet, on_delete=models.CASCADE, related_name='transactions')
    type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    amount = models.IntegerField(help_text='Positive kobo value.')
    balance_after = models.IntegerField(help_text='Available balance after this transaction.')
    reference = models.CharField(max_length=255, help_text='Order ID, payout ref, etc.')
    description = models.TextField(blank=True)
    related_payout = models.ForeignKey(
        Payout, on_delete=models.SET_NULL, null=True, blank=True, related_name='ledger_entries'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.type} ₦{self.amount / 100:,.2f} - {self.reference}'


class PayoutWebhookEvent(models.Model):
    """Append-only log of Paystack transfer webhook deliveries. Ensures idempotent processing."""
    payout = models.ForeignKey(Payout, on_delete=models.CASCADE, related_name='webhook_events')
    event_id = models.CharField(max_length=255, unique=True, help_text='Paystack transfer event key for idempotency.')
    event_type = models.CharField(max_length=100, help_text='e.g. transfer.success')
    raw_body = models.JSONField(help_text='Full webhook payload.')
    processed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)


# ==========================================
# PROMOTERS
# ==========================================
class Promoter(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)

class PromoterCampaign(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE)
    promoter = models.ForeignKey(Promoter, on_delete=models.CASCADE)
    commission_rate = models.IntegerField(default=0) # Percentage

# ==========================================
# CONTENT & CMS
# ==========================================
class BlogPost(models.Model):
    title = models.CharField(max_length=255)
    content = models.TextField()

class FeaturedEvent(models.Model):
    event = models.OneToOneField(Event, on_delete=models.CASCADE)
    order = models.IntegerField(default=0)

# ==========================================
# ENGAGEMENT (Save / Follow)
# ==========================================
class SavedEvent(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='saved_events')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='saves')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('user', 'event')
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user.email} saved {self.event.title}'


class FollowedOrganizer(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='followed_organizers')
    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='followers')
    notify_email = models.BooleanField(default=True)
    notify_in_app = models.BooleanField(default=True)
    notify_whatsapp = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('user', 'organizer')
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user.email} follows {self.organizer.company_name}'


# ==========================================
# DISCOUNTS
# ==========================================
class Discount(models.Model):
    DISCOUNT_TYPE_CHOICES = (
        ('PERCENTAGE', 'Percentage'),
        ('FIXED', 'Fixed Amount'),
    )
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='discounts')
    code = models.CharField(max_length=50, help_text='Discount code (e.g. EARLY20).')
    type = models.CharField(max_length=20, choices=DISCOUNT_TYPE_CHOICES, default='PERCENTAGE')
    value = models.IntegerField(help_text='Percentage (0-100) or fixed amount in kobo.')
    usage_limit = models.IntegerField(default=0, help_text='0 = unlimited.')
    usage_count = models.IntegerField(default=0)
    ticket_type_ids = models.JSONField(
        default=list,
        blank=True,
        help_text='Ticket classes this code applies to. Empty means every class.',
    )
    allow_multiple_per_user = models.BooleanField(
        default=True,
        help_text='When false, a buyer can redeem this code only once.',
    )
    valid_from = models.DateTimeField(null=True, blank=True)
    valid_until = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('event', 'code')
        ordering = ['-created_at']

    def completed_usage_count(self):
        """Completed orders that used this code, as a discount or a referral.

        `usage_count` is incremented when a checkout starts (so concurrent
        buyers cannot exceed the limit), but it misses referral-link orders
        and includes abandoned checkouts. This is the number organizers should
        see and the number limits should be measured against.
        """
        from django.db.models import Q

        return self.event.orders.filter(status='COMPLETED').filter(
            Q(discount_redemptions__discount=self)
            | Q(referral_code__iexact=self.code)
        ).distinct().count()

    def applies_to_ticket_type(self, ticket_type_id):
        """Whether this code can discount the given ticket class."""
        ids = [int(t) for t in (self.ticket_type_ids or [])]
        return not ids or int(ticket_type_id) in ids

    def buyer_has_used(self, email):
        """True when this buyer already used the code and repeat use is off."""
        if self.allow_multiple_per_user:
            return False
        email = (email or '').strip().lower()
        if not email:
            return False
        from django.db.models import Q

        return self.event.orders.filter(status='COMPLETED').filter(
            Q(discount_redemptions__discount=self)
            | Q(referral_code__iexact=self.code)
        ).filter(
            Q(guest_email__iexact=email) | Q(attendee__user__email__iexact=email)
        ).distinct().exists()

    def __str__(self):
        return f'{self.code} - {self.event.title}'


class DiscountRedemption(models.Model):
    discount = models.ForeignKey(Discount, on_delete=models.CASCADE, related_name='redemptions')
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='discount_redemptions')
    created_at = models.DateTimeField(auto_now_add=True)


class Referral(models.Model):
    """A named referral code used to track who generated a sale.

    Referrals are tracking-only: they never discount a ticket, never pay a
    commission and never touch the wallet. An order is attributed to a referral
    through its ``referral_code`` field, which is set from the ``?ref=`` link at
    checkout or typed in by the buyer.

    Kept separate from :class:`Discount` so a purchase can carry one discount
    and one referral at the same time.
    """

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='referrals')
    name = models.CharField(max_length=120)
    code = models.CharField(max_length=50)
    role = models.CharField(max_length=20, blank=True, default='PROMOTER')
    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='referral_codes')
    reward_type = models.CharField(max_length=20, blank=True, default='NONE')
    reward_value = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('event', 'code')
        ordering = ['-created_at']

    # ── Tracking ──────────────────────────────────────────────────────────
    def sales_queryset(self):
        """Completed orders attributed to this referral."""
        return self.event.orders.filter(
            status='COMPLETED', referral_code__iexact=self.code,
        ).distinct()

    def sales_count(self):
        """Number of completed purchases (one buyer may buy several tickets)."""
        return self.sales_queryset().count()

    def ticket_count(self):
        """Number of individual tickets sold through this referral."""
        from django.db.models import Sum

        total = self.sales_queryset().aggregate(
            n=Sum('items__quantity'),
        )['n']
        return int(total or 0)

    def referral_link(self):
        from urllib.parse import quote

        from django.conf import settings

        base = getattr(
            settings, 'FRONTEND_URL', 'https://thecirclepass.com'
        ).rstrip('/')
        slug = self.event.slug or str(self.event.id)
        return f'{base}/e/{slug}?src=promoter&ref={quote(self.code)}'

    def __str__(self):
        return f'{self.name} ({self.code}) - {self.event.title}'


class EventAnnouncement(models.Model):
    DELIVERY_STATUS_CHOICES = (
        ('QUEUED', 'Queued'),
        ('SENDING', 'Sending'),
        ('SENT', 'Sent'),
        ('PARTIAL', 'Sent with errors'),
        ('FAILED', 'Failed'),
        ('NO_RECIPIENTS', 'No recipients'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='announcements')
    title = models.CharField(max_length=255)
    message = models.TextField()
    audience = models.CharField(max_length=20, default='attendees_only')
    ticket_type_ids = models.JSONField(
        default=list,
        blank=True,
        help_text='Ticket tier ids this announcement targets. Empty means every tier.',
    )
    recipients_count = models.PositiveIntegerField(default=0)
    delivered_count = models.PositiveIntegerField(default=0)
    delivery_status = models.CharField(max_length=20, choices=DELIVERY_STATUS_CHOICES, default='QUEUED')
    delivery_error = models.TextField(blank=True, default='')
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} for {self.event.title}'

class EventInterestSignup(models.Model):
    """Someone who asked to hear about an event before tickets opened.

    Sign-ups also appear in the organiser's contact list, so Marketing can
    reach them later. Kept separate from the sold-out list.
    """

    SOURCE_CHOICES = (
        ('EVENT_PAGE', 'Event page'),
        ('MANUAL', 'Added by organiser'),
        ('IMPORT', 'CSV import'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='interest_signups')
    user = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='interest_signups',
    )
    name = models.CharField(max_length=255, blank=True, default='')
    email = models.EmailField()
    phone = models.CharField(max_length=30, blank=True, default='')
    city = models.CharField(max_length=120, blank=True, default='')
    answers = models.JSONField(
        default=list,
        blank=True,
        help_text='Answers to the organiser custom questions: [{question, answer}].',
    )
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default='EVENT_PAGE')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('event', 'email')
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.email} - {self.event.title}'


class EventCustomField(models.Model):
    FIELD_TYPE_CHOICES = (
        ('text', 'Short Text'),
        ('number', 'Number'),
        ('select', 'Dropdown'),
    )
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='custom_fields')
    label = models.CharField(max_length=200)
    field_type = models.CharField(max_length=20, choices=FIELD_TYPE_CHOICES, default='text')
    options = models.JSONField(default=list, blank=True, help_text='List of choices for select fields')
    required = models.BooleanField(default=False)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['position', 'id']

    def __str__(self):
        return f'{self.label} ({self.event.title})'

class WaitlistEntry(models.Model):
    """
    Captures waitlist applications for sold-out events.
    Allows attendees to request a specific ticket tier and quantity.
    Organizers can view, accept (if inventory is available), or decline requests.
    When accepted, tickets are reserved and attendee is notified to complete payment.
    """
    STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('DECLINED', 'Declined'),
        ('EXPIRED', 'Expired'),
        ('COMPLETED', 'Completed'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='waitlist_entries')
    user = models.ForeignKey(
        'User',
        on_delete=models.SET_NULL,
        related_name='waitlist_entries',
        null=True,
        blank=True,
        help_text=(
            'Signed-in attendee who joined this waitlist. Lets the attendee '
            'dashboard show the request even if the form email differs.'
        ),
    )
    ticket_type = models.ForeignKey(
        TicketType,
        on_delete=models.SET_NULL,
        related_name='waitlist_entries',
        null=True,
        blank=True
    )
    name = models.CharField(max_length=255, blank=True)
    email = models.EmailField()
    phone = models.CharField(max_length=30, blank=True)
    quantity = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    access_token = models.CharField(max_length=64, blank=True, null=True, unique=True)
    reserved_until = models.DateTimeField(null=True, blank=True)
    order = models.ForeignKey(
        'Order',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='waitlist_entries'
    )
    notified = models.BooleanField(default=False)
    notified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        tier_name = self.ticket_type.name if self.ticket_type else 'General'
        return f'{self.email} - {self.quantity}x {tier_name} for {self.event.title} ({self.status})'

class NewsletterSubscriber(models.Model):
    email = models.EmailField(unique=True)
    subscribed_at = models.DateTimeField(auto_now_add=True)
    source_page = models.CharField(max_length=255, blank=True, default='')
    is_active = models.BooleanField(default=True)
    unsubscribed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return self.email


class NewsletterCampaign(models.Model):
    STATUS_CHOICES = (
        ('DRAFT', 'Draft'),
        ('SENDING', 'Sending'),
        ('SENT', 'Sent'),
        ('FAILED', 'Failed'),
    )
    subject = models.CharField(max_length=255)
    banner_url = models.URLField(max_length=500, blank=True, default='')
    body_text = models.TextField()
    button_text = models.CharField(max_length=100, blank=True, default='')
    button_url = models.URLField(max_length=500, blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    recipients_count = models.PositiveIntegerField(default=0)
    sent_count = models.PositiveIntegerField(default=0)
    failed_count = models.PositiveIntegerField(default=0)
    error_message = models.TextField(blank=True, default='')
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='newsletter_campaigns')
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.subject} ({self.status})'


class EmailOptOut(models.Model):
    """An address that asked not to receive non-essential CirclePass email.

    Unsubscribe links carry a signed token, so only the recipient can add their
    own address. Transactional ticket email is unaffected.
    """

    email = models.EmailField(unique=True)
    reason = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.email


class Notification(models.Model):
    TYPE_CHOICES = (
        ('ORDER', 'Order'),
        ('EVENT', 'Event'),
        ('SYSTEM', 'System'),
        ('CHECKIN', 'Check-in'),
    )
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notifications')
    type = models.CharField(max_length=20, choices=TYPE_CHOICES, default='SYSTEM')
    title = models.CharField(max_length=255)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} - {self.user.email}'

from django.db.models.signals import post_save
from django.dispatch import receiver

@receiver(post_save, sender=User)
def create_user_profile(sender, instance, created, **kwargs):
    if getattr(instance, 'role', None) == 'ORGANIZER':
        OrganizerProfile.objects.get_or_create(
            user=instance, 
            defaults={'company_name': f'{instance.username} Events'}
        )

@receiver(post_save, sender=OrganizerProfile)
def create_organizer_dependencies(sender, instance, created, **kwargs):
    if created:
        from core.models import OrganizerWallet, OrganizerVerification
        OrganizerWallet.objects.get_or_create(organizer=instance)
        OrganizerVerification.objects.get_or_create(organizer=instance)

class EmailLog(models.Model):
    recipient = models.EmailField()
    subject = models.CharField(max_length=255)
    status = models.CharField(max_length=50) # Sent, Failed
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.subject} -> {self.recipient} ({self.status})'

class SupportTicket(models.Model):
    STATUS_CHOICES = (
        ('OPEN', 'Open'),
        ('IN_PROGRESS', 'In Progress'),
        ('RESOLVED', 'Resolved'),
        ('CLOSED', 'Closed'),
    )
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='support_tickets')
    issue_type = models.CharField(max_length=100)
    related_event = models.ForeignKey(Event, on_delete=models.SET_NULL, null=True, blank=True, related_name='support_tickets')
    description = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='OPEN')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.issue_type} - {self.user.email} - {self.status}"


# ==========================================
# TRACKING (Part 2 item 74 / Attachment B)
# ==========================================
class VisitorLink(models.Model):
    """Links an anonymous browser visitor ID to a signed-in account."""

    visitor_id = models.CharField(max_length=64, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='tracking_visitors')
    first_seen = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.visitor_id} -> {self.user_id}'


class TrackingEvent(models.Model):
    EVENT_CHOICES = (
        ('event_view', 'Event view'),
        ('get_tickets_click', 'Get tickets click'),
        ('tickets_selected', 'Tickets selected'),
        ('checkout_started', 'Checkout started'),
        ('payment_started', 'Payment started'),
        ('order_paid', 'Order paid'),
        ('payment_failed', 'Payment failed'),
        ('share_click', 'Share click'),
        ('save_event', 'Save event'),
        ('calendar_add', 'Calendar add'),
        ('waitlist_join', 'Waitlist join'),
        ('presale_join', 'Presale join'),
        ('soldout_seen', 'Sold out seen'),
    )

    name = models.CharField(max_length=40, choices=EVENT_CHOICES, db_index=True)
    visitor_id = models.CharField(max_length=64, blank=True, default='', db_index=True)
    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='tracking_events')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, null=True, blank=True, related_name='tracking_events')
    order = models.ForeignKey(Order, on_delete=models.SET_NULL, null=True, blank=True, related_name='tracking_events')
    session_id = models.CharField(max_length=64, blank=True, default='')
    device_type = models.CharField(max_length=20, blank=True, default='')
    state = models.CharField(max_length=120, blank=True, default='')
    city = models.CharField(max_length=120, blank=True, default='')
    source = models.CharField(max_length=50, blank=True, default='Direct')
    campaign = models.CharField(max_length=100, blank=True, default='')
    path = models.CharField(max_length=500, blank=True, default='')
    referrer = models.CharField(max_length=500, blank=True, default='')
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['event', 'created_at'], name='track_event_created_idx'),
            models.Index(fields=['event', 'name', 'created_at'], name='track_event_name_idx'),
        ]

    def __str__(self):
        return f'{self.name} - event {self.event_id or "-"} ({self.source})'


class TrackingRollup(models.Model):
    GRANULARITY_CHOICES = (
        ('HOURLY', 'Hourly'),
        ('DAILY', 'Daily'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='tracking_rollups')
    granularity = models.CharField(max_length=10, choices=GRANULARITY_CHOICES)
    bucket_start = models.DateTimeField()
    visits = models.PositiveIntegerField(default=0)
    unique_visitors = models.PositiveIntegerField(default=0)
    get_tickets_clicks = models.PositiveIntegerField(default=0)
    tickets_selected = models.PositiveIntegerField(default=0)
    checkout_started = models.PositiveIntegerField(default=0)
    payment_started = models.PositiveIntegerField(default=0)
    orders_paid = models.PositiveIntegerField(default=0)
    payment_failed = models.PositiveIntegerField(default=0)
    share_clicks = models.PositiveIntegerField(default=0)
    save_events = models.PositiveIntegerField(default=0)
    calendar_adds = models.PositiveIntegerField(default=0)
    waitlist_joins = models.PositiveIntegerField(default=0)
    presale_joins = models.PositiveIntegerField(default=0)
    soldout_seen = models.PositiveIntegerField(default=0)
    source_counts = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('event', 'granularity', 'bucket_start')
        ordering = ['-bucket_start']

    def __str__(self):
        return f'{self.event_id} {self.granularity} {self.bucket_start:%Y-%m-%d %H}'


class LegalAcceptance(models.Model):
    """Record of which legal document version a person accepted, and when."""

    DOCUMENT_CHOICES = (
        ('terms', 'Terms of Service'),
        ('privacy', 'Privacy Policy'),
        ('ambassador_terms', 'Ambassador Terms'),
        ('promoter_terms', 'Promoter Terms'),
    )

    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='legal_acceptances')
    email = models.EmailField()
    document = models.CharField(max_length=40, choices=DOCUMENT_CHOICES)
    version = models.CharField(max_length=40, default='2026-12')
    context = models.CharField(max_length=50, blank=True, default='')
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    accepted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-accepted_at']
        indexes = [
            models.Index(fields=['email', 'document'], name='legal_email_doc_idx'),
        ]

    def __str__(self):
        return f'{self.email} accepted {self.document} {self.version}'


class AuditLog(models.Model):
    """Immutable record of admin and sensitive organiser actions."""

    actor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='audit_logs')
    actor_name = models.CharField(max_length=255, blank=True, default='')
    actor_role = models.CharField(max_length=40, blank=True, default='')
    action = models.CharField(max_length=100, db_index=True)
    entity_type = models.CharField(max_length=80, blank=True, default='')
    entity_id = models.CharField(max_length=80, blank=True, default='')
    summary = models.TextField(blank=True, default='')
    before = models.JSONField(default=dict, blank=True)
    after = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['entity_type', 'entity_id'], name='audit_entity_idx'),
        ]

    def __str__(self):
        return f'{self.created_at:%Y-%m-%d %H:%M} {self.actor_name}: {self.action}'

# ==========================================
# MARKETING ENGINE (Part 4 items 46 and 48)
# ==========================================
class MarketingContact(models.Model):
    """A contact the organiser added by hand or imported to their list.

    Buyers, interest-list sign-ups and followers are merged in live from their
    own tables; this table only stores manual additions and imports.
    """

    SOURCE_CHOICES = (
        ('MANUAL', 'Added by organiser'),
        ('IMPORT', 'CSV import'),
    )

    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='marketing_contacts')
    name = models.CharField(max_length=255, blank=True, default='')
    email = models.EmailField(blank=True, default='')
    phone = models.CharField(max_length=30, blank=True, default='')
    city = models.CharField(max_length=120, blank=True, default='')
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default='MANUAL')
    email_opt_in = models.BooleanField(default=True)
    whatsapp_opt_in = models.BooleanField(default=False)
    unsubscribed = models.BooleanField(default=False)
    unsubscribed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['organizer', 'email'])]

    def __str__(self):
        return f'{self.email or self.phone} ({self.organizer.company_name})'


class MarketingTemplate(models.Model):
    CHANNEL_CHOICES = (
        ('EMAIL', 'Email'),
        ('WHATSAPP', 'WhatsApp'),
        ('SMS', 'SMS'),
    )

    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='marketing_templates')
    name = models.CharField(max_length=150)
    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default='EMAIL')
    subject = models.CharField(max_length=255, blank=True, default='')
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']

    def __str__(self):
        return f'{self.name} ({self.channel})'


class MarketingCampaign(models.Model):
    CHANNEL_CHOICES = (
        ('EMAIL', 'Email'),
        ('WHATSAPP', 'WhatsApp'),
        ('SMS', 'SMS'),
    )
    STATUS_CHOICES = (
        ('DRAFT', 'Draft'),
        ('SCHEDULED', 'Scheduled'),
        ('SENDING', 'Sending'),
        ('SENT', 'Sent'),
        ('PAUSED', 'Paused'),
        ('CANCELLED', 'Cancelled'),
        ('FAILED', 'Failed'),
    )

    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='marketing_campaigns')
    event = models.ForeignKey(Event, on_delete=models.SET_NULL, null=True, blank=True, related_name='marketing_campaigns')
    name = models.CharField(max_length=255)
    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default='EMAIL')
    segment = models.CharField(max_length=40, default='ALL')
    segment_event = models.ForeignKey(
        Event, on_delete=models.SET_NULL, null=True, blank=True, related_name='+',
        help_text='Event used when the segment is event-scoped (attendees, tier or interest list).',
    )
    segment_tier = models.ForeignKey(
        TicketType, on_delete=models.SET_NULL, null=True, blank=True, related_name='+',
        help_text='Ticket tier used when the segment is EVENT_TIER.',
    )
    subject = models.CharField(max_length=255, blank=True, default='')
    body = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    recipients_count = models.PositiveIntegerField(default=0)
    delivered_count = models.PositiveIntegerField(default=0)
    failed_count = models.PositiveIntegerField(default=0)
    visits_count = models.PositiveIntegerField(default=0)
    scheduled_for = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    error_message = models.TextField(blank=True, default='')
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='marketing_campaigns')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['organizer', 'status'])]

    def __str__(self):
        return f'{self.name} ({self.channel}, {self.status})'


class MarketingSuppression(models.Model):
    """Platform-wide suppression list for marketing sends (bounces, complaints, opt-outs)."""

    REASON_CHOICES = (
        ('UNSUBSCRIBE', 'Unsubscribed'),
        ('BOUNCE', 'Bounced'),
        ('COMPLAINT', 'Complaint'),
        ('ADMIN', 'Added by admin'),
    )

    email = models.EmailField(unique=True)
    reason = models.CharField(max_length=20, choices=REASON_CHOICES, default='UNSUBSCRIBE')
    note = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.email} ({self.reason})'

# ==========================================
# PROMOTERS SYSTEM (Part 4 item 49)
# ==========================================
class PromoterProfile(models.Model):
    """Bank details for a promoter (who remains a normal attendee account)."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='promoter_profile')
    bank_name = models.CharField(max_length=100, blank=True, default='')
    bank_code = models.CharField(max_length=20, blank=True, default='')
    account_name = models.CharField(max_length=255, blank=True, default='')
    account_number = models.CharField(max_length=20, blank=True, default='')
    bank_verified = models.BooleanField(default=False)
    payouts_suspended = models.BooleanField(default=False)
    recovery_owed_kobo = models.PositiveIntegerField(default=0, help_text='Commission paid then reversed; offset against future earnings.')
    auto_payout_enabled = models.BooleanField(default=False)
    payout_frequency = models.CharField(max_length=20, default='WEEKLY')
    min_payout_kobo = models.PositiveIntegerField(default=500000, help_text='Minimum available balance for automated payouts (kobo).')
    last_auto_payout_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Promoter profile - {self.user.email}'


class PromoterProgramme(models.Model):
    """Per-event promoter programme and default commission terms."""

    TYPE_CHOICES = (
        ('PERCENTAGE', 'Percentage'),
        ('FIXED', 'Fixed amount per ticket'),
    )

    event = models.OneToOneField(Event, on_delete=models.CASCADE, related_name='promoter_programme')
    enabled = models.BooleanField(default=False)
    default_type = models.CharField(max_length=20, choices=TYPE_CHOICES, default='PERCENTAGE')
    default_value = models.PositiveIntegerField(default=10, help_text='Percent (0-100) or fixed kobo per ticket.')
    tier_config = models.JSONField(
        default=dict,
        blank=True,
        help_text='Per ticket tier overrides: {"<tier_id>": {"enabled": true, "type": "PERCENTAGE", "value": 10}}.',
    )
    allow_complimentary = models.BooleanField(default=False)
    campaign_start = models.DateTimeField(null=True, blank=True)
    campaign_end = models.DateTimeField(null=True, blank=True)
    max_budget_kobo = models.PositiveIntegerField(default=0, help_text='0 = unlimited commission liability.')
    terms_text = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Promoter programme - {self.event.title}'

    def terms_snapshot(self):
        return {
            'default_type': self.default_type,
            'default_value': self.default_value,
            'tier_config': self.tier_config or {},
            'allow_complimentary': self.allow_complimentary,
            'campaign_start': self.campaign_start.isoformat() if self.campaign_start else None,
            'campaign_end': self.campaign_end.isoformat() if self.campaign_end else None,
            'max_budget_kobo': self.max_budget_kobo,
            'terms_text': self.terms_text,
        }


class PromoterInvitation(models.Model):
    STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('DECLINED', 'Declined'),
        ('REVOKED', 'Revoked'),
        ('EXPIRED', 'Expired'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_invitations')
    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='promoter_invitations')
    name = models.CharField(max_length=255)
    email = models.EmailField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    token = models.CharField(max_length=64, unique=True)
    invited_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='promoter_invitations_sent')
    terms_snapshot = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ('event', 'email')

    def __str__(self):
        return f'{self.email} - {self.event.title} ({self.status})'


class PromoterPartnership(models.Model):
    STATUS_CHOICES = (
        ('ACTIVE', 'Active'),
        ('PAUSED', 'Paused'),
        ('REVOKED', 'Revoked'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_partnerships')
    promoter_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='promoter_partnerships')
    invitation = models.OneToOneField(PromoterInvitation, on_delete=models.SET_NULL, null=True, blank=True, related_name='partnership')
    referral = models.ForeignKey(Referral, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='ACTIVE')
    terms = models.JSONField(default=dict, blank=True)
    accepted_at = models.DateTimeField(auto_now_add=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ('event', 'promoter_user')

    def __str__(self):
        return f'{self.promoter_user.email} promotes {self.event.title} ({self.status})'


class PromoterPayout(models.Model):
    STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('PROCESSING', 'Processing'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
        ('REJECTED', 'Rejected'),
    )

    promoter_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='promoter_payouts')
    amount_kobo = models.PositiveIntegerField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    bank_name = models.CharField(max_length=100, blank=True, default='')
    bank_code = models.CharField(max_length=20, blank=True, default='')
    account_name = models.CharField(max_length=255, blank=True, default='')
    account_number = models.CharField(max_length=20, blank=True, default='')
    reference = models.CharField(max_length=100, unique=True)
    provider = models.CharField(max_length=20, default='NOMBA')
    transfer_code = models.CharField(max_length=120, blank=True, default='')
    failure_reason = models.TextField(blank=True, default='')
    attempts = models.PositiveIntegerField(default=0)
    note = models.TextField(blank=True, default='')
    requested_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-requested_at']

    def __str__(self):
        return f'{self.reference} - {self.promoter_user.email} ({self.status})'


class PromoterCommission(models.Model):
    STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('AVAILABLE', 'Available'),
        ('PROCESSING', 'Processing'),
        ('PAID', 'Paid'),
        ('FAILED', 'Failed'),
        ('REVERSED', 'Reversed'),
    )

    partnership = models.ForeignKey(PromoterPartnership, on_delete=models.CASCADE, related_name='commissions')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_commissions')
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='promoter_commissions')
    ticket = models.ForeignKey(Ticket, on_delete=models.SET_NULL, null=True, blank=True, related_name='promoter_commission')
    ticket_type = models.ForeignKey(TicketType, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    promoter_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='promoter_commissions')
    amount_kobo = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    payout = models.ForeignKey(PromoterPayout, on_delete=models.SET_NULL, null=True, blank=True, related_name='commissions')
    terms = models.JSONField(default=dict, blank=True, help_text='Agreed commission terms snapshot for this sale.')
    payment_reference = models.CharField(max_length=255, blank=True, default='')
    note = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    available_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['ticket'], condition=models.Q(ticket__isnull=False),
                name='unique_promoter_commission_per_ticket',
            ),
        ]

    def __str__(self):
        return f'{self.promoter_user.email} - ₦{self.amount_kobo / 100:.2f} ({self.status})'


class PromoterClick(models.Model):
    partnership = models.ForeignKey(PromoterPartnership, on_delete=models.CASCADE, related_name='clicks')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_clicks')
    ip_address = models.CharField(max_length=64, blank=True, default='')
    user_agent = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Click - {self.partnership.promoter_user.email} on {self.event.title}'

class PrivateAccessLink(models.Model):
    """Shareable private link for a whole event or selected ticket categories."""

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='private_access_links')
    token = models.CharField(max_length=64, unique=True)
    label = models.CharField(max_length=120, blank=True, default='')
    ticket_types = models.ManyToManyField(TicketType, blank=True, related_name='private_links')
    is_active = models.BooleanField(default=True)
    max_redemptions = models.PositiveIntegerField(default=0, help_text='0 = unlimited tickets.')
    redemption_count = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.label or self.token[:8]} - {self.event.title}'


class PrivateAccessCode(models.Model):
    """Reusable private access code for a whole event or selected ticket categories."""

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='private_access_codes')
    code = models.CharField(max_length=40)
    label = models.CharField(max_length=120, blank=True, default='', help_text='Guest group or purpose.')
    ticket_types = models.ManyToManyField(TicketType, blank=True, related_name='private_codes')
    is_active = models.BooleanField(default=True)
    max_redemptions = models.PositiveIntegerField(default=0, help_text='0 = unlimited tickets.')
    redemption_count = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ('event', 'code')

    def save(self, *args, **kwargs):
        self.code = str(self.code or '').strip().upper()
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.code} - {self.event.title}'


class PrivateInvitation(models.Model):
    """Personal invitation tied to the invited email address."""

    STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('ACCEPTED', 'Accepted'),
        ('REVOKED', 'Revoked'),
        ('EXPIRED', 'Expired'),
    )

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='private_invitations')
    name = models.CharField(max_length=255)
    email = models.EmailField()
    token = models.CharField(max_length=64, unique=True)
    ticket_types = models.ManyToManyField(TicketType, blank=True, related_name='private_invitations')
    allowance = models.PositiveIntegerField(default=1, help_text='Maximum tickets redeemable with this invitation.')
    redemption_count = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    expires_at = models.DateTimeField(null=True, blank=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} <{self.email}> - {self.event.title} ({self.status})'


class EventGalleryLink(models.Model):
    """Outside album link shown alongside an event's gallery (e.g. Google Drive, Pixieset)."""

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='gallery_links')
    title = models.CharField(max_length=150)
    url = models.URLField(max_length=600)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'{self.title} - {self.event.title}'


class AmbassadorApplication(models.Model):
    """Public ambassador programme application and approval state."""
    STATUS_CHOICES = (
        ('PENDING', 'Waiting'),
        ('APPROVED', 'Approved'),
        ('DECLINED', 'Declined'),
    )
    full_name = models.CharField(max_length=180)
    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=40)
    school_or_work = models.CharField(max_length=200, blank=True, default='')
    state = models.CharField(max_length=80, blank=True, default='')
    code = models.CharField(max_length=32, unique=True, blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reviewed_ambassador_applications')

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.full_name} <{self.email}> ({self.status})'

# ==========================================
# VOTING, NOMINATIONS & POLLS (Launch 2)
# ==========================================
class VotingContest(models.Model):
    MODE_CHOICES = (
        ('VOTING', 'Voting'),
        ('NOMINATIONS_THEN_VOTING', 'Nominations, then voting'),
        ('NOMINATIONS_ONLY', 'Nominations only'),
        ('POLL', 'Free poll'),
    )
    STATUS_CHOICES = (
        ('DRAFT', 'Draft'),
        ('PREPARATION', 'Preparation'),
        ('NOMINATIONS', 'Nominations open'),
        ('VOTING', 'Voting open'),
        ('ENDED', 'Voting ended'),
        ('PUBLISHED', 'Results published'),
        ('SUSPENDED', 'Suspended'),
        ('CANCELLED', 'Cancelled'),
    )
    RESULTS_CHOICES = (
        ('LIVE', 'Always show'),
        ('AFTER_END', 'When voting ends'),
        ('WHEN_I_PUBLISH', 'When I publish them'),
    )
    FEE_BEARER_CHOICES = (
        ('ORGANIZER', 'Organiser pays'),
        ('BUYER', 'Voter pays'),
    )

    organizer = models.ForeignKey(
        OrganizerProfile, on_delete=models.CASCADE, related_name='voting_contests'
    )
    title = models.CharField(max_length=180)
    slug = models.SlugField(max_length=210, unique=True, blank=True)
    description = models.TextField(blank=True, default='')
    rules = models.TextField(blank=True, default='')
    contest_type = models.CharField(max_length=60, blank=True, default='Awards')
    banner_url = models.URLField(max_length=600, blank=True, default='')
    flyer_url = models.URLField(max_length=600, blank=True, default='')
    mode = models.CharField(max_length=32, choices=MODE_CHOICES, default='VOTING')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PREPARATION')
    vote_price_kobo = models.IntegerField(default=0, help_text='Price per single vote in kobo. 0 means free.')
    nomination_fee_kobo = models.IntegerField(default=0, help_text='Fee per category entry in kobo. 0 means free.')
    fee_bearer = models.CharField(max_length=12, choices=FEE_BEARER_CHOICES, default='BUYER')
    results_visibility = models.CharField(max_length=20, choices=RESULTS_CHOICES, default='LIVE')
    max_categories_per_entry = models.PositiveIntegerField(default=1)
    allow_self_nominate = models.BooleanField(default=True)
    allow_other_nominate = models.BooleanField(default=True)
    question = models.CharField(max_length=255, blank=True, default='')
    nominee_whatsapp_url = models.URLField(max_length=600, blank=True, default='')
    starts_at = models.DateTimeField(null=True, blank=True)
    nominations_close_at = models.DateTimeField(null=True, blank=True)
    voting_starts_at = models.DateTimeField(null=True, blank=True)
    voting_ends_at = models.DateTimeField(null=True, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    suspended_reason = models.TextField(blank=True, default='')
    refund_due_kobo = models.IntegerField(default=0)
    voting_open_notified_at = models.DateTimeField(null=True, blank=True)
    reminder_sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} ({self.status})'


class VotingCategory(models.Model):
    contest = models.ForeignKey(VotingContest, on_delete=models.CASCADE, related_name='categories')
    name = models.CharField(max_length=140)
    description = models.TextField(blank=True, default='')
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['order', 'id']
        unique_together = [('contest', 'name')]

    def __str__(self):
        return f'{self.contest.title} - {self.name}'


class VotingSubmission(models.Model):
    MODE_CHOICES = (('SELF', 'Myself'), ('OTHER', 'Someone else'))
    STATUS_CHOICES = (
        ('INVITED', 'Waiting for nominee'),
        ('AWAITING_PAYMENT', 'Awaiting payment'),
        ('PENDING_REVIEW', 'Waiting for organiser'),
        ('ACTIVE', 'Active'),
        ('REJECTED', 'Rejected'),
        ('WITHDRAWN', 'Withdrawn'),
    )
    contest = models.ForeignKey(VotingContest, on_delete=models.CASCADE, related_name='submissions')
    mode = models.CharField(max_length=10, choices=MODE_CHOICES, default='SELF')
    name = models.CharField(max_length=180)
    email = models.EmailField()
    phone = models.CharField(max_length=40, blank=True, default='')
    bio = models.TextField(blank=True, default='')
    photo_url = models.URLField(max_length=600, blank=True, default='')
    flyer_url = models.URLField(max_length=600, blank=True, default='')
    answers = models.JSONField(default=dict, blank=True)
    category_ids = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING_REVIEW')
    is_paid = models.BooleanField(default=False)
    private_token = models.CharField(max_length=64, unique=True)
    payment_reference = models.CharField(max_length=120, blank=True, default='', db_index=True)
    payment_access_code = models.CharField(max_length=120, blank=True, default='')
    payment_authorization_url = models.CharField(max_length=600, blank=True, default='')
    amount_kobo = models.IntegerField(default=0)
    fee_kobo = models.IntegerField(default=0)
    total_kobo = models.IntegerField(default=0)
    accepted_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reviewed_voting_submissions'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} - {self.contest.title} ({self.status})'


class VotingNominee(models.Model):
    STATUS_CHOICES = (
        ('ACTIVE', 'Active'),
        ('HIDDEN', 'Hidden'),
        ('WITHDRAWN', 'Withdrawn'),
        ('DISQUALIFIED', 'Disqualified'),
    )
    contest = models.ForeignKey(VotingContest, on_delete=models.CASCADE, related_name='nominees')
    category = models.ForeignKey(VotingCategory, on_delete=models.CASCADE, related_name='nominees')
    submission = models.ForeignKey(
        VotingSubmission, null=True, blank=True, on_delete=models.SET_NULL, related_name='nominees'
    )
    name = models.CharField(max_length=180)
    slug = models.SlugField(max_length=200, blank=True, default='')
    vote_code = models.CharField(max_length=16, blank=True, default='', db_index=True)
    bio = models.TextField(blank=True, default='')
    photo_url = models.URLField(max_length=600, blank=True, default='')
    flyer_url = models.URLField(max_length=600, blank=True, default='')
    contact_email = models.EmailField(blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='ACTIVE')
    votes_count = models.PositiveIntegerField(default=0)
    private_token = models.CharField(max_length=64, unique=True)
    display_order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-votes_count', 'display_order', 'id']
        unique_together = [('contest', 'vote_code')]

    def __str__(self):
        return f'{self.name} - {self.category.name}'


class VotingPackage(models.Model):
    contest = models.ForeignKey(VotingContest, on_delete=models.CASCADE, related_name='packages')
    name = models.CharField(max_length=80)
    votes = models.PositiveIntegerField(default=1)
    price_kobo = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['order', 'price_kobo', 'id']

    def __str__(self):
        return f'{self.name} ({self.votes} votes)'


class VotingTransaction(models.Model):
    STATUS_CHOICES = (
        ('PENDING', 'Pending'),
        ('SUCCESS', 'Success'),
        ('FAILED', 'Failed'),
        ('REFUNDED', 'Refunded'),
    )
    PROVIDER_CHOICES = (('PAYSTACK', 'Paystack'), ('FREE', 'Free'))
    contest = models.ForeignKey(VotingContest, on_delete=models.CASCADE, related_name='transactions')
    category = models.ForeignKey(VotingCategory, on_delete=models.CASCADE, related_name='transactions')
    nominee = models.ForeignKey(VotingNominee, on_delete=models.CASCADE, related_name='transactions')
    package = models.ForeignKey(VotingPackage, null=True, blank=True, on_delete=models.SET_NULL)
    votes = models.PositiveIntegerField(default=1)
    amount_kobo = models.IntegerField(default=0, help_text='Base price of the votes in kobo.')
    fee_kobo = models.IntegerField(default=0, help_text='CirclePass 7% voting fee in kobo.')
    total_kobo = models.IntegerField(default=0, help_text='Amount charged to the voter in kobo.')
    organizer_credit_kobo = models.IntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    provider = models.CharField(max_length=16, choices=PROVIDER_CHOICES, default='PAYSTACK')
    reference = models.CharField(max_length=120, unique=True)
    channel = models.CharField(max_length=50, blank=True, default='')
    voter_name = models.CharField(max_length=180, blank=True, default='')
    voter_email = models.EmailField(blank=True, default='')
    voter_key = models.CharField(max_length=180, blank=True, default='')
    voter_user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='voting_transactions')
    provider_data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.reference} - {self.votes} votes for {self.nominee.name} ({self.status})'


class VotingFreeVote(models.Model):
    contest = models.ForeignKey(VotingContest, on_delete=models.CASCADE, related_name='free_votes')
    category = models.ForeignKey(VotingCategory, on_delete=models.CASCADE, related_name='free_votes')
    nominee = models.ForeignKey(VotingNominee, on_delete=models.CASCADE, related_name='free_votes')
    voter_key = models.CharField(max_length=180)
    voter_email = models.EmailField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('category', 'voter_key')]

    def __str__(self):
        return f'{self.voter_key} -> {self.nominee.name} ({self.category.name})'


class VotingWebhookEvent(models.Model):
    event_id = models.CharField(max_length=255, unique=True)
    event_type = models.CharField(max_length=100)
    reference = models.CharField(max_length=120, blank=True, default='')
    raw_body = models.JSONField(default=dict, blank=True)
    processed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)


class VotingVoteAdjustment(models.Model):
    nominee = models.ForeignKey(VotingNominee, on_delete=models.CASCADE, related_name='adjustments')
    admin = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='voting_adjustments')
    votes_delta = models.IntegerField()
    reason = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

# ==========================================
# CONFERENCES, COMMUNITIES & RECURRING EVENTS (Step 8)
# ==========================================
class EventSeries(models.Model):
    STATUS_CHOICES = (('ACTIVE', 'Active'), ('ARCHIVED', 'Archived'))
    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='event_series')
    title = models.CharField(max_length=180)
    slug = models.SlugField(max_length=210, unique=True, blank=True)
    description = models.TextField(blank=True, default='')
    cover_image = models.URLField(max_length=600, blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='ACTIVE')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.title


class EventSeriesItem(models.Model):
    series = models.ForeignKey(EventSeries, on_delete=models.CASCADE, related_name='items')
    event = models.OneToOneField(Event, on_delete=models.CASCADE, related_name='series_item')
    sort_order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['sort_order', 'event__start_time', 'id']


class Community(models.Model):
    STATUS_CHOICES = (
        ('ACTIVE', 'Open'),
        ('REPORTED', 'Reported'),
        ('HIDDEN', 'Hidden'),
        ('CLOSED', 'Closed'),
    )
    organizer = models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='communities')
    name = models.CharField(max_length=180)
    slug = models.SlugField(max_length=210, unique=True, blank=True)
    description = models.TextField(blank=True, default='')
    cover_image = models.URLField(max_length=600, blank=True, default='')
    city = models.CharField(max_length=100, blank=True, default='')
    state = models.CharField(max_length=100, blank=True, default='')
    venue_name = models.CharField(max_length=255, blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='ACTIVE')
    report_reason = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.name


class CommunityEvent(models.Model):
    community = models.ForeignKey(Community, on_delete=models.CASCADE, related_name='events')
    event = models.OneToOneField(Event, on_delete=models.CASCADE, related_name='community_link')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['event__start_time', 'id']


class CommunityMember(models.Model):
    STATUS_CHOICES = (('ACTIVE', 'Active'), ('LEFT', 'Left'))
    community = models.ForeignKey(Community, on_delete=models.CASCADE, related_name='members')
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='community_memberships')
    name = models.CharField(max_length=180, blank=True, default='')
    email = models.EmailField()
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default='ACTIVE')
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('community', 'email')]
        ordering = ['-joined_at']

    def __str__(self):
        return f'{self.email} - {self.community.name}'


class ConferenceProfile(models.Model):
    event = models.OneToOneField(Event, on_delete=models.CASCADE, related_name='conference')
    programme_published = models.BooleanField(default=False)
    student_application_enabled = models.BooleanField(default=False)
    student_ticket_type = models.ForeignKey(
        TicketType, null=True, blank=True, on_delete=models.SET_NULL, related_name='+'
    )
    about_extra = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Conference - {self.event.title}'


class ConferenceDay(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='conference_days')
    date = models.DateField()
    label = models.CharField(max_length=120, blank=True, default='')
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['date', 'sort_order', 'id']

    def __str__(self):
        return f'{self.event.title} - {self.date}'


class ConferenceRoom(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='conference_rooms')
    name = models.CharField(max_length=120)
    capacity = models.PositiveIntegerField(default=0)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['sort_order', 'name', 'id']

    def __str__(self):
        return f'{self.event.title} - {self.name}'


class ConferenceSpeaker(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='conference_speakers')
    name = models.CharField(max_length=180)
    role = models.CharField(max_length=180, blank=True, default='')
    company = models.CharField(max_length=180, blank=True, default='')
    bio = models.TextField(blank=True, default='')
    photo_url = models.URLField(max_length=600, blank=True, default='')
    slides_url = models.URLField(max_length=600, blank=True, default='')
    slides_public = models.BooleanField(default=True)
    email = models.EmailField(blank=True, default='')
    private_token = models.CharField(max_length=64, unique=True)
    sort_order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['sort_order', 'name', 'id']

    def __str__(self):
        return f'{self.name} - {self.event.title}'


class ConferenceSession(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='conference_sessions')
    day = models.ForeignKey(ConferenceDay, null=True, blank=True, on_delete=models.SET_NULL, related_name='sessions')
    title = models.CharField(max_length=220)
    description = models.TextField(blank=True, default='')
    start_time = models.DateTimeField()
    end_time = models.DateTimeField()
    room = models.ForeignKey(ConferenceRoom, null=True, blank=True, on_delete=models.SET_NULL, related_name='sessions')
    capacity = models.PositiveIntegerField(default=0)
    is_workshop = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=0)
    speakers = models.ManyToManyField(ConferenceSpeaker, blank=True, related_name='sessions')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['start_time', 'sort_order', 'id']

    def __str__(self):
        return f'{self.title} - {self.event.title}'


class ConferenceSponsor(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='conference_sponsors')
    name = models.CharField(max_length=180)
    logo_url = models.URLField(max_length=600, blank=True, default='')
    level = models.CharField(max_length=60, blank=True, default='Partner')
    tagline = models.CharField(max_length=255, blank=True, default='')
    link_url = models.URLField(max_length=600, blank=True, default='')
    sort_order = models.PositiveIntegerField(default=0)
    views_count = models.PositiveIntegerField(default=0)
    leads_count = models.PositiveIntegerField(default=0)
    is_visible = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['sort_order', 'id']

    def __str__(self):
        return f'{self.name} - {self.event.title}'


class ConferenceSponsorLead(models.Model):
    sponsor = models.ForeignKey(ConferenceSponsor, on_delete=models.CASCADE, related_name='leads')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='sponsor_leads')
    name = models.CharField(max_length=180)
    email = models.EmailField()
    phone = models.CharField(max_length=40, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']


class ConferenceTicketApplication(models.Model):
    STATUS_CHOICES = (
        ('PENDING', 'Waiting'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Declined'),
    )
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='conference_applications')
    ticket_type = models.ForeignKey(TicketType, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    name = models.CharField(max_length=180)
    email = models.EmailField()
    student_id = models.CharField(max_length=120, blank=True, default='')
    note = models.TextField(blank=True, default='')
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default='PENDING')
    private_token = models.CharField(max_length=64, unique=True)
    invitation = models.ForeignKey(
        PrivateInvitation, null=True, blank=True, on_delete=models.SET_NULL, related_name='+'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reviewed_conference_applications'
    )

    class Meta:
        ordering = ['-created_at']


class ConferenceSessionPlan(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='session_plans')
    session = models.ForeignKey(ConferenceSession, on_delete=models.CASCADE, related_name='plans')
    attendee_key = models.CharField(max_length=80)
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='conference_plans')
    name = models.CharField(max_length=180, blank=True, default='')
    email = models.EmailField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('session', 'attendee_key')]
        ordering = ['session__start_time', 'id']


class ConferenceSessionQuestion(models.Model):
    STATUS_CHOICES = (('OPEN', 'Open'), ('ANSWERED', 'Answered'), ('HIDDEN', 'Hidden'))
    session = models.ForeignKey(ConferenceSession, on_delete=models.CASCADE, related_name='questions')
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='conference_questions')
    attendee_key = models.CharField(max_length=80)
    name = models.CharField(max_length=120, blank=True, default='')
    body = models.CharField(max_length=400)
    votes_count = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default='OPEN')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-votes_count', '-created_at', 'id']


class ConferenceQuestionVote(models.Model):
    question = models.ForeignKey(ConferenceSessionQuestion, on_delete=models.CASCADE, related_name='votes')
    voter_key = models.CharField(max_length=80)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('question', 'voter_key')]


class ConferencePoll(models.Model):
    session = models.ForeignKey(ConferenceSession, on_delete=models.CASCADE, related_name='polls')
    question = models.CharField(max_length=255)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']


class ConferencePollOption(models.Model):
    poll = models.ForeignKey(ConferencePoll, on_delete=models.CASCADE, related_name='options')
    text = models.CharField(max_length=180)
    votes_count = models.PositiveIntegerField(default=0)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['sort_order', 'id']


class ConferencePollVote(models.Model):
    poll = models.ForeignKey(ConferencePoll, on_delete=models.CASCADE, related_name='votes')
    option = models.ForeignKey(ConferencePollOption, null=True, blank=True, on_delete=models.SET_NULL, related_name='votes')
    voter_key = models.CharField(max_length=80)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('poll', 'voter_key')]


class ConferenceSessionRating(models.Model):
    session = models.ForeignKey(ConferenceSession, on_delete=models.CASCADE, related_name='ratings')
    attendee_key = models.CharField(max_length=80)
    rating = models.PositiveSmallIntegerField(default=0)
    comment = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('session', 'attendee_key')]


class ConferenceLiveState(models.Model):
    MODE_CHOICES = (
        ('NOW_NEXT', 'Now & next'),
        ('QUESTION', 'Question'),
        ('POLL', 'Poll'),
        ('MESSAGE', 'Message'),
        ('NAME', 'Name only'),
    )
    event = models.OneToOneField(Event, on_delete=models.CASCADE, related_name='conference_live')
    mode = models.CharField(max_length=20, choices=MODE_CHOICES, default='NOW_NEXT')
    session = models.ForeignKey(ConferenceSession, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    question = models.ForeignKey(ConferenceSessionQuestion, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    poll = models.ForeignKey(ConferencePoll, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    message_text = models.CharField(max_length=400, blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)

# ==========================================
# CIRCLE MATCH & CIRCLE SCORE (Step 9)
# ==========================================
class CircleMatchGlobalConfig(models.Model):
    lowest_age = models.PositiveIntegerField(default=18)
    chat_close_days = models.PositiveIntegerField(default=7)
    daily_request_limit = models.PositiveIntegerField(default=20)
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class CircleMatchSetting(models.Model):
    event = models.OneToOneField(Event, on_delete=models.CASCADE, related_name='circle_match_setting')
    is_enabled = models.BooleanField(default=False)
    lowest_age = models.PositiveIntegerField(default=18)
    chat_close_days = models.PositiveIntegerField(default=7)
    daily_request_limit = models.PositiveIntegerField(default=20)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Circle Match - {self.event.title} ({"on" if self.is_enabled else "off"})'


class CircleMatchProfile(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='match_profiles')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_profiles')
    line = models.CharField(max_length=60)
    looking_for = models.JSONField(default=list, blank=True)
    is_hidden = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    is_removed = models.BooleanField(default=False)
    age_confirmed = models.BooleanField(default=False)
    joined_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [('event', 'user')]
        ordering = ['joined_at']

    def __str__(self):
        return f'{self.user.email} - {self.event.title}'


class CircleMatchConnection(models.Model):
    STATUS_CHOICES = (
        ('PENDING', 'Waiting'),
        ('ACCEPTED', 'Connected'),
        ('DECLINED', 'Declined'),
        ('WITHDRAWN', 'Withdrawn'),
    )
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='match_connections')
    requester = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_requests_sent')
    recipient = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_requests_received')
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default='PENDING')
    met_at = models.DateTimeField(null=True, blank=True)
    did_not_meet = models.BooleanField(default=False)
    source = models.CharField(max_length=20, default='REQUEST')
    requester_whatsapp_shared = models.BooleanField(default=False)
    recipient_whatsapp_shared = models.BooleanField(default=False)
    requester_whatsapp_phone = models.CharField(max_length=40, blank=True, default='')
    recipient_whatsapp_phone = models.CharField(max_length=40, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    accepted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = [('event', 'requester', 'recipient')]
        ordering = ['-updated_at']

    def __str__(self):
        return f'{self.requester_id} -> {self.recipient_id} ({self.status})'


class CircleMatchMessage(models.Model):
    connection = models.ForeignKey(CircleMatchConnection, on_delete=models.CASCADE, related_name='messages')
    sender = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_messages')
    body = models.TextField(max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']


class CircleMatchBlock(models.Model):
    blocker = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_blocks_made')
    blocked = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_blocks_received')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('blocker', 'blocked')]


class CircleMatchReport(models.Model):
    STATUS_CHOICES = (
        ('NEW', 'New'),
        ('WARNED', 'Warned'),
        ('REMOVED', 'Removed'),
        ('DISMISSED', 'Nothing wrong'),
    )
    reporter = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_reports_made')
    reported = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_reports_received')
    event = models.ForeignKey(Event, null=True, blank=True, on_delete=models.SET_NULL, related_name='match_reports')
    reason = models.CharField(max_length=120)
    detail = models.TextField(blank=True, default='')
    chat_snapshot = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default='NEW')
    created_at = models.DateTimeField(auto_now_add=True)
    action_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    action_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']


class CircleMatchMeeting(models.Model):
    STATUS_CHOICES = (
        ('PROPOSED', 'Waiting for answer'),
        ('ACCEPTED', 'Accepted'),
        ('ALTERNATIVE', 'Another time asked'),
        ('DECLINED', 'Declined'),
        ('COMPLETED', 'Met'),
        ('CANCELLED', 'Cancelled'),
    )
    connection = models.ForeignKey(CircleMatchConnection, on_delete=models.CASCADE, related_name='meetings')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='match_meetings')
    proposed_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_meetings_proposed')
    place = models.CharField(max_length=200)
    start_time = models.DateTimeField()
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='PROPOSED')
    note = models.CharField(max_length=255, blank=True, default='')
    reminder_sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def other_user_id(self, user_id):
        return self.connection.recipient_id if self.connection.requester_id == user_id else self.connection.requester_id


class CircleMatchMetCode(models.Model):
    profile = models.OneToOneField(CircleMatchProfile, on_delete=models.CASCADE, related_name='met_code')
    token = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    used_at = models.DateTimeField(null=True, blank=True)
    used_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')


class CircleMatchSkip(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='match_skips')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_skips_made')
    skipped = models.ForeignKey(User, on_delete=models.CASCADE, related_name='match_skips_received')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('event', 'user', 'skipped')]
        ordering = ['-created_at']


class CircleScoreReward(models.Model):
    event = models.OneToOneField(Event, on_delete=models.CASCADE, related_name='circle_score_reward')
    regular_reward = models.TextField(blank=True, default='')
    insider_reward = models.TextField(blank=True, default='')
    icon_reward = models.TextField(blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)


class CircleScoreConfig(models.Model):
    paid_event_points = models.PositiveIntegerField(default=20)
    free_event_points = models.PositiveIntegerField(default=10)
    friend_came_points = models.PositiveIntegerField(default=50)
    match_met_points = models.PositiveIntegerField(default=30)
    rating_points = models.PositiveIntegerField(default=10)
    gallery_points = models.PositiveIntegerField(default=10)
    vote_points = models.PositiveIntegerField(default=10)
    regular_min = models.PositiveIntegerField(default=10)
    insider_min = models.PositiveIntegerField(default=100)
    icon_min = models.PositiveIntegerField(default=300)
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class CircleScoreAccount(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='circle_score')
    points = models.IntegerField(default=0)
    hide_score = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.user.email} - {self.points} pts'


class CircleScoreEntry(models.Model):
    STATUS_CHOICES = (
        ('POSTED', 'Posted'),
        ('HELD', 'Waiting for review'),
        ('REMOVED', 'Removed'),
    )
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='score_entries')
    action = models.CharField(max_length=40)
    points = models.PositiveIntegerField(default=0)
    reference = models.CharField(max_length=120, unique=True)
    description = models.CharField(max_length=255, blank=True, default='')
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default='POSTED')
    suspicious_reason = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']


class CircleScoreReferral(models.Model):
    inviter = models.ForeignKey(User, on_delete=models.CASCADE, related_name='score_referrals')
    invited_email = models.EmailField()
    event = models.ForeignKey(Event, null=True, blank=True, on_delete=models.SET_NULL, related_name='score_referrals')
    invited_user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    status = models.CharField(max_length=12, default='PENDING')
    awarded = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    attended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']


class CircleScoreEventRating(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='score_ratings')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='score_event_ratings')
    rating = models.PositiveSmallIntegerField(default=0)
    comment = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [('event', 'user')]
        ordering = ['-created_at']


# ==========================================
# CIRCLE AI (Step 10)
# ==========================================
class CircleAIConversation(models.Model):
    CONTEXT_CHOICES = (
        ('PUBLIC', 'Public'),
        ('ORGANISER', 'Organiser'),
    )
    user = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.CASCADE,
        related_name='circle_ai_conversations',
    )
    session_key = models.CharField(max_length=64, blank=True, default='', db_index=True)
    context = models.CharField(max_length=16, choices=CONTEXT_CHOICES, default='PUBLIC')
    event = models.ForeignKey(
        Event, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='circle_ai_conversations',
    )
    title = models.CharField(max_length=180, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']

    def __str__(self):
        return f'Circle AI chat #{self.pk} ({self.context})'


class CircleAIMessage(models.Model):
    ROLE_CHOICES = (
        ('USER', 'User'),
        ('ASSISTANT', 'Assistant'),
    )
    conversation = models.ForeignKey(
        CircleAIConversation, on_delete=models.CASCADE, related_name='messages'
    )
    role = models.CharField(max_length=10, choices=ROLE_CHOICES)
    content = models.TextField(blank=True, default='')
    cards = models.JSONField(default=list, blank=True)
    attachment_name = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'{self.role} message #{self.pk}'


class CircleAIAction(models.Model):
    STATUS_CHOICES = (
        ('PENDING', 'Waiting for approval'),
        ('APPROVED', 'Done'),
        ('REJECTED', 'Cancelled'),
        ('FAILED', 'Failed'),
    )
    conversation = models.ForeignKey(
        CircleAIConversation, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='actions',
    )
    user = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.CASCADE,
        related_name='circle_ai_actions',
    )
    session_key = models.CharField(max_length=64, blank=True, default='', db_index=True)
    context = models.CharField(max_length=16, default='PUBLIC')
    event = models.ForeignKey(
        Event, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='circle_ai_actions',
    )
    tool = models.CharField(max_length=80)
    group = models.CharField(max_length=20, blank=True, default='')
    title = models.CharField(max_length=255)
    summary = models.TextField(blank=True, default='')
    payload = models.JSONField(default=dict, blank=True)
    editable = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default='PENDING')
    result = models.JSONField(default=dict, blank=True)
    error = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'{self.tool} ({self.status})'

