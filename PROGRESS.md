# CirclePass New Design — Progress

## Step 0 — Study & map
- Wrote `MAP.md`: all pages/addresses, 65 models and fields, endpoints and consumers, roles/permissions, payment lifecycle, tickets/QR/PassControl/offline, emails, media storage, background jobs, and all 159 screens + 49 email templates mapped to existing code and missing work.
- Merged the design `AGENTS.md` guidance into the project root `AGENTS.md` and referenced the design folder from `CLAUDE.md`.
- No product code changed in Step 0.

## Step 1 — Repair the live site (in progress / awaiting review)
Done in code and deployed:
- Checkout lookup: confirmed the public event lookup (`/api/events/?slug=...&public=true`) now returns the event for guests, attendees, another organiser and admin; added an hourly Celery check (`check_published_event_checkout`) that tests every published event for those roles and alerts admins (notification + email, at most once every 6 hours) if any fails.
- Ticket names: checkout waitlist picker and ticket rows now show the organiser's typed `name` (e.g. Table for 2) before falling back to the tier kind.
- One code box: checkout now has one "Have a code?" box labelled "Discount or promoter code"; backend validate endpoint accepts promoter/referral codes as tracking-only codes; show "Code X applied" with discount or tracking note and Remove.
- Missing flyers: uploaded the recoverable `water-wars.jpg` and `photo_2026-10-21_19-53-49.jpg` flyers to the permanent S3 bucket and pointed the two events at them. Events still pointing at the retired S3 bucket now show the simple indigo name flyer instead of a broken image/upstream 403.
- Emoji encoding: confirmed MySQL database/tables/columns are utf8mb4 and the Django connection uses utf8mb4; an API create/delete round-trip stored `🎉` correctly. Historical `??` text created before the utf8mb4 migration cannot be recovered automatically.
- Live health/uptime: added `/api/health/` (DB check, 200/503) and a GitHub Actions 5-minute uptime workflow that monitors the website and API and opens/closes a GitHub issue alert.
- Happening now: ongoing events now stay at the top of Upcoming with a "Happening now" badge on Discover, Trending and My Tickets; My Tickets uses event end time for Past.
- Admin pages: replaced blank `/admin/analytics` and `/admin/transactions` pages with real data from `/api/admin/overview/`, `/api/admin/revenue/` and `/api/admin/orders/`.
- Payment copy: updated customer/admin copy that still said Nomba to Paystack (active gateway), keeping Nomba code/backup intact.
- Organiser page: follow/event counts singular/plural; browser tab title set to "[Organiser name] | CirclePass".

Tested:
- `npx tsc --noEmit` passed.
- `npm run build` passed.
- Production MySQL/S3 checks, production API checks for checkout event lookup and emoji round-trip.

Not done in Step 1 (larger design items, deferred to their steps):
- Full Ambassador programme pages/domain (Step 5), organiser custom page builder/domains (Step 5), full Event Intelligence rebuild (Step 5/6), full website copy rewrite (Step 3), new event page/checkout/ticket design (Step 3/4), voting/nominations, Circle Match, Circle Score, conference, community, Circle AI (Steps 7–10).
- 20 events whose flyers existed only in the retired S3 bucket remain on the indigo name fallback until the original files are supplied or the bucket is recovered. The legacy bucket requires old-account access we do not have.
- Old QR codes signed with the previous `TICKET_QR_SECRET` may still fail check-in until the old secret is supplied or a legacy verification path is added.
- A full end-to-end paid/free ticket purchase from a phone and computer through ticket email is still to be run by a person for sign-off.

Needs:
- A person to review Step 1 on the live site and confirm before Step 2 starts.
- Original flyer files for the 20 events if available, and the old `TICKET_QR_SECRET` if old QR codes must keep working.


## Step 2 ? The shared look (done, awaiting review)
Done in code:
- Loaded the design type: Instrument Sans (`CP`) for product text, Fredoka (`CPL`) for the wordmark, with extended and Naira glyphs, from `/public/fonts`.
- Added the design tokens for light and dark mode in `src/app/globals.css` (indigo `#5046e5`, soft tints, ink, muted, lines, success/error, surfaces, footer, radius, easing) while keeping the old semantic variables and Tailwind utilities working for pages still awaiting their own step.
- Replaced the old floating header with the design header used once for public pages: sticky header with the CirclePass mark + wordmark, Discover / Voting / Organisers / Pricing menu with icon dropdowns, search, light/dark toggle, account menu and Create event button. On phones the header collapses to the logo, icons and the full-screen phone menu.
- Aligned the menu with the design guide: top-level Discover, Voting, Organisers, Pricing; About is in the footer. Voting dropdown links to the live `Coming Soon` page; Organisers dropdown links to real Create event, Features (`/how-it-works`), Organiser page (`/organizer`) and Help (`/#faq`). Phone menu shows the same top-level links plus Create event, sign-in/account buttons and secondary links.
- Replaced the footer with the design indigo footer (`#5046e5`, darker in dark mode) with the ring artwork, brand, newsletter form wired to the existing newsletter endpoint, social links, columns for Explore / Organisers / Company, legal links, FAQ and support email.
- Updated the shared logo to use the sharp SVG mark from the design package (`public/logo-indigo.svg`, `public/logo-white.svg`) and the wordmark in the logo font, with white variant on indigo surfaces.
- Added shared design primitives ready for later steps: `Button` (`src/components/ui/Button.tsx`), `Input`/`Textarea`/`Select` (`src/components/ui/Input.tsx`) and `Card`/`Badge` (`src/components/ui/Card.tsx`).
- `ThemeToggle` now uses the shared icon-button styling and works with the existing `next-themes` class strategy; dark mode switches the tokens, header, cards, inputs and footer.
- Public pages keep the header and footer through `LayoutRouter`; dashboard, organiser and admin areas are unchanged for their own steps. Removed the old fixed-header top padding and body bottom padding so public pages no longer have phantom gaps.

Tested:
- `npx tsc --noEmit` passed.
- `npm run build` passed.
- Browser smoke test on `localhost:3000`: header/logo/menu render, dropdown opens, pricing page renders with active state, footer and newsletter form render, light/dark switch works, no horizontal overflow at the tested viewport. Backend was not running locally, so live event data was not loaded in the local browser test.

Not done in Step 2 (next steps):
- Page content redesign (Home, Discover, event page, organiser page, Pricing, About, Features, Help, Terms) belongs to Step 5; this step only puts the shared header, footer, buttons, inputs, cards, dark mode and logo in place.
- Sign-in/create account screens, dashboard/organiser/admin shells and phone bottom bar for personal areas belong to later steps.
- Cookie notice styling is unchanged in this step.


## Step 3 ? Public pages (done, awaiting review)
Done in code:
- Added the full design stylesheet as a scoped public stylesheet (`src/app/design-scope.css`), active only inside `.cp-public`, so old dashboard/organiser/admin pages are untouched. Copied the design's product pictures, category images and event video into `public/media`.
- **Home** (`/`): new hero with the CirclePass type, rolling placard wheel (8 placards + seamless duplicate, paused on hover/focus), real categories from `/api/categories/`, real Trending events ranked by visits (with one-event big layout, two-event side-by-side layout, and hidden section when empty), design video block, "One platform. Every kind of event." auto-rotating tabs with swipe/tap + 9s pause, "Why CirclePass?" auto-rotating 5-reason ring with tap sides/swipe/buttons + 9s pause, Circle Match block, real event gallery strip (hidden when no approved photos), pricing summary, and FAQ accordion. Voting & nominations section is hidden while voting is not live.
- **Discover** (`/events`): new category chips from real event categories, live search, state/when/price filters with instant narrowing (no Apply button), List/Calendar switch with a month grid and per-day events, heart save (asks sign-in when signed out), empty/loading/error states, and URL parameters kept in sync.
- **Event page** (`/events/[slug]` and `/e/[slug]`): new two-column design with sticky flyer/Get tickets column, phone sticky ticket bar, Save/Share sheet (copy link, phone share, WhatsApp, X, Facebook, Telegram, Email, Instagram/TikTok flyer, QR flyer, download QR), calendar menu, countdown, ticket tiers with names/prices/remaining/sold-out/opens/closes/private states, About with tags, line-up, WhatsApp group, venue directions + real map embed, gallery, Hosted by box with Follow/Message/organiser page, Report this event (creates an admin support ticket), and similar events. Existing private password gate, private access codes, invitations, interest list, direct message, promoter/referral capture, sharing, tracking, checkout links and draft/ended/sold-out states are preserved.
- **Organiser page** (`/organizers/[id]`): new cover/profile layout with real organiser data, follower/event counts, Follow (asks sign-in), Message (works through the next event when signed in), Share, next-event banner, Coming up, Past events, About, and empty/not-found/loading states.
- **Pricing** (`/pricing`): new three-number layout (5% tickets, 7% votes & nominations, free when free) with a working "What you keep" calculator (tickets/votes, price, slider, who pays the fee) and WhatsApp quote button.
- **About us** (`/about`): new design with the real design images, what we do, what we believe, CTA, and a contact block keeping `/about#contact` working.
- **How it works / For organisers** (`/how-it-works`): new design hero, 3-step row, working "What you can do" accordion with product preview, 5-kind auto-rotating tabs and CTA. Old review-before-publish wording is gone.
- **Features** (`/features`, new route): eight groups with sticky jump row, product mockups and real links (voting links go to the live Voting is coming page).
- **Help** (`/help`, new route): working guide sheets, FAQ accordion, report-a-problem form wired to the existing `/api/support-tickets/` endpoint (sign-in required, sends to admin Support), and WhatsApp contact.
- **Terms & privacy** (`/terms` and `/privacy`): one page with working Terms/Privacy tabs, accordion lines covering the design short rules plus the live terms/privacy sections and ambassador/promoter rules, acceptance recording kept through `/api/legal/accept/`. `/terms` opens Terms and `/privacy` opens Privacy; `?tab=` is supported.
- **Voting is coming** (`/coming-soon`): new design page with working newsletter signup.
- **Search from the top menu**: desktop search sheet and phone menu suggestions now load real upcoming events before typing and filter events and organisers as the person types; opens the event/organiser page or sends to Discover with the query.
- Updated header/footer links to the new `/features` and `/help` pages, added them to the sitemap, and removed the nested-main issue in the public layout.

Tested:
- `npx tsc --noEmit` passed and `npm run build` passed.
- Local browser smoke test (dev server + temporary read-only proxy to the public production API) across `/`, `/events`, `/e/emurave`, `/organizers/1`, `/pricing`, `/about`, `/how-it-works`, `/features`, `/help`, `/terms`, `/privacy`, `/coming-soon`: pages render with real data, no horizontal overflow at the tested viewport, light and dark mode switch correctly.
- Interactions checked: Pricing calculator (Buyers toggle changes totals), Terms tab switch, Help guide sheet open/close, Features jump row, How it works tabs, Discover Calendar toggle, Home search sheet, one-event Home layout.
- Blacklist search for sample names/emails/events in `src` and `public`: zero matches.

Not done in Step 3 (next steps or missing backend fields):
- Gallery page `/e/[slug]/gallery` and the inner EventGallery / EventLineup control styling still use their existing classes inside the new event layout; they work but their inner look belongs with the gallery/tickets step.
- `/ambassador-terms` and `/promoter-terms` addresses still render their existing pages; their rules are included as a line on the new Terms page. Ambassadors pages are Step 5.
- Event hide-full-address and sponsor levels have no fields in the current public event API, so those two design rules cannot be shown yet; no fake data was added.
- Sign-in/create account, forgot password, checkout, tickets, My Circle, Profile, dashboard/organiser/admin pages and email templates are untouched (Steps 4+).
- Full manual review on a real phone is still needed for the Step 3 sign-off.


## Step 4 ? Checkout, the new ticket, My Circle, Profile & the emails (in progress / partial)
Done in code:
- Replaced the old dashboard sidebar shell for personal areas with the new design public header/footer (from the shared layout) plus My Circle / Tickets / Profile tabs and the phone bottom bar (Discover, Tickets, My Circle, Profile). Saved, Following, Staff and Promoter links remain reachable from My Circle and keep their existing routes.
- **My Circle** (`/dashboard`): new design welcome, next-event indigo card (opens the ticket), real Saved events from `/saved-events/` with remove heart, real counts for tickets/following/saved, sold-out list entries with Complete purchase link, suggested events, and links to Saved / Following / Staff / Promoter / Help. Empty/loading/error states included. Removed the forced WhatsApp-number popup (WhatsApp fields remain editable in Profile).
- **My Tickets** (`/dashboard/tickets`): new design pass cards with real QR codes, checked-in tick state, Upcoming/Past switch, live badge, Open pass, Directions, Add to calendar, and working Resend ticket through `/tickets/resend-order/`. Empty/loading states included.
- **Profile** (`/dashboard/profile`): new design avatar/name header and list rows. Working sheets for Your details (PATCH `/attendee/profile/`), Messages (saved notification preferences), Password & account (change password via `/auth/users/set_password/`, close account via `/users/delete_account/`), Help link and Log out. Organiser/admin accounts also get their dashboard link.
- **Public ticket link** (`/t/[qr_token]`): new design pass card with real QR, holder name, tier, code, date, venue, checked-in tick state with time, Directions, Add to calendar sheet (Google, Outlook, .ics), Share, existing Download pass button, and My Tickets link. Sign-in/denied/not-found states restyled. Existing authentication/pass access rules are unchanged.
- **Checkout** (`/events/[slug]/checkout`): wrapped in the new public look and tokens; all existing flow logic, Paystack/free-ticket handling, waitlist, private access, discount/promoter code, attendee fields, custom questions, order completion and resend remain untouched. The checkout layout is still the existing single-card layout, not the new two-column design yet.
- **Emails**: copied the design email images to `public/email/` and updated the shared email HTML shell in `backend/api/tasks.py` (`get_html_email`) to the new CirclePass indigo/rounded look with the current logo and hero image. Every email using the shared sender now gets the new outer look. The 49 individual email templates from the design folder are not all converted one by one yet.

Tested:
- `npx tsc --noEmit` passed, `npm run build` passed, and `backend/api/tasks.py` compiles with `python -m py_compile`.
- Local browser check of `/t/demo-token` signed-out state: renders in the new design with header/footer, no horizontal overflow. The other changed logged-in pages compiled in the build but could not be signed-in tested locally because the local backend is not running.

Not done in Step 4 (still needed before Step 4 can be signed off):
- Full new two-column checkout redesign (pages 008?012), payment failed page redesign, and the post-payment success ticket screen (page 013).
- Send one ticket to a friend: done ? `POST /api/tickets/<id>/send-to-friend/` now rotates the QR token, updates the holder name/email and emails the friend the new pass; My Tickets shows the button only when the signed-in person owns two or more unused tickets for that order.
- Order & receipt page (page 058), People page (page 021, tied to Circle Match), Circle Score (page 015), Add to wallet (needs Apple/Google issuer credentials), and the remaining individual email templates (ticket 08, receipt 09, and the rest).
- Checked-in email / auto-updating ticket after PassControl and undo remain to be connected.
- A real paid/free purchase, email delivery, open, friend share and check-in still need to be run by a person for sign-off.


### Step 4 follow-up
- Added **Send one to a friend** on My Tickets and the backend endpoint `POST /api/tickets/<id>/send-to-friend/` in `backend/api/views_ticket.py`. It requires sign-in, checks the ticket is unused and that the requester still owns at least two unused tickets in that order, rejects sending to your own email, rotates the QR token so the old code stops working, saves the friend's name/email, and sends the new pass email to the friend. My Tickets shows the button only for eligible tickets.
- Verified `npx tsc --noEmit`, `npm run build` and Python compilation pass. Real end-to-end send-to-friend email delivery still needs a person to test with a paid/free ticket.


### Step 4 follow-up 2 ? Order & receipt
- Added `GET /api/orders/<id>/receipt/` (`MyOrderReceiptView` in `backend/api/views_ticket.py`) for the signed-in buyer or ticket holder. Returns event details, line items, subtotal, discount, service fee, total, payment provider/last4/channel/reference and tickets.
- Added `/dashboard/orders/[id]` in the new design (Order receipt, page 058) with event summary, line items, fee, total, paid-with, Open my ticket, Save receipt (downloads a text receipt) and Get help. My Tickets cards now link to it with ?See order & receipt?.


## Step 5 ? Create & edit event, organiser dashboard, PassControl, Wallet, Marketing, Event Insights, Promoters, Ambassadors (in progress)
Done in code (start of Step 5):
- Replaced the old organiser sidebar/dashboard chrome with the new design dashboard shell (`src/app/organizer/OrganizerShell.tsx`) and design tokens: sticky rounded sidebar with logo, Create button, Home / Events / Marketing / Wallet, Tools (PassControl, Event Insights, Audience, Team, Inbox), Account / Support, role switcher, theme toggle and log out; phone top bar, phone bottom navigation and slide-up drawer. Scanner-only accounts keep their restricted PassControl route. Existing organiser routes and all page logic are preserved.
- Rebuilt the organiser Home dashboard (`/organizer`) in the new design: greeting, Ready to withdraw indigo card with real available balance and Withdraw link, real stats (tickets sold, followers with weekly growth, check-in rate, recent events), Tools grid with real links, Active events list with sales progress and Manage link, Referral codes list, loading/error/empty states.
- This shell automatically gives the existing Working pages (Events, Create/Edit event, Wallet, PassControl, Marketing, Audience, Team, Inbox, Insights, Account, Support) the new look and dark mode while keeping their working logic.

Still to do in Step 5:
- Page-by-page new layouts for My events, One event/All tools, Create & edit event (needed fields, line-up, extras, opens-after-sellout), PassControl fast scan/undo/checked-in email, Wallet layout, Marketing layout, Event Insights visits/sources/abandoned checkouts, Promoters dashboard/invite links, Ambassadors pages.
- Full end-to-end organiser run-through from event creation to payout.


### Step 5 follow-up ? My events & event management tabs
- Rebuilt `/organizer/events` in the new design: Coming / Drafts / Past tabs with counts, real event flyers, status, date/time/venue, sold/registered progress bars, Manage and Edit links, Duplicate event preserved, loading/empty states and Create event CTA.
- Replaced the old event management header and tabs with the design back link and horizontal design tabs across the event pages (Overview, Edit, Tickets, Waitlist, Interest list, Attendees, Team, PassControl, Promotions, Private Access, Gallery, Analytics, Settings). All existing routes and page logic preserved.


### Step 5 follow-up ? One event overview
- Rebuilt `/organizer/events/[id]/overview` in the new design: event header with flyer/title/status, View page / Share sheet (copy link, WhatsApp, X, QR download, QR flyer), Edit event, Add co-host/scanner, Duplicate, Send meeting link, Pause/Resume sales, Sold out list toggle and End event.
- Live stats cards: tickets sold of capacity with progress bar, real net sales from `/events/{id}/analytics/`, visits, days to go, and check-in progress. Manage-this-event tools grid links to Edit, Tickets, Attendees, Promotions, Announcements, Gallery, PassControl, Event Insights, Team, Sold out list, Private Access and Settings. Ticket tier bars and quick links included. Loading/error states added.


### Step 5 follow-up ? PassControl & Event Insights
- Rebuilt the PassControl page chrome (`/organizer/passcontrol`) in the design: header, event picker, design tabs (QR scanner, Find by name, Team) and side Live Feed while keeping the existing working QRScanner, ManualSearch, TeamManagement and LiveFeed components.
- Rebuilt the organiser Event Insights page (`/organizer/analytics`) in the design: 7 days / 30 days / All time selector, real metrics cards, real revenue bar chart with tooltips, top performing events list, error/loading states and correct ? formatting.


### Step 5 follow-up ? Ambassadors public page
- Rebuilt `/ambassadors` in the new design: hero, Starter/Silver rates, terms link, approved-ambassador sign-in link, and application form that sends the application to info@thecirclepass.com (existing programme email) with name, school/work, state, phone, email, 18+ and terms agreement.
- Backend ambassador application inbox/dashboard does not exist yet in the project; the page keeps the existing email application route rather than faking an admin inbox. Ambassador own dashboard still needs the backend/admin part before it can be built for real.


### Step 5 follow-up ? Inbox, Support & Team
- Rebuilt `/organizer/inbox` in the design: real organizer inbox messages, unread highlight, type tags, timestamps, loading/empty states.
- Rebuilt `/organizer/support` in the design: WhatsApp support, working Help link (removed the old dead Browse Articles link), and working Report an issue form wired to `/api/support-tickets/`.
- Rebuilt `/organizer/team` header in the design and kept the existing working TeamManagement component.


### Step 5 follow-up ? Marketing email-only cleanup
- Updated the Marketing page copy and campaign/template channel selectors to Email only, matching the design rule that marketing goes by email. Removed WhatsApp/SMS channel options and relabelled the contact consent checkbox to updates.


### Step 5 follow-up ? Create/Edit event page frame & Wallet header
- Updated the Create/Edit event page frame to the design look: My events back link, design heading/subtitle and the form sections inside a design `.bx` card. The full existing form fields, validation, drafts, copy-from-event, line-up builder, ticket types and settings logic are unchanged and still work.
- Updated the Wallet page header to the design: ?Wallet? title, subtitle and Withdraw button; the full existing wallet cards, transactions, bank accounts, payout modal and history remain working below.


### Step 5 follow-up ? Promoter Hub shell & overview
- Rebuilt Promoter Hub layout and overview (`/dashboard/promoter`) in the design: heading, design tabs (Overview, My events, My links, Sales & commissions, Payouts), earnings and sales stats cards, pending terms acceptance, and list links to every promoter area. Existing working logic and sub-pages preserved.


### Step 5 follow-up ? Event Insights & event PassControl tabs
- Rebuilt the per-event `/organizer/events/[id]/analytics` page in the design: real revenue, tickets sold, page views, checked-in cards, ticket tier sales bars and check-in progress.
- Rebuilt the per-event `/organizer/events/[id]/passcontrol` page chrome in the design with tabs for QR scanner, Find ticket and Attendance by QR plus LiveFeed side panel; existing working check-in components preserved.


### Step 5 follow-up ? Event Promotions hub
- Rebuilt the per-event Promotions hub (`/organizer/events/[id]/promotions`) in the design: Discounts, Promoters and Referrals cards with real counts, descriptions and working links to create/view discounts, manage promoters/settings and create/view referrals.


### Step 5 follow-up ? Event Tickets & Attendees headers
- Updated per-event Tickets (`/organizer/events/[id]/tickets`) header to the design: Tickets & prices title/subtitle, design Create ticket type button and locked notice; existing ticket table, create/edit/delete modal logic untouched.
- Updated per-event Attendees (`/organizer/events/[id]/attendees`) header to the design: Attendees title/subtitle, design search input, CSV/PDF buttons; existing attendee table, search, export and custom columns untouched.


### Step 5 follow-up ? Promotions sub-pages headers
- Updated the Discount codes, Referrals and Promoter programme pages to design headers, back buttons, design primary buttons and design programme status card. Existing loading/create/manage logic and links preserved.


### Step 5 follow-up ? QR flyer, Gallery, Private Access & Announcements headers
- Updated per-event QR flyer, Event gallery, Private Access and Event announcements pages to design headers/back links/cards. Existing working logic for QR placement/download, gallery uploads/moderation, private access controls and announcement composer/recipients preserved.


### Step 5 follow-up ? Settings, Interest list & Sold out list headers
- Updated per-event Settings, Interest list and Sold out list pages to design headers/cards/status tags and buttons; existing working form, save, pre-sale list and waitlist logic preserved.


### Step 5 follow-up ? Marketing & Audience headers/tabs
- Updated Marketing header and tabs to the design: design title/subtitle, design New campaign/New template buttons and design tabs; email-only logic preserved.
- Updated Audience header and tabs to the design: design title/subtitle, design Export CSV button and design Attendees/Orders/Followers tabs; search, tables and exports preserved.


### Step 5 follow-up ? Account settings header/tabs
- Updated `/organizer/account` to design header, design tabs (Business details, Verification, Payout settings, Notifications, Security) and design content card. All existing forms and logic for business details, verification uploads, payout bank accounts, notifications and security remain working.


### Step 5 follow-up ? Wallet balance cards & Audience table card
- Reworked Wallet balance cards to design cards (All-time earnings, Available balance, Pending payout) and section headings/tables to design cards; all wallet/payout data and actions preserved.
- Reworked Audience table container to design card; existing tabs, search, export logic preserved.


### Step 5 follow-up ? Promotion create/edit/detail sub-pages
- Restyled per-event discount create, edit and detail pages, plus referral create and detail pages, to design headers/back links/cards/forms/buttons; all existing discount and referral logic/API calls preserved.


### Step 5 completion ? Promoters sub-pages, Marketing/Account inner forms, Event form re-skin, Ambassadors backend + admin
- Promoter layout and sub-pages (Overview, Invitations, Payouts, Sales, Settings) restyled to design tabs/headers/cards/forms/buttons; all promoter/commission/payout API logic preserved.
- Marketing campaign/template forms and Audience/contacts tables restyled to design cards/inputs/buttons; email-only behaviour preserved.
- Account settings tab inner forms (business, verification, payout, notifications, security) restyled through design-scoped input/card/tab styles; all existing save/upload/delete logic preserved.
- Event create/edit form (`EventForm`) given an `ev-form` wrapper and design-scoped control/heading styling while preserving all existing fields, validation, uploads, copy-from-event, autosave and ticket logic.
- Added compatibility styles for `.ip`, `.lbl`, `.tabs a` and inner form overrides in `globals.css`; fixed referral detail CSS tokens.
- Added AmbassadorApplication model + migration `0076_ambassador_application`, public apply endpoint, authenticated ambassador dashboard endpoint, admin list/action endpoints, and audit logging.
- Public `/ambassadors` form now submits to the backend (no longer mailto); new `/ambassador` page shows waiting/declined/approved states with link, copy, share, QR and honest empty organisers/history/withdrawals state; attendee dashboard shows an ambassador link when the account has a status.
- Added `/admin/ambassadors` review page (Waiting/Approved/Declined tabs, approve/decline actions) and Admin sidebar links.

### Step 6 ? Admin redesign (launch-1 admin areas)
- Rebuilt the admin shell (`src/app/admin/AdminShell.tsx`) in the design: `.dash` / `.side.s6` sidebar with real grouped links, logo, role switcher, account, theme toggle and sign-out; phone top bar, drawer and bottom navigation; admin page search (`Ctrl/Cmd+K`); real notification badge from `/api/admin/overview/`. Removed the old dead `Admin Team` link and hardcoded Events badge.
- Enforced server-side admin access in `src/app/admin/layout.tsx`.
- Rebuilt Admin Home in the design using only real overview data: metric strip (event page visits, registered people, published/live events, tickets, checked in, check-in rate), real ?Action needed? links, Today metrics, last withdrawals and event visits/sales. Removed `PlatformRevenueCard` and all CirclePass fees/earnings from Home; fees now remain only in Reports.
- Added `/admin/needs-a-look` with real queues only: organiser verification/badge requests, pending ambassador applications, reported gallery photos, failed/pending/processing withdrawal issues and open support tickets, with filter pills, counts, honest empty states and links to the management pages.
- Added `/admin/admin-team` backed by `/api/admin/admins/` and `/api/admin/admins/<pk>/`: list admins with roles, change role, suspend/reactivate, remove access, add a person; handles Super-admin-only 403 honestly.
- Extended `/api/admin/overview/` with real queue counts (`pending_verifications_count`, `pending_ambassadors_count`, `reported_gallery_count`, `open_support_tickets_count`) and made `events_awaiting_review` count real `SUBMITTED`/`UNDER_REVIEW` events instead of a hardcoded 0.
- Reskinned existing admin pages in place through design-scoped `.adm-main` table/card/form/button styles (users/organisers, events, orders, tickets, payouts, transactions, reports, promoters, support, gallery, newsletter, analytics, audit, passcontrol, settings, event/organiser/verification detail) while preserving their existing API logic and routes.
- Updated `/admin/settings` gateway card to Paystack only, removing Nomba copy and the inactive gateway switch; Settings keeps real fees/limits/contacts, categories and admin management.
- Did not fake later-step or missing-backend admin features (payment disputes, flagged votes, held money, refund disputes, voting/conferences/communities/Circle Match/Circle Score/Circle AI, feature switches) ? they remain absent/honest.
- Verified `npx tsc --noEmit`, `npm run build` and backend `manage.py check` (0 issues).

### Step 7 ? Voting & nominations (with admin)
- Added additive voting data model and migration `0077_voting`: contests, categories, submissions, nominees, vote packages, transactions, free-vote records, webhook events, vote adjustments, plus `PlatformSetting.voting_enabled` (default off). No existing table or column was renamed or removed.
- Added the backend voting API (`backend/api/views_voting.py`, `backend/core/utils/voting.py`) and wired routes under `/api/voting/*`, `/api/organizer/voting/*` and `/api/admin/voting/*`. Paystack `/payments/verify/` and the Paystack webhook now handle `CPV` vote and `CPN` nomination references server-side, idempotently and atomically.
- Money rules enforced in kobo: 7% voting fee (`BUYER` adds it at checkout, `ORGANIZER` has it deducted from credit), 5% nomination commission deducted from organiser credit (entrant pays the organiser fee), free votes and free polls stay ₦0 with no Paystack redirect and no fee, paid votes/nominations only fulfil after server-confirmed Paystack payment. Free votes are one per person per category. Free entries wait for organiser review; paid entries activate once paid (and self entries still wait for nominee acceptance when somebody else nominated them).
- Added the gated public Voting experience: `/voting` directory with Vote now / Nominate tabs, search across contests, nominees and vote codes, sorting and honest states; `/voting/[slug]` contest page with category chips, nominee/vote-code search, live countdown, ended winners summary, poll support, paid package picker, free vote path, hidden-results handling, suspended/cancelled/ended states, share links and WhatsApp; `/voting/[slug]/nominate` with Myself / Someone else, multi-category limits, photo/flyer upload and paid entry checkout; `/voting/nominee/[id]` public nominee page with own flyer first; `/voting/accept/[token]` nominee accept/decline plus optional flyer upload; `/voting/private/[token]` private nominee page with voting link, six flyer designs, own flyer upload, photo change until voting closes, WhatsApp group link and withdraw.
- Added organiser Voting setup at `/organizer/voting` (mode cards: Voting, Nominations then voting, Nominations only, Free poll; contest flyer upload) and `/organizer/voting/[id]` (Overview stats/progress/entries review, Nominees/categories add/edit/hide/remove with photo + own flyer upload, Flyers with six designs, custom words, Save all and bulk upload matching by name/vote code, Settings for price, fee bearer, results visibility, closing dates, packages, cancel confirmation with refund-due amount). Added Voting to the organiser shell navigation and CSV results download.
- Added admin Voting at `/admin/voting` with real list filters/search, review panel, suspend with reason, resume, end voting, publish results, cancel with paid-vote/refund-due confirmation, adjust votes with required reason + audit log, per-contest CSV export, and Super-admin public voting switch. Added Voting to the admin shell navigation. Missing-backend items (flagged votes, automatic Paystack refunds, held money) are not faked: cancellation records `refund_due_kobo` and audit logs for the team to handle.
- Added voting email triggers for invite, received, nominee links, vote receipts, voting open, 24-hours-left reminder (Celery beat task) and results published. Added six flyer designs with client-side PNG download and a private-page design grid.
- Gated launch safely: `voting_enabled` defaults to off so public `/voting*` routes show the coming-soon page and `/coming-soon` redirects to `/voting` only when an admin switches Voting on. Public copy and navigation now call the feature Voting (never E-Voting) and point to `/voting` instead of `/coming-soon`.
- Added design-scoped Voting styles in `src/app/voting.css` (all under `.cp-public`, with dark-mode overrides).
- Verified `npx tsc --noEmit`, `npm run build` (all voting routes compile) and backend `manage.py check` (0 issues).

### Step 8 ? Conferences, communities & recurring events (with admin)
- Added additive migration `0078_conference_community` and models for ConferenceProfile, days, rooms, sessions, speakers, sponsors, sponsor leads, student ticket applications, session plans, live questions/votes, polls/options/votes, session ratings and big-screen live state; plus Community, CommunityMember, CommunityEvent, EventSeries, EventSeriesItem and feature switches `conferences_enabled`, `communities_enabled`, `recurring_events_enabled` (all default off). No existing tables or columns were changed.
- Built the conference backend (`backend/api/views_conference.py`, `backend/core/utils/conference.py`): public conference extras on `/events/<slug>/extras/`, student applications, sponsor visit/lead tracking, live session questions/polls, attendee plan with capacity/overlap checks, session ratings, checked-in certificates, speaker private links, big-screen state, and gated public series/community pages. Organiser APIs cover programme profile/publish, days, rooms (with room overlap validation), speakers and email invites, sessions, sponsors, applications approval (creates a real PrivateInvitation for the student ticket), polls, question moderation, live remote, report/CSV and badges. Admin APIs cover conferences, communities, actions/audit and the feature switches.
- Extended the live event page with real conference sections (conference hub link, speakers, programme by day with places left, sponsors with visit/lead capture, student ?Apply first?) plus recurring series dates and community cards, loaded only when the matching switch is on.
- Added public `/events/[slug]/attendee` conference hub (programme, save to plan with clash warning and replace choice, My code links, on-the-day now/next, after-event ratings, slides, certificate, speakers/sponsors), `/conferences/sessions/[id]` live page (questions, upvotes, one-vote poll, 5s refresh), `/conferences/events/[slug]/screen` big screen (1.5s refresh, full screen with F), `/conferences/speaker/[token]` speaker page (photo, bio, slides), `/series/[slug]` recurring event dates page and `/communities/[slug]` community page with join.
- Added organiser `/organizer/communities` (Communities and Recurring events tabs with create/edit/event linking/public links), added Communities to the organiser shell, added Programme to event management navigation, and built conference programme builder `/organizer/events/[id]/programme` (publish toggle, student settings, days, rooms, sessions with speakers/capacity/workshop, speakers with photo upload/invite link, sponsors with logos/stats, student applications approve/decline). Added conference sub-pages for live remote control, report (print/PDF + CSV), badges (print/search) and check-in overview linking to existing PassControl/checkout.
- Added admin `/admin/conferences` (filters, search, stats, hide/unhide, feature on Home, CSV export), `/admin/communities` (filters, search, stats, report/hide/restore/close actions, CSV export) and `/admin/switched-on` (Super-admin switches for Voting, Conferences, Communities and Recurring events). Added Conferences, Communities and What is switched on to the admin shell.
- Added scoped styles in `src/app/conference.css` (public sections, attendee hub, big screen, badges/print, dark-mode overrides).
- Honest limits: public features stay behind switches (default off); workshop seats are saved through the attendee plan rather than charging a separate workshop ticket (organisers can still create a workshop ticket tier using existing tickets); conference walk-in payment continues through existing checkout/PassControl rather than a new payment flow; recurring dates use separate linked events so each date keeps its own tickets, sales and attendees; cancellation/refund of one date follows the existing event flow rather than faking Paystack refunds.
- Verified `npx tsc --noEmit`, `npm run build` (all new routes compile) and backend `manage.py check` (0 issues).


### Step 9 ? Circle Match & Circle Score (with admin, gated off)
- Added additive migration `0079_match_score` and models for Circle Match (global rules, per-event setting, profiles, connections, messages, blocks, reports, meetings, met codes) and Circle Score (config, accounts, entries, referrals, event ratings), plus `PlatformSetting.circle_match_enabled` and `circle_score_enabled` (both default off). No existing table or column was renamed or removed.
- Added `backend/core/utils/score.py` for idempotent positive-only points (unique reference per action: check-in ticket, match connection, rating, gallery item, vote contest), level calculation, held points for more than three same-day check-ins, admin approve/remove and effective sold counts. Hooked points into PassControl scan/self check-in, approved gallery uploads and paid/free votes. Scoring only runs when Circle Score is switched on.
- Added `/api/match/*` (config, event status, join, profile, people with picked matches and reasons, requests, connect, connection accept/decline/withdraw, connected, private text chat, WhatsApp share, report/block both ways, meetings propose/accept/decline/alternative, met, met code), `/api/score/*` (me, rate an event after check-in, referrals), `/api/organizer/events/<id>/match/` (organiser on/off per event) and admin `/api/admin/match/*` and `/api/admin/score/*` (rules, reports warn/remove/dismiss, event toggle, points/levels, held-entry approve/remove). Every admin action is in the audit log. Find-each-other stores live location only in Django cache for 45 seconds, requires a mutually accepted meeting and only works on the event day; no coordinates are saved in the database.
- Built the public Circle Match hub `/match/events/[slug]`: ticket-holder join (one line, looking-for, age confirmation, preview), Picked for you and searchable people, View profile and reasons, Connect, Requests (accept/decline/withdraw), Connected (chat, WhatsApp share, met), Meetings (propose place/time/note, accept/alternative/decline, agreed meeting opens Find them and We have met), Add someone I met via QR/code, Report/block (report sends chat snapshot and blocks both ways), Settings (edit line, hide, leave). No swiping, hearts or ages shown; email/phone never shown unless WhatsApp is shared.
- Built `/match/events/[slug]/find/[meetingId]` with honest states: waiting for the other phone, live compass/distance, signal weak (arrow hidden, place shown), right here near you, stopped, met, permission refused and signed-out. Adds ring their phone, We have met and Close; stops location watch and polling on exit.
- Built Circle Score in My Circle: score/level card and modal (points history with held/removed labels, what levels give you, how to earn, rate an event after check-in, invite a friend by email, share-picture PNG download, hide/show score) and a Circle Score nav link when the switch is on. Added an event-page Circle Match entry card when an organiser has it on.
- Built organiser per-event Circle Match page `/organizer/events/[id]/match` (switch on/off with confirmation, joined/connected counts, rules readout, global-off notice) and added it to event management navigation. Built admin `/admin/match` (stats, rules, events with Circle Match on, report queue with chat snapshot and dismiss/warn/remove) and `/admin/score` (level counts, points and level settings, held-points review). Added both switches to `/admin/switched-on` and both pages to the admin sidebar.
- Added scoped styles in `src/app/match.css` under `.cp-public` with dark-mode overrides.
- Honest limits: meeting reminder emails and external push/WhatsApp notifications are not faked; both find-each-other phones must be online with location allowed; Circle Match and Circle Score stay closed to the public until a Super admin switches them on (and Circle Match also needs the organiser to switch it on for their event).
- Verified `npx tsc --noEmit`, `npm run build` (all match/score/admin/organizer routes compile) and backend `manage.py check` (0 issues).

### Step 7 follow-up ? Voting config cache fix
- Voting public pages now request `/api/voting/config/` with `cache: "no-store"` so a browser does not keep showing the old coming-soon page after Voting is switched on in admin.

### Step 9 follow-up ? Circle Match & Circle Score gap fixes
- Added additive migration `0080_match_polish`: `CircleMatchConnection.did_not_meet`, `CircleMatchSkip` (persisted per-event "Not for me"), and `CircleScoreReward` (organiser rewards per level per event). No existing table or column was renamed or removed.
- Circle Match: request emails throttled to once per hour per connection; "Not for me" now saves server-side and persists across reload; searched people use token matching with stopwords; already-connected people are rejected when using a met code; removal by an admin now blocks joining Circle Match at any event; request-accepted, meeting-proposed/answered and meeting-agreement emails added; 15-minute meeting reminder email task added to Celery beat (`send_match_meeting_reminders`); after-event Yes/No flow (`did_not_meet`) added. Find-each-other now removes orientation listeners on exit.
- Added `/dashboard/people` ("Your people"), grouped by event, showing Circle Score level, a Message link that opens the right chat and a My code link for that event; added People to the attendee tabs/bottom nav and account menu. Circle Match hub reads `?chat=` and `?code=1` links and opens the chat/met-code modal; after-event connected cards ask "Did you meet?".
- Circle Score: opens from account menu, profile and gallery (as well as My Circle), with level shown on ticket (dashboard tickets + public `/t/` pass), profile, My Circle card, Circle Match profiles/cards and Your people; past used tickets are backfilled once on opening Circle Score (idempotent references).
- Organiser: event Attendees now has circle level filter pills (Everybody, Icon, Insider, Regular, New), level column in table/CSV/PDF, "Give rewards" link and "Email Insiders" mailto action; event Settings has Circle Score rewards (Regular, Insider, Icon) saved through `/api/organizer/events/<id>/score-rewards/`; `/api/organizer/contacts/` returns circle level/points even when a user hides their score.
- Admin: Circle Match events list now shows on/off state and can switch events on as well as off. `/admin/match` stays Super-admin gated and audited.
- Verified `npx tsc --noEmit`, `npm run build` (86 pages) and backend `manage.py check` (0 issues).

### Step 10 ? Circle AI (with admin switch, gated off)
- Added additive migration `0081_circle_ai`: `PlatformSetting.circle_ai_enabled` (default off), `CircleAIConversation`, `CircleAIMessage` and `CircleAIAction` (pending/approved/rejected/failed action cards). No existing table or column was renamed or removed.
- Added `backend/core/utils/circle_ai.py`: a Gemini REST adapter (`GEMINI_API_KEY` / `CIRCLE_AI_API_KEY`, model `GEMINI_MODEL` default `gemini-2.5-flash`) with a server-side tool registry. Reads answer only from the signed-in person's real data and public events; every write is first prepared as a card and runs only after the person approves it. Approvals re-check permissions, never move money or change bank details, and every action is written to the activity log with ?by Circle AI?.
- Added `/api/ai/*`: config/status, chats list/create/detail/update/delete, messages (with optional attachment context), actions approve/reject/list and admin config. Public visitors are scoped by a random visitor key, signed-in users by account; organiser chats require an organiser or active co-host account.
- Built public `/ai` and the floating Circle AI window on public pages: suggestions from real config, chat history, mic (permission only when tapped, audio never stored), send, open full page, real event/ticket answers and links, and approval cards for saving events/following organisers. The floating button and page actions stay hidden with an honest notice when the AI key or switch is not ready.
- Built organiser `/organizer/ai`: chat sidebar, event scope selector, file attachment (flyer image upload or CSV/TXT/MD plan text), ?What can you do?? grouped list, suggestions, real sales/attendees/votes/wallet/advice reads, and approval cards for creating/publishing an event (editable fields, ticket rows, flyer upload, Share/Copy/Manage after publish), changing events/tickets/Circle Match, adding tickets/discount/tracking codes, copying events, creating contests/polls and recurring series, sending emails, inviting co-hosts/scanners, approving gallery photos and opening the Wallet to finish a withdrawal. Added the Circle AI link to the organiser shell only when the feature is ready.
- Added Circle AI to `/admin/switched-on` with a clear notice when the AI model key is not configured on the server. The switch defaults off and the UI stays hidden until both the key and the switch are ready.
- Honest limits: no paid Gemini key is configured yet, so Circle AI remains hidden/unavailable in production until the key is added and a Super admin switches it on; no fake chat or fake answers are shown. Attendee buying, voting and spare-ticket sending open the real event/voting/ticket screens instead of pretending to complete payments; refunds open the real Attendees screen because there is no automated refund backend; no tool changes bank details or moves money.
- Verified `npx tsc --noEmit`, `npm run build` (all new routes compile) and backend `manage.py check` (0 issues).
