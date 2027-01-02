from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import PrivateEventAccessView, StubView, OrganizerProfileViewSet, CustomUserViewSet, EventViewSet, EventCategoryViewSet, OrganizerVerificationView, google_auth, PublicOrganizerProfileView, VerifyCodeView, OrganizerOnboardingView
from .views_waitlist import (
    WaitlistEntryCreateView,
    OrganizerWaitlistListView,
    OrganizerWaitlistAcceptView,
    OrganizerWaitlistDeclineView,
    WaitlistClaimView,
)
from .views_checkout import CheckoutView
from .views_email import EmailUnsubscribeView, EmailCheckView
from .views_health import HealthView
from .views_payment import (
    PaystackWebhookView, NombaWebhookView, PaymentVerifyView,
    ReconcilePaymentsView, AdminPaymentGatewayView,
)
from .views_voting import (
    VotingConfigView, VotingUploadUrlView, VotingPublicListView,
    VotingPublicDetailView, VotingPublicNomineeDetailView, VotingPublicVoteView,
    VotingNominationInfoView, VotingNominateView, VotingSubmissionTokenView,
    VotingNomineePrivateView, OrganizerVotingContestListView,
    OrganizerVotingContestDetailView, OrganizerVotingActionView,
    OrganizerVotingCategoryView, OrganizerVotingCategoryDetailView,
    OrganizerVotingNomineeView, OrganizerVotingNomineeDetailView,
    OrganizerVotingPackagesView, OrganizerVotingSubmissionView,
    OrganizerVotingBulkUploadView, OrganizerVotingResultsCsvView,
    AdminVotingContestListView, AdminVotingContestDetailView,
    AdminVotingActionView, AdminVotingExportView, AdminVotingSettingsView,
)
from .views_wallet import OrganizerWalletView, WalletTransactionListView
from .views_ai import (
    AIConfigView, AIChatListView, AIChatDetailView, AIChatMessageView,
    AIActionApproveView, AIActionRejectView, AIActionListView, AIAdminConfigView,
)
from .views_match import (
    AdminMatchEventToggleView, AdminMatchReportActionView, AdminMatchView,
    AdminScoreEntryActionView, AdminScoreView, MatchConfigView,
    MatchConnectView, MatchConnectedView, MatchConnectionActionView,
    MatchEventStatusView, MatchFindMetView, MatchFindPingView,
    MatchFindRingView, MatchFindStartView, MatchFindStateView, MatchFindStopView,
    MatchJoinView, MatchMeetingActionView, MatchMeetingListCreateView,
    MatchMessagesView, MatchMetCodeView, MatchMetView, MatchMyPeopleView,
    MatchPeopleView, MatchProfileView, MatchReportBlockView, MatchRequestsView,
    MatchSkipView, MatchWhatsAppShareView, OrganizerEventMatchView,
    OrganizerEventRewardsView, ScoreEventRateView, ScoreMeView, ScoreReferralView,
)
from .views_conference import (
    AdminCommunityActionView, AdminCommunityExportView, AdminCommunityListView,
    AdminConferenceActionView, AdminConferenceExportView, AdminConferenceListView,
    AdminFeaturesView, BigScreenStateView, CommunityJoinView, CommunityPublicView,
    ConferenceApplyView, ConferenceCertificateView, ConferenceConfigView,
    ConferenceSpeakerTokenView, ConferenceUploadUrlView, EventExtrasView,
    EventPlanView, OrganizerCommunityDetailView, OrganizerCommunityListView,
    OrganizerConferenceApplicationView, OrganizerConferenceBadgesView,
    OrganizerConferenceDayDetailView, OrganizerConferenceDaysView,
    OrganizerConferenceLiveView, OrganizerConferencePollDetailView,
    OrganizerConferencePollsView, OrganizerConferenceQuestionDetailView,
    OrganizerConferenceReportView, OrganizerConferenceRoomDetailView,
    OrganizerConferenceRoomsView, OrganizerConferenceSessionDetailView,
    OrganizerConferenceSessionsView, OrganizerConferenceSpeakerDetailView,
    OrganizerConferenceSpeakerInviteView, OrganizerConferenceSpeakersView,
    OrganizerConferenceSponsorDetailView, OrganizerConferenceSponsorsView,
    OrganizerConferenceView, OrganizerSeriesDetailView, OrganizerSeriesListView,
    PollVoteView, QuestionVoteView, SeriesPublicView,
    SessionLiveView, SessionQuestionCreateView, SessionRateView,
    SponsorLeadView, SponsorVisitView,
)
from .views_payout import (
    OrganizerPayoutListCreateView, OrganizerPayoutDetailView,
    AdminPayoutListView,
    PaystackBankListView, PaystackResolveAccountView,
    PayoutFeePreviewView,
)
from .views_bank_account import (
    OrganizerBankAccountListCreateView, OrganizerBankAccountDetailView,
)
from .views_find_ticket import FindTicketView, ResendTicketsView, ResendOrderTicketsView
from .views_dashboard import OrganizerDashboardView
from .views_contacts import (
    OrganizerContactsView, OrganizerContactEventsView, OrganizerFollowersView,
    OrganizerOrdersView, OrganizerVenuesView,
)
from .views_analytics import OrganizerAnalyticsView
from .views_inbox import OrganizerInboxView, SendMessageToOrganizerView
from .views_engagement import (
    SaveEventToggleView, SavedEventListView,
    FollowOrganizerToggleView, FollowedOrganizerListView,
    FollowPreferencesView, FollowUnsubscribeView,
)
from .views_attendee import AttendeeProfileView, AttendeeDashboardView
from .views_auth import EmailLoginView, AdminTwoFactorVerifyView

from .views_discount import EventDiscountListCreateView, EventDiscountDetailView, EventDiscountValidateView
from .views_referral import EventReferralListCreateView, EventReferralDetailView, MyEventReferralView
from .views_promoters import (
    OrganizerPromoterProgrammeView,
    OrganizerPromoterInvitationsView,
    OrganizerPromoterInvitationDetailView,
    OrganizerPromoterPartnershipDetailView,
    OrganizerPromotersOverviewView,
    OrganizerPromotersAllView,
    PromoterInvitationPublicView,
    PromoterInvitationRespondView,
    PromoterHubOverviewView,
    PromoterHubEventsView,
    PromoterHubLinksView,
    PromoterHubSalesView,
    PromoterHubBankView,
    PromoterHubBankResolveView,
    PromoterHubPayoutsView,
    PromoterHubTermsAcceptView,
    PromoterClickView,
    AdminPromotersView,
    AdminPromoterProfileActionView,
    AdminPromoterPayoutActionView,
)
from .views_private_access import (
    OrganizerPrivateAccessView,
    OrganizerPrivateAccessLinkDetailView,
    OrganizerPrivateAccessCodeDetailView,
    OrganizerPrivateInvitationDetailView,
    PrivateInvitationCheckView,
    PrivateTicketAccessCheckView,
)
from .views_announcement import EventAnnouncementListCreateView
from .views_ambassador import (
    AmbassadorApplyView, AmbassadorMeView, AdminAmbassadorListView, AdminAmbassadorActionView,
)
from .views_marketing import (
    OrganizerMarketingContactsView,
    OrganizerMarketingContactDetailView,
    OrganizerMarketingContactImportView,
    OrganizerMarketingSegmentsView,
    OrganizerMarketingCampaignsView,
    OrganizerMarketingCampaignDetailView,
    OrganizerMarketingTemplatesView,
    OrganizerMarketingTemplateDetailView,
    OrganizerMarketingReportView,
    MarketingClickView,
)
from .views_presale import (
    EventInterestPublicView,
    OrganizerInterestListView,
    OrganizerInterestSignupDetailView,
    OrganizerInterestImportView,
    OrganizerInterestExportView,
    OrganizerInterestEmailView,
    OrganizerInterestOpenSalesView,
)
from .views_custom_fields import EventCustomFieldListCreateView, EventCustomFieldDetailView, PublicEventCustomFieldListView
from .views_newsletter import NewsletterSubscribeView, AdminNewsletterSubscribersView, AdminNewsletterCampaignsView
from .views_upload import PresignedUrlView, GalleryUploadUrlView
from .views_gallery import (
    EventGalleryView, EventGalleryQueueView, EventGalleryModerateView,
    EventGalleryReportView, EventGalleryDownloadView, AdminReportedGalleryView,
    EventGalleryLinksView, AdminGalleryEventsView,
)

from .views_admin import (
    AdminOverviewView, AdminUserViewSet, AdminOrganizerVerificationViewSet,
    AdminEventViewSet, AdminPayoutViewSet, AdminReconcilePaymentsView, AdminOrganizerDetailView,
    AdminOrganizerEditView, AdminEventDetailView2, AdminEventEditView,
    AdminOrganizerWalletView,
    AdminTicketTypeListCreateView, AdminTicketTypeDetailView,
    AdminTicketListView, AdminTicketDetailView, AdminTicketExportView, AdminEventTransferView,
    AdminRevenueView,
)

auth_router = DefaultRouter()
auth_router.register(r'users', CustomUserViewSet, basename='users')

admin_router = DefaultRouter()
admin_router.register(r'users', AdminUserViewSet, basename='admin-users')
admin_router.register(r'organizer-verifications', AdminOrganizerVerificationViewSet, basename='admin-verifications')
admin_router.register(r'events', AdminEventViewSet, basename='admin-events')
admin_router.register(r'payouts', AdminPayoutViewSet, basename='admin-payouts')

from .views_ticket import TicketViewSet, PublicTicketView, TicketAccessView, SendTicketToFriendView, MyOrderReceiptView
from .views_checkin import (
    CheckInScanView, CheckInManualSearchView, CheckInStatsView, CheckInTicketListView,
    SelfCheckInTokenView, SelfCheckInToggleView, SelfCheckInPublicView,
)
from .views_tracking import TrackEventView, IdentifyVisitorView
from .views_legal import LegalAcceptView, AdminLegalAcceptancesView
from .views_audit import AdminAuditLogView
from .views_admin_extra import (
    AdminOrderListView, AdminOrderDetailView, AdminPlatformSettingsView,
    AdminCategoryListCreateView, AdminCategoryDetailView,
    AdminAdminsView, AdminAdminDetailView, AdminMoneyReportsView,
    AdminWhatsAppExportView,
)
from .views_team import (
    TeamMemberManagementView, TeamMemberDetailView, AcceptTeamInviteView, UserTeamRolesView,
    OrganizerTeamView, OrganizerTeamDetailView,
)
from .views import SupportTicketViewSet

router = DefaultRouter()
router.register(r'organizer/profile', OrganizerProfileViewSet, basename='organizer-profile')
router.register(r'events', EventViewSet, basename='events')
router.register(r'categories', EventCategoryViewSet, basename='categories')
router.register(r'tickets', TicketViewSet, basename='tickets')
router.register(r'support-tickets', SupportTicketViewSet, basename='support-tickets')

urlpatterns = [
    path('health/', HealthView.as_view(), name='health'),
    # ------------------------------------------------------------------
    # Explicit ticket routes MUST be declared before the router include.
    # DefaultRouter generates `tickets/<pk>/`, which would otherwise
    # swallow `tickets/find/` and dispatch it to TicketViewSet.retrieve
    # (IsAuthenticated) instead of the public FindTicketView - causing
    # "Authentication credentials were not provided." on /find-ticket.
    # ------------------------------------------------------------------
    path('tickets/find/', FindTicketView.as_view(), name='find_ticket'),
    path('tickets/resend/', ResendTicketsView.as_view(), name='resend_tickets'),
    path('tickets/resend-order/', ResendOrderTicketsView.as_view(), name='resend_order_tickets'),
    path('tickets/public/<str:qr_token>/', PublicTicketView.as_view(), name='public_ticket'),
    path('tickets/<int:pk>/send-to-friend/', SendTicketToFriendView.as_view(), name='send_ticket_to_friend'),
    path('tickets/access/', TicketAccessView.as_view(), name='ticket_access'),
    path('tickets/', TicketViewSet.as_view({'get': 'list'}), name='tickets'),

    path('', include(router.urls)),

    # Custom User ViewSet overrides standard djoser /users/
    path('auth/', include(auth_router.urls)),
    
    # Auth (Djoser + SimpleJWT + Social Auth)
    path('auth/', include('djoser.urls')),
    # Same URL as Djoser's JWT create; declared first so ours wins.
    path('auth/jwt/create/', EmailLoginView.as_view(), name='email_login'),
    path('auth/jwt/verify-2fa/', AdminTwoFactorVerifyView.as_view(), name='jwt_verify_2fa'),
    path('auth/', include('djoser.urls.jwt')),
    path('auth/social/', include('social_django.urls', namespace='social')),
    path('auth/google/', google_auth, name='google_auth'),
    path('auth/verify-code/', VerifyCodeView.as_view(), name='verify_code'),
    
    # Waitlist
    path('events/<int:event_id>/waitlist/', WaitlistEntryCreateView.as_view(), name='event_waitlist'),
    path('events/<int:event_id>/waitlist/manage/', OrganizerWaitlistListView.as_view(), name='event_waitlist_manage'),
    path('events/<int:event_id>/waitlist/<int:entry_id>/accept/', OrganizerWaitlistAcceptView.as_view(), name='event_waitlist_accept'),
    path('events/<int:event_id>/waitlist/<int:entry_id>/decline/', OrganizerWaitlistDeclineView.as_view(), name='event_waitlist_decline'),
    path('events/<int:event_id>/waitlist/claim/', WaitlistClaimView.as_view(), name='event_waitlist_claim'),

    # Orders / Checkout
    path('orders/checkout/', CheckoutView.as_view(), name='orders_checkout'),
    path('orders/<int:pk>/receipt/', MyOrderReceiptView.as_view(), name='my_order_receipt'),
    
    # Payments
    path('payments/paystack/webhook/', PaystackWebhookView.as_view(), name='payments_webhook'),
    path('payments/nomba/webhook/', NombaWebhookView.as_view(), name='nomba_webhook'),
    path('payments/verify/', PaymentVerifyView.as_view(), name='payments_verify'),
    path('payments/reconcile/', ReconcilePaymentsView.as_view(), name='payments_reconcile'),
    
    # Check-in
    path('gallery/upload-url/', GalleryUploadUrlView.as_view(), name='gallery_upload_url'),
    path('events/<int:event_id>/gallery/', EventGalleryView.as_view(), name='event_gallery'),
    path('events/<int:event_id>/gallery/queue/', EventGalleryQueueView.as_view(), name='event_gallery_queue'),
    path('events/<int:event_id>/gallery/download/', EventGalleryDownloadView.as_view(), name='event_gallery_download'),
    path('events/<int:event_id>/gallery/links/', EventGalleryLinksView.as_view(), name='event_gallery_links'),
    path('admin/gallery/events/', AdminGalleryEventsView.as_view(), name='admin_gallery_events'),
    path('events/<int:event_id>/gallery/<int:pk>/moderate/', EventGalleryModerateView.as_view(), name='event_gallery_moderate'),
    path('gallery/<int:pk>/report/', EventGalleryReportView.as_view(), name='gallery_report'),
    path('admin/gallery/reported/', AdminReportedGalleryView.as_view(), name='admin_reported_gallery'),
    path('events/<str:slug>/private-access/', PrivateEventAccessView.as_view(), name='private_event_access'),
    path('check-in/scan/', CheckInScanView.as_view(), name='checkin_scan'),
    path('check-in/search/', CheckInManualSearchView.as_view(), name='checkin_search'),
    path('check-in/stats/', CheckInStatsView.as_view(), name='checkin_stats'),
    path('check-in/tickets/', CheckInTicketListView.as_view(), name='checkin_tickets'),
    path('check-in/self-token/', SelfCheckInTokenView.as_view(), name='checkin_self_token'),
    path('check-in/self-toggle/', SelfCheckInToggleView.as_view(), name='checkin_self_toggle'),
    path('check-in/self/', SelfCheckInPublicView.as_view(), name='checkin_self'),

    # Tracking (Part 2 item 74)
    path('tracking/events/', TrackEventView.as_view(), name='tracking_events'),
    path('tracking/identify/', IdentifyVisitorView.as_view(), name='tracking_identify'),

    # Legal acceptance records
    path('legal/accept/', LegalAcceptView.as_view(), name='legal_accept'),
    path('admin/legal/acceptances/', AdminLegalAcceptancesView.as_view(), name='admin_legal_acceptances'),
    path('admin/audit-logs/', AdminAuditLogView.as_view(), name='admin_audit_logs'),
    
    # Team Management
    path('events/<int:event_id>/team/', TeamMemberManagementView.as_view(), name='team_management'),
    path('events/<int:event_id>/team/<int:pk>/', TeamMemberDetailView.as_view(), name='team_detail'),
    path('organizer/team/', OrganizerTeamView.as_view(), name='organizer_team'),
    path('organizer/team/<int:pk>/', OrganizerTeamDetailView.as_view(), name='organizer_team_detail'),
    path('team/accept/', AcceptTeamInviteView.as_view(), name='team_accept_invite'),
    path('user/team-roles/', UserTeamRolesView.as_view(), name='user_team_roles'),
    
    # Organizer: Wallet & Payouts
    path('organizer/wallet/', OrganizerWalletView.as_view(), name='organizer_wallet'),
    path('organizer/wallet/transactions/', WalletTransactionListView.as_view(), name='wallet_transactions'),

    path('organizer/banks/', PaystackBankListView.as_view(), name='organizer_banks'),
    path('organizer/resolve_account/', PaystackResolveAccountView.as_view(), name='resolve_account'),

    # Bank accounts (multi-account)
    path('organizer/bank-accounts/', OrganizerBankAccountListCreateView.as_view(), name='bank_accounts'),
    path('organizer/bank-accounts/<int:pk>/', OrganizerBankAccountDetailView.as_view(), name='bank_account_detail'),

    path('organizer/payouts/', OrganizerPayoutListCreateView.as_view(), name='organizer_payouts'),
    path('organizer/payouts/fee-preview/', PayoutFeePreviewView.as_view(), name='payout_fee_preview'),
    path('organizer/payouts/<int:pk>/', OrganizerPayoutDetailView.as_view(), name='organizer_payout_detail'),

    # Organizer: Dashboard Overview
    path('organizer/dashboard/', OrganizerDashboardView.as_view(), name='organizer_dashboard'),
    path('organizer/contacts/', OrganizerContactsView.as_view(), name='organizer_contacts'),
    path('organizer/orders/', OrganizerOrdersView.as_view(), name='organizer_orders'),
    path('organizer/venues/', OrganizerVenuesView.as_view(), name='organizer_venues'),
    path('organizer/contacts/events/', OrganizerContactEventsView.as_view(), name='organizer_contact_events'),
    path('organizer/followers/', OrganizerFollowersView.as_view(), name='organizer_followers'),
    path('organizer/analytics/', OrganizerAnalyticsView.as_view(), name='organizer_analytics'),
    path('organizer/inbox/', OrganizerInboxView.as_view(), name='organizer_inbox'),
    
    # Organizer: post-sign-up profile completion (kept outside the
    # organizer/profile router so it cannot be swallowed by the <pk> route).
    path('organizer/onboarding/', OrganizerOnboardingView.as_view(), name='organizer_onboarding'),

    # Organizer: Verification
    path('organizer/verification/', OrganizerVerificationView.as_view(), name='organizer_verification'),
    path('organizers/<int:pk>/', PublicOrganizerProfileView.as_view(), name='public_organizer'),
    
    # Discounts & Announcements
    path('events/<int:event_id>/discounts/', EventDiscountListCreateView.as_view(), name='event_discounts'),
    path('events/<int:event_id>/discounts/validate/', EventDiscountValidateView.as_view(), name='event_discount_validate'),
    path('events/<int:event_id>/discounts/<int:discount_id>/', EventDiscountDetailView.as_view(), name='event_discount_detail'),

    # Referrals (tracking-only codes)
    path('events/<int:event_id>/referrals/', EventReferralListCreateView.as_view(), name='event_referrals'),
    path('events/<int:event_id>/referrals/<int:referral_id>/', EventReferralDetailView.as_view(), name='event_referral_detail'),
    path('events/<int:event_id>/my-referral/', MyEventReferralView.as_view(), name='event_my_referral'),

    # Promoters system (Part 4 item 49)
    path('organizer/events/<int:event_id>/promoters/overview/', OrganizerPromotersOverviewView.as_view(), name='organizer_promoters_overview'),
    path('organizer/events/<int:event_id>/promoters/programme/', OrganizerPromoterProgrammeView.as_view(), name='organizer_promoter_programme'),
    path('organizer/events/<int:event_id>/promoters/invitations/', OrganizerPromoterInvitationsView.as_view(), name='organizer_promoter_invitations'),
    path('organizer/events/<int:event_id>/promoters/invitations/<int:invitation_id>/', OrganizerPromoterInvitationDetailView.as_view(), name='organizer_promoter_invitation_detail'),
    path('organizer/events/<int:event_id>/promoters/partnerships/<int:partnership_id>/', OrganizerPromoterPartnershipDetailView.as_view(), name='organizer_promoter_partnership_detail'),
    path('organizer/promoters/', OrganizerPromotersAllView.as_view(), name='organizer_promoters_all'),
    path('promoters/invitations/<str:token>/', PromoterInvitationPublicView.as_view(), name='promoter_invitation_public'),
    path('promoters/invitations/<str:token>/respond/', PromoterInvitationRespondView.as_view(), name='promoter_invitation_respond'),
    path('promoters/click/', PromoterClickView.as_view(), name='promoter_click'),
    path('promoter/overview/', PromoterHubOverviewView.as_view(), name='promoter_hub_overview'),
    path('promoter/events/', PromoterHubEventsView.as_view(), name='promoter_hub_events'),
    path('promoter/links/', PromoterHubLinksView.as_view(), name='promoter_hub_links'),
    path('promoter/sales/', PromoterHubSalesView.as_view(), name='promoter_hub_sales'),
    path('promoter/bank/', PromoterHubBankView.as_view(), name='promoter_hub_bank'),
    path('promoter/bank/resolve/', PromoterHubBankResolveView.as_view(), name='promoter_hub_bank_resolve'),
    path('promoter/payouts/', PromoterHubPayoutsView.as_view(), name='promoter_hub_payouts'),
    path('promoter/terms/accept/', PromoterHubTermsAcceptView.as_view(), name='promoter_hub_terms_accept'),
    path('admin/promoters/', AdminPromotersView.as_view(), name='admin_promoters'),
    path('ambassadors/apply/', AmbassadorApplyView.as_view(), name='ambassador_apply'),
    path('ambassadors/me/', AmbassadorMeView.as_view(), name='ambassador_me'),
    path('admin/ambassadors/', AdminAmbassadorListView.as_view(), name='admin_ambassadors'),
    path('admin/ambassadors/<int:application_id>/', AdminAmbassadorActionView.as_view(), name='admin_ambassador_action'),
    path('admin/promoters/payouts/<int:payout_id>/', AdminPromoterPayoutActionView.as_view(), name='admin_promoter_payout_action'),
    path('admin/promoters/<int:profile_id>/', AdminPromoterProfileActionView.as_view(), name='admin_promoter_profile_action'),

    # Private events, private tickets and invitations (Part 4 item 51)
    path('events/<slug:slug>/private-invitation/', PrivateInvitationCheckView.as_view(), name='private_invitation_check'),
    path('events/<slug:slug>/private-ticket-access/', PrivateTicketAccessCheckView.as_view(), name='private_ticket_access_check'),
    path('organizer/events/<int:event_id>/private-access/', OrganizerPrivateAccessView.as_view(), name='organizer_private_access'),
    path('organizer/events/<int:event_id>/private-access/links/<int:link_id>/', OrganizerPrivateAccessLinkDetailView.as_view(), name='organizer_private_access_link_detail'),
    path('organizer/events/<int:event_id>/private-access/codes/<int:code_id>/', OrganizerPrivateAccessCodeDetailView.as_view(), name='organizer_private_access_code_detail'),
    path('organizer/events/<int:event_id>/private-access/invitations/<int:invitation_id>/', OrganizerPrivateInvitationDetailView.as_view(), name='organizer_private_invitation_detail'),

    path('events/<int:event_id>/announcements/', EventAnnouncementListCreateView.as_view(), name='event_announcements'),

    # Marketing engine (Part 4 items 46 and 48)
    path('organizer/marketing/contacts/', OrganizerMarketingContactsView.as_view(), name='organizer_marketing_contacts'),
    path('organizer/marketing/contacts/import/', OrganizerMarketingContactImportView.as_view(), name='organizer_marketing_contact_import'),
    path('organizer/marketing/contacts/<int:contact_id>/', OrganizerMarketingContactDetailView.as_view(), name='organizer_marketing_contact_detail'),
    path('organizer/marketing/segments/', OrganizerMarketingSegmentsView.as_view(), name='organizer_marketing_segments'),
    path('organizer/marketing/campaigns/', OrganizerMarketingCampaignsView.as_view(), name='organizer_marketing_campaigns'),
    path('organizer/marketing/campaigns/<int:campaign_id>/', OrganizerMarketingCampaignDetailView.as_view(), name='organizer_marketing_campaign_detail'),
    path('organizer/marketing/templates/', OrganizerMarketingTemplatesView.as_view(), name='organizer_marketing_templates'),
    path('organizer/marketing/templates/<int:template_id>/', OrganizerMarketingTemplateDetailView.as_view(), name='organizer_marketing_template_detail'),
    path('organizer/marketing/report/', OrganizerMarketingReportView.as_view(), name='organizer_marketing_report'),
    path('marketing/click/<str:token>/', MarketingClickView.as_view(), name='marketing_click'),

    # Pre-sale / interest list (Part 4 item 47)
    path('events/<str:slug>/interest/', EventInterestPublicView.as_view(), name='event_interest_public'),
    path('organizer/events/<int:event_id>/interest-list/', OrganizerInterestListView.as_view(), name='organizer_interest_list'),
    path('organizer/events/<int:event_id>/interest-list/import/', OrganizerInterestImportView.as_view(), name='organizer_interest_import'),
    path('organizer/events/<int:event_id>/interest-list/export/', OrganizerInterestExportView.as_view(), name='organizer_interest_export'),
    path('organizer/events/<int:event_id>/interest-list/email/', OrganizerInterestEmailView.as_view(), name='organizer_interest_email'),
    path('organizer/events/<int:event_id>/interest-list/open-sales/', OrganizerInterestOpenSalesView.as_view(), name='organizer_interest_open_sales'),
    path('organizer/events/<int:event_id>/interest-list/<int:signup_id>/', OrganizerInterestSignupDetailView.as_view(), name='organizer_interest_signup_detail'),

    # Custom Checkout Fields
    path('events/<int:event_id>/custom-fields/', EventCustomFieldListCreateView.as_view(), name='event_custom_fields'),
    path('events/<int:event_id>/custom-fields/<int:field_id>/', EventCustomFieldDetailView.as_view(), name='event_custom_field_detail'),
    path('events/<int:event_id>/custom-fields/public/', PublicEventCustomFieldListView.as_view(), name='event_custom_fields_public'),
    
    # Newsletter
    path('newsletter/subscribe/', NewsletterSubscribeView.as_view(), name='newsletter_subscribe'),
    path('admin/newsletter/subscribers/', AdminNewsletterSubscribersView.as_view(), name='admin_newsletter_subscribers'),
    path('admin/newsletter/campaigns/', AdminNewsletterCampaignsView.as_view(), name='admin_newsletter_campaigns'),

    # Email preferences (unsubscribe links)
    path('email/unsubscribe/', EmailUnsubscribeView.as_view(), name='email_unsubscribe'),
    path('email/check/', EmailCheckView.as_view(), name='email_check'),
    
    # File Upload (Presigned URL)
    path('upload/presigned-url/', PresignedUrlView.as_view(), name='presigned_url'),
    
    # Find Ticket (public) - registered above, before the router include.
    
    # Attendee: Profile
    path('attendee/profile/', AttendeeProfileView.as_view(), name='attendee_profile'),
    path('attendee/dashboard/', AttendeeDashboardView.as_view(), name='attendee_dashboard'),

    # Engagement: Save & Follow
    path('events/<int:pk>/save/', SaveEventToggleView.as_view(), name='save_event'),
    path('saved-events/', SavedEventListView.as_view(), name='saved_events'),
    path('organizers/<int:pk>/follow/', FollowOrganizerToggleView.as_view(), name='follow_organizer'),
    path('organizers/<int:pk>/follow-prefs/', FollowPreferencesView.as_view(), name='follow_prefs'),
    path('follow/unsubscribe/', FollowUnsubscribeView.as_view(), name='follow_unsubscribe'),
    path('followed-organizers/', FollowedOrganizerListView.as_view(), name='followed_organizers'),
    
    # Attendee Messaging
    path('events/<int:event_id>/message/', SendMessageToOrganizerView.as_view(), name='message_organizer'),
    
    # Admin Views
    path('admin/overview/', AdminOverviewView.as_view(), name='admin_overview'),
    path('admin/revenue/', AdminRevenueView.as_view(), name='admin_revenue'),
    path('admin/orders/', AdminOrderListView.as_view(), name='admin_orders'),
    path('admin/money-reports/', AdminMoneyReportsView.as_view(), name='admin_money_reports'),
    path('admin/whatsapp-export/', AdminWhatsAppExportView.as_view(), name='admin_whatsapp_export'),
    path('admin/orders/<int:pk>/', AdminOrderDetailView.as_view(), name='admin_order_detail'),
    path('admin/settings/', AdminPlatformSettingsView.as_view(), name='admin_platform_settings'),
    path('admin/categories/', AdminCategoryListCreateView.as_view(), name='admin_categories'),
    path('admin/categories/<int:pk>/', AdminCategoryDetailView.as_view(), name='admin_category_detail'),
    path('admin/admins/', AdminAdminsView.as_view(), name='admin_admins'),
    path('admin/admins/<int:pk>/', AdminAdminDetailView.as_view(), name='admin_admin_detail'),
    path('admin/settings/payment-gateway/', AdminPaymentGatewayView.as_view(), name='admin_payment_gateway'),
    path('admin/', include(admin_router.urls)),
    
    # Admin: Payouts (view-only; payouts are auto-initiated and settled via Paystack webhooks)
    path('admin/payouts_list/', AdminPayoutListView.as_view(), name='admin_payouts_list'),
    path('admin/reconcile-payments/', AdminReconcilePaymentsView.as_view(), name='admin_reconcile_payments'),
    path('admin/organizers/<int:pk>/', AdminOrganizerDetailView.as_view(), name='admin_organizer_detail'),

    # Admin: Edit endpoints
    path('admin/organizers/<int:pk>/edit/', AdminOrganizerEditView.as_view(), name='admin_organizer_edit'),
    path('admin/organizers/<int:pk>/wallet/', AdminOrganizerWalletView.as_view(), name='admin_organizer_wallet'),
    path('admin/events/<int:pk>/detail/', AdminEventDetailView2.as_view(), name='admin_event_detail2'),
    path('admin/events/<int:pk>/edit/', AdminEventEditView.as_view(), name='admin_event_edit'),
    path('admin/events/<int:pk>/transfer/', AdminEventTransferView.as_view(), name='admin_event_transfer'),
    path('admin/events/<int:event_pk>/ticket-types/', AdminTicketTypeListCreateView.as_view(), name='admin_ticket_type_list'),
    path('admin/ticket-types/<int:pk>/', AdminTicketTypeDetailView.as_view(), name='admin_ticket_type_detail'),
    path('admin/tickets/', AdminTicketListView.as_view(), name='admin_ticket_list'),
    path('admin/tickets/export/', AdminTicketExportView.as_view(), name='admin_ticket_export'),
    path('admin/tickets/<int:pk>/', AdminTicketDetailView.as_view(), name='admin_ticket_detail'),

    # Voting, nominations and polls
    path('voting/config/', VotingConfigView.as_view(), name='voting_config'),
    path('voting/upload-url/', VotingUploadUrlView.as_view(), name='voting_upload_url'),
    path('voting/contests/', VotingPublicListView.as_view(), name='voting_contests'),
    path('voting/contests/<slug:slug>/', VotingPublicDetailView.as_view(), name='voting_contest_detail'),
    path('voting/contests/<slug:slug>/vote/', VotingPublicVoteView.as_view(), name='voting_vote'),
    path('voting/contests/<slug:slug>/nominate/', VotingNominationInfoView.as_view(), name='voting_nominate_info'),
    path('voting/contests/<slug:slug>/nominate/submit/', VotingNominateView.as_view(), name='voting_nominate'),
    path('voting/nominees/<int:pk>/', VotingPublicNomineeDetailView.as_view(), name='voting_nominee_detail'),
    path('voting/submissions/<str:token>/', VotingSubmissionTokenView.as_view(), name='voting_submission_token'),
    path('voting/private/<str:token>/', VotingNomineePrivateView.as_view(), name='voting_nominee_private'),

    path('organizer/voting/contests/', OrganizerVotingContestListView.as_view(), name='organizer_voting_contests'),
    path('organizer/voting/contests/<int:pk>/', OrganizerVotingContestDetailView.as_view(), name='organizer_voting_contest_detail'),
    path('organizer/voting/contests/<int:pk>/action/', OrganizerVotingActionView.as_view(), name='organizer_voting_action'),
    path('organizer/voting/contests/<int:pk>/categories/', OrganizerVotingCategoryView.as_view(), name='organizer_voting_categories'),
    path('organizer/voting/categories/<int:pk>/', OrganizerVotingCategoryDetailView.as_view(), name='organizer_voting_category_detail'),
    path('organizer/voting/contests/<int:pk>/nominees/', OrganizerVotingNomineeView.as_view(), name='organizer_voting_nominees'),
    path('organizer/voting/nominees/<int:pk>/', OrganizerVotingNomineeDetailView.as_view(), name='organizer_voting_nominee_detail'),
    path('organizer/voting/contests/<int:pk>/packages/', OrganizerVotingPackagesView.as_view(), name='organizer_voting_packages'),
    path('organizer/voting/submissions/<int:pk>/', OrganizerVotingSubmissionView.as_view(), name='organizer_voting_submission'),
    path('organizer/voting/contests/<int:pk>/bulk-upload/', OrganizerVotingBulkUploadView.as_view(), name='organizer_voting_bulk_upload'),
    path('organizer/voting/contests/<int:pk>/results.csv', OrganizerVotingResultsCsvView.as_view(), name='organizer_voting_results_csv'),

    path('admin/voting/contests/', AdminVotingContestListView.as_view(), name='admin_voting_contests'),
    path('admin/voting/contests/<int:pk>/', AdminVotingContestDetailView.as_view(), name='admin_voting_contest_detail'),
    path('admin/voting/contests/<int:pk>/action/', AdminVotingActionView.as_view(), name='admin_voting_action'),
    path('admin/voting/contests/<int:pk>/export/', AdminVotingExportView.as_view(), name='admin_voting_export'),
    path('admin/voting/settings/', AdminVotingSettingsView.as_view(), name='admin_voting_settings'),

    # Conferences, communities & recurring events
    path('conferences/config/', ConferenceConfigView.as_view(), name='conference_config'),
    path('conferences/upload-url/', ConferenceUploadUrlView.as_view(), name='conference_upload_url'),
    path('events/<str:slug>/extras/', EventExtrasView.as_view(), name='event_extras'),
    path('events/<str:slug>/conference/apply/', ConferenceApplyView.as_view(), name='conference_apply'),
    path('events/<str:slug>/conference/certificate/', ConferenceCertificateView.as_view(), name='conference_certificate'),
    path('events/<str:slug>/plan/', EventPlanView.as_view(), name='event_plan'),
    path('conferences/sponsors/<int:pk>/visit/', SponsorVisitView.as_view(), name='sponsor_visit'),
    path('conferences/sponsors/<int:pk>/lead/', SponsorLeadView.as_view(), name='sponsor_lead'),
    path('conferences/sessions/<int:pk>/live/', SessionLiveView.as_view(), name='session_live'),
    path('conferences/sessions/<int:pk>/questions/', SessionQuestionCreateView.as_view(), name='session_questions'),
    path('conferences/sessions/<int:pk>/rate/', SessionRateView.as_view(), name='session_rate'),
    path('conferences/questions/<int:pk>/vote/', QuestionVoteView.as_view(), name='question_vote'),
    path('conferences/polls/<int:pk>/vote/', PollVoteView.as_view(), name='poll_vote'),
    path('conferences/events/<str:slug>/screen/', BigScreenStateView.as_view(), name='conference_screen'),
    path('conference-speakers/<str:token>/', ConferenceSpeakerTokenView.as_view(), name='conference_speaker_token'),
    path('series/<slug:slug>/', SeriesPublicView.as_view(), name='series_public'),
    path('communities/<slug:slug>/', CommunityPublicView.as_view(), name='community_public'),
    path('communities/<slug:slug>/join/', CommunityJoinView.as_view(), name='community_join'),

    path('organizer/events/<int:event_id>/conference/', OrganizerConferenceView.as_view(), name='organizer_conference'),
    path('organizer/events/<int:event_id>/conference/days/', OrganizerConferenceDaysView.as_view(), name='organizer_conference_days'),
    path('organizer/events/<int:event_id>/conference/days/<int:pk>/', OrganizerConferenceDayDetailView.as_view(), name='organizer_conference_day_detail'),
    path('organizer/events/<int:event_id>/conference/rooms/', OrganizerConferenceRoomsView.as_view(), name='organizer_conference_rooms'),
    path('organizer/events/<int:event_id>/conference/rooms/<int:pk>/', OrganizerConferenceRoomDetailView.as_view(), name='organizer_conference_room_detail'),
    path('organizer/events/<int:event_id>/conference/speakers/', OrganizerConferenceSpeakersView.as_view(), name='organizer_conference_speakers'),
    path('organizer/events/<int:event_id>/conference/speakers/<int:pk>/', OrganizerConferenceSpeakerDetailView.as_view(), name='organizer_conference_speaker_detail'),
    path('organizer/events/<int:event_id>/conference/speakers/<int:pk>/invite/', OrganizerConferenceSpeakerInviteView.as_view(), name='organizer_conference_speaker_invite'),
    path('organizer/events/<int:event_id>/conference/sessions/', OrganizerConferenceSessionsView.as_view(), name='organizer_conference_sessions'),
    path('organizer/events/<int:event_id>/conference/sessions/<int:pk>/', OrganizerConferenceSessionDetailView.as_view(), name='organizer_conference_session_detail'),
    path('organizer/events/<int:event_id>/conference/sessions/<int:session_id>/polls/', OrganizerConferencePollsView.as_view(), name='organizer_conference_polls'),
    path('organizer/events/<int:event_id>/conference/polls/<int:pk>/', OrganizerConferencePollDetailView.as_view(), name='organizer_conference_poll_detail'),
    path('organizer/events/<int:event_id>/conference/questions/<int:pk>/', OrganizerConferenceQuestionDetailView.as_view(), name='organizer_conference_question_detail'),
    path('organizer/events/<int:event_id>/conference/sponsors/', OrganizerConferenceSponsorsView.as_view(), name='organizer_conference_sponsors'),
    path('organizer/events/<int:event_id>/conference/sponsors/<int:pk>/', OrganizerConferenceSponsorDetailView.as_view(), name='organizer_conference_sponsor_detail'),
    path('organizer/events/<int:event_id>/conference/applications/<int:pk>/', OrganizerConferenceApplicationView.as_view(), name='organizer_conference_application'),
    path('organizer/events/<int:event_id>/conference/live/', OrganizerConferenceLiveView.as_view(), name='organizer_conference_live'),
    path('organizer/events/<int:event_id>/conference/report/', OrganizerConferenceReportView.as_view(), name='organizer_conference_report'),
    path('organizer/events/<int:event_id>/conference/badges/', OrganizerConferenceBadgesView.as_view(), name='organizer_conference_badges'),

    path('organizer/communities/', OrganizerCommunityListView.as_view(), name='organizer_communities'),
    path('organizer/communities/<int:pk>/', OrganizerCommunityDetailView.as_view(), name='organizer_community_detail'),
    path('organizer/series/', OrganizerSeriesListView.as_view(), name='organizer_series'),
    path('organizer/series/<int:pk>/', OrganizerSeriesDetailView.as_view(), name='organizer_series_detail'),

    path('admin/features/', AdminFeaturesView.as_view(), name='admin_features'),
    path('admin/conferences/', AdminConferenceListView.as_view(), name='admin_conferences'),
    path('admin/conferences/export/', AdminConferenceExportView.as_view(), name='admin_conferences_export'),
    path('admin/conferences/<int:event_id>/action/', AdminConferenceActionView.as_view(), name='admin_conference_action'),
    path('admin/communities/', AdminCommunityListView.as_view(), name='admin_communities'),
    path('admin/communities/export/', AdminCommunityExportView.as_view(), name='admin_communities_export'),
    path('admin/communities/<int:pk>/action/', AdminCommunityActionView.as_view(), name='admin_community_action'),

    # Circle Match & Circle Score
    path('match/config/', MatchConfigView.as_view(), name='match_config'),
    path('match/events/<str:slug>/status/', MatchEventStatusView.as_view(), name='match_event_status'),
    path('match/events/<str:slug>/join/', MatchJoinView.as_view(), name='match_join'),
    path('match/events/<str:slug>/profile/', MatchProfileView.as_view(), name='match_profile'),
    path('match/people/', MatchMyPeopleView.as_view(), name='match_my_people'),
    path('match/events/<str:slug>/people/', MatchPeopleView.as_view(), name='match_people'),
    path('match/events/<str:slug>/skip/', MatchSkipView.as_view(), name='match_skip'),
    path('match/events/<str:slug>/requests/', MatchRequestsView.as_view(), name='match_requests'),
    path('match/events/<str:slug>/connect/', MatchConnectView.as_view(), name='match_connect'),
    path('match/events/<str:slug>/connected/', MatchConnectedView.as_view(), name='match_connected'),
    path('match/events/<str:slug>/meetings/', MatchMeetingListCreateView.as_view(), name='match_meetings'),
    path('match/events/<str:slug>/met-code/', MatchMetCodeView.as_view(), name='match_met_code'),
    path('match/connections/<int:pk>/action/', MatchConnectionActionView.as_view(), name='match_connection_action'),
    path('match/connections/<int:pk>/messages/', MatchMessagesView.as_view(), name='match_messages'),
    path('match/connections/<int:pk>/whatsapp/', MatchWhatsAppShareView.as_view(), name='match_whatsapp'),
    path('match/connections/<int:pk>/report/', MatchReportBlockView.as_view(), name='match_report'),
    path('match/connections/<int:pk>/met/', MatchMetView.as_view(), name='match_met'),
    path('match/meetings/<int:pk>/action/', MatchMeetingActionView.as_view(), name='match_meeting_action'),
    path('match/meetings/<int:meeting_id>/find/start/', MatchFindStartView.as_view(), name='match_find_start'),
    path('match/meetings/<int:meeting_id>/find/stop/', MatchFindStopView.as_view(), name='match_find_stop'),
    path('match/meetings/<int:meeting_id>/find/state/', MatchFindStateView.as_view(), name='match_find_state'),
    path('match/meetings/<int:meeting_id>/find/ping/', MatchFindPingView.as_view(), name='match_find_ping'),
    path('match/meetings/<int:meeting_id>/find/ring/', MatchFindRingView.as_view(), name='match_find_ring'),
    path('match/meetings/<int:meeting_id>/find/met/', MatchFindMetView.as_view(), name='match_find_met'),

    path('score/me/', ScoreMeView.as_view(), name='score_me'),
    path('score/events/<str:slug>/rate/', ScoreEventRateView.as_view(), name='score_event_rate'),
    path('score/referrals/', ScoreReferralView.as_view(), name='score_referrals'),

    path('organizer/events/<int:event_id>/match/', OrganizerEventMatchView.as_view(), name='organizer_event_match'),
    path('organizer/events/<int:event_id>/score-rewards/', OrganizerEventRewardsView.as_view(), name='organizer_event_rewards'),

    path('admin/match/', AdminMatchView.as_view(), name='admin_match'),
    path('admin/match/reports/<int:pk>/action/', AdminMatchReportActionView.as_view(), name='admin_match_report_action'),
    path('admin/match/events/<int:event_id>/toggle/', AdminMatchEventToggleView.as_view(), name='admin_match_event_toggle'),
    path('admin/score/', AdminScoreView.as_view(), name='admin_score'),
    path('admin/score/entries/<int:pk>/action/', AdminScoreEntryActionView.as_view(), name='admin_score_entry_action'),

    # Circle AI (Step 10)
    path('ai/config/', AIConfigView.as_view(), name='ai_config'),
    path('ai/chats/', AIChatListView.as_view(), name='ai_chats'),
    path('ai/chats/<int:pk>/', AIChatDetailView.as_view(), name='ai_chat_detail'),
    path('ai/chats/<int:pk>/messages/', AIChatMessageView.as_view(), name='ai_chat_messages'),
    path('ai/actions/', AIActionListView.as_view(), name='ai_actions'),
    path('ai/actions/<int:pk>/approve/', AIActionApproveView.as_view(), name='ai_action_approve'),
    path('ai/actions/<int:pk>/reject/', AIActionRejectView.as_view(), name='ai_action_reject'),
    path('ai/admin/config/', AIAdminConfigView.as_view(), name='ai_admin_config'),

    # Content/Blog (stubs)
    path('blog/', StubView.as_view(), name='blog_list'),
    path('content/social/', StubView.as_view(), name='content_social'),
]
