"use client";

import { useState } from "react";
import Link from "next/link";

const STEPS = [
  { n: "1", title: "Create", text: "Choose your kind of event, then add the details, tickets & flyer." },
  { n: "2", title: "Share", text: "Share one link on WhatsApp, Instagram & by email, and see which one sells." },
  { n: "3", title: "Get paid", text: "Your money is ready after each sale. Withdraw whenever you want." },
];

const DO = [
  {
    title: "Sell tickets",
    text: "Free, early bird, regular, VIP, tables & groups. Share one link, and see who bought & where they came from.",
    preview: { label: "One link. Every ticket.", lines: ["Free tickets cost nothing", "Cards, transfer & USSD", "Tables, groups & VIP"] },
  },
  {
    title: "Run voting & nominations",
    text: "Awards, pageants, polls & nominations are coming next. Leave your email on the coming page and we will tell you when it opens.",
    preview: { label: "Voting is coming", lines: ["Awards & pageants", "Polls & nominations", "Nominee pages & flyers"] },
  },
  {
    title: "Get paid the same day",
    text: "Your ticket money is ready after each sale. Withdraw whenever you want.",
    preview: { label: "Your wallet", lines: ["Available after each sale", "Withdraw any time", "Full payout history"] },
  },
  {
    title: "Check people in",
    text: "PassControl scans with any phone, works without internet, and admits each ticket only once.",
    preview: { label: "PassControl", lines: ["Scan with any phone", "Works offline", "One ticket, one entry"] },
  },
  {
    title: "Know what sells",
    text: "Real visits, ticket sales, sources and check-ins in one report so you know what to do next.",
    preview: { label: "Event Insights", lines: ["Visits & sources", "Sales by ticket type", "Check-in numbers"] },
  },
];

const KINDS = [
  {
    id: "parties",
    label: "Parties",
    title: "Fill the room",
    text: "Club nights, birthdays, day parties & comedy.",
    points: ["Tables, VIP & group tickets", "Promoters who earn on each sale", "A page that matches your flyer", "Photos from everybody after"],
    cta: "Create a party",
    href: "/organizer/events/create",
  },
  {
    id: "concerts",
    label: "Concerts",
    title: "Sell out the show",
    text: "Concerts, festivals & live shows.",
    points: ["A pre-sale list before tickets open", "Early bird, Regular & VIP", "A waitlist for when it sells out", "Fast scanning, even without internet"],
    cta: "Create a concert",
    href: "/organizer/events/create",
  },
  {
    id: "conferences",
    label: "Conferences",
    title: "Run every room",
    text: "Summits, seminars, classes & tech events.",
    points: ["Programme, speakers & workshops", "Live questions on the big screen", "Name badges & certificates", "People meet by what they do"],
    cta: "Create a conference",
    href: "/organizer/events/create",
  },
  {
    id: "community",
    label: "Community",
    title: "Keep them coming back",
    text: "Run clubs, meetups, sports & faith events.",
    points: ["Same link for every date", "See who really shows up", "Rewards for regular attendees", "Photos from everybody after"],
    cta: "Create an event",
    href: "/organizer/events/create",
  },
  {
    id: "awards",
    label: "Awards",
    title: "Let the audience vote",
    text: "Awards, pageants & contests, with a page for every nominee.",
    points: ["Free or paid voting", "A page & link for every nominee", "Live results on the big screen", "Withdraw while voting is open"],
    cta: "Voting is coming",
    href: "/coming-soon",
  },
];

export function HowItWorksClient() {
  const [openDo, setOpenDo] = useState(0);
  const [kind, setKind] = useState(KINDS[0].id);

  const activeDo = DO[openDo];
  const activeKind = KINDS.find((item) => item.id === kind) || KINDS[0];

  return (
    <main tabIndex={-1} className="pgin">
      <section className="w c" style={{ paddingTop: "clamp(48px,7vw,96px)" }}>
        <h1 style={{ fontSize: "clamp(46px,7.4vw,112px)", letterSpacing: "-.047em", lineHeight: ".95" }}>
          Sell out.<br />Run the day.<br />Get paid.
        </h1>
        <p className="lead mt24">
          Sell tickets, run votes, check people in &amp; withdraw your money, all in one place.
        </p>
        <div className="row wrap mt24" style={{ justifyContent: "center" }}>
          <Link className="bt lg" href="/organizer/events/create">Create an event</Link>
          <Link className="bt w2 lg" href="/coming-soon">Create a vote</Link>
        </div>
      </section>

      <section className="w sec">
        <div className="g3">
          {STEPS.map((step) => (
            <div key={step.n} style={{ borderTop: "3px solid var(--in)", paddingTop: 20 }}>
              <p style={{ fontSize: 64, fontWeight: 650, letterSpacing: "-.06em", lineHeight: 1, color: "var(--in)" }}>{step.n}</p>
              <h3 className="mt16" style={{ fontSize: 28 }}>{step.title}</h3>
              <p className="mu mt8">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="w">
        <div className="bx tin" style={{ borderRadius: 34, padding: "clamp(24px,4.6vw,68px)" }}>
          <div className="two" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: "clamp(28px,5vw,80px)", alignItems: "center" }}>
            <div className="ac">
              <h2 style={{ marginBottom: 18 }}>What you can do on CirclePass</h2>
              {DO.map((item, index) => (
                <div key={item.title} className={openDo === index ? "on" : ""} style={{ borderColor: "#dad7fb" }}>
                  <button type="button" aria-expanded={openDo === index} onClick={() => setOpenDo(index)}>
                    {item.title}
                    <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                  {openDo === index && <p>{item.text}</p>}
                </div>
              ))}
            </div>

            <div style={{ display: "grid", placeItems: "center", minHeight: 360 }}>
              <div className="scr" style={{ maxWidth: 400 }}>
                <span className="av" style={{ width: 50, height: 50, background: "var(--in)", color: "#fff", borderRadius: 16 }}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                </span>
                <h3 className="mt16">{activeDo.preview.label}</h3>
                <div className="col g12 mt16">
                  {activeDo.preview.lines.map((line) => (
                    <div key={line} className="row">
                      <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 18, height: 18, color: "var(--in)" }}><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                      <span>{line}</span>
                    </div>
                  ))}
                </div>
                <Link className="bt s mt24" href={openDo === 1 ? "/coming-soon" : "/organizer/events/create"}>
                  {openDo === 1 ? "Voting is coming" : "Create an event"}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="w sec k13" id="k13">
        <div className="hd">
          <h2 className="say s24">One platform. Every kind of event.</h2>
          <p className="lead">The page, the tools &amp; the words change to fit.</p>
        </div>

        <div className="scx kt13" role="tablist">
          {KINDS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={kind === item.id}
              className={`ch ${kind === item.id ? "on" : ""}`}
              onClick={() => setKind(item.id)}
            >
              <i />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="ks21">
          <div className="kb13 kn21 on" role="tabpanel" aria-label={activeKind.label}>
            <div className="kx13">
              <h3>{activeKind.title}</h3>
              <p className="mu mt8">{activeKind.text}</p>
              <ul>
                {activeKind.points.map((point) => (
                  <li key={point}>
                    <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                    {point}
                  </li>
                ))}
              </ul>
              <Link className="bt" href={activeKind.href}>{activeKind.cta}</Link>
            </div>
            <div className="kv13">
              <div className="scr" style={{ maxWidth: 420 }}>
                <div className="row sb">
                  <span className="tag">CirclePass</span>
                  <span className="tag">{activeKind.label}</span>
                </div>
                <h3 className="mt16">{activeKind.title}</h3>
                <p className="mu sm mt8">{activeKind.text}</p>
                <div className="col g8 mt16">
                  {activeKind.points.slice(0, 3).map((point) => (
                    <div key={point} className="row sb" style={{ borderBottom: "1px solid var(--ln)", paddingBottom: 8 }}>
                      <span className="sm">{point}</span>
                      <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 18, height: 18, color: "var(--in)" }}><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="w" style={{ paddingBottom: 110 }}>
        <div className="fin">
          <h2>Ready to run your next event?</h2>
          <div className="row wrap mt32" style={{ justifyContent: "center" }}>
            <Link className="bt wh lg" href="/organizer/events/create">Create an event</Link>
            <Link className="bt gl lg" href="/pricing">See pricing</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
