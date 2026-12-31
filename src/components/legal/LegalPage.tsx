"use client";

import { useState } from "react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

const LEGAL_VERSION = "2026-12";

type LegalLine = { title: string; body: string };

const TERMS: LegalLine[] = [
  {
    title: "Who we are",
    body: "CirclePass is an event technology platform operated by BIG CIRCLE BG, a business registered in Nigeria. By using CirclePass you agree to these terms.",
  },
  {
    title: "Accounts and eligibility",
    body: "Provide accurate information and keep your account details secure. Users under 18 need any legally required parental or guardian consent. Organisers and payout recipients must be at least 18. Fraud, fake tickets, unauthorised transactions and attempts to compromise the platform are prohibited.",
  },
  {
    title: "Events and organisers",
    body: "Organisers are responsible for accurate event information, necessary permissions, event delivery, entry conditions and communicating cancellations or changes. CirclePass provides the platform but does not guarantee the delivery or quality of events organised by third parties.",
  },
  {
    title: "Tickets & fees",
    body: "CirclePass charges 5% on paid tickets and 7% on each paid vote and paid nomination. The organiser chooses who pays it. Any amount added for you shows before payment. Ticket prices and applicable charges are displayed before checkout, and purchases are confirmed only after successful payment.",
  },
  {
    title: "If an event is cancelled",
    body: "If an organiser cancels an event or a paid contest, everyone who paid is entitled to get back the full amount they paid. The organiser is responsible for funding every refund, including fees. We pause the organiser’s withdrawals until all refunds are complete. If an event moves to a new date, ticket holders may ask for a refund within 7 days of the notice. In every other case the refund policy on the event page applies.",
  },
  {
    title: "Organisers, imported contacts and teams",
    body: "Organisers must have the necessary permission and a lawful basis before importing, uploading or messaging any contacts, email lists, phone numbers or attendee details, and must comply with the Nigeria Data Protection Act 2023 and applicable marketing rules. Organisers are responsible for the actions of their team members, co-hosts, scanners, promoters, affiliates and anyone given access to their event or private links.",
  },
  {
    title: "Voting & nominations",
    body: "Organisers create and run contests. CirclePass does not judge or choose winners. A paid vote counts when payment is confirmed. Paid votes and paid nominations are final, unless the contest is cancelled or you are charged twice by mistake. A contestant under 18 needs the permission of a parent or guardian.",
  },
  {
    title: "Circle Match",
    body: "It helps people going to the same event meet. It is not a dating service. You must be 18 or older and have a ticket. You choose to join, and can leave any time. We do not check who people are, so meet in a public part of the venue, and report anybody who makes you uncomfortable. Do not harass, deceive or sell to people. We may remove anybody who does. We are not responsible for what people agree or do when they meet, except where the law says we are.",
  },
  {
    title: "Circle Score",
    body: "Points show how active you are. They are not money, and cannot be sold or exchanged. Organisers choose and give their own perks, which can change or run out. We remove points only for a mistake, a refund, a fake or cheating. Your score is never used to refuse you entry or raise your price. We give 14 days’ notice before a level gives you less.",
  },
  {
    title: "Conferences",
    body: "The organiser runs the conference and is responsible for the programme, speakers, venue and safety. Sessions can change. A certificate only shows that you attended. The organiser must say before the event if it will be recorded.",
  },
  {
    title: "Circle AI",
    body: "Circle AI is a computer assistant and can make mistakes. Nothing is published, sent, paid, refunded or deleted until you approve it. Once you approve, it counts as your own action. Its ideas are not legal, tax, financial or safety advice, and do not promise sales. You can always ask for a person.",
  },
  {
    title: "Photos & flyers",
    body: "Upload only what you made or have permission to use. A nominee must agree to their flyer, and a parent must agree to a photo of a child. Nothing violent, hateful, sexual or private. It stays yours, and you allow us to store, resize and show it on CirclePass and its shared links. We ask you before using it in a paid advert. Anybody can ask us to remove a photo of them.",
  },
  {
    title: "Organisers & attendee details",
    body: "By publishing an event, you agree to collect only what you need, use it only for that event unless the person agreed to more, keep it safe, and delete it when you no longer need it. Do not ask for bank details or identity numbers. Ask about health only for access or food needs a person chooses to share. Import only people you are allowed to contact.",
  },
  {
    title: "Ambassadors & promoters",
    body: "Ambassadors must be 18 or older, and we may accept or decline an application. They earn on tickets sold by organisers they bring, for 6 months from the day the organiser signs up. Promoters earn on tickets, not votes. If a ticket is refunded after they were paid, it comes off their next payment.",
  },
  {
    title: "Tickets, privacy and intellectual property",
    body: "Users must keep digital tickets secure and comply with the stated entry conditions. Invalid, duplicated, cancelled or refunded tickets may be rejected. CirclePass’s branding, software and platform materials belong to BIG CIRCLE BG or their respective owners. Users retain ownership of content they submit but grant CirclePass permission to use it as reasonably necessary to operate and promote the platform and relevant events.",
  },
  {
    title: "Liability, disputes and contact",
    body: "We may restrict access to CirclePass for breaches of these terms, suspected fraud, security concerns or legal requirements. We aim to maintain a reliable service but cannot guarantee uninterrupted access. To the extent permitted by law, we are not responsible for an independent organiser’s failure to deliver an event or for third-party actions. These terms are governed by the laws of the Federal Republic of Nigeria. Questions can be sent to support@thecirclepass.com.",
  },
];

const PRIVACY: LegalLine[] = [
  {
    title: "Who we are",
    body: "CirclePass is operated by BIG CIRCLE BG, a business registered in Nigeria. This policy explains how we collect, use, share and protect personal information when you use CirclePass.",
  },
  {
    title: "Information we collect",
    body: "We may collect your name, email address, phone number, account details, ticket purchases, event activity, payment references and payment status. We may also collect verification documents from organisers, information you provide when contacting support, and device or usage information where applicable.",
  },
  {
    title: "How we use and share information",
    body: "We use your information to manage accounts, process ticket purchases and payments, issue digital tickets, support QR check-in through PassControl, help organisers manage events, provide customer support, improve security, prevent fraud and meet legal obligations. We share buyer payment data with Paystack to process ticket payments securely. We may share relevant information with event organisers, other technology providers and authorities where required or permitted by law. We do not sell your personal information.",
  },
  {
    title: "Cookies, tracking and analytics",
    body: "We use cookies and similar technologies to maintain sessions, remember preferences, support security and improve our services, with a cookie notice shown on your first visit in line with the Nigeria Data Protection Act 2023. We use an anonymous first-party visitor ID (stored for up to 12 months) and record aggregated interaction events such as event page views, ticket selection, checkout steps, shares, saves and completed purchases. Organisers only see aggregated totals and percentages, never the identity of an individual visitor. You can manage cookies through your browser settings.",
  },
  {
    title: "Marketing and feedback",
    body: "Where you provide a phone number, we use a standard international format so we can contact you about your tickets, account and events, and about CirclePass updates where you have opted in or where the law permits. Marketing messages can be stopped at any time using the unsubscribe link in an email or by contacting support. Service messages about tickets you bought, check-in confirmation and security notices are not marketing and will still be sent. If you send feedback, a support request, an event message or a waitlist request, we store that content and your contact details so we can respond and improve the service.",
  },
  {
    title: "Photos, flyers and content",
    body: "When you upload a gallery image, profile photo, flyer or organiser logo, we store and display it as part of the event or profile you choose. You should upload only what you made or have permission to use.",
  },
  {
    title: "Security and data retention",
    body: "You can request deletion of your account and personal data from your Profile page or by emailing support@thecirclepass.com. We may retain transaction records where required by law. We use reasonable measures to protect personal information and retain it only for as long as reasonably necessary to provide our services, meet legal obligations, maintain records and resolve disputes. No system can be guaranteed completely secure.",
  },
  {
    title: "Your privacy rights and third-party services",
    body: "Subject to applicable law, you may request access to, correction of, or deletion of your personal information. You may also have rights to withdraw consent, object to certain processing, or request a copy of your information. We may verify your identity before handling a request. Third-party services linked to or integrated with CirclePass may have their own privacy policies. Where service providers process information outside Nigeria, we take appropriate steps to protect it in accordance with applicable requirements.",
  },
  {
    title: "Your NDPA rights",
    body: "Under the Nigeria Data Protection Act 2023 you may ask for access to your personal data, correction, deletion, restriction or objection to certain processing, and you may withdraw consent for marketing at any time. Send requests to support@thecirclepass.com and we will verify your identity before acting.",
  },
  {
    title: "Children, updates and contact",
    body: "Users must meet the age requirements stated in our Terms. Organisers and payout recipients must be at least 18 years old, and individual events may have additional age restrictions. We may update this policy when our services or legal obligations change. Revised versions will be published on our website.",
  },
];

export function LegalPage({ initialTab = "terms" }: { initialTab?: "terms" | "privacy" }) {
  const [tab, setTab] = useState<"terms" | "privacy">(initialTab);
  const { data: session } = useSession();
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const lines = tab === "terms" ? TERMS : PRIVACY;
  const document = tab;
  const documentLabel = tab === "terms" ? "Terms of Service" : "Privacy Policy";

  const submitAccept = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!agreed || loading) return;
    const finalEmail = (session?.user?.email || email).trim().toLowerCase();
    if (!finalEmail || !finalEmail.includes("@")) {
      setMessage({ ok: false, text: "Enter the email address on your CirclePass account." });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_URL}/legal/accept/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document,
          email: finalEmail,
          version: LEGAL_VERSION,
          context: tab === "terms" ? "terms_page" : "privacy_page",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: data.detail || "Could not record your acceptance. Try again." });
        return;
      }
      setMessage({ ok: true, text: `Recorded: ${finalEmail} accepted ${documentLabel} (version ${LEGAL_VERSION}).` });
      setAgreed(false);
    } catch {
      setMessage({ ok: false, text: "Can't reach CirclePass right now. Check your connection." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main tabIndex={-1} className="pgin">
      <div className="w tm22" style={{ paddingBlock: "44px 100px", maxWidth: 800 }}>
        <h1 className="c">Terms &amp; privacy</h1>
        <p className="lead c mt12">Short &amp; plain. Tap one to read it.</p>
        <div className="c mt24">
          <div className="sg">
            <button type="button" className={tab === "terms" ? "on" : ""} aria-pressed={tab === "terms"} onClick={() => { setTab("terms"); setMessage(null); }}>
              Terms
            </button>
            <button type="button" className={tab === "privacy" ? "on" : ""} aria-pressed={tab === "privacy"} onClick={() => { setTab("privacy"); setMessage(null); }}>
              Privacy
            </button>
          </div>
        </div>

        <div className="mt32" key={tab}>
          {lines.map((line, index) => (
            <details key={line.title} className="o19" open={index === 0 ? true : undefined}>
              <summary>
                <h2>{line.title}</h2>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </summary>
              <div className="ob19">
                <p>{line.body}</p>
              </div>
            </details>
          ))}
        </div>

        <div className="mt32">
          <form onSubmit={submitAccept} className="bx">
            <h3>Accept {documentLabel}</h3>
            <p className="mu sm mt8">Your acceptance is recorded with the document version and date (version {LEGAL_VERSION}).</p>
            {!session?.user ? (
              <label className="f mt16">
                <span>Email address</span>
                <input className="in" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@email.com" />
              </label>
            ) : (
              <p className="sm mt16">Signed in as <b>{session.user.email}</b></p>
            )}
            <label className="row mt16" style={{ alignItems: "flex-start", gap: 10 }}>
              <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
              <span className="sm">I have read and agree to the {documentLabel} (version {LEGAL_VERSION}).</span>
            </label>
            {message && (
              <p className={`sm mt12 ${message.ok ? "ok" : ""}`} role="status" style={{ color: message.ok ? "var(--ok)" : "var(--no)" }}>
                {message.text}
              </p>
            )}
            <button type="submit" className="bt mt16" disabled={!agreed || loading}>
              {loading ? "Saving…" : "Record acceptance"}
            </button>
          </form>
        </div>

        <p className="mu c mt32">
          Last updated: December 2026. Questions?{" "}
          <a href="mailto:support@thecirclepass.com" style={{ color: "var(--in)", fontWeight: 600 }}>support@thecirclepass.com</a>
        </p>
      </div>
    </main>
  );
}
