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
