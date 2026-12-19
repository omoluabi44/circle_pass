import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { LegalAcceptBox } from "@/components/legal/LegalAcceptBox";

export const metadata: Metadata = {
  title: "Promoter Terms",
  description: "Terms for CirclePass promoters who share event links and referral codes.",
};

const CONTACT_EMAIL = "support@thecirclepass.com";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="scroll-mt-28">
      <h2 className="text-xl md:text-2xl font-bold text-foreground mb-3">{title}</h2>
      <div className="space-y-4 text-[15px] leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export default function PromoterTermsPage() {
  return (
    <main className="min-h-screen bg-background text-foreground pb-24">
      <div className="mx-auto max-w-3xl px-4 pt-28">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to CirclePass
        </Link>
        <header className="mt-8 mb-10">
          <span className="inline-block px-5 py-1.5 border border-border rounded-full text-xs font-bold tracking-widest text-muted-foreground uppercase">
            Legal
          </span>
          <h1 className="mt-6 text-3xl md:text-5xl font-extrabold tracking-tight">Promoter Terms</h1>
          <p className="mt-3 text-sm text-muted-foreground">Version 2026-12</p>
        </header>

        <div className="rounded-2xl border border-border bg-card p-6 md:p-8 mb-10">
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            These terms apply to promoters, affiliates, and event team members who share an event using a CirclePass promoter link or referral code.
          </p>
        </div>

        <div className="space-y-10">
          <Section title="Promoter Links and Codes">
            <p>
              Promoter links and referral codes track who shared an event. They do not change the ticket price unless the organiser separately creates a discount code. Promoter attribution follows the organiser&apos;s event settings and CirclePass&apos;s last-touch attribution window.
            </p>
            <p>
              Promoters must not misrepresent ticket prices, availability, inclusions, or the event itself. They must not use spam, misleading ads, or unauthorised trademarks.
            </p>
          </Section>
          <Section title="Commission and Payment">
            <p>
              Any promoter commission or reward is agreed in writing with the organiser or CirclePass, is based on completed and non-reversed sales, and is subject to verification, fraud checks, and applicable taxes. Refunded, cancelled, or fraudulent orders do not earn commission.
            </p>
          </Section>
          <Section title="Data Protection">
            <p>
              Promoters who receive attendee or buyer data must use it only for the event they are promoting, keep it secure, and comply with the Nigeria Data Protection Act 2023 and the organiser&apos;s instructions. Promoters must never sell or share personal data.
            </p>
          </Section>
          <Section title="Conduct and Removal">
            <p>
              CirclePass or the organiser may remove a promoter link or end a promoter arrangement at any time for breach of these terms, fraud, or misconduct. Unpaid commission may be withheld where fraud or breach is reasonably suspected while it is investigated.
            </p>
          </Section>
          <Section title="Changes and Contact">
            <p>
              CirclePass may update these terms and will publish the new version on this page. Questions can be sent to {CONTACT_EMAIL}.
            </p>
          </Section>
        </div>

        <div className="mt-12 space-y-6">
          <LegalAcceptBox document="promoter_terms" documentLabel="Promoter Terms" contextLabel="promoter_terms_page" />
          <section className="rounded-2xl border border-border bg-card p-6 md:p-8">
            <h2 className="text-xl font-bold text-foreground mb-3">Contact CirclePass</h2>
            <a href={`mailto:${CONTACT_EMAIL}`} className="inline-flex items-center gap-2 text-primary hover:underline break-all">
              <Mail className="w-4 h-4 shrink-0" /> {CONTACT_EMAIL}
            </a>
          </section>
        </div>
      </div>
    </main>
  );
}
