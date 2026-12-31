import type { Metadata } from "next";
import Link from "next/link";
import { SOCIAL_LINKS, SUPPORT_EMAIL, WHATSAPP_URL } from "@/lib/constants";

export const metadata: Metadata = {
  title: "About us",
  description: "CirclePass brings people closer to the experience. One platform for every kind of event.",
};

const WHAT_WE_DO = [
  {
    title: "Sell tickets",
    text: "Free & paid tickets, promoters and discount codes, with every sale tracked.",
    icon: <><path d="M4 7h16v3.500a1.800 1.800 0 0 0 0 3.500V17H4v-3a1.800 1.800 0 0 0 0-3.500zM14 7v10" /></>,
  },
  {
    title: "Run voting",
    text: "Awards, pageants, polls & nominations, with a page and a link for every contestant.",
    icon: <><path d="M4 13v6a1.500 1.500 0 0 0 1.500 1.500h13A1.500 1.500 0 0 0 20 19v-6M8.500 9l3 3 5.500-6.500" /><path d="M4 13h16" /></>,
  },
  {
    title: "Run conferences",
    text: "Programme, speakers, live questions, badges & a screen for the hall.",
    icon: <><rect x="3.500" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 3v4M16 3v4" /></>,
  },
  {
    title: "Manage the door",
    text: "Quick QR check-in that works even without internet.",
    icon: <><path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M4 12h16" /></>,
  },
  {
    title: "Get paid",
    text: "Withdraw your earnings when you want. No 24-hour wait.",
    icon: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10.500h18M16 15.500h1.500" /></>,
  },
  {
    title: "Understand your audience",
    text: "See who comes, what works, and what to do next.",
    icon: <><circle cx="9" cy="9" r="3.500" /><path d="M3 19c.6-3.500 3-5 6-5s5.400 1.500 6 5M15.500 5.800a3.500 3.500 0 0 1 0 6.400M17.500 14.500c2 .6 3.200 2 3.500 4.500" /></>,
  },
  {
    title: "Build your brand",
    text: "Your own organiser page, with your name, logo & events.",
    icon: <><path d="M12 4l2.500 5 5.500.8-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.8z" /></>,
  },
];

const BELIEVE = [
  { img: "/media/desk.jpg", title: "Simple by design", text: "If it needs a manual, we have not finished it." },
  { img: "/media/red.jpg", title: "Built for everyone", text: "Organisers, attendees, contestants & voters all make an event what it is." },
  { img: "/media/wrist.jpg", title: "Your money is yours", text: "You sold it. You can withdraw it, any time." },
  { img: "/media/djback.jpg", title: "The door must never stop", text: "Bad network is normal. Our scanner works without it." },
];

export default function AboutUsPage() {
  return (
    <div className="cp-public">
      <main tabIndex={-1} className="pgin">
        <section className="w c" style={{ paddingTop: "clamp(48px,7vw,96px)" }}>
          <h1 style={{ maxWidth: "15ch", marginInline: "auto", fontSize: "clamp(42px,6.4vw,92px)", letterSpacing: "-.052em", lineHeight: ".96" }}>
            We bring people closer to the experience.
          </h1>
        </section>

        <section className="w mt48">
          <div className="vid">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img style={{ width: "100%", height: "100%", objectFit: "cover" }} src="/media/crowd.jpg" alt="A crowd at an event" loading="eager" />
          </div>
        </section>

        <section className="w sec">
          <div className="nar" style={{ maxWidth: 820 }}>
            <h2>Running an event should not take five different apps.</h2>
            <p className="lead mt24">
              A party needs one app, a conference needs another, and voting needs one more. Organisers jump between all of them, and still have to chase their money.
            </p>
            <p className="lead mt16" style={{ color: "var(--ink)" }}>
              CirclePass is one platform for every kind of event. Organisers focus on the day, and everyone else enjoys it.
            </p>
          </div>
        </section>

        <section className="w" style={{ paddingBottom: "clamp(56px,7vw,110px)" }}>
          <div className="hd rv vi" style={{ transition: "none" }}>
            <h2>What we do</h2>
          </div>
          <div className="g3 st6 ab13">
            {WHAT_WE_DO.map((item) => (
              <div key={item.title} className="rv vi" style={{ transition: "none" }}>
                <span className="av" style={{ borderRadius: 16, width: 54, height: 54 }}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{item.icon}</svg>
                </span>
                <h3 className="mt16">{item.title}</h3>
                <p className="mu mt8">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="w">
          <div className="hd rv vi" style={{ transition: "none" }}>
            <h2>What we believe</h2>
          </div>
          <div className="g2 st">
            {BELIEVE.map((item) => (
              <div key={item.title} style={{ position: "relative", borderRadius: 28, overflow: "hidden", aspectRatio: "16 / 11" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img style={{ width: "100%", height: "100%", objectFit: "cover" }} src={item.img} alt="" loading="lazy" />
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(#100e2400 30%,#100e24e8)", color: "#fff", padding: "clamp(18px,2.4vw,32px)", display: "flex", flexDirection: "column", justifyContent: "end" }}>
                  <h3 style={{ fontSize: "clamp(24px,2.3vw,32px)" }}>{item.title}</h3>
                  <p className="mt8">{item.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="w sec">
          <div className="fin rv vi" style={{ transition: "none" }}>
            <svg className="rings" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff" strokeWidth="54" opacity="0.1" aria-hidden="true">
              <circle cx="600" cy="300" r="170" />
              <circle cx="600" cy="300" r="300" />
              <circle cx="600" cy="300" r="430" />
              <circle cx="600" cy="300" r="560" />
              <circle cx="600" cy="300" r="690" />
            </svg>
            <h2>Your next event starts here.</h2>
            <div className="row wrap mt32" style={{ justifyContent: "center" }}>
              <Link className="bt wh lg" href="/events">Find events</Link>
              <Link className="bt gl lg" href="/organizer/events/create">Create an event</Link>
            </div>
          </div>
        </section>

        <section id="contact" className="w" style={{ paddingBottom: 90 }}>
          <div className="bx tin" style={{ borderRadius: 28, padding: "clamp(22px,3vw,36px)" }}>
            <div className="row sb wrap">
              <div>
                <h3>Contact us</h3>
                <p className="mu mt4">We will reply as soon as possible.</p>
              </div>
              <div className="row wrap">
                <a className="bt s" href={`mailto:${SUPPORT_EMAIL}`}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M4 7l8 6 8-6" /></svg>
                  {SUPPORT_EMAIL}
                </a>
                <a className="bt s" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.500h16v11H10L5.500 20v-3.500H4z" /></svg>
                  Chat on WhatsApp
                </a>
                <a className="ib o" href={SOCIAL_LINKS.instagram} target="_blank" rel="noopener noreferrer" aria-label="CirclePass on Instagram">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5" /><circle cx="12" cy="12" r="3.500" /><circle cx="17" cy="7" r="1" /></svg>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
