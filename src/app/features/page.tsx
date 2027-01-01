import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Features",
  description: "Everything you need to sell out and run your event: tickets, promotion, check-in, community, conferences, voting and insights.",
};

type Feature = { title: string; text: string; icon: React.ReactNode };
type Group = {
  id: string;
  chip: string;
  title: string;
  heading: string;
  preview: { label: string; headline: string; lines: string[]; href: string; cta: string };
  features: Feature[];
};

const ICONS = {
  calendar: <><rect x="3.500" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 3v4M16 3v4" /></>,
  grid: <><rect x="4" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500" /><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500" /></>,
  clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5l3.500 2" /></>,
  home: <><path d="M4 11l8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.500A1.500 1.500 0 0 1 4 19z" /></>,
  ticket: <><path d="M4 7h16v3.500a1.800 1.800 0 0 0 0 3.500V17H4v-3a1.800 1.800 0 0 0 0-3.500zM14 7v10" /></>,
  users: <><circle cx="9" cy="9" r="3.500" /><path d="M3 19c.6-3.500 3-5 6-5s5.400 1.500 6 5M15.500 5.800a3.500 3.500 0 0 1 0 6.400M17.500 14.500c2 .6 3.200 2 3.500 4.500" /></>,
  lock: <><rect x="5" y="10.500" width="14" height="10" rx="3" /><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500" /></>,
  list: <><path d="M5 7h14M5 12h14M5 17h9" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.700 0l2.800-2.800a4 4 0 0 0-5.700-5.700L11 7.300M14 10a4 4 0 0 0-5.700 0L5.500 12.800a4 4 0 0 0 5.700 5.700L13 16.800" /></>,
  tag: <><path d="M4 12l8-8h6l2 2v6l-8 8z" /><circle cx="15.500" cy="8.500" r="1" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M4 7l8 6 8-6" /></>,
  scan: <><path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M4 12h16" /></>,
  qr: <><rect x="4" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500" /><path d="M14 14h6.500v6.500H14zM17 17h.500" /></>,
  card: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10.500h18M16 15.500h1.500" /></>,
  chart: <><path d="M5 20V10M12 20V4M19 20v-7" /></>,
  heart: <><path d="M12 20S4 15 4 9a4.300 4.300 0 0 1 8-2 4.300 4.300 0 0 1 8 2c0 6-8 11-8 11z" /></>,
  star: <><path d="M12 4l2.500 5 5.500.8-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.8z" /></>,
  gift: <><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M3 10h18M12 10v10M12 10S9 4 7 6s2 4 5 4 7 0 5-4-5 4-5 4" /></>,
  image: <><rect x="3.500" y="5" width="17" height="14" rx="3" /><circle cx="9" cy="10" r="1.500" /><path d="M4 17l5-4 4 3 3-2 5 4" /></>,
  mic: <><rect x="9" y="3.500" width="6" height="10" rx="3" /><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M9 21h6" /></>,
  badge: <><circle cx="12" cy="8.500" r="4" /><path d="M4.500 20c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500" /></>,
  vote: <><path d="M4 13v6a1.500 1.500 0 0 0 1.500 1.500h13A1.500 1.500 0 0 0 20 19v-6M8.500 9l3 3 5.500-6.500" /><path d="M4 13h16" /></>,
  wallet: <><path d="M4 7a2 2 0 0 1 2-2h11v4M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2z" /><path d="M16 14h2" /></>,
  download: <><path d="M12 4v11M8 11l4 4 4-4M5 19h14" /></>,
};

const GROUPS: Group[] = [
  {
    id: "f-create",
    chip: "Create",
    title: "Launch your event in minutes",
    heading: "Your event page, live at once",
    preview: {
      label: "Organiser page",
      headline: "One page for your brand",
      lines: ["Flyer, date, venue & tickets", "A link you can share anywhere", "Tools that fit your event type"],
      href: "/organizer/events/create",
      cta: "Create an event",
    },
    features: [
      { title: "Event page", text: "Add your flyer, date, venue & tickets. Your page goes live at once, with a link you can share anywhere.", icon: ICONS.calendar },
      { title: "Tools that fit your event", text: "A party, a concert, a conference & an awards night need different things. Choose one, and you see only the tools it needs.", icon: ICONS.grid },
      { title: "Recurring events", text: "Do you run every week or every month? Set the dates once, and people use the same link for all of them.", icon: ICONS.clock },
      { title: "Your own organiser page", text: "A website for your brand, with all your events in one place.", icon: ICONS.home },
    ],
  },
  {
    id: "f-tickets",
    chip: "Tickets",
    title: "Sell every kind of ticket",
    heading: "Tickets that fit your event",
    preview: {
      label: "Tickets",
      headline: "Choose your ticket",
      lines: ["Free, early bird, regular & VIP", "Group tickets & tables", "Private tickets & codes"],
      href: "/organizer/events/create",
      cta: "Set up tickets",
    },
    features: [
      { title: "Ticket types", text: "Sell free, early bird, regular, VIP & table tickets. You set the price, the quantity & when each one closes.", icon: ICONS.ticket },
      { title: "Group tickets", text: "Friends buy together at one price, and each person gets their own QR code.", icon: ICONS.users },
      { title: "Private tickets", text: "Keep some tickets for selected people, with a password, a private link or a school or company email.", icon: ICONS.lock },
      { title: "Pre-sale list & waitlist", text: "Collect buyers before tickets open. When you sell out, the waitlist catches everybody who still wants to come.", icon: ICONS.list },
    ],
  },
  {
    id: "f-promote",
    chip: "Promote",
    title: "Get more people to buy",
    heading: "Know what each link brings",
    preview: {
      label: "Promotions",
      headline: "Share one link everywhere",
      lines: ["Tracking links for every channel", "Promoters & discount codes", "Email campaigns & reminders"],
      href: "/organizer/events",
      cta: "Promote an event",
    },
    features: [
      { title: "Tracking links", text: "Use a different link for WhatsApp, Instagram & each promoter. You see which one sells, so you know what to do more of.", icon: ICONS.link },
      { title: "Promoters & discount codes", text: "Let people sell for you & earn on each ticket, or give buyers a code to pay less. We track every sale.", icon: ICONS.tag },
      { title: "Email marketing", text: "Email past buyers, followers or your own list, and see how many tickets each email sold.", icon: ICONS.mail },
      { title: "Abandoned checkouts", text: "When somebody stops before paying, we remind them & ask why. You see the reasons, and what to fix.", icon: ICONS.clock },
    ],
  },
  {
    id: "f-event-day",
    chip: "Event day",
    title: "Check people in without stress",
    heading: "PassControl at the door",
    preview: {
      label: "PassControl",
      headline: "Checked in. No internet needed.",
      lines: ["Scan with any phone", "One ticket cannot enter twice", "Live attendance & scanner status"],
      href: "/organizer/passcontrol",
      cta: "Open PassControl",
    },
    features: [
      { title: "PassControl", text: "Scan with any phone. It works without internet, and one ticket cannot enter twice.", icon: ICONS.scan },
      { title: "Self check-in", text: "Put one QR poster at the entrance. Attendees scan it & check themselves in, so the queue moves faster.", icon: ICONS.qr },
      { title: "Sell at the door", text: "People without a ticket pay at the entrance by card, transfer or USSD, and go in.", icon: ICONS.card },
      { title: "Live attendance", text: "See how many people have arrived, how many are still coming, and what each scanner is doing.", icon: ICONS.users },
    ],
  },
  {
    id: "f-community",
    chip: "Community",
    title: "Turn attendees into regulars",
    heading: "Your crowd, after the event",
    preview: {
      label: "Community",
      headline: "Keep them coming back",
      lines: ["Meet people going to the same event", "Rewards for regular attendees", "Photos from everybody after"],
      href: "/features#f-community",
      cta: "See what's coming",
    },
    features: [
      { title: "Circle Match", text: "Helps attendees meet each other. They connect before the event, chat, and find each other at the venue.", icon: ICONS.heart },
      { title: "Circle Score", text: "Loyalty points for attendees. They earn them each time they attend, so you know who your most loyal people are.", icon: ICONS.star },
      { title: "Rewards", text: "Give your regulars a reason to return: early tickets, a free drink, or anything you choose.", icon: ICONS.gift },
      { title: "Event gallery", text: "Attendees add their photos & videos in one place. You approve each one, and use them to sell your next event.", icon: ICONS.image },
    ],
  },
  {
    id: "f-conferences",
    chip: "Conferences",
    title: "Run a full conference in one place",
    heading: "A conference that runs itself",
    preview: {
      label: "Conference",
      headline: "Programme, speakers & sessions",
      lines: ["Days, rooms & sessions", "Live questions on the big screen", "Badges & certificates"],
      href: "/organizer/events/create",
      cta: "Create an event",
    },
    features: [
      { title: "Programme & speakers", text: "Publish days, rooms & sessions. Speakers use a private link to add their own photo, bio & slides.", icon: ICONS.calendar },
      { title: "Live questions & polls", text: "Attendees ask & vote from their phones. The best questions show on the big screen in the hall.", icon: ICONS.mic },
      { title: "Badges & certificates", text: "Print name badges, register walk-ins, and send a certificate to everybody who attended.", icon: ICONS.badge },
      { title: "Sponsors", text: "Show their logos on your page & on the big screen, and tell them how many people opened each one.", icon: ICONS.star },
    ],
  },
  {
    id: "f-voting",
    chip: "Voting",
    title: "Run awards, pageants & contests",
    heading: "Voting that pays",
    preview: {
      label: "Voting",
      headline: "Awards, pageants & polls",
      lines: ["Paid or free voting", "Nominations & nominee pages", "Withdraw while voting is on"],
      href: "/voting",
      cta: "Explore voting",
    },
    features: [
      { title: "Paid or free voting", text: "Set the price of a vote, or make it free. Votes count as soon as the payment is confirmed.", icon: ICONS.vote },
      { title: "Nominations", text: "People nominate themselves or somebody else. You check the entries, then open voting.", icon: ICONS.users },
      { title: "Nominee pages & flyers", text: "Each nominee gets a voting link & a flyer to share, so they bring their own supporters.", icon: ICONS.image },
      { title: "Withdraw while voting is on", text: "Your vote money is ready after each sale. You do not have to wait for the contest to end.", icon: ICONS.wallet },
    ],
  },
  {
    id: "f-money-and-insights",
    chip: "Money & insights",
    title: "Get paid, and know what works",
    heading: "Your money, ready when you are",
    preview: {
      label: "Wallet & insights",
      headline: "Withdraw any time",
      lines: ["Available after each sale", "Sales, visits & sources", "Download attendees & orders"],
      href: "/pricing",
      cta: "See pricing",
    },
    features: [
      { title: "Event Insights", text: "Your sales report. See where buyers came from, why others did not buy, the best time to post & what to do next.", icon: ICONS.chart },
      { title: "Circle AI", text: "Your assistant. Ask about your sales, or tell it to add a ticket, create a code or write an email. It asks before it acts.", icon: ICONS.mic },
      { title: "Withdraw any time", text: "Your ticket & vote money is ready after each sale. Send it to your bank whenever you want.", icon: ICONS.wallet },
      { title: "Reports & downloads", text: "Download your attendees, orders & payments as a file, whenever you need them.", icon: ICONS.download },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="cp-public">
      <main tabIndex={-1} className="pgin">
        <div className="w c" style={{ paddingTop: "clamp(40px,5vw,72px)" }}>
          <h1>Everything you need<br />to sell out &amp; run your event</h1>
          <p className="lead mt12">
            Create your page, sell tickets, promote, check people in &amp; get paid. It all comes with your free account.
          </p>
        </div>

        <div className="fc6">
          <div className="scx">
            {GROUPS.map((group) => (
              <a key={group.id} className="ch" href={`#${group.id}`}>{group.chip}</a>
            ))}
          </div>
        </div>

        <div id="fbd">
          {GROUPS.map((group, index) => (
            <section key={group.id} className={`w fs6 f8 ${index % 2 === 1 ? "alt" : ""}`} id={group.id}>
              <div className="fv6">
                <div>
                  <div className="scr">
                    <div className="row sb">
                      <span className="tag">{group.preview.label}</span>
                      <span className="av" style={{ width: 44, height: 44, borderRadius: 14, background: "var(--in)", color: "#fff" }}>
                        <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                      </span>
                    </div>
                    <h3 className="mt16">{group.preview.headline}</h3>
                    <div className="col g12 mt16">
                      {group.preview.lines.map((line) => (
                        <div key={line} className="row" style={{ borderBottom: "1px solid var(--ln)", paddingBottom: 10 }}>
                          <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 18, height: 18, color: "var(--in)" }}><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                          <span className="sm">{line}</span>
                        </div>
                      ))}
                    </div>
                    <Link className="bt s mt24" href={group.preview.href}>{group.preview.cta}</Link>
                  </div>
                </div>
              </div>

              <div className="fx6">
                <h2>{group.title}</h2>
                <div className="fg6 mt24">
                  {group.features.map((feature) => (
                    <div key={feature.title}>
                      <span>
                        <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{feature.icon}</svg>
                      </span>
                      <div>
                        <h3>{feature.title}</h3>
                        <p>{feature.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ))}
        </div>

        <section className="w" style={{ paddingBottom: 90 }}>
          <div className="fin">
            <h2>Ready when you are</h2>
            <p className="lead mt12" style={{ color: "var(--t2)" }}>
              Free events cost nothing. 5% on paid tickets, 7% on paid votes.
            </p>
            <div className="row wrap mt32" style={{ justifyContent: "center" }}>
              <Link className="bt wh lg" href="/organizer/events/create">Create event</Link>
              <Link className="bt gl lg" href="/pricing">See pricing</Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
