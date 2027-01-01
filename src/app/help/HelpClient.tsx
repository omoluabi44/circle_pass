"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { WHATSAPP_URL } from "@/lib/constants";

type Guide = { title: string; body: string[]; href?: string; hrefLabel?: string };

const GUIDES: Guide[] = [
  {
    title: "Set up your first event",
    body: [
      "Create a free CirclePass account or sign in, then open Create event.",
      "Add the event name, date, venue and a ticket with its price and quantity. Save the draft at any time.",
      "Publish the event, copy your event link and share it. Free events cost nothing; paid tickets carry a 5% fee.",
    ],
    href: "/organizer/events/create",
    hrefLabel: "Create an event",
  },
  {
    title: "Open the door",
    body: [
      "Open PassControl on any phone from your organiser dashboard.",
      "Scan the QR code on each ticket. The first scan admits the ticket and marks it used, so the same code cannot enter twice.",
      "The list stays on the phone so scanning keeps working when the network is weak or off.",
    ],
    href: "/organizer/passcontrol",
    hrefLabel: "Open PassControl",
  },
  {
    title: "Withdraw your money",
    body: [
      "Paid ticket money appears in your Wallet after each completed sale.",
      "Add your bank details, enter the amount you want and request a withdrawal.",
      "You can track every withdrawal and its status in Wallet & payouts.",
    ],
    href: "/organizer/wallet",
    hrefLabel: "Open Wallet",
  },
  {
    title: "Run a vote",
    body: [
      "Open Voting to join a contest, vote for your favourite or nominate someone. Organisers create contests from Voting in the organiser dashboard.",
      "Each person gets one free vote in a category. Paid votes count only after Paystack payment is confirmed by CirclePass.",
    ],
    href: "/voting",
    hrefLabel: "Open Voting",
  },
  {
    title: "Sell with promoters",
    body: [
      "Open your event and go to Promoters to create an invite link and code for each promoter.",
      "Promoters share their link. Sales made with it are tracked to them automatically.",
      "See each promoter's sales, commission and payout status from the same page.",
    ],
    href: "/organizer/promoters",
    hrefLabel: "Open Promoters",
  },
];

const FAQS = [
  { q: "How do I get my ticket?", a: "It comes to your email as soon as you pay. Free tickets are issued immediately. You can also open it any time under My tickets or Find my ticket." },
  { q: "When can I withdraw?", a: "Paid ticket money is available in your Wallet after each sale. Request a withdrawal to your verified bank account at any time." },
  { q: "Who pays the fee?", a: "The organiser chooses per event. You can absorb the 5% fee yourself or pass it to buyers, and buyers always see it before paying." },
  { q: "Do I need internet at the door?", a: "PassControl keeps the attendee list on your phone, so you can scan without internet and sync scans when the connection returns." },
  { q: "Are paid votes final?", a: "Voting and paid votes are coming in the next release. When live, paid votes will count once payment is confirmed and will be final unless a contest is cancelled or you are charged twice." },
  { q: "Does my event need approval?", a: "No. Events are screened automatically for safety checks, but you can publish your event and share it straight away." },
];

export function HelpClient() {
  const { data: session, status } = useSession();
  const [openGuide, setOpenGuide] = useState<Guide | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [issueType, setIssueType] = useState("Payment");
  const [email, setEmail] = useState("");
  const [description, setDescription] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);

  const updateRail = () => {
    const el = railRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setProgress(max > 0 ? el.scrollLeft / max : 0);
  };

  const scrollRail = (direction: number) => {
    railRef.current?.scrollBy({ left: direction * 280, behavior: "smooth" });
  };

  const submitReport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    if (status !== "authenticated" || !session?.accessToken) {
      setResult({ ok: false, text: "Sign in first so we can reply to you and keep the report under your account." });
      return;
    }
    if (!description.trim()) {
      setResult({ ok: false, text: "Tell us what happened." });
      return;
    }
    setSending(true);
    setResult(null);
    try {
      const res = await fetch(`${API_URL}/support-tickets/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({
          issue_type: issueType,
          description: description.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResult({ ok: false, text: data.detail || "Could not send your report. Try again." });
        return;
      }
      setResult({ ok: true, text: "Report sent. Our team will reply to your account email." });
      setDescription("");
    } catch {
      setResult({ ok: false, text: "Can't reach CirclePass right now. Check your connection." });
    } finally {
      setSending(false);
    }
  };

  return (
    <main tabIndex={-1} className="pgin">
      <div className="w" style={{ paddingBlock: "clamp(44px,6vw,80px) 110px", maxWidth: 860 }}>
        <h1 className="c">How can we help?</h1>
        <h2 className="c mt32" style={{ fontSize: 26 }}>Guides</h2>

        <div className="rail gd5 mt16" ref={railRef} onScroll={updateRail}>
          {GUIDES.map((guide) => (
            <button key={guide.title} type="button" className="bx tin" onClick={() => setOpenGuide(guide)}>
              <h3>{guide.title}</h3>
              <span className="lk mt12">
                Read
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </span>
            </button>
          ))}
        </div>

        <div className="rnv">
          <button type="button" className="ib o" aria-label="Back" disabled={progress <= 0.01} onClick={() => scrollRail(-1)}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
          </button>
          <span className="rpg"><i style={{ width: `${Math.max(8, progress * 100)}%`, left: 0 }} /></span>
          <button type="button" className="ib o" aria-label="Next" disabled={progress >= 0.99} onClick={() => scrollRail(1)}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </div>

        <div className="ac mt32">
          {FAQS.map((faq, index) => (
            <div key={faq.q} className={openFaq === index ? "on" : ""}>
              <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}>
                {faq.q}
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </button>
              {openFaq === index && <p style={{ paddingBottom: 18 }}>{faq.a}</p>}
            </div>
          ))}
        </div>

        <form className="bx mt48" style={{ borderRadius: 28 }} onSubmit={submitReport}>
          <h3>Report a problem</h3>
          <div className="g2 st mt16">
            <label className="f">
              <span>About</span>
              <select className="in" value={issueType} onChange={(event) => setIssueType(event.target.value)}>
                <option>Payment</option>
                <option>Ticket</option>
                <option>Scanner</option>
                <option>Withdrawal</option>
                <option>Voting</option>
                <option>Something else</option>
              </select>
            </label>
            <label className="f">
              <span>Your email</span>
              <input
                className="in"
                type="email"
                value={session?.user?.email || email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@email.com"
                readOnly={!!session?.user?.email}
              />
            </label>
          </div>
          <div className="mt16">
            <label className="f">
              <span>What happened?</span>
              <textarea
                className="in"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Tell us as much as you can"
              />
            </label>
          </div>
          {result && (
            <p className="sm mt12" role="status" style={{ color: result.ok ? "var(--ok)" : "var(--no)" }}>
              {result.text}
              {!result.ok && status !== "authenticated" && (
                <> <Link href="/login?callbackUrl=/help" style={{ color: "var(--in)", fontWeight: 600 }}>Sign in</Link></>
              )}
            </p>
          )}
          <button type="submit" className="bt mt16" disabled={sending}>
            {sending ? "Sending…" : "Send"}
          </button>
        </form>

        <div className="bx tin mt48 row sb wrap" style={{ padding: 28 }}>
          <div>
            <h3>Contact us</h3>
            <p className="mu mt4">We will reply as soon as possible.</p>
          </div>
          <a className="bt" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" stroke="none" transform="translate(1.700 1.700) scale(.858)" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
            </svg>
            Chat on WhatsApp
          </a>
        </div>
      </div>

      {openGuide && (
        <div className="ov" role="dialog" aria-modal="true" aria-label={openGuide.title} onClick={() => setOpenGuide(null)}>
          <div className="sh1" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setOpenGuide(null)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>{openGuide.title}</h2>
            <div className="mt16 col g12">
              {openGuide.body.map((line) => <p key={line} className="mu">{line}</p>)}
            </div>
            {openGuide.href && (
              <Link className="bt mt24" href={openGuide.href} onClick={() => setOpenGuide(null)}>
                {openGuide.hrefLabel || "Open"}
              </Link>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
