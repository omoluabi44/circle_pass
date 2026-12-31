# CirclePass — Step 0 Map

> Study of the live product as it exists in this repository, prepared before any design work.
> Authoritative runtime: Next.js App Router frontend + Django REST Framework backend + MySQL (production RDS) + Celery/Redis + AWS S3 + Paystack (active) / Nomba (retained but inactive).
> Design reference: `CirclePass New Design for Developer/` (read-only in Step 0).
> No product code was changed in Step 0.

## 1. Existing pages and addresses

### Public / top-level
| Address | File | Purpose / main API |
|---|---|---|
| `/` | `src/app/page.tsx` | Home: trending, discover sections, media, how-it-works, newsletter, voting teaser. Uses `/events/`, `/categories/`, `/saved-events/`, `/newsletter/subscribe/`, tracking. |
| `/events` | `src/app/events/page.tsx` | Discover: search, category, state, upcoming/past, list/calendar. Uses `/events/`. |
| `/events/[slug]` | `src/app/events/[slug]/page.tsx` | Event page (public). Uses `/events/?slug=...&public=true`, private-access, interest, message, promoter click. |
| `/e/[slug]` | `src/app/e/[slug]/page.tsx` | Alternate event URL (same underlying event; check canonical/alias behaviour). |
| `/e/[slug]/gallery` | `src/app/e/[slug]/gallery/page.tsx` | Public event gallery. |
| `/events/[slug]/checkout` | `src/app/events/[slug]/checkout/page.tsx` | Checkout: tickets, discount, custom questions, waitlist claim, resend, pay. Uses `/orders/checkout/`, `/payments/verify/`, custom-fields, discounts/validate, my-referral. |
| `/organizers/[id]` | `src/app/organizers/[id]/page.tsx` | Public organiser profile: profile, upcoming/past events, follow. Uses `/organizers/<id>/`. |
| `/cart` | `src/app/cart/page.tsx` | Local cart bridge to checkout. |
| `/find-ticket` | `src/app/find-ticket/page.tsx` | Public ticket lookup / resend. Uses `/tickets/find/`, `/tickets/resend/`. |
| `/t/[qr_token]` | `src/app/t/[qr_token]/page.tsx` | Public ticket page without account. Uses `/tickets/public/<qr_token>/`. |
| `/payment/callback` | `src/app/payment/callback/page.tsx` | Gateway return page; verifies server-side via `/payments/verify/`. |
| `/login` | `src/app/(auth)/login/page.tsx` | Email/password + Google + admin 2FA. Uses `/auth/jwt/create/`, `/auth/jwt/verify-2fa/`, `/auth/google/`, `/auth/users/me/`. |
| `/login/redirect` | `src/app/login/redirect/page.tsx` | Post-login role redirect. |
| `/register` | `src/app/(auth)/register/page.tsx` | Registration (attendee or organiser). Uses `/api/auth/register` → `/auth/users/`. |
| `/forgot-password` | `src/app/(auth)/forgot-password/page.tsx` | Request reset link. Uses `/auth/users/reset_password/`. |
| `/reset-password/[uid]/[token]` | `src/app/(auth)/reset-password/[uid]/[token]/page.tsx` | Reset password. Uses `/auth/users/reset_password_confirm/`. |
| `/verify-email/[uid]/[token]` | `src/app/(auth)/verify-email/[uid]/[token]/page.tsx` | Activate account. Uses `/auth/users/activation/`. |
| `/verify-email` | `src/app/(auth)/verify-email/page.tsx` | Resend activation / enter verification code. Uses `/auth/users/resend_activation/`, `/auth/verify-code/`. |
| `/api/auth/callback/google` | `src/app/api/auth/callback/google/page.tsx` | Google OAuth callback. |
| `/api/auth/register` | `src/app/api/auth/register/route.ts` | Server proxy to `/auth/users/`. |
| `/api/auth/resend-verification` | `src/app/api/auth/resend-verification/route.ts` | Server proxy to resend activation. |
| `/pricing` | `src/app/pricing/page.tsx` | Pricing (5%). |
| `/about` | `src/app/about/page.tsx` | About us. |
| `/how-it-works` | `src/app/how-it-works/page.tsx` | How it works (still says events are reviewed; design says this is no longer true). |
| `/ambassadors` | `src/app/ambassadors/page.tsx` | Ambassador programme/application. |
| `/terms` | `src/app/terms/page.tsx` | Terms. |
| `/privacy` | `src/app/privacy/page.tsx` | Privacy. |
| `/ambassador-terms` | `src/app/ambassador-terms/page.tsx` | Ambassador terms. |
| `/promoter-terms` | `src/app/promoter-terms/page.tsx` | Promoter terms. |
| `/coming-soon` | `src/app/coming-soon/page.tsx` | Voting coming soon / email capture. |
| `/unsubscribe` | `src/app/unsubscribe/page.tsx` | Stop marketing emails / follow emails. Uses `/email/unsubscribe/`, `/follow/unsubscribe/`. |
| `/invite` | `src/app/invite/page.tsx` | Team invite landing. Uses `/team/accept/`. |
| `/promoter-invite/[token]` | `src/app/promoter-invite/[token]/page.tsx` | Promoter invitation. Uses `/promoters/invitations/<token>/` and `/respond/`. |
| `/staff/scan/[eventId]` | `src/app/staff/scan/[eventId]/page.tsx` | Staff PassControl scanner. |
| `/check-in/[eventId]` | `src/app/check-in/[eventId]/page.tsx` | Public self check-in. Uses `/check-in/self/`. |
| Not found | `src/app/not-found.tsx` | 404. |
| Global proxy | `src/proxy.ts` | Route guard on `/admin` and `/organizer`. |

### Attendee dashboard
| Address | File | Purpose / main API |
|---|---|---|
| `/dashboard` | `src/app/dashboard/page.tsx` | My Circle: upcoming, saved, following, sold out, helpers. Uses `/attendee/dashboard/`, `/attendee/profile/`. |
| `/dashboard/tickets` | `src/app/dashboard/tickets/page.tsx` | Ticket list, resend order. Uses `/tickets/`, `/tickets/resend-order/`. |
| `/dashboard/tickets/[id]` | `src/app/dashboard/tickets/[id]/page.tsx` | Single ticket. Uses `/tickets/<id>/`. |
| `/dashboard/saved` | `src/app/dashboard/saved/page.tsx` | Saved events. Uses `/saved-events/`. |
| `/dashboard/following` | `src/app/dashboard/following/page.tsx` | Followed organisers, preferences. Uses `/followed-organizers/`, `/organizers/<id>/follow-prefs/`. |
| `/dashboard/staff` | `src/app/dashboard/staff/page.tsx` | Events I help with (team roles). Uses `/user/team-roles/`. |
| `/dashboard/profile` | `src/app/dashboard/profile/page.tsx` | Personal details, password, delete account, WhatsApp opt-in. Uses `/attendee/profile/`, `/auth/users/set_password/`, `/users/delete_account/`. |
| `/dashboard/promoter` | `src/app/dashboard/promoter/page.tsx` | Promoter hub overview. Uses `/promoter/overview/`. |
| `/dashboard/promoter/events` | `src/app/dashboard/promoter/events/page.tsx` | Promoter events. Uses `/promoter/events/`. |
| `/dashboard/promoter/links` | `src/app/dashboard/promoter/links/page.tsx` | Promoter links/QR. Uses `/promoter/links/`. |
| `/dashboard/promoter/sales` | `src/app/dashboard/promoter/sales/page.tsx` | Promoter sales. Uses `/promoter/sales/`. |
| `/dashboard/promoter/payouts` | `src/app/dashboard/promoter/payouts/page.tsx` | Promoter bank & payouts. Uses `/promoter/bank/`, `/promoter/bank/resolve/`, `/promoter/payouts/`, `/organizer/banks/`, `/promoter/terms/accept/`. |

### Organiser dashboard
| Address | File | Purpose / main API |
|---|---|---|
| `/organizer` | `src/app/organizer/page.tsx` | Dashboard: balance, sales, check-in rate, followers, active events. Uses `/organizer/dashboard/`. |
| `/organizer/events` | `src/app/organizer/events/page.tsx` | My events list. Uses `/events/`. |
| `/organizer/events/create` | `src/app/organizer/events/create/page.tsx` | Create event (all event types). Uses `EventForm` → `/events/`, `/upload/presigned-url/`. |
| `/organizer/events/[id]` | `src/app/organizer/events/[id]/page.tsx` | Redirect to overview. |
| `/organizer/events/[id]/overview` | `src/app/organizer/events/[id]/overview/page.tsx` | Event overview/edit/actions (duplicate, share, end, team shortcuts, QR flyer). Uses event/computed overview actions. |
| `/organizer/events/[id]/edit` | `src/app/organizer/events/[id]/edit/page.tsx` | Edit event. Uses `/events/<id>/`, `/upload/presigned-url/`. |
| `/organizer/events/[id]/tickets` | `src/app/organizer/events/[id]/tickets/page.tsx` | Ticket types edit/create/pause. Uses event update/ticket type endpoints. |
| `/organizer/events/[id]/attendees` | `src/app/organizer/events/[id]/attendees/page.tsx` | Attendees, export, custom fields. Uses `/organizer/contacts/?event_id=`, `/events/<id>/custom-fields/`. |
| `/organizer/events/[id]/waitlist` | `src/app/organizer/events/[id]/waitlist/page.tsx` | Sold-out list management. Uses `/events/<id>/waitlist/manage/`, accept/decline. |
| `/organizer/events/[id]/interest-list` | `src/app/organizer/events/[id]/interest-list/page.tsx` | Pre-sale list: import/export/email/open sales. Uses `/organizer/events/<id>/interest-list/*`. |
| `/organizer/events/[id]/settings` | `src/app/organizer/events/[id]/settings/page.tsx` | Event settings, fees, custom questions, visibility, cancel. Uses event update, `/events/<id>/custom-fields/`. |
| `/organizer/events/[id]/team` | `src/app/organizer/events/[id]/team/page.tsx` | Co-hosts/scanners. Uses `/events/<id>/team/`, `/organizer/team/`. |
| `/organizer/events/[id]/passcontrol` | `src/app/organizer/events/[id]/passcontrol/page.tsx` | PassControl for one event. Uses check-in endpoints. |
| `/organizer/passcontrol` | `src/app/organizer/passcontrol/page.tsx` | PassControl event picker. Uses `/events/`. |
| `/organizer/events/[id]/promotions` | `src/app/organizer/events/[id]/promotions/page.tsx` | Promote hub: discounts, promoters, referrals, gallery. |
| `/organizer/events/[id]/promotions/discounts` (+ create/[discountId]/edit) | `.../promotions/discounts/**` | Discount CRUD. Uses `/events/<id>/discounts/`. |
| `/organizer/events/[id]/promotions/promoters` (+ invitations/sales/payouts/settings) | `.../promoters/**` | Promoter programme, invitations, partnerships, payouts, settings. Uses `/organizer/events/<id>/promoters/*`. |
| `/organizer/events/[id]/promotions/referrals` (+ create/[referralId]) | `.../referrals/**` | Referral tracking codes. Uses `/events/<id>/referrals/`. |
| `/organizer/events/[id]/gallery` | `src/app/organizer/events/[id]/gallery/page.tsx` | Gallery moderation queue, links, download. Uses gallery endpoints. |
| `/organizer/events/[id]/announcements` | `src/app/organizer/events/[id]/announcements/page.tsx` | Event announcements email. Uses `/events/<id>/announcements/`. |
| `/organizer/events/[id]/analytics` | `src/app/organizer/events/[id]/analytics/page.tsx` | Per-event analytics. Uses `/events/<id>/analytics/`. |
| `/organizer/events/[id]/private-access` | `src/app/organizer/events/[id]/private-access/page.tsx` | Private links/codes/invitations. Uses `/organizer/events/<id>/private-access/*`. |
| `/organizer/events/[id]/qr-flyer` | `src/app/organizer/events/[id]/qr-flyer/page.tsx` | Flyer with QR. |
| `/organizer/events/[id]/discounts` | `src/app/organizer/events/[id]/discounts/page.tsx` | Legacy redirect into promotions/discounts. |
| `/organizer/analytics` | `src/app/organizer/analytics/page.tsx` | All-event analytics. Uses `/organizer/analytics/`. |
| `/organizer/audience` | `src/app/organizer/audience/page.tsx` | Audience: contacts, followers, orders. Uses `/organizer/contacts/`, `/contacts/events/`, `/followers/`, `/orders/`. |
| `/organizer/contacts` | `src/app/organizer/contacts/page.tsx` | Redirect to audience. |
| `/organizer/marketing` | `src/app/organizer/marketing/page.tsx` | Marketing campaigns, templates, contacts, reports. Uses `/organizer/marketing/*`. |
| `/organizer/inbox` | `src/app/organizer/inbox/page.tsx` | Attendee messages. Uses `/organizer/inbox/`. |
| `/organizer/wallet` | `src/app/organizer/wallet/page.tsx` | Wallet, payouts, transactions. Uses `/organizer/wallet/`, `/organizer/payouts/`, `/organizer/bank-accounts/`. |
| `/organizer/account` | `src/app/organizer/account/page.tsx` | Business profile, verification, bank accounts, security. Uses `/organizer/profile/`, verification, banks, bank-accounts, wallet, delete account. |
| `/organizer/team` | `src/app/organizer/team/page.tsx` | Organiser-wide team. Uses `/organizer/team/`. |
| `/organizer/support` | `src/app/organizer/support/page.tsx` | Support tickets. Uses `/support-tickets/`. |

### Admin
| Address | File | Purpose / main API |
|---|---|---|
| `/admin` | `src/app/admin/page.tsx` | Overview, needs attention, metrics. Uses `/admin/overview/`. |
| `/admin/events` (+ `/[id]/edit`) | `src/app/admin/events/**` | Event moderation/edit, feature/hide, tickets export, transfer. Uses `/admin/events/`, `/admin/tickets/export/`. |
| `/admin/organizers/[id]` | `src/app/admin/organizers/[id]/page.tsx` | Organiser detail, wallet, events. Uses `/admin/organizers/<id>/`, `/wallet/`. |
| `/admin/users` | `src/app/admin/users/page.tsx` | Users/organisers tabs, verification queue, role/suspend/reset password. Uses `/admin/users/`, `/admin/organizer-verifications/`. |
| `/admin/verifications/[id]` | `src/app/admin/verifications/[id]/page.tsx` | Verification review. Uses `/admin/organizer-verifications/<id>/`. |
| `/admin/tickets` | `src/app/admin/tickets/page.tsx` | Tickets and ticket types. Uses `/admin/tickets/`, `/admin/events/<id>/ticket-types/`. |
| `/admin/orders` | `src/app/admin/orders/page.tsx` | Orders search/refund/resend. Uses `/admin/orders/`. |
| `/admin/payouts` | `src/app/admin/payouts/page.tsx` | Payout monitor. Uses `/admin/payouts/`, approve/reject/list. |
| `/admin/transactions` | `src/app/admin/transactions/page.tsx` | Transactions view. Uses admin transaction/order data. |
| `/admin/reports` | `src/app/admin/reports/page.tsx` | Money reports CSV. Uses `/admin/money-reports/`. |
| `/admin/promoters` | `src/app/admin/promoters/page.tsx` | Promoter programmes, profiles, payouts. Uses `/admin/promoters/`. |
| `/admin/gallery` | `src/app/admin/gallery/page.tsx` | Reported gallery & gallery events. Uses `/admin/gallery/*`. |
| `/admin/newsletter` | `src/app/admin/newsletter/page.tsx` | Subscribers & newsletter campaigns. Uses `/admin/newsletter/*`. |
| `/admin/support` | `src/app/admin/support/page.tsx` | Support tickets. Uses `/support-tickets/`. |
| `/admin/settings` | `src/app/admin/settings/page.tsx` | Platform settings, payment gateway, categories, admin accounts. Uses `/admin/settings/`, payment-gateway, categories, admins. |
| `/admin/analytics` | `src/app/admin/analytics/page.tsx` | Admin analytics. |
| `/admin/audit` | `src/app/admin/audit/page.tsx` | Audit logs. Uses `/admin/audit-logs/`. |

### Removed / stub routes (present in backend but must not be expanded)
- `/api/blog/`, `/api/content/social/` return `StubView`; design explicitly removes blog.
- No `/voting`, `/conference`, `/circle-match`, `/circle-score`, `/circle-ai`, organiser custom pages/domains pages exist yet.

## 2. Database tables (65 models in `backend/core/models.py`)

MySQL-only. All money is integer kobo. Primary keys, relations and choices are included in the generated field map below. New design tables must be additive migrations only (no drops/renames).

- **User**: ROLE_CHOICES=(('ADMIN', 'Admin'), ('ORGANIZER', 'Organiser'), ('ATTENDEE', 'Attendee')); ADMIN_ROLE_CHOICES=(('SUPER_ADMIN', 'Super admin'), ('FINANCE', 'Finance'), ('SUPPORT', 'Support'), ('CONTENT', 'Content')); role=models.CharField(max_length=20, choices=ROLE_CHOICES, default='ATTENDEE'); email=models.EmailField(unique=True); is_suspended=models.BooleanField(default=False); admin_role=models.CharField(max_length=20, choices=ADMIN_ROLE_CHOICES, default='SUPER_ADMIN'); two_factor_enabled=models.BooleanField(default=True); two_factor_code=models.CharField(max_length=10, blank=True, default=''); two_factor_expires_at=models.DateTimeField(null=True, blank=True); USERNAME_FIELD='email'; REQUIRED_FIELDS=['username']
- **EmailVerificationCode**: user=models.OneToOneField(User, on_delete=models.CASCADE, related_name='verification_code'); code=models.CharField(max_length=4); created_at=models.DateTimeField(auto_now_add=True)
- **AttendeeProfile**: user=models.OneToOneField(User, on_delete=models.CASCADE); phone_number=models.CharField(max_length=20, blank=True); whatsapp_number=models.CharField(max_length=30, blank=True, default=''); whatsapp_opt_in=models.BooleanField(default=False); whatsapp_opt_in_at=models.DateTimeField(null=True, blank=True)
- **OrganizerProfile**: user=models.OneToOneField(User, on_delete=models.CASCADE); company_name=models.CharField(max_length=255); is_verified=models.BooleanField(default=False); contact_email=models.EmailField(blank=True); contact_email_updated_at=models.DateTimeField(null=True, blank=True, help_text='When the organizer last changed their contact email. Used to enforce the 7-day change limit.'); bio=models.TextField(blank=True); website=models.URLField(blank=True); instagram_handle=models.CharField(max_length=100, blank=True); logo=models.URLField(max_length=500, null=True, blank=True); sales_notifications=models.BooleanField(default=True, help_text='Receive an email every time a ticket is sold.'); weekly_summary=models.BooleanField(default=True, help_text='Receive a weekly digest of all sales and check-ins.'); phone_number=models.CharField(max_length=20, blank=True, default='', help_text='Organizer WhatsApp number. Editable at any time from Profile Settings.'); onboarding_completed=...
- **OrganizerVerification**: organizer=models.OneToOneField(OrganizerProfile, on_delete=models.CASCADE); status=models.CharField(max_length=50, default='Unverified'); cac_document=models.FileField(upload_to='verifications/cac/', null=True, blank=True); id_document=models.FileField(upload_to='verifications/id/', null=True, blank=True); address=models.TextField(blank=True, default=''); address_document=models.FileField(upload_to='verifications/address/', null=True, blank=True); updated_at=models.DateTimeField(auto_now=True)
- **EventCategory**: name=models.CharField(max_length=100); slug=models.SlugField(unique=True, blank=True, max_length=100); icon_name=models.CharField(max_length=50, blank=True, help_text="Lucide icon name, e.g., 'Music'"); image_url=models.URLField(blank=True, help_text='URL to background cover image')
- **Venue**: name=models.CharField(max_length=255); location=models.CharField(max_length=255); latitude=models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True); longitude=models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
- **Event**: STATUS_CHOICES=...; EVENT_TYPE_CHOICES=(('PHYSICAL', 'Physical'), ('ONLINE', 'Online'), ('HYBRID', 'Hybrid')); organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE); category=models.ForeignKey(EventCategory, on_delete=models.SET_NULL, null=True); venue=models.ForeignKey(Venue, on_delete=models.SET_NULL, null=True, blank=True); title=models.CharField(max_length=255); slug=models.SlugField(unique=True, blank=True, max_length=255); description=models.TextField(blank=True); cover_image=models.URLField(max_length=500, null=True, blank=True); event_type=models.CharField(max_length=50, choices=EVENT_TYPE_CHOICES, default='PHYSICAL'); country=models.CharField(max_length=100, blank=True); state=models.CharField(max_length=100, blank=True); city=models.CharField(max_length=100, blank=True); start_time=models.DateTimeField(null=True, blank=True); end_time=models.DateTimeField(null=True, blank=True); capacity=models.IntegerField(default=0); organizer_contact=models.CharField(max_length=255, blank=True, help_text='Email or phone for attendee inquiries.'); notification_email=...; instagram_handle=models.CharField(max_length=100, blank=True, help_text='Instagram handle for the event'); tiktok_handle=models.CharField(max_length=100, blank=True, help_text='TikTok handle for the event'); whatsapp_group_link=models.URLField(max_length=500, blank=True, default='', help_text='WhatsApp group invite link for the event'); location_name=models.CharField(max_length=255, blank=True, help_text='Optional name of the location'); emergency_contact=models.CharField(max_length=255, blank=True, help_text='Emergency contact info.'); age_restriction=models.CharField(max_length=50, blank=True, help_text="e.g., '18+', 'None', '21 and over'"); dress_code=models.CharField(max_length=100, blank=True, help_text="e.g., 'Casual', 'Black Tie', 'No specific dress code'"); lineup=models.TextField(blank=True, help_text='Lineup or artists where applicable'); tags=models.JSONField(default=list, blank=True, help_text='Event tags for display, search and filters.'); series_name=models.CharField(max_length=255, blank=True, default=''); edition_number=models.PositiveIntegerField(default=1); status=models.CharField(max_length=50, choices=STATUS_CHOICES, default='DRAFT'); is_online=models.BooleanField(default=False); meeting_link=models.URLField(max_length=500, blank=True, default=''); meeting_platform=models.CharField(max_length=40, blank=True, default=''); meeting_passcode=models.CharField(max_length=100, blank=True, default=''); meeting_notes=models.TextField(blank=True, default=''); LINK_RELEASE_CHOICES=(('IMMEDIATE', 'Immediately'), ('SCHEDULED', 'Scheduled'), ('MANUAL', 'Manual')); link_release=models.CharField(max_length=20, choices=LINK_RELEASE_CHOICES, default='IMMEDIATE'); link_release_hours=models.PositiveIntegerField(default=1); meeting_link_sent_at=models.DateTimeField(null=True, blank=True); self_checkin_enabled=models.BooleanField(default=False); is_hidden=models.BooleanField(default=False, help_text='Hidden from public lists and pages by CirclePass admin'); VISIBILITY_CHOICES=(('PUBLIC', 'Public'), ('PRIVATE', 'Private')); visibility=models.CharField(max_length=10, choices=VISIBILITY_CHOICES, default='PUBLIC'); private_code=models.CharField(max_length=64, blank=True, default='', db_index=True); private_password=models.CharField(max_length=128, blank=True, default=''); gallery_extends_until=models.DateTimeField(null=True, blank=True); organizer_reminder_sent_at=models.DateTimeField(null=True, blank=True); reminder_24h_enabled=models.BooleanField(default=True, help_text='Send the 24-hour attendee reminder email.'); reminder_3h_enabled=models.BooleanField(default=True, help_text='Send the 3-hour attendee reminder.'); reminder_24h_text=models.TextField(blank=True, default='', help_text='Optional custom note for the 24-hour reminder.'); reminder_3h_text=models.TextField(blank=True, default='', help_text='Optional custom note for the 3-hour reminder.'); interest_list_enabled=models.BooleanField(default=False, help_text='Show the interest list instead of Get Tickets until sales open.'); interest_list_fields=models.JSONField(default=list, blank=True, help_text='Extra sign-up fields beyond email: name, phone, city.'); interest_custom_questions=models.JSONField(default=list, blank=True, help_text='Up to three custom questions asked on the interest form.'); PRE_SALE_MODE_CHOICES=(('AUTOMATIC', 'Automatic'), ('MANUAL', 'Manual')); pre_sale_mode=models.CharField(max_length=20, choices=PRE_SALE_MODE_CHOICES, default='AUTOMATIC'); pre_sale_discount_percent=models.PositiveIntegerField(default=0, help_text='Optional pre-sale discount percentage for everyone on the list. 0 = no discount.'); pre_sale_discount_hours=models.PositiveIntegerField(default=48, help_text='How long the pre-sale discount stays valid after sales open.'); pre_sale_discount=...; pre_sale_opened_at=models.DateTimeField(null=True, blank=True); pre_sale_notified_at=models.DateTimeField(null=True, blank=True); buyer_referral_reward_type=...; buyer_referral_reward_value=models.PositiveIntegerField(default=0, help_text='Kobo per ticket for CASH, or number of sales for FREE_TICKET.'); absorb_fees=models.BooleanField(default=False, help_text='If True, organizer absorbs the 5% CirclePass fee. If False, buyer pays it.'); personalized_dp_enabled=models.BooleanField(default=False, help_text='Organizer can enable/disable Personalized DP for the event'); sales_paused=models.BooleanField(default=False, help_text='If True, ticket sales are paused.'); waitlist_enabled=models.BooleanField(default=False, help_text='If True, waitlist is enabled for sold out tickets.'); has_onsite_services=models.BooleanField(default=False, help_text='Charges 13% of ticket price if enabled.'); page_views=models.PositiveIntegerField(default=0, help_text='Total number of page views')
- **EventLineupMember**: event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='lineup_members'); section_name=models.CharField(max_length=80, default='Lineup'); role=models.CharField(max_length=80, blank=True, default=''); name=models.CharField(max_length=150); bio=models.TextField(blank=True, default=''); photo=models.URLField(max_length=500, blank=True, default=''); x_url=models.URLField(max_length=500, blank=True, default=''); instagram_url=models.URLField(max_length=500, blank=True, default=''); linkedin_url=models.URLField(max_length=500, blank=True, default=''); facebook_url=models.URLField(max_length=500, blank=True, default=''); whatsapp_url=models.URLField(max_length=500, blank=True, default=''); website_url=models.URLField(max_length=500, blank=True, default=''); sort_order=models.PositiveIntegerField(default=0); created_at=models.DateTimeField(auto_now_add=True)
- **EventGalleryItem**: MEDIA_TYPE_CHOICES=(('IMAGE', 'Photo'), ('VIDEO', 'Video')); STATUS_CHOICES=(('PENDING', 'Pending approval'), ('APPROVED', 'Approved'), ('REJECTED', 'Rejected')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='gallery_items'); uploader_user=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='gallery_uploads'); uploader_name=models.CharField(max_length=150, blank=True, default=''); uploader_email=models.EmailField(blank=True, default=''); media_url=models.URLField(max_length=600); thumbnail_url=models.URLField(max_length=600, blank=True, default=''); media_type=models.CharField(max_length=10, choices=MEDIA_TYPE_CHOICES, default='IMAGE'); caption=models.CharField(max_length=300, blank=True, default=''); status=models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING'); is_reported=models.BooleanField(default=False); report_reason=models.TextField(blank=True, default=''); created_at=models.DateTimeField(auto_now_add=True); approved_at=models.DateTimeField(null=True, blank=True)
- **EventSlugAlias**: event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='slug_aliases'); old_slug=models.CharField(max_length=255, unique=True)
- **EventScreening**: event=models.OneToOneField(Event, on_delete=models.CASCADE); ai_status=models.CharField(max_length=50); confidence_score=models.IntegerField(default=0)
- **TicketType**: TIER_CHOICES=(('FREE', 'Free'), ('EARLY_BIRD', 'Early Bird'), ('REGULAR', 'Regular'), ('VIP', 'VIP'), ('VVIP', 'VVIP'), ('CUSTOM', 'Custom')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='ticket_types'); tier=models.CharField(max_length=20, choices=TIER_CHOICES, default='REGULAR'); name=models.CharField(max_length=100, help_text='Display name, e.g. "Super Early Bird", "Gold Table"'); description=models.TextField(blank=True); price=models.IntegerField(default=0, help_text='Price in kobo. Must be 0 for FREE tier.'); quantity=models.IntegerField(default=0, help_text='Total inventory for this ticket type.'); quantity_sold=models.IntegerField(default=0, help_text='Number of tickets sold. Updated atomically.'); sale_start=models.DateTimeField(null=True, blank=True, help_text='When this ticket goes on sale.'); sale_end=models.DateTimeField(null=True, blank=True, help_text='When this ticket stops selling.'); sale_start_on_previous_sellout=models.BooleanField(default=False, help_text='Start selling automatically when the ticket tier above sells out.'); is_active=models.BooleanField(default=True); is_private=models.BooleanField(default=False, help_text='Requires a private access link, code or personal invitation to buy.'); design_category=...; sort_order=models.IntegerField(default=0, help_text='Display ordering within the event.'); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **Order**: ORDER_STATUS_CHOICES=(('PENDING', 'Pending'), ('COMPLETED', 'Completed'), ('FAILED', 'Failed'), ('CANCELLED', 'Cancelled')); attendee=models.ForeignKey(AttendeeProfile, on_delete=models.CASCADE, null=True, blank=True); guest_email=models.EmailField(blank=True, help_text='For guest checkout when attendee is null.'); guest_name=models.CharField(max_length=255, blank=True); guest_phone=models.CharField(max_length=20, blank=True, help_text='For guest checkout phone number.'); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='orders'); subtotal=models.IntegerField(default=0, help_text='Sum of ticket prices in kobo, before fees/discounts.'); discount_amount=models.IntegerField(default=0, help_text='Discount amount in kobo.'); fee_amount=models.IntegerField(default=0, help_text='CirclePass 5% service fee in kobo. 0 if free or absorbed.'); total_amount=models.IntegerField(default=0, help_text='Final amount charged in kobo: subtotal - discount + fee.'); status=models.CharField(max_length=50, choices=ORDER_STATUS_CHOICES, default='PENDING'); private_access_type=models.CharField(max_length=20, blank=True, default=''); private_access_id=models.IntegerField(null=True, blank=True); private_access_label=models.CharField(max_length=255, blank=True, default=''); referral_code=models.CharField(max_length=100, blank=True, help_text='Code of the promoter or affiliate'); expires_at=models.DateTimeField(null=True, blank=True, help_text='For PENDING paid orders. Null for free orders.'); custom_field_responses=models.JSONField(default=dict, blank=True, help_text='Attendee answers: {field_id: value}'); attendees=models.JSONField(default=list, blank=True, help_text='Per-ticket holders: [{ticket_type_id, first_name, last_name, email}]'); checkout_reminder_sent_at=models.DateTimeField(null=True, blank=True, help_text='When the "you left your ticket purchase unfinished" reminder was emailed.'); organizer_sale_notified_at=models.DateTimeField(null=True, blank=True, help_text='When the organizer was told about this sale. Resends never repeat it.'); event_reminder_sent_at=models.DateTimeField(null=True, blank=True, help_text='When the 24-hour attendee event reminder was sent for this order.'); event_reminder_3h_sent_at=models.DateTimeField(null=True, blank=True, help_text='When the 3-hour attendee event reminder was sent for this order.'); first_source=models.CharField(max_length=50, blank=True, default=''); last_source=models.CharField(max_length=50, blank=True, default=''); source_campaign=models.CharField(max_length=100, blank=True, default=''); visitor_id=models.CharField(max_length=64, blank=True, default=''); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **OrderItem**: order=models.ForeignKey(Order, on_delete=models.CASCADE, related_name='items'); ticket_type=models.ForeignKey(TicketType, on_delete=models.PROTECT); quantity=models.IntegerField(default=1); unit_price=models.IntegerField(help_text='Price per ticket in kobo at time of purchase.'); line_total=models.IntegerField(help_text='unit_price * quantity in kobo.')
- **Ticket**: TICKET_STATUS_CHOICES=(('PENDING', 'Pending'), ('ISSUED', 'Issued'), ('ACTIVE', 'Active'), ('USED', 'Used'), ('EXPIRED', 'Expired'), ('INVALIDATED', 'Invalidated')); order=models.ForeignKey(Order, on_delete=models.CASCADE, related_name='tickets'); ticket_type=models.ForeignKey(TicketType, on_delete=models.PROTECT); attendee_name=models.CharField(max_length=255, blank=True, help_text='Name on ticket (supports buying for others).'); attendee_email=models.EmailField(blank=True); status=models.CharField(max_length=50, choices=TICKET_STATUS_CHOICES, default='PENDING'); qr_token=models.CharField(max_length=255, unique=True); issued_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **CheckIn**: METHOD_CHOICES=(('SCAN', 'QR scan'), ('MANUAL', 'Manual search'), ('SELF', 'Self check-in')); ticket=models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name='checkins'); scanned_at=models.DateTimeField(auto_now_add=True); status=models.CharField(max_length=50); scanned_by=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='scans_performed'); method=models.CharField(max_length=20, choices=METHOD_CHOICES, default='SCAN')
- **TeamMember**: ROLE_CHOICES=(('CO_HOST', 'Co-host'), ('SCANNER', 'Scanner'), ('ORGANIZER_ADMIN', 'Co-host'), ('SCANNER_STAFF', 'Scanner')); STATUS_CHOICES=(('PENDING', 'Pending'), ('ACTIVE', 'Active')); organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='team_members'); event=models.ForeignKey(Event, on_delete=models.CASCADE, null=True, blank=True, related_name='event_team_members'); user=models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True, related_name='team_roles'); email=models.EmailField(); role=models.CharField(max_length=20, choices=ROLE_CHOICES, default='SCANNER_STAFF'); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING'); token=models.CharField(max_length=64, unique=True); created_at=models.DateTimeField(auto_now_add=True)
- **Payment**: PAYMENT_STATUS_CHOICES=(('PENDING', 'Pending'), ('SUCCESS', 'Success'), ('FAILED', 'Failed')); PROVIDER_CHOICES=(('PAYSTACK', 'Paystack'), ('NOMBA', 'Nomba'), ('FREE', 'Free')); order=models.OneToOneField(Order, on_delete=models.CASCADE, related_name='payment'); reference=models.CharField(max_length=255, unique=True, db_index=True); amount=models.IntegerField(help_text='Amount in kobo.'); status=models.CharField(max_length=50, choices=PAYMENT_STATUS_CHOICES, default='PENDING'); provider=models.CharField(max_length=20, choices=PROVIDER_CHOICES, default='PAYSTACK'); channel=models.CharField(max_length=50, blank=True, help_text='e.g. card, bank, ussd'); paid_at=models.DateTimeField(null=True, blank=True); provider_data=models.JSONField(default=dict, blank=True, help_text='Raw response from the payment gateway.'); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **PaymentEvent**: payment=models.ForeignKey(Payment, on_delete=models.CASCADE, related_name='events'); event_id=models.CharField(max_length=255, unique=True, help_text='Paystack event ID for idempotency.'); event_type=models.CharField(max_length=100, help_text='e.g. charge.success'); raw_body=models.JSONField(help_text='Full webhook payload.'); processed=models.BooleanField(default=False); created_at=models.DateTimeField(auto_now_add=True)
- **PlatformSetting**: GATEWAY_CHOICES=(('PAYSTACK', 'Paystack'), ('NOMBA', 'Nomba')); payment_gateway=models.CharField(max_length=20, choices=GATEWAY_CHOICES, default='PAYSTACK', help_text='Active gateway for new paid checkouts.'); fee_percent=models.IntegerField(default=5); max_tickets_per_order=models.IntegerField(default=10); support_email=models.EmailField(default='info@thecirclepass.com'); support_phone_attendee=models.CharField(max_length=30, default='2349135512889'); support_phone_organiser=models.CharField(max_length=30, default='2348075003645'); whatsapp_support=models.CharField(max_length=30, default='2349135512889'); x_url=models.CharField(max_length=300, blank=True, default=''); instagram_url=models.CharField(max_length=300, blank=True, default=''); facebook_url=models.CharField(max_length=300, blank=True, default=''); tiktok_url=models.CharField(max_length=300, blank=True, default=''); event_tags=models.JSONField(default=list, blank=True); updated_by=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='+'); updated_at=models.DateTimeField(auto_now=True)
- **OrganizerWallet**: organizer=models.OneToOneField(OrganizerProfile, on_delete=models.CASCADE, related_name='wallet'); pending_balance=models.IntegerField(default=0, help_text='Funds clearing (kobo). Released 24h after event ends.'); available_balance=models.IntegerField(default=0, help_text='Funds ready for withdrawal (kobo).'); total_earnings=models.IntegerField(default=0, help_text='Lifetime credited revenue (kobo).'); total_payouts=models.IntegerField(default=0, help_text='Lifetime withdrawn amount (kobo).'); bank_name=models.CharField(max_length=100, blank=True); bank_code=models.CharField(max_length=20, blank=True); account_number=models.CharField(max_length=20, blank=True); account_name=models.CharField(max_length=255, blank=True); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **OrganizerBankAccount**: organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='bank_accounts'); bank_name=models.CharField(max_length=100); bank_code=models.CharField(max_length=20); account_number=models.CharField(max_length=20); account_name=models.CharField(max_length=255); paystack_recipient_code=models.CharField(max_length=100, blank=True); is_default=models.BooleanField(default=False); created_at=models.DateTimeField(auto_now_add=True)
- **Payout**: PAYOUT_STATUS_CHOICES=(('PROCESSING', 'Processing'), ('SUCCESSFUL', 'Successful'), ('FAILED', 'Failed'), ('REVERSED', 'Reversed')); wallet=models.ForeignKey(OrganizerWallet, on_delete=models.CASCADE, related_name='payouts'); bank_account=models.ForeignKey(OrganizerBankAccount, on_delete=models.SET_NULL, null=True, blank=True, related_name='payouts'); amount=models.IntegerField(help_text='Total amount deducted from available_balance (kobo).'); payout_charge=models.IntegerField(default=0, help_text='Paystack transfer fee in kobo.'); amount_received=models.IntegerField(default=0, help_text='amount - payout_charge: what organizer actually receives (kobo).'); status=models.CharField(max_length=50, choices=PAYOUT_STATUS_CHOICES, default='PROCESSING'); provider=models.CharField(max_length=20, default='PAYSTACK', help_text='Gateway used to settle this payout.'); reference=models.CharField(max_length=100, unique=True, db_index=True, help_text='CirclePass payout reference.'); bank_name=models.CharField(max_length=100); account_number=models.CharField(max_length=20); account_name=models.CharField(max_length=255); bank_code=models.CharField(max_length=10); paystack_recipient_code=models.CharField(max_length=100, blank=True); paystack_transfer_code=models.CharField(max_length=100, blank=True, db_index=True); failure_reason=models.TextField(blank=True); admin_resolved=models.BooleanField(default=False, help_text='Set by an admin once a failed payout has been checked and cleared from Needs Attention.'); requested_at=models.DateTimeField(auto_now_add=True); processed_at=models.DateTimeField(null=True, blank=True); updated_at=models.DateTimeField(auto_now=True)
- **WalletTransaction**: TYPE_CHOICES=(('CREDIT', 'Credit'), ('RELEASE', 'Release'), ('PAYOUT', 'Payout'), ('REVERSAL', 'Reversal')); wallet=models.ForeignKey(OrganizerWallet, on_delete=models.CASCADE, related_name='transactions'); type=models.CharField(max_length=20, choices=TYPE_CHOICES); amount=models.IntegerField(help_text='Positive kobo value.'); balance_after=models.IntegerField(help_text='Available balance after this transaction.'); reference=models.CharField(max_length=255, help_text='Order ID, payout ref, etc.'); description=models.TextField(blank=True); related_payout=models.ForeignKey(Payout, on_delete=models.SET_NULL, null=True, blank=True, related_name='ledger_entries'); created_at=models.DateTimeField(auto_now_add=True)
- **PayoutWebhookEvent**: payout=models.ForeignKey(Payout, on_delete=models.CASCADE, related_name='webhook_events'); event_id=models.CharField(max_length=255, unique=True, help_text='Paystack transfer event key for idempotency.'); event_type=models.CharField(max_length=100, help_text='e.g. transfer.success'); raw_body=models.JSONField(help_text='Full webhook payload.'); processed=models.BooleanField(default=False); created_at=models.DateTimeField(auto_now_add=True)
- **Promoter**: user=models.ForeignKey(User, on_delete=models.CASCADE)
- **PromoterCampaign**: event=models.ForeignKey(Event, on_delete=models.CASCADE); promoter=models.ForeignKey(Promoter, on_delete=models.CASCADE); commission_rate=models.IntegerField(default=0)
- **BlogPost**: title=models.CharField(max_length=255); content=models.TextField()
- **FeaturedEvent**: event=models.OneToOneField(Event, on_delete=models.CASCADE); order=models.IntegerField(default=0)
- **SavedEvent**: user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='saved_events'); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='saves'); created_at=models.DateTimeField(auto_now_add=True)
- **FollowedOrganizer**: user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='followed_organizers'); organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='followers'); notify_email=models.BooleanField(default=True); notify_in_app=models.BooleanField(default=True); notify_whatsapp=models.BooleanField(default=False); created_at=models.DateTimeField(auto_now_add=True)
- **Discount**: DISCOUNT_TYPE_CHOICES=(('PERCENTAGE', 'Percentage'), ('FIXED', 'Fixed Amount')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='discounts'); code=models.CharField(max_length=50, help_text='Discount code (e.g. EARLY20).'); type=models.CharField(max_length=20, choices=DISCOUNT_TYPE_CHOICES, default='PERCENTAGE'); value=models.IntegerField(help_text='Percentage (0-100) or fixed amount in kobo.'); usage_limit=models.IntegerField(default=0, help_text='0 = unlimited.'); usage_count=models.IntegerField(default=0); ticket_type_ids=models.JSONField(default=list, blank=True, help_text='Ticket classes this code applies to. Empty means every class.'); allow_multiple_per_user=models.BooleanField(default=True, help_text='When false, a buyer can redeem this code only once.'); valid_from=models.DateTimeField(null=True, blank=True); valid_until=models.DateTimeField(null=True, blank=True); is_active=models.BooleanField(default=True); created_at=models.DateTimeField(auto_now_add=True)
- **DiscountRedemption**: discount=models.ForeignKey(Discount, on_delete=models.CASCADE, related_name='redemptions'); order=models.ForeignKey(Order, on_delete=models.CASCADE, related_name='discount_redemptions'); created_at=models.DateTimeField(auto_now_add=True)
- **Referral**: event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='referrals'); name=models.CharField(max_length=120); code=models.CharField(max_length=50); role=models.CharField(max_length=20, blank=True, default='PROMOTER'); user=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='referral_codes'); reward_type=models.CharField(max_length=20, blank=True, default='NONE'); reward_value=models.PositiveIntegerField(default=0); is_active=models.BooleanField(default=True); created_at=models.DateTimeField(auto_now_add=True)
- **EventAnnouncement**: DELIVERY_STATUS_CHOICES=(('QUEUED', 'Queued'), ('SENDING', 'Sending'), ('SENT', 'Sent'), ('PARTIAL', 'Sent with errors'), ('FAILED', 'Failed'), ('NO_RECIPIENTS', 'No recipients')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='announcements'); title=models.CharField(max_length=255); message=models.TextField(); audience=models.CharField(max_length=20, default='attendees_only'); ticket_type_ids=models.JSONField(default=list, blank=True, help_text='Ticket tier ids this announcement targets. Empty means every tier.'); recipients_count=models.PositiveIntegerField(default=0); delivered_count=models.PositiveIntegerField(default=0); delivery_status=models.CharField(max_length=20, choices=DELIVERY_STATUS_CHOICES, default='QUEUED'); delivery_error=models.TextField(blank=True, default=''); sent_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **EventInterestSignup**: SOURCE_CHOICES=(('EVENT_PAGE', 'Event page'), ('MANUAL', 'Added by organiser'), ('IMPORT', 'CSV import')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='interest_signups'); user=models.ForeignKey('User', on_delete=models.SET_NULL, null=True, blank=True, related_name='interest_signups'); name=models.CharField(max_length=255, blank=True, default=''); email=models.EmailField(); phone=models.CharField(max_length=30, blank=True, default=''); city=models.CharField(max_length=120, blank=True, default=''); answers=models.JSONField(default=list, blank=True, help_text='Answers to the organiser custom questions: [{question, answer}].'); source=models.CharField(max_length=20, choices=SOURCE_CHOICES, default='EVENT_PAGE'); created_at=models.DateTimeField(auto_now_add=True)
- **EventCustomField**: FIELD_TYPE_CHOICES=(('text', 'Short Text'), ('number', 'Number'), ('select', 'Dropdown')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='custom_fields'); label=models.CharField(max_length=200); field_type=models.CharField(max_length=20, choices=FIELD_TYPE_CHOICES, default='text'); options=models.JSONField(default=list, blank=True, help_text='List of choices for select fields'); required=models.BooleanField(default=False); position=models.PositiveIntegerField(default=0)
- **WaitlistEntry**: STATUS_CHOICES=(('PENDING', 'Pending'), ('ACCEPTED', 'Accepted'), ('DECLINED', 'Declined'), ('EXPIRED', 'Expired'), ('COMPLETED', 'Completed')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='waitlist_entries'); user=...; ticket_type=models.ForeignKey(TicketType, on_delete=models.SET_NULL, related_name='waitlist_entries', null=True, blank=True); name=models.CharField(max_length=255, blank=True); email=models.EmailField(); phone=models.CharField(max_length=30, blank=True); quantity=models.PositiveIntegerField(default=1); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING'); access_token=models.CharField(max_length=64, blank=True, null=True, unique=True); reserved_until=models.DateTimeField(null=True, blank=True); order=models.ForeignKey('Order', on_delete=models.SET_NULL, null=True, blank=True, related_name='waitlist_entries'); notified=models.BooleanField(default=False); notified_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **NewsletterSubscriber**: email=models.EmailField(unique=True); subscribed_at=models.DateTimeField(auto_now_add=True); source_page=models.CharField(max_length=255, blank=True, default=''); is_active=models.BooleanField(default=True); unsubscribed_at=models.DateTimeField(null=True, blank=True)
- **NewsletterCampaign**: STATUS_CHOICES=(('DRAFT', 'Draft'), ('SENDING', 'Sending'), ('SENT', 'Sent'), ('FAILED', 'Failed')); subject=models.CharField(max_length=255); banner_url=models.URLField(max_length=500, blank=True, default=''); body_text=models.TextField(); button_text=models.CharField(max_length=100, blank=True, default=''); button_url=models.URLField(max_length=500, blank=True, default=''); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT'); recipients_count=models.PositiveIntegerField(default=0); sent_count=models.PositiveIntegerField(default=0); failed_count=models.PositiveIntegerField(default=0); error_message=models.TextField(blank=True, default=''); created_by=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='newsletter_campaigns'); sent_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **EmailOptOut**: email=models.EmailField(unique=True); reason=models.CharField(max_length=100, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **Notification**: TYPE_CHOICES=(('ORDER', 'Order'), ('EVENT', 'Event'), ('SYSTEM', 'System'), ('CHECKIN', 'Check-in')); user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='notifications'); type=models.CharField(max_length=20, choices=TYPE_CHOICES, default='SYSTEM'); title=models.CharField(max_length=255); message=models.TextField(); is_read=models.BooleanField(default=False); created_at=models.DateTimeField(auto_now_add=True)
- **EmailLog**: recipient=models.EmailField(); subject=models.CharField(max_length=255); status=models.CharField(max_length=50); created_at=models.DateTimeField(auto_now_add=True)
- **SupportTicket**: STATUS_CHOICES=(('OPEN', 'Open'), ('IN_PROGRESS', 'In Progress'), ('RESOLVED', 'Resolved'), ('CLOSED', 'Closed')); user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='support_tickets'); issue_type=models.CharField(max_length=100); related_event=models.ForeignKey(Event, on_delete=models.SET_NULL, null=True, blank=True, related_name='support_tickets'); description=models.TextField(); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='OPEN'); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **VisitorLink**: visitor_id=models.CharField(max_length=64, unique=True); user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='tracking_visitors'); first_seen=models.DateTimeField(auto_now_add=True); last_seen=models.DateTimeField(auto_now=True)
- **TrackingEvent**: EVENT_CHOICES=...; name=models.CharField(max_length=40, choices=EVENT_CHOICES, db_index=True); visitor_id=models.CharField(max_length=64, blank=True, default='', db_index=True); user=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='tracking_events'); event=models.ForeignKey(Event, on_delete=models.CASCADE, null=True, blank=True, related_name='tracking_events'); order=models.ForeignKey(Order, on_delete=models.SET_NULL, null=True, blank=True, related_name='tracking_events'); session_id=models.CharField(max_length=64, blank=True, default=''); device_type=models.CharField(max_length=20, blank=True, default=''); state=models.CharField(max_length=120, blank=True, default=''); city=models.CharField(max_length=120, blank=True, default=''); source=models.CharField(max_length=50, blank=True, default='Direct'); campaign=models.CharField(max_length=100, blank=True, default=''); path=models.CharField(max_length=500, blank=True, default=''); referrer=models.CharField(max_length=500, blank=True, default=''); metadata=models.JSONField(default=dict, blank=True); created_at=models.DateTimeField(auto_now_add=True, db_index=True)
- **TrackingRollup**: GRANULARITY_CHOICES=(('HOURLY', 'Hourly'), ('DAILY', 'Daily')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='tracking_rollups'); granularity=models.CharField(max_length=10, choices=GRANULARITY_CHOICES); bucket_start=models.DateTimeField(); visits=models.PositiveIntegerField(default=0); unique_visitors=models.PositiveIntegerField(default=0); get_tickets_clicks=models.PositiveIntegerField(default=0); tickets_selected=models.PositiveIntegerField(default=0); checkout_started=models.PositiveIntegerField(default=0); payment_started=models.PositiveIntegerField(default=0); orders_paid=models.PositiveIntegerField(default=0); payment_failed=models.PositiveIntegerField(default=0); share_clicks=models.PositiveIntegerField(default=0); save_events=models.PositiveIntegerField(default=0); calendar_adds=models.PositiveIntegerField(default=0); waitlist_joins=models.PositiveIntegerField(default=0); presale_joins=models.PositiveIntegerField(default=0); soldout_seen=models.PositiveIntegerField(default=0); source_counts=models.JSONField(default=dict, blank=True); updated_at=models.DateTimeField(auto_now=True)
- **LegalAcceptance**: DOCUMENT_CHOICES=(('terms', 'Terms of Service'), ('privacy', 'Privacy Policy'), ('ambassador_terms', 'Ambassador Terms'), ('promoter_terms', 'Promoter Terms')); user=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='legal_acceptances'); email=models.EmailField(); document=models.CharField(max_length=40, choices=DOCUMENT_CHOICES); version=models.CharField(max_length=40, default='2026-12'); context=models.CharField(max_length=50, blank=True, default=''); ip_address=models.GenericIPAddressField(null=True, blank=True); accepted_at=models.DateTimeField(auto_now_add=True)
- **AuditLog**: actor=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='audit_logs'); actor_name=models.CharField(max_length=255, blank=True, default=''); actor_role=models.CharField(max_length=40, blank=True, default=''); action=models.CharField(max_length=100, db_index=True); entity_type=models.CharField(max_length=80, blank=True, default=''); entity_id=models.CharField(max_length=80, blank=True, default=''); summary=models.TextField(blank=True, default=''); before=models.JSONField(default=dict, blank=True); after=models.JSONField(default=dict, blank=True); ip_address=models.GenericIPAddressField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True, db_index=True)
- **MarketingContact**: SOURCE_CHOICES=(('MANUAL', 'Added by organiser'), ('IMPORT', 'CSV import')); organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='marketing_contacts'); name=models.CharField(max_length=255, blank=True, default=''); email=models.EmailField(blank=True, default=''); phone=models.CharField(max_length=30, blank=True, default=''); city=models.CharField(max_length=120, blank=True, default=''); source=models.CharField(max_length=20, choices=SOURCE_CHOICES, default='MANUAL'); email_opt_in=models.BooleanField(default=True); whatsapp_opt_in=models.BooleanField(default=False); unsubscribed=models.BooleanField(default=False); unsubscribed_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **MarketingTemplate**: CHANNEL_CHOICES=(('EMAIL', 'Email'), ('WHATSAPP', 'WhatsApp'), ('SMS', 'SMS')); organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='marketing_templates'); name=models.CharField(max_length=150); channel=models.CharField(max_length=20, choices=CHANNEL_CHOICES, default='EMAIL'); subject=models.CharField(max_length=255, blank=True, default=''); body=models.TextField(); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **MarketingCampaign**: CHANNEL_CHOICES=(('EMAIL', 'Email'), ('WHATSAPP', 'WhatsApp'), ('SMS', 'SMS')); STATUS_CHOICES=...; organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='marketing_campaigns'); event=models.ForeignKey(Event, on_delete=models.SET_NULL, null=True, blank=True, related_name='marketing_campaigns'); name=models.CharField(max_length=255); channel=models.CharField(max_length=20, choices=CHANNEL_CHOICES, default='EMAIL'); segment=models.CharField(max_length=40, default='ALL'); segment_event=...; segment_tier=models.ForeignKey(TicketType, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', help_text='Ticket tier used when the segment is EVENT_TIER.'); subject=models.CharField(max_length=255, blank=True, default=''); body=models.TextField(); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT'); recipients_count=models.PositiveIntegerField(default=0); delivered_count=models.PositiveIntegerField(default=0); failed_count=models.PositiveIntegerField(default=0); visits_count=models.PositiveIntegerField(default=0); scheduled_for=models.DateTimeField(null=True, blank=True); sent_at=models.DateTimeField(null=True, blank=True); error_message=models.TextField(blank=True, default=''); created_by=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='marketing_campaigns'); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **MarketingSuppression**: REASON_CHOICES=(('UNSUBSCRIBE', 'Unsubscribed'), ('BOUNCE', 'Bounced'), ('COMPLAINT', 'Complaint'), ('ADMIN', 'Added by admin')); email=models.EmailField(unique=True); reason=models.CharField(max_length=20, choices=REASON_CHOICES, default='UNSUBSCRIBE'); note=models.CharField(max_length=255, blank=True, default=''); created_at=models.DateTimeField(auto_now_add=True)
- **PromoterProfile**: user=models.OneToOneField(User, on_delete=models.CASCADE, related_name='promoter_profile'); bank_name=models.CharField(max_length=100, blank=True, default=''); bank_code=models.CharField(max_length=20, blank=True, default=''); account_name=models.CharField(max_length=255, blank=True, default=''); account_number=models.CharField(max_length=20, blank=True, default=''); bank_verified=models.BooleanField(default=False); payouts_suspended=models.BooleanField(default=False); recovery_owed_kobo=models.PositiveIntegerField(default=0, help_text='Commission paid then reversed; offset against future earnings.'); auto_payout_enabled=models.BooleanField(default=False); payout_frequency=models.CharField(max_length=20, default='WEEKLY'); min_payout_kobo=models.PositiveIntegerField(default=500000, help_text='Minimum available balance for automated payouts (kobo).'); last_auto_payout_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **PromoterProgramme**: TYPE_CHOICES=(('PERCENTAGE', 'Percentage'), ('FIXED', 'Fixed amount per ticket')); event=models.OneToOneField(Event, on_delete=models.CASCADE, related_name='promoter_programme'); enabled=models.BooleanField(default=False); default_type=models.CharField(max_length=20, choices=TYPE_CHOICES, default='PERCENTAGE'); default_value=models.PositiveIntegerField(default=10, help_text='Percent (0-100) or fixed kobo per ticket.'); tier_config=models.JSONField(default=dict, blank=True, help_text='Per ticket tier overrides: {"<tier_id>": {"enabled": true, "type": "PERCENTAGE", "value": 10}}.'); allow_complimentary=models.BooleanField(default=False); campaign_start=models.DateTimeField(null=True, blank=True); campaign_end=models.DateTimeField(null=True, blank=True); max_budget_kobo=models.PositiveIntegerField(default=0, help_text='0 = unlimited commission liability.'); terms_text=models.TextField(blank=True, default=''); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **PromoterInvitation**: STATUS_CHOICES=(('PENDING', 'Pending'), ('ACCEPTED', 'Accepted'), ('DECLINED', 'Declined'), ('REVOKED', 'Revoked'), ('EXPIRED', 'Expired')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_invitations'); organizer=models.ForeignKey(OrganizerProfile, on_delete=models.CASCADE, related_name='promoter_invitations'); name=models.CharField(max_length=255); email=models.EmailField(); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING'); token=models.CharField(max_length=64, unique=True); invited_by=models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='promoter_invitations_sent'); terms_snapshot=models.JSONField(default=dict, blank=True); created_at=models.DateTimeField(auto_now_add=True); responded_at=models.DateTimeField(null=True, blank=True)
- **PromoterPartnership**: STATUS_CHOICES=(('ACTIVE', 'Active'), ('PAUSED', 'Paused'), ('REVOKED', 'Revoked')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_partnerships'); promoter_user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='promoter_partnerships'); invitation=models.OneToOneField(PromoterInvitation, on_delete=models.SET_NULL, null=True, blank=True, related_name='partnership'); referral=models.ForeignKey(Referral, on_delete=models.SET_NULL, null=True, blank=True, related_name='+'); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='ACTIVE'); terms=models.JSONField(default=dict, blank=True); accepted_at=models.DateTimeField(auto_now_add=True); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
- **PromoterPayout**: STATUS_CHOICES=(('PENDING', 'Pending'), ('PROCESSING', 'Processing'), ('COMPLETED', 'Completed'), ('FAILED', 'Failed'), ('REJECTED', 'Rejected')); promoter_user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='promoter_payouts'); amount_kobo=models.PositiveIntegerField(); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING'); bank_name=models.CharField(max_length=100, blank=True, default=''); bank_code=models.CharField(max_length=20, blank=True, default=''); account_name=models.CharField(max_length=255, blank=True, default=''); account_number=models.CharField(max_length=20, blank=True, default=''); reference=models.CharField(max_length=100, unique=True); provider=models.CharField(max_length=20, default='NOMBA'); transfer_code=models.CharField(max_length=120, blank=True, default=''); failure_reason=models.TextField(blank=True, default=''); attempts=models.PositiveIntegerField(default=0); note=models.TextField(blank=True, default=''); requested_at=models.DateTimeField(auto_now_add=True); processed_at=models.DateTimeField(null=True, blank=True); updated_at=models.DateTimeField(auto_now=True)
- **PromoterCommission**: STATUS_CHOICES=(('PENDING', 'Pending'), ('AVAILABLE', 'Available'), ('PROCESSING', 'Processing'), ('PAID', 'Paid'), ('FAILED', 'Failed'), ('REVERSED', 'Reversed')); partnership=models.ForeignKey(PromoterPartnership, on_delete=models.CASCADE, related_name='commissions'); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_commissions'); order=models.ForeignKey(Order, on_delete=models.CASCADE, related_name='promoter_commissions'); ticket=models.ForeignKey(Ticket, on_delete=models.SET_NULL, null=True, blank=True, related_name='promoter_commission'); ticket_type=models.ForeignKey(TicketType, on_delete=models.SET_NULL, null=True, blank=True, related_name='+'); promoter_user=models.ForeignKey(User, on_delete=models.CASCADE, related_name='promoter_commissions'); amount_kobo=models.PositiveIntegerField(default=0); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING'); payout=models.ForeignKey(PromoterPayout, on_delete=models.SET_NULL, null=True, blank=True, related_name='commissions'); terms=models.JSONField(default=dict, blank=True, help_text='Agreed commission terms snapshot for this sale.'); payment_reference=models.CharField(max_length=255, blank=True, default=''); note=models.TextField(blank=True, default=''); created_at=models.DateTimeField(auto_now_add=True); available_at=models.DateTimeField(null=True, blank=True); paid_at=models.DateTimeField(null=True, blank=True)
- **PromoterClick**: partnership=models.ForeignKey(PromoterPartnership, on_delete=models.CASCADE, related_name='clicks'); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='promoter_clicks'); ip_address=models.CharField(max_length=64, blank=True, default=''); user_agent=models.CharField(max_length=255, blank=True, default=''); created_at=models.DateTimeField(auto_now_add=True)
- **PrivateAccessLink**: event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='private_access_links'); token=models.CharField(max_length=64, unique=True); label=models.CharField(max_length=120, blank=True, default=''); ticket_types=models.ManyToManyField(TicketType, blank=True, related_name='private_links'); is_active=models.BooleanField(default=True); max_redemptions=models.PositiveIntegerField(default=0, help_text='0 = unlimited tickets.'); redemption_count=models.PositiveIntegerField(default=0); expires_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **PrivateAccessCode**: event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='private_access_codes'); code=models.CharField(max_length=40); label=models.CharField(max_length=120, blank=True, default='', help_text='Guest group or purpose.'); ticket_types=models.ManyToManyField(TicketType, blank=True, related_name='private_codes'); is_active=models.BooleanField(default=True); max_redemptions=models.PositiveIntegerField(default=0, help_text='0 = unlimited tickets.'); redemption_count=models.PositiveIntegerField(default=0); expires_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **PrivateInvitation**: STATUS_CHOICES=(('PENDING', 'Pending'), ('ACCEPTED', 'Accepted'), ('REVOKED', 'Revoked'), ('EXPIRED', 'Expired')); event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='private_invitations'); name=models.CharField(max_length=255); email=models.EmailField(); token=models.CharField(max_length=64, unique=True); ticket_types=models.ManyToManyField(TicketType, blank=True, related_name='private_invitations'); allowance=models.PositiveIntegerField(default=1, help_text='Maximum tickets redeemable with this invitation.'); redemption_count=models.PositiveIntegerField(default=0); status=models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING'); expires_at=models.DateTimeField(null=True, blank=True); accepted_at=models.DateTimeField(null=True, blank=True); revoked_at=models.DateTimeField(null=True, blank=True); created_at=models.DateTimeField(auto_now_add=True)
- **EventGalleryLink**: event=models.ForeignKey(Event, on_delete=models.CASCADE, related_name='gallery_links'); title=models.CharField(max_length=150); url=models.URLField(max_length=600); created_at=models.DateTimeField(auto_now_add=True)

## 3. Server endpoints and consumers

Authoritative route table: `backend/api/urls.py`. Router actions live in the corresponding `views_*.py`/`views.py`. Frontend consumers are in `src/lib/api/*`, pages under `src/app/**`, components under `src/components/**`.

### Endpoint groups
- **Auth/account**: `/api/auth/users/`, `/auth/users/me/`, `/auth/jwt/create/`, `/auth/jwt/refresh/`, `/auth/jwt/verify-2fa/`, `/auth/google/`, `/auth/verify-code/`, `/auth/users/reset_password/`, `/reset_password_confirm/`, `/activation/`, `/resend_activation/`, `/set_password/`, `/users/delete_account/`. Consumers: auth pages, AuthContext, profile, login redirect. Registration also proxied by Next routes.
- **Organiser profile/verification**: `/api/organizer/profile/`, `/organizer/onboarding/`, `/organizer/verification/`, `/organizers/<pk>/`. Consumers: register/login onboarding gate, organiser account, public organiser page. `PublicOrganizerProfileView` exposes organiser info/events/follow state.
- **Events**: `/api/events/`, `/events/<id>/`, `/events/<id>/submit/`, `/events/<id>/duplicate/`, `/events/<id>/overview/`, `/events/<id>/analytics/`, `/events/<id>/announcements/`, `/events/?slug=...&public=true`, `/categories/`. Consumers: home, discover, event page, organiser event pages, admin event pages. Event approval flow remains but design says remove approval gate.
- **Tickets/orders/checkout**: `/api/tickets/`, `/tickets/<id>/`, `/tickets/public/<qr_token>/`, `/tickets/find/`, `/tickets/resend/`, `/tickets/resend-order/`, `/tickets/access/`, `/api/orders/checkout/`. Consumers: event page, checkout, ticket pages, dashboard tickets, find-ticket, public ticket. Checkout computes price/fee/inventory server-side; free orders complete at ₦0 with no gateway; paid orders create pending payment and return gateway authorization URL.
- **Payments**: `/api/payments/paystack/webhook/`, `/payments/nomba/webhook/`, `/payments/verify/`, `/payments/reconcile/`, `/admin/reconcile-payments/`, `/admin/settings/payment-gateway/`. Consumers: checkout callback, webhooks, admin settings/reconciliation. Active gateway is Paystack; Nomba code retained. Webhooks verify signature and are idempotent. Paid ticket is issued only by server verification/fulfilment.
- **Check-in / PassControl**: `/api/check-in/scan/`, `/check-in/search/`, `/check-in/stats/`, `/check-in/tickets/`, `/check-in/self-token/`, `/check-in/self-toggle/`, `/check-in/self/`. Consumers: `QRScanner.tsx`, `ManualSearch.tsx`, `LiveFeed.tsx`, `AttendanceByQr.tsx`, organiser/staff/admin PassControl pages, public self check-in page.
- **Team/staff**: `/api/events/<id>/team/`, `/events/<id>/team/<pk>/`, `/organizer/team/`, `/organizer/team/<pk>/`, `/team/accept/`, `/user/team-roles/`. Consumers: event team page, organiser team page, invite page, dashboard staff, scanner shell.
- **Wallet/payouts/banks**: `/api/organizer/wallet/`, `/wallet/transactions/`, `/organizer/bank-accounts/`, `/organizer/payouts/`, `/organizer/payouts/fee-preview/`, `/organizer/banks/`, `/organizer/resolve_account/`. Consumers: organiser wallet/account, admin payouts. Payouts use Paystack transfers.
- **Promoters**: organiser endpoints under `/organizer/events/<id>/promoters/*` and `/organizer/promoters/`; public `/promoters/invitations/<token>/`, `/respond/`, `/promoters/click/`; promoter hub `/promoter/overview|events|links|sales|bank|payouts/terms`; admin `/admin/promoters/*`. Consumers: event promote pages, promoter invite page, dashboard/promoter pages, admin promoters.
- **Discounts/referrals/private access/presale/waitlist/custom fields**
  - `/api/events/<id>/discounts/` + validate + detail → promo discounts/checkout.
  - `/api/events/<id>/referrals/` + `/my-referral/` → referrals/checkout.
  - `/api/organizer/events/<id>/private-access/*` and public `/events/<slug>/private-*` → private access page, event page.
  - `/api/events/<id>/waitlist/*` → event page waitlist, organiser waitlist page.
  - `/api/events/<slug>/interest/` and `/organizer/events/<id>/interest-list/*` → event page pre-sale form, organiser interest list.
  - `/api/events/<id>/custom-fields/` + public → event settings, checkout, attendees.
- **Gallery**: `/api/gallery/upload-url/`, `/events/<id>/gallery/`, `/queue/`, `/download/`, `/links/`, `/events/<id>/gallery/<pk>/moderate/`, `/gallery/<pk>/report/`, `/admin/gallery/*`. Consumers: event gallery, `EventGallery.tsx`, organiser gallery page, admin gallery page.
- **Analytics/tracking/contacts/audience**: `/api/organizer/dashboard/`, `/organizer/analytics/`, `/organizer/contacts/`, `/contacts/events/`, `/organizer/followers/`, `/organizer/orders/`, `/organizer/venues/`, `/organizer/inbox/`, `/events/<id>/message/`, `/tracking/events/`, `/tracking/identify/`. Consumers: organiser dashboard/audience/analytics/inbox, event contact form, analytics scripts.
- **Marketing/newsletter/announcements**: `/api/organizer/marketing/contacts|segments|campaigns|templates|report/`, `/marketing/click/<token>/`, `/events/<id>/announcements/`, `/api/newsletter/subscribe/`, `/admin/newsletter/*`, `/admin/whatsapp-export/`, `/api/email/unsubscribe/`, `/email/check/`. Consumers: organiser marketing, event announcements, footer/home newsletter, admin newsletter, unsubscribe.
- **Engagement/attendee**: `/api/events/<id>/save/`, `/saved-events/`, `/organizers/<id>/follow/`, `/follow-prefs/`, `/followed-organizers/`, `/follow/unsubscribe/`, `/attendee/profile/`, `/attendee/dashboard/`. Consumers: home/discover/event save, following, My Circle/profile.
- **Support/legal/audit**: `/api/support-tickets/` (CRUD viewset), `/api/legal/accept/`, `/admin/legal/acceptances/`, `/admin/audit-logs/`. Consumers: organiser/admin support, registration legal box, admin audit.
- **Admin**: `/api/admin/overview/`, `/revenue/`, `/orders/`, `/orders/<pk>/`, `/money-reports/`, `/settings/`, `/categories/`, `/admins/`, `/users/`, `/organizer-verifications/`, `/events/` (viewset actions approve/reject/toggle_hidden), `/payouts/` (viewset actions approve/reject + list), `/tickets/`, `/tickets/export/`, `/events/<pk>/transfer/`, `/detail/`, `/edit/`, `/organizers/<pk>/`, `/organizer-verifications/`. Consumers: all admin pages and `src/lib/api/admin.ts`.
- **Uploads**: `/api/upload/presigned-url/` → S3 presigned PUT; gallery upload URL. Consumers: `src/utils/s3Upload.ts`, event flyer/avatar/gallery/verification uploads.
- **Stubs**: `/api/blog/`, `/api/content/social/` (`StubView`).

### Literal URL patterns (auto-extracted from `backend/api/urls.py`)
- `/api/tickets/find/`
- `/api/tickets/resend/`
- `/api/tickets/resend-order/`
- `/api/tickets/public/<str:qr_token>/`
- `/api/tickets/access/`
- `/api/tickets/`
- `/api/auth/`
- `/api/auth/`
- `/api/auth/jwt/create/`
- `/api/auth/jwt/verify-2fa/`
- `/api/auth/`
- `/api/auth/social/`
- `/api/auth/google/`
- `/api/auth/verify-code/`
- `/api/events/<int:event_id>/waitlist/`
- `/api/events/<int:event_id>/waitlist/manage/`
- `/api/events/<int:event_id>/waitlist/<int:entry_id>/accept/`
- `/api/events/<int:event_id>/waitlist/<int:entry_id>/decline/`
- `/api/events/<int:event_id>/waitlist/claim/`
- `/api/orders/checkout/`
- `/api/payments/paystack/webhook/`
- `/api/payments/nomba/webhook/`
- `/api/payments/verify/`
- `/api/payments/reconcile/`
- `/api/gallery/upload-url/`
- `/api/events/<int:event_id>/gallery/`
- `/api/events/<int:event_id>/gallery/queue/`
- `/api/events/<int:event_id>/gallery/download/`
- `/api/events/<int:event_id>/gallery/links/`
- `/api/admin/gallery/events/`
- `/api/events/<int:event_id>/gallery/<int:pk>/moderate/`
- `/api/gallery/<int:pk>/report/`
- `/api/admin/gallery/reported/`
- `/api/events/<str:slug>/private-access/`
- `/api/check-in/scan/`
- `/api/check-in/search/`
- `/api/check-in/stats/`
- `/api/check-in/tickets/`
- `/api/check-in/self-token/`
- `/api/check-in/self-toggle/`
- `/api/check-in/self/`
- `/api/tracking/events/`
- `/api/tracking/identify/`
- `/api/legal/accept/`
- `/api/admin/legal/acceptances/`
- `/api/admin/audit-logs/`
- `/api/events/<int:event_id>/team/`
- `/api/events/<int:event_id>/team/<int:pk>/`
- `/api/organizer/team/`
- `/api/organizer/team/<int:pk>/`
- `/api/team/accept/`
- `/api/user/team-roles/`
- `/api/organizer/wallet/`
- `/api/organizer/wallet/transactions/`
- `/api/organizer/banks/`
- `/api/organizer/resolve_account/`
- `/api/organizer/bank-accounts/`
- `/api/organizer/bank-accounts/<int:pk>/`
- `/api/organizer/payouts/`
- `/api/organizer/payouts/fee-preview/`
- `/api/organizer/payouts/<int:pk>/`
- `/api/organizer/dashboard/`
- `/api/organizer/contacts/`
- `/api/organizer/orders/`
- `/api/organizer/venues/`
- `/api/organizer/contacts/events/`
- `/api/organizer/followers/`
- `/api/organizer/analytics/`
- `/api/organizer/inbox/`
- `/api/organizer/onboarding/`
- `/api/organizer/verification/`
- `/api/organizers/<int:pk>/`
- `/api/events/<int:event_id>/discounts/`
- `/api/events/<int:event_id>/discounts/validate/`
- `/api/events/<int:event_id>/discounts/<int:discount_id>/`
- `/api/events/<int:event_id>/referrals/`
- `/api/events/<int:event_id>/referrals/<int:referral_id>/`
- `/api/events/<int:event_id>/my-referral/`
- `/api/organizer/events/<int:event_id>/promoters/overview/`
- `/api/organizer/events/<int:event_id>/promoters/programme/`
- `/api/organizer/events/<int:event_id>/promoters/invitations/`
- `/api/organizer/events/<int:event_id>/promoters/invitations/<int:invitation_id>/`
- `/api/organizer/events/<int:event_id>/promoters/partnerships/<int:partnership_id>/`
- `/api/organizer/promoters/`
- `/api/promoters/invitations/<str:token>/`
- `/api/promoters/invitations/<str:token>/respond/`
- `/api/promoters/click/`
- `/api/promoter/overview/`
- `/api/promoter/events/`
- `/api/promoter/links/`
- `/api/promoter/sales/`
- `/api/promoter/bank/`
- `/api/promoter/bank/resolve/`
- `/api/promoter/payouts/`
- `/api/promoter/terms/accept/`
- `/api/admin/promoters/`
- `/api/admin/promoters/payouts/<int:payout_id>/`
- `/api/admin/promoters/<int:profile_id>/`
- `/api/events/<slug:slug>/private-invitation/`
- `/api/events/<slug:slug>/private-ticket-access/`
- `/api/organizer/events/<int:event_id>/private-access/`
- `/api/organizer/events/<int:event_id>/private-access/links/<int:link_id>/`
- `/api/organizer/events/<int:event_id>/private-access/codes/<int:code_id>/`
- `/api/organizer/events/<int:event_id>/private-access/invitations/<int:invitation_id>/`
- `/api/events/<int:event_id>/announcements/`
- `/api/organizer/marketing/contacts/`
- `/api/organizer/marketing/contacts/import/`
- `/api/organizer/marketing/contacts/<int:contact_id>/`
- `/api/organizer/marketing/segments/`
- `/api/organizer/marketing/campaigns/`
- `/api/organizer/marketing/campaigns/<int:campaign_id>/`
- `/api/organizer/marketing/templates/`
- `/api/organizer/marketing/templates/<int:template_id>/`
- `/api/organizer/marketing/report/`
- `/api/marketing/click/<str:token>/`
- `/api/events/<str:slug>/interest/`
- `/api/organizer/events/<int:event_id>/interest-list/`
- `/api/organizer/events/<int:event_id>/interest-list/import/`
- `/api/organizer/events/<int:event_id>/interest-list/export/`
- `/api/organizer/events/<int:event_id>/interest-list/email/`
- `/api/organizer/events/<int:event_id>/interest-list/open-sales/`
- `/api/organizer/events/<int:event_id>/interest-list/<int:signup_id>/`
- `/api/events/<int:event_id>/custom-fields/`
- `/api/events/<int:event_id>/custom-fields/<int:field_id>/`
- `/api/events/<int:event_id>/custom-fields/public/`
- `/api/newsletter/subscribe/`
- `/api/admin/newsletter/subscribers/`
- `/api/admin/newsletter/campaigns/`
- `/api/email/unsubscribe/`
- `/api/email/check/`
- `/api/upload/presigned-url/`
- `/api/attendee/profile/`
- `/api/attendee/dashboard/`
- `/api/events/<int:pk>/save/`
- `/api/saved-events/`
- `/api/organizers/<int:pk>/follow/`
- `/api/organizers/<int:pk>/follow-prefs/`
- `/api/follow/unsubscribe/`
- `/api/followed-organizers/`
- `/api/events/<int:event_id>/message/`
- `/api/admin/overview/`
- `/api/admin/revenue/`
- `/api/admin/orders/`
- `/api/admin/money-reports/`
- `/api/admin/whatsapp-export/`
- `/api/admin/orders/<int:pk>/`
- `/api/admin/settings/`
- `/api/admin/categories/`
- `/api/admin/categories/<int:pk>/`
- `/api/admin/admins/`
- `/api/admin/admins/<int:pk>/`
- `/api/admin/settings/payment-gateway/`
- `/api/admin/`
- `/api/admin/payouts_list/`
- `/api/admin/reconcile-payments/`
- `/api/admin/organizers/<int:pk>/`
- `/api/admin/organizers/<int:pk>/edit/`
- `/api/admin/organizers/<int:pk>/wallet/`
- `/api/admin/events/<int:pk>/detail/`
- `/api/admin/events/<int:pk>/edit/`
- `/api/admin/events/<int:pk>/transfer/`
- `/api/admin/events/<int:event_pk>/ticket-types/`
- `/api/admin/ticket-types/<int:pk>/`
- `/api/admin/tickets/`
- `/api/admin/tickets/export/`
- `/api/admin/tickets/<int:pk>/`
- `/api/blog/`
- `/api/content/social/`
- `router users`
- `router users`
- `router organizer-verifications`
- `router events`
- `router payouts`
- `router organizer/profile`
- `router events`
- `router categories`
- `router tickets`
- `router support-tickets`

### DRF viewset actions (auto-extracted)
- views.py: resend_activation (["post"], detail=False)
- views.py: reset_password (["post"], detail=False)
- views.py: delete_account (["delete", "post"], detail=False, permission_classes=[permissions.IsAuthenticated])
- views.py: duplicate (detail=True, methods=['post'], permission_classes=[IsOrganizerOrAdmin], url_path='duplicate')
- views.py: copy_data (detail=True, methods=['get'], permission_classes=[IsOrganizerOrAdmin], url_path='copy-data')
- views.py: check_slug (detail=False, methods=['get'], permission_classes=[AllowAny], url_path='check-slug')
- views.py: send_meeting_link (detail=True, methods=['post'], permission_classes=[IsOrganizerOrAdmin])
- views.py: submit (detail=True, methods=['post'], permission_classes=[IsOrganizerOrAdmin])
- views.py: overview (detail=True, methods=['get'], permission_classes=[IsOrganizerOrAdmin])
- views.py: analytics (detail=True, methods=['get'], permission_classes=[IsOrganizerOrAdmin])
- views_admin.py: suspend (detail=True, methods=['post'])
- views_admin.py: unsuspend (detail=True, methods=['post'])
- views_admin.py: reset_password (detail=True, methods=['post'])
- views_admin.py: approve (detail=True, methods=['post'])
- views_admin.py: reject (detail=True, methods=['post'])
- views_admin.py: toggle_hidden (detail=True, methods=['post'])
- views_admin.py: approve (detail=True, methods=['post'])
- views_admin.py: reject (detail=True, methods=['post'])
- views_admin.py: approve (detail=True, methods=['post'])
- views_admin.py: reject (detail=True, methods=['post'])
- views_admin.py: resolve (detail=True, methods=['post'])

Note: routers also expose standard CRUD actions for registered viewsets; inspect each `views_*.py` for object-level permissions and querysets.

## 4. Sign-in, roles and permissions

- Authentication is Django `User` with `USERNAME_FIELD = 'email'`, SimpleJWT bearer tokens. Login endpoint `EmailLoginView` (`/auth/jwt/create/`) has throttling (ten wrong tries → wait 15 min per design) and returns a 2FA challenge for admin accounts when `two_factor_enabled`; `/auth/jwt/verify-2fa/` completes it. Google OAuth via `/auth/google/`. Djoser handles reset/activate. `EmailVerificationCode` is a 4-digit code today; design asks for six-digit email sign-in/confirmation code with 10-minute single-use.
- Passwords are Django hashes; must not change. Existing accounts without verified email must keep working (design Fix 11).
- Roles on `User.role`: `ADMIN`, `ORGANIZER`, `ATTENDEE`. One account can act as attendee/organiser/promoter via role switching in UI; design asks for explicit multi-role switch without duplicating accounts.
- Admin sub-roles: `SUPER_ADMIN`, `FINANCE`, `SUPPORT`, `CONTENT` via `admin_role`; admin API generally requires `role == ADMIN` or Django staff/superuser (`IsAdmin`/`is_admin_user`). Design adds Owner/Manager/Finance/Support/Content checker/Door staff and granular permissions.
- Team members (`TeamMember`): roles `CO_HOST`, `ORGANIZER_ADMIN`, `SCANNER`, `SCANNER_STAFF`, status `ACTIVE` etc.; optional event-scoped or organiser-wide. Co-hosts/organizer-admins can manage events via `user_can_manage_event`; scanners via `user_can_scan_event`; owner-only wallet/payout (`IsOrganizerOwnerOrAdmin`, `user_is_event_owner`). Design requires scanner ticket-type restrictions and co-host cannot withdraw.
- Promoters are `PromoterProfile` + `PromoterProgramme`/`Invitation`/`Partnership`/`Commission`/`Payout`; invite via token; buyer attribution via referral code/click, 7-day cookie/window rule design. Commission logic exists; design adds daily 10:00 auto payouts (Celery beat exists), 10+ tickets review hold, own-ticket suppression, refund clawback, promoter dashboard.
- Ambassadors: live `/ambassadors` page plus user role/affiliate? Existing code has no dedicated ambassador model (gap; see checklist 39–40).
- Design adds promoter + ambassador as explicit user roles alongside attendee/organiser/admin, Circle Match/Score/AI memberships and permissions — not yet modelled.
- Permission enforcement is server-side via DRF permission classes and `user_can_*` helpers; frontend `proxy.ts` only guards routes cosmetically. New endpoints must reuse server checks.

## 5. Payment lifecycle (tickets, gates, payouts)

1. **Checkout** (`POST /api/orders/checkout/`): server validates event visibility/status, ticket type sale windows, inventory with row locks, quantity limits, discount/referral code, custom fields, buyer details. Free ticket total ₦0 → order completes immediately, tickets issued, no Paystack/Nomba call, no 5% fee.
2. **Paid**: server computes subtotal, discount, 5% CirclePass service fee (buyer pays unless `Event.absorb_fees`), total in kobo; creates `Order` pending + `OrderItem`s + `Payment` pending; reserves/creates `Ticket`s status `PENDING` per existing checkout implementation; calls active gateway (Paystack currently via `core/utils/gateway.py`/`paystack.py`; Nomba retained) and returns authorization URL/reference. Frontend redirects to gateway.
3. **Confirmation**: gateway webhook (`/api/payments/paystack/webhook/` or `/payments/nomba/webhook/`) verifies signature, logs idempotently in `PaymentEvent`, updates `Payment`, calls `fulfill_order()` under `select_for_update` to complete order and move tickets to `ISSUED/ACTIVE`; `/api/payments/verify/` is used on callback for server-side verification. Browser success alone never issues tickets.
4. **Fulfilment** (`core/utils/fulfillment.py`): issues secure QR tokens (`core/utils/qr.py`, HMAC with `TICKET_QR_SECRET`), sends ticket/receipt emails, credits organiser wallet (net of 5% fee and promoter commission reserve), creates notifications, sets `organizer_sale_notified_at` to avoid duplicate sale emails.
5. **Failure/expiry**: `expire_pending_order` Celery task; failed payment creates no ticket; reminder/reconcile tasks exist. Design adds explicit “waiting for bank” state and plain-language errors.
6. **Wallet/payouts**: `OrganizerWallet` balances (pending/available/total earnings/payouts), `WalletTransaction` ledger, `OrganizerBankAccount`; organiser payout request → `Payout` → Paystack transfer → webhook updates `Payout`/`PayoutWebhookEvent`; refunds/credits via ledger. Design adds withdraw-an-anytime rule, cancellation pause until refunds finish, co-host no-withdraw, bank change code.
7. **Voting/nominations (design new)**: 7% voting fee, 5% nomination commission, server-side counting after payment; no tables/endpoints yet.
8. **Production note**: active gateway is Paystack (`PAYSTACK` live), Nomba live checkout previously failed 403 due to IP whitelist. Design guide text names Nomba; user instruction and live settings set Paystack as active, so keep Nomba code and show Paystack as active/backup appropriately in admin.

## 6. Tickets, QR codes and PassControl (including offline)

- Ticket statuses in model/design: `PENDING`, `ISSUED`, `ACTIVE`, `USED`, `EXPIRED`, `INVALIDATED` (check exact choices in model dump). QR token format: `<uuid4hex>.<16-char HMAC-SHA256>` signed with `TICKET_QR_SECRET`; never raw ID/PII. Legacy risk: old tickets issued with previous secret may fail signature verification unless old secret retained/dual verification added.
- Ticket delivery: email links `/t/<qr_token>` (no account) or `/dashboard/tickets`; public endpoint `/tickets/public/<qr_token>/` resolves ticket. Download/send again via `/tickets/resend/`, `/tickets/resend-order/`. Existing ticket page embeds QR and ticket info; design asks one ticket design, checked-in state, add to wallet/calendar, send one spare to friend with token rotation.
- Check-in scan (`POST /api/check-in/scan/`): requires organiser/team auth; verifies HMAC token, locks `Ticket` row with `select_for_update()`, checks scanner permission for ticket's event, validates status/order, transitions `ACTIVE/ISSUED → USED` atomically, creates `CheckIn(status=Valid/Already Used/Invalid/Expired/Refunded/Wrong Event, method=SCAN/MANUAL/SELF)`, sends check-in email on valid. First scan wins under row lock. Admin can scan any event without event ID.
- Manual search (`GET /api/check-in/search/`): name/email/token lookup scoped by event; admins platform-wide. Ticket list (`GET /api/check-in/tickets/`) and stats (`GET /api/check-in/stats/`) power PassControl and live feed. Self check-in token/toggle/public endpoints allow attendees to scan a public QR.
- **Offline**: `QRScanner.tsx` downloads event ticket list via `/check-in/tickets/?event_id=` into `localStorage` (`cp_passcontrol_offline_<eventId>`), scans codes offline against that list, queues results in `cp_passcontrol_queue_<eventId>`, and syncs queued scans to `/check-in/scan/` when online. Existing implementation does not yet fully guarantee server-authoritative offline conflicts/undo/time-of-scan ordering, and no permanent offline ticket wallet/PWA exists; design asks offline ticket opening, offline PassControl scan+sync, undo, fast scan, scan history, checked-in email, Circle Score and live attendance updates.
- Design adds: undo last check-in (reverses ticket state/score/attendance, no email), checked-in ticket UI live update without refresh, self check-in, wallet pass update, and Send one to a friend (only if ≥2 unused tickets; rotate/cancel old token; never last ticket).

## 7. Emails and notifications

- Sender: production Gmail SMTP (`Thebigcirclebg@gmail.com`, app password in production env) with `DEFAULT_FROM_EMAIL`; code also supports SES backend (`core/email_backend.py`) and defaults to SMTP. `FRONTEND_URL` builds links. Every send logs to `EmailLog` (recipient, subject, status). `EmailOptOut` + signed `/unsubscribe?token=` (3-year signed token) support marketing unsubscribe; `Follow` has separate signed unsubscribe. Marketing suppression handled in `MarketingSuppression`/`marketing` views.
- Existing templates (`backend/templates/email/`): `account_created`, `bank_account_added`, `custom_activation`, `event_announcement`, `event_reminder`, `order_receipt`, `password_reset`, `payout_base`, `waitlist_accepted`, `waitlist_new_request`, `weekly_summary`.
- Existing transactional senders/functions:
  - Djoser activation/reset (+ custom classes `CustomActivationEmail`, `CustomPasswordResetEmail`; verification code in activation email).
  - Ticket/receipt: `_send_ticket_email` / `send_purchase_receipt` (also used as receipt template `order_receipt.html`), new-sale organiser notification (`send_organizer_sales_notification`), check-in confirmation (`send_checkin_confirmation`), event reminder 24h/3h (`send_event_reminder_email`), waitlist new/accepted, event announcement, abandoned checkout reminder, order confirmation task, sold-out alert, waitlist launch, weekly summary, marketing campaigns/test, pre-sale emails, verification update, bank account added, payout admin/organiser emails (`payout_base.html`), follower new-event notification.
- Celery scheduled senders: checkout reminder sweep, event reminders (24h/3h currently; design keeps only 24h), marketing due campaigns, promoter commission release, promoter auto payouts, meeting links, tracking rollup, weekly summaries (some tasks).
- Design email set: 49 templates in `Emails/01..49` + two base templates; they replace old email visuals one by one while keeping sender and links. Missing real triggers/implementation include welcome attendee/organiser, six-digit code email, new sign-in, account closed, ticket-to-friend, receipt separate from ticket, event changed/cancelled, 24h checked-in/feedback/pre-sale/waitlist/new event variants, all voting/nominations emails, promoter/ambassador/team invitation/new sale/almost sold out/event tomorrow/report/payout/bank changed/newsletter/it's-open-now. Design also requires image hosting at `{{site_url}}/email/` and event/contest banners.

## 8. Pictures, videos and storage

- Uploads use S3 bucket `circlepass-files-195042806753` (`us-east-1`, IAM user `circlepass-storage`) via presigned PUT from `/api/upload/presigned-url/`; frontend `src/utils/s3Upload.ts` converts images (jpg/png/avif/heic) to WebP up to max dimension 2000 before upload; gallery uses `/api/gallery/upload-url/`. Production Django storage config uses AWS S3 env vars (default storage class depends on env; see settings/`settings.py` S3 block). Media URLs are stored on models (`cover_image`, `logo`, gallery `media_url`, verification `FileField`s, etc.).
- Production DB restored from older backup contains old S3 URLs pointing to legacy bucket `circlepass-files-223784796667`, currently 403/unavailable until objects migrated. `MEDIA_ROOT`/`/media/` exists locally for fallback.
- Design adds: logo in `Logo`, icons in `Icons`, photos/videos in `Photos and Videos`, email images under `Emails/images` served from site `/email/`, no sample pictures (`flyer.svg`/`photo.svg` only placeholders), simple indigo fallback flyer for events without image, event gallery moderation, ticket wallet passes (`.pkpass` server-signed and Google Wallet signed link), organiser page cover, speaker photos/slides, contest/nominee flyers, badge PDF/images, gallery user uploads with approval. None of the new assets are wired yet.

## 9. Background jobs

- Celery + Redis (`backend/circlepass_backend/celery.py`, `backend/api/tasks.py`), beat schedule in `settings.py`:
  - checkout reminders sweep every 10 min; rollup tracking every 15 min; meeting links every 5 min; event reminders every 30 min; due marketing campaigns every 5 min; promoter commission release every 15 min; promoter auto payouts hourly.
- Other tasks: `send_order_confirmation_email`, `expire_pending_order`, `reconcile_unconfirmed_payments`, `send_organizer_weekly_summary`/`send_all_weekly_summaries`, `send_event_reminder_email`, `send_due_meeting_links`, `send_event_announcements`, `send_marketing_campaign/test`, `notify_waitlist_on_launch`, `check_sold_out_and_notify`.
- Design adds: 24h-only reminder, 1h abandoned checkout reminder, almost-sold-out alerts at 90%/sold out, event-tomorrow/report emails, promoter daily 10:00 payout/failed remittance reminders, vote close/results emails, meeting reminder 15 min, Circle Match request throttling, live updates (websocket/SSE/polling), Circle AI tools, push/wallet updates. No background jobs exist for those new features.

## 10. Screen-by-screen mapping — `BUILD CHECKLIST.md` (159 screens + 49 emails)

Legend: **Live** = existing page/endpoints to restyle/extend; **Missing** = additive build work. All screens also require design system, real-data states, responsive/dark-mode checks (unless noted). No sample data allowed.

### Website (1–21)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 1 | Home | `/`; `/events/`, `/categories/`, `/saved-events/`, `/newsletter/subscribe/`; existing sections | New design: rolling placards, categories, trending by visits + admin feature, voting/nominations (blocked until voting), 5-tab platform switcher, Circle Match teaser, Why CirclePass carousel, newsletter source tracking, empty/one-event rules |
| 2 | Home, only one event | `/` | One/two/no-event layouts; hide empty sections |
| 3 | Search from top menu | `/events/` only | Global search overlay for events/organisers/contests; upcoming default; remove public bottom nav |
| 4 | Discover | `/events`; `/events/`, `/categories/`, `/saved-events/` | Category/state/date/price filters without Apply, calendar month view, heart sign-in flow, hide private/password, new look |
| 5 | Event page | `/events/[slug]` + `/e/[slug]`; `/events/?slug&public`, interest, message, private-access, promoter click | Restyle; share sheet, calendar (Google/Apple/Outlook), server-time countdown, line-up UI, gallery-add inline, gallery links, host socials/WhatsApp, report event, flyer-derived page colour, section order/rules, sponsors levels, remove excluded sections (polls etc. per final design) |
| 6 | Gallery of one event | `/e/[slug]/gallery`, `EventGallery.tsx`; `/events/<id>/gallery/*`, upload-url, report | Restyle; checked-in-only upload gating, link submission + validation, approval queue, report/remove, Circle Score 10 pts after approval, hide empty section |
| 7 | Event page, invited by friend | Event page uses promoter/referral params only | Friend-attribution capture + organiser view under Promote (additive field) |
| 8 | Checkout, choose tickets | `/events/[slug]/checkout`; `/orders/checkout/`, discounts/validate, custom-fields, my-referral | Fix Step 1 signed-in event lookup bug; restyle; up-to-10 quantity, one discount box, ticket-holder change, pay/free CTA, 10-min server hold + timer, phone-only ask for paid, collapse unopened steps |
| 9 | Checkout, pay | Checkout + `/lib/api/checkout`, `/payments/verify/` | Card/transfer/USSD UI via active gateway (Paystack; Nomba retained), organiser rules link, back navigation, waiting-for-bank state, server-only confirmation |
| 10 | Checkout, organiser question | Checkout custom fields; `/events/<id>/custom-fields/` | Six field types existing backend; ensure mandatory validation, display beside attendee + export, new design |
| 11 | Checkout, not signed in | Checkout; sign-in link, guest order fields | Restyle; sign-in return flow; Me/Somebody else, per-friend tickets, phone for paid only |
| 12 | Payment failed | `/payment/callback`; `/payments/verify/` | Dedicated failed state, Try again/Pay another way, waiting state, plain error mapping |
| 13 | After payment & ticket | `/payment/callback`, `/dashboard/tickets/[id]` | Success page with ticket, invite friends, calendar, Circle Match if enabled, unified ticket design |
| 14 | My Circle | `/dashboard`; `/attendee/dashboard/`, `/attendee/profile/` | Restyle; next event, Circle Score card, saved/votes/following/lists/promoter rows, events I help with (conditional) |
| 15 | Circle Score (modal, not page) | None | Full new model/points/levels/rewards/hide setting/history/share/download; hooks into check-in, gallery approval, referrals; admin controls |
| 16 | My tickets | `/dashboard/tickets`; `/tickets/`, `/tickets/resend-order/` | Restyle; offline open, wallet passes, checked-in state, send one spare to friend (≥2 unused, token rotation, email), list past/upcoming |
| 17 | Ticket, checked in | Ticket pages | Live no-refresh update after scan, tick + time replaces QR, gallery link, Circle Match if enabled, email/points/attendance sync, undo restores QR |
| 18 | Send one to a friend | Ticket page only resend exists | Server endpoint + UI for ≥2 tickets, validation, new code/cancel old, one-time send, friend email |
| 19 | When there is nothing yet | Various empty states | Shared empty-state component/copy per design |
| 20 | Profile | `/dashboard/profile`; `/attendee/profile/`, `/auth/users/set_password/`, `/users/delete_account/` | Restyle; details/messages/password/account/switch-to-organiser; phone WhatsApp field |
| 21 | Your people | None | Circle Match connections/groups by event, chat link, personal QR code; new tables/endpoints |

### Promoter (22–25)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 22 | Promoter dashboard home | `/dashboard/promoter`; `/promoter/overview/` | New design; daily payout wording, top channel, share flyer QR, auto-fill attribution 7 days, one code per order |
| 23 | Promoter sales | `/dashboard/promoter/sales`; `/promoter/sales/` | Statuses Paid tomorrow/Being checked/Own ticket/Taken back, privacy (no buyer name), commission after discount before fee; verify backend status logic incl. 10+ tickets hold |
| 24 | Promoter payments & bank | `/dashboard/promoter/payouts`; `/promoter/bank/`, `/payments/`, `/organizer/banks/` | Restyle; account-name confirm, payments tab, no-bank prompt, bank charge handling |
| 25 | Joining as promoter | `/promoter-invite/[token]`; `/promoters/invitations/<token>/`, `/respond/` | Restyle; bank resolve, join & get link, terms |

### Website voting / states / organiser / features (26–43)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 26 | Voting | `/coming-soon` only; no voting endpoints | Full Voting module (contests, search, vote/nominate tabs, create vote), no results page; new tables/APIs; switch `/coming-soon` when live |
| 27 | One contest | None | Contest page, vote sheet/paid+free vote rules, nominee search/share, live tallies/hide setting, server confirms paid votes |
| 28 | Nominate | None | Nomination flow, self/other private link, categories, photo/questions, paid/free entry moderation |
| 29 | Contest ended | None | Winners view |
| 30 | Nominee’s own page | None | Private-link nominee dashboard, voting link/share, six flyers, change photo until close, hidden results respect |
| 31 | When things are not normal | Partial (event statuses/not-found) | Event states (now/ended/cancelled/sold out), contest states (results hidden/ended/pending hold/cancelled), 404; reuse error UI |
| 32 | Organiser page | `/organizers/[id]`; `/organizers/<id>/` | Restyle; enable/disable organiser page, name.thecirclepass.com + custom domain, self-filling events/voting/gallery/about, follow/message; no Circle AI button |
| 33 | Circle AI | None | AI chat page + models/keys/tools/permissions |
| 34 | Add to gallery | Event gallery upload exists | Unified modern add box (multi photo/video, link validation/no username/unsafe list/noopener), name fallback, points after approval |
| 35 | Circle AI small window | None | Global floating AI widget + microphone permission handling |
| 36 | Features | None (guide says `/features`) | New Features page, 8 groups, jump row |
| 37 | Pricing | `/pricing` | Restyle + keep estimator/toggle fee side-by-side |
| 38 | For organisers | `/how-it-works` | New/renamed page content, Create event/vote CTAs |
| 39 | Ambassadors | `/ambassadors` | Restyle/application → admin, approved dashboard link; ensure no vote commission; new backend fields |
| 40 | Ambassador’s own page | Part of `/ambassadors` only | Dedicated ambassador dashboard, withdraw, 7-day wait, link, pending preview, silver tier; backend model/endpoints |
| 41 | About us | `/about` | Restyle |
| 42 | Help | No dedicated help page (support only) | New Help page (guides/FAQ/report problem → admin Messages/WhatsApp +234 913 551 2889) |
| 43 | Terms & privacy | `/terms`, `/privacy`, `/ambassador-terms`, `/promoter-terms` | Unified tabbed page, keep all existing sections as expandable lines, old URLs redirect/route to right tab |

### Accounts (44–64)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 44 | Sign in | `/login`; auth endpoints, Google | Restyle + moving crowd (`Look/crowd.js`), Google, show/hide password, forgot link, email code option, return-to URL incl. checkout state, password-manager autocomplete |
| 45 | Sign in errors | `/login` | Distinct messages (generic mismatch, Google account, throttle 15 min, suspended, session expired), preserve email |
| 46 | Create account, who are you? | `/register` attendee/organiser choice | Restyle four-step; one account does both |
| 47 | Create account, details | `/register` | Username auto-generation (keep existing), organiser name conditional, 8+ password only, terms timestamp, optional marketing opt-in default off, inline errors, existing-email sign-in offer |
| 48 | Create account, after Google | Google callback/login redirect | Role selection + terms acceptance for new Google accounts |
| 49 | Confirm your email | `/verify-email` (4-digit today) | New six-digit code UX, paste support, resend invalidates old, 10-min single-use, wording, skip for Google |
| 50 | Add your phone number | Dashboard profile / onboarding | Dedicated step, +234 normalization, Not now, skip if existing |
| 51 | Welcome attendee | None | Interests picker, find events CTA, skip if ticket purchase |
| 52 | Welcome organiser | None | Onboarding final step CTAs |
| 53 | Forgot password | `/forgot-password` | Restyle; always show sent state without account enumeration |
| 54 | Forgot password, link sent | None (inline) | Dedicated sent page with resend |
| 55 | Choose new password | `/reset-password/[uid]/[token]` | Restyle; works for Google-only to add password; invalidate other sessions |
| 56 | Old password link | Not handled | Dedicated expired/used link state → forgot password |
| 57 | Ticket, with no account | `/t/[qr_token]`; `/tickets/public/<token>/` | Restyle; directions/calendar/wallet without account; create account keeps ticket; long unguessable token |
| 58 | Order & receipt | Not dedicated (email receipt only) | Order detail page, PDF receipt with logo, help WhatsApp, refund state |
| 59 | Team invitation | `/invite`; `/team/accept/` | Restyle accept/decline, scope explanation, signup return |
| 60 | Stop emails | `/unsubscribe`; `/email/unsubscribe/`, `/follow/unsubscribe/` | Restyle, one-tap no sign-in, keep transactional emails |
| 61 | Cookies | No card (check existing banner) | New cookie card + consent-aware analytics |
| 62 | Voting is coming | `/coming-soon` | Restyle, email capture, redirect to `/voting` when live |
| 63 | No internet | None | Offline error state with Open my tickets (cached) / Try again |
| 64 | Something went wrong | Partial not-found only | Shared error states (error, soonback, noaccess, oldlink, closed), safe “Nothing was charged” wording |

### Circle Match (65–77)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 65 | Circle Match join | None | Opt-in gating by organizer + ticket, profile line/goals/18+, privacy; conference goals; new tables |
| 66 | Circle Match people | None; `Finding/` has working find-each-other code | People list, AI suggestions (3), search, profile/connect, add met person code scan, settings; safety rules (no swiping/hearts, partial names until mutual, 20 req/day) |
| 67 | Circle Match requests | None | Requests inbox, accept/decline/take back, email throttle 1/hour |
| 68 | Both said yes | None | Match celebration, ready lines, meet proposal, chat open, email if away |
| 69 | Chat | None | Text-only chat after mutual yes, closes 7 days after event, share WhatsApp request, report flow |
| 70 | Meetings | None | Propose/answer meetings, mutual yes, reminder 15 min, find-each-other entry |
| 71 | Find them start | `Finding/` code | Integrate consent/location start, event-day + mutual meeting gating |
| 72 | Find them on the way | `Finding/` code | Live relative arrow/steps/message/close both, uncertain-location fallback |
| 73 | Find them weak signal | None | Weak-signal UI, go to place, ring phone |
| 74 | Find them very close | None | Ring phone + “We have met” saves connection, stops location, points |
| 75 | Add someone I met | None | One-scan mutual connect (only for not-yet-connected) |
| 76 | After event | None | Did you meet? save to Your people, optional WhatsApp share |
| 77 | Report & block | None | Report+block with last messages to admin, block silently across events, admin view |

### Organiser (78–112)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 78 | Create event first question | `/organizer/events/create` | Type selector (party/concert/conference/community) changing form/menu/words; copy-from-event excluding date; lock after first ticket/reply |
| 79 | Create party details | Event create/edit; `/events/` | Flyer upload/auto simple flyer, editable slug, recurring dates, autosave draft step |
| 80 | Create party date & place | Event create/edit | Required start/end with end moving with start, venue/address/state conditional online/TBA, recurring single link, capacity + hide address, blank initial dates |
| 81 | Create party line-up | Event has `lineup_members` model + form? | Sectioned line-up UI, optional skip/continue |
| 82 | Create event missing fields | Form validation partial | Required/optional matrix, inline errors, server-side validation; drafts always saveable |
| 83 | Create party tickets | Event tickets page; ticket types | New ticket kinds, required price/qty (0 free, empty name General admission), sale windows defaults, “open when sold out” chain server-side, ticket looks, email preview, more options (per-person limit, password, domain, apply-first) |
| 84 | Create party links & extras | Event settings partially | Sponsors CRUD (levels), socials/WhatsApp/rules/reminders, publish immediately without approval |
| 85 | Dashboard | `/organizer`; `/organizer/dashboard/` | Restyle; withdraw, active items, actionable list, create menu, global search; remove average check-in/top referrers to Insights/Promote |
| 86 | My events | `/organizer/events`; `/events/` | Restyle Coming/Drafts/Past, manage/edit shortcuts |
| 87 | One event | `/organizer/events/[id]/overview` | Consolidate 13 tabs into 5 + Edit at top, manage boxes, share links with per-button UTMs, More menu (duplicate/pause/end) |
| 88 | Edit event | `/organizer/events/[id]/edit` | Restyle; editable fields, visibility, always-visible save, change confirmation + email attendees on date/time/venue change, stable slug, strip unsafe signs |
| 89 | All tools | None | New all-tools page/drawer, “You have not tried” 3 suggestions with dismissal |
| 90 | Event tickets | Tickets page | Restyle; edit/pause per ticket, price changes don't affect sold tickets |
| 91 | Event attendees | Attendees page + waitlist + interest-list + contacts | Unified attendee tabs (Audience/Presale/Waitlist/Abandoned/Import), search/check-in/resend/refund/export sheet/PDF, free QR import |
| 92 | Abandoned checkouts | Checkout data partly + reminder task | Dedicated view with reasons/actions/typed responses, 1h auto reminder |
| 93 | Attendees by Circle Score | None | Filter attendees by level, reward setup, email level; hidden-score attendees still included for rewards |
| 94 | Event promote | Promotions hub | Restyle; promoter invite/pay, flyer QR, discounts, sponsors, gallery moderation, referrals row + free ticket reward |
| 95 | One promoter | Promoters pages; promoter endpoints | Restyle; commission modes (share/per-ticket/free ticket after N/none) only new sales, code discount organiser-funded, pause/remove preserves earned, migrate old referral codes to zero-earning promoters |
| 96 | Promoter settings & invite link | Promoters settings | Restyle; defaults, advanced limits/dates/terms, invite link rotate/off, sales export, reserve money |
| 97 | Event settings | Settings page | Restyle; hide full address, Circle Match toggle, six checkout question types, team roles/partial scanner ticket access, fee payer, cancel flow pausing withdrawals |
| 98 | PassControl | Event passcontrol + components | Restyle; fast scan, undo, offline sync, scan history, first-scan-wins, checked-in UI/email |
| 99 | Event day | Partial live feed | Dedicated live event day view with scanner stats/big screen link, auto-open on day |
| 100 | Recurring event | Not modelled | Recurring dates model/UI, per-date sales/attendees, cancel one date (move or refund) |
| 101 | Event Insights | Event analytics; `/events/<id>/analytics/`, `/organizer/analytics/`, tracking | Restyle; next-actions, best time heatmap, links breakdown, downloadable report; no sales prediction; real tracking data |
| 102 | Marketing | `/organizer/marketing` | Restyle two tabs Emails/Audience; unified send form, suggested emails, automatic emails toggles, segmentation, compliance |
| 103 | Email results | Marketing reports | Restyle; 3-day attribution, edit/cancel scheduled, resend pattern, open-rate caveat |
| 104 | One person audience | Marketing contacts | Restyle; consent dated, delete while keeping orders/tickets, dedupe by email then phone |
| 105 | Who got pre-sale email | Interest list | Restyle; resend single/all missed, test preview, per-person unique code, failure alert >5% |
| 106 | Private invitations | Private access page | Restyle; invitation ticket/quantity, cancel invitation (existing tickets valid), strict email binding |
| 107 | Messages | `/organizer/inbox`; `/organizer/inbox/` | Restyle reply by email + account |
| 108 | Wallet | `/organizer/wallet`; wallet/payout endpoints | Restyle; withdraw anytime rule, ledger detail, cancellation refund banner/pause, owner-only withdraw |
| 109 | Settings | `/organizer/account` | Restyle; bank change email code, verification optional, business details/notifications/security |
| 110 | Create organiser page | None | Organiser page builder: 4 designs, content toggles, cover/text/buttons/order, slug checks + aliases, hide events, custom domain, publish; new tables/DNS/SSL |
| 111 | Circle AI organiser | None | AI tooling with approval cards, permission scoping, audited actions, grouped capabilities |
| 112 | Circle AI creating event | None | NL → draft event card fields/editable, flyer upload, publish real event, never fabricate date/price/venue |

### Voting setup (113–118)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 113 | Create vote | None | Contest types (voting/nominate+voting/nominations only/free poll), no judges |
| 114 | One contest admin | None | Overview/nominees/entries/settings tabs, paid/free entries, 7% fee, results visibility, close time, withdraw, instant publish |
| 115 | One contest more | None | Export results Excel, end voting now, cancel contest refund calculation/flow, open voting action |
| 116 | One contest voting ended | None | Publish results, download, auto-close, emails, visibility modes |
| 117 | Voting flyers | None | Six design templates, colour/text, save all nominee flyers |
| 118 | Your own flyers | None | Upload contest/nominee flyers, bulk filename matching, formats/shapes, use in create/nominate/accept, fallback design |

### Conference (119–133)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 119 | Create conference programme | Event category only | Conference model: days/rooms/speakers/sessions, limits, conflict detection, publish with “Programme coming soon” |
| 120 | Conference page | Event page | Programme/speakers/sponsors, student apply + pay-after-approval, workshop tickets with own limits |
| 121 | Attendee before | None | My plan: save sessions, 10-min reminders, conflict warnings |
| 122 | Attendee on the day | None | Live now/next, person to meet, offline My code; event link switches on day |
| 123 | One session live | None | Q&A ask/upvote, one-person one-vote poll, opens at session start |
| 124 | Attendee after | None | Ratings, slides, checked-in-only certificate, people met |
| 125 | Organiser before | None | Conference organiser menu (Overview/Programme/Attendees/Tickets/Sponsors/Messages/More), phase-aware |
| 126 | Organiser on the day | None | Live numbers updating |
| 127 | Check-in | PassControl exists | Conference entrance/workshops/walk-in add+pay+check-in+badge print |
| 128 | Live remote | None | Phone controller for hall screen, ~1s sync |
| 129 | Big screen | None | Audience screen, fullscreen, no audience controls |
| 130 | Sponsors | None | Sponsor CRUD on event, logo/level/line/link, link click counts |
| 131 | Report | None | Conference report PDF/sheet |
| 132 | Speaker page | None | Private-link speaker profile (photo/bio/slides) |
| 133 | Badges | None | Print all/single badges |

### Community (134)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 134 | Meetup page | None (only general events) | Recurring meetup product: single link, join per date free/paid, community tables/APIs and admin |

### Admin (135–159)
| # | Screen | Existing page / endpoints | Missing work |
|---|---|---|---|
| 135 | Admin home | `/admin`; `/admin/overview/` | Restyle; action-needed links that clear, today metrics, hide fees/earnings from home, server admin guard always |
| 136 | Needs a look | Scattered existing admin pages | Unified queue: payment disputes, flagged votes, held money, badge requests, reported photos; counts; redirects old links |
| 137 | Events admin | `/admin/events`; admin event endpoints | Restyle; feature on home, hold money, transfer event, cancel/refund, add team, reason + audit log |
| 138 | Voting admin | None | Contest/poll admin: add/remove votes with reason, suspend, refund everybody, audit |
| 139 | Conferences admin | None | Day-of switches (questions/meetings/screens/certificates), remove question, hide sponsor |
| 140 | Communities admin | None | Message/hide/close community, closure email |
| 141 | Organiser pages admin | None | Manage organiser pages/domains, change slug with old alias, switch off, reserve names |
| 142 | Circle Match admin | None | Warn user, globally disable, rules (age/chat close/request cap), per-event toggle, last reported messages only |
| 143 | Circle Score admin | None | Points/levels config effective forward, suspicious scans review, level counts, global on/off |
| 144 | People | `/admin/users`, `/admin/organizers/[id]` | Restyle; change role, suspend (tickets still valid), badge/ambassador approvals |
| 145 | Messages | `/admin/support`; `/support-tickets/` | Restyle; reply email+account, mark done |
| 146 | Newsletter | `/admin/newsletter`; newsletter admin endpoints | Restyle; event cards, subscribers/export |
| 147 | Organiser emails | None (marketing exists per organiser) | Admin oversight of organiser marketing: cancel scheduled, block sender (keep tickets), limits, suppression list, recheck limits at send |
| 148 | Orders | `/admin/orders`; admin orders | Restyle; resend ticket, refund invalidates ticket, gateway re-check (“Nomba” text vs active Paystack), filters |
| 149 | Tickets | `/admin/tickets` | Restyle; check-in now/cancel/move with old code invalidation |
| 150 | Withdrawals | `/admin/payouts` | Restyle; retry failed, hold/release |
| 151 | Transactions | `/admin/transactions` | Restyle; reconcile gateway records (“Nomba” copy vs Paystack active) |
| 152 | Promoters admin | `/admin/promoters` | Restyle; daily payout toggle, failed bank reminders, hold rules, idempotent payouts |
| 153 | Reports | `/admin/reports`; `/admin/money-reports/` | Restyle; complete CSV columns |
| 154 | Scanner | `/admin/passcontrol` | Restyle platform-wide scanner (ticket determines event) |
| 155 | Analytics | `/admin/analytics` | Real funnel visit→purchase, sources; currently empty page |
| 156 | Activity log | `/admin/audit`; `/admin/audit-logs/` | Restyle; filter/export, immutable lines |
| 157 | Settings | `/admin/settings` | Restyle; fees (tickets/votes/nominations), payment gateway active/backup (Paystack active, Nomba retained), versioned fee rules for new vs live events |
| 158 | Admin team | Admin settings admins section | Restyle; roles Owner/Manager/Finance/Support/Content checker/Door staff + permissions |
| 159 | What is switched on | None | Feature flags table + admin UI, gate every new module (voting, conference, match, score, AI, organiser pages) |

### Emails checklist (49)
Existing sender/templates cover only a subset (activation, reset, ticket/receipt, sale, reminder, waitlist, announcement, payout, check-in, bank added). All 49 design emails need the new visual templates from `Emails/` and real triggers wired; missing triggers include welcome (attendee/organiser), six-digit code, password changed, new sign-in, account closed, friend ticket, unfinished order per design wording, payment failed, refund, event changed/cancelled, feedback, pre-sale/waitlist variants, new event, announcement, and all Circle Match/Voting/promoter/ambassador/newsletter/it's-open-now emails. Keep sender identity and unsubscribe/legal links; use `{{site_url}}/email/` images and banner rules. Full list is in `BUILD CHECKLIST.md` Emails section.

## 11. Immediate Step 1 (live repair) signals found in code / operations log
1. Signed-in checkout “Event Not Found”: event lookup / permission scoping to inspect (`EventViewSet`, public slug query, checkout page fetch).
2. Missing flyers since ~18 Dec: investigate old local media/upload storage before restart; move uploads permanently to S3 and migrate missing objects; keep old bucket URLs working or migrate them.
3. Emoji “??” in descriptions: MySQL charset/collation issue on event text; additive migration to utf8mb4 with backup.
4. 30 Dec outage: ops/uptime investigation and alerting (no app-side alert currently).
5. `Fix List` / “Fix 6 & this design” and Fixes Complete part 20: full list needs detailed read (guide text extracted to temp for Step 0); not implemented in this Step 0.
6. Known ops gaps from prior restoration: `TICKET_QR_SECRET` rotation may break old QR signatures; old S3 bucket restore 403; data after 21 Dec 2026 not in restored dump; key rotation outstanding; external keys (Google Maps, Wallet, AI, App Store/Play, DNS/SSL) not yet provisioned.

## 12. Explicit new-feature gaps (summary)
No existing models, APIs, pages, or tests for: Voting/Nominations/entries/vote packages/codes/flyers; Conference programme/sessions/speakers/rooms/badges/live Q&A/polls/screens/certificates/walk-ins; Community/meetup recurring products; Circle Match profiles/requests/chats/meetings/finding/reports/blocks; Circle Score points/levels/rewards/hidden-score/suspicious scans; Circle AI conversations/tool approvals; Organiser page builder/custom domains; Global search overlay; PWA/offline ticket wallet; Wallet passes (Apple/Google); email template system (49); feature flags; granular admin/team permissions; ambassador programme models; global tracking funnel admin. `Finding/` contains working standalone client/server code for two phones finding each other; it is not integrated.

## 13. Questions / risks to confirm before implementation (draft for `QUESTIONS.md` during later steps)
- Design says Nomba and 7% voting fee; live production is Paystack active. Confirm feature flags and admin copy (active gateway vs backup) during Steps 7/11 without changing money math.
- Existing live features not in design (cart page, 3h reminder default, event approval flow, blog/social stubs, event screening/AI moderation, personalized DP, WhatsApp opt-in, weekly summary, meeting links) must be kept or intentionally hidden; list each in `QUESTIONS.md` when touched.
- Old QR secret and legacy S3 migration must be resolved before relying on old tickets/media.
- Data restore gap after 21 Dec 2026 needs operational decision before counts/release verification.

*End of Step 0 map. No product code or database schema was modified.*
