import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { LegalAcceptBox } from "@/components/legal/LegalAcceptBox";

export const metadata: Metadata = {
  title: "Ambassador Terms",
  description: "Terms for CirclePass ambassadors who introduce organisers to the platform.",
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

export default function AmbassadorTermsPage() {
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
          <h1 className="mt-6 text-3xl md:text-5xl font-extrabold tracking-tight">Ambassador Terms</h1>
          <p className="mt-3 text-sm text-muted-foreground">Version 2026-12</p>
        </header>

        <div className="rounded-2xl border border-border bg-card p-6 md:p-8 mb-10">
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            These terms apply to the CirclePass Ambassador programme. Ambassadors introduce organisers to CirclePass. Ambassadors are not ticket buyers&apos; referral sources and do not receive attribution in an organiser&apos;s ticket-buyer source reports.
          </p>
        </div>

        <div className="space-y-10">
          <Section title="Eligibility and Appointment">
            <p>
              Ambassadors must provide accurate details, be at least 18 years old, and act lawfully and professionally when representing CirclePass. CirclePass may approve, pause, or end an ambassador account at any time.
            </p>
          </Section>
          <Section title="Introducing Organisers">
            <p>
              Ambassador codes and links are used only to track organisers you introduce. They must not be presented as ticket discounts, buyer referral codes, or a guarantee of event approval, sales, or payouts.
            </p>
            <p>
              Ambassadors must not create fake events or accounts, spam contacts, make misleading promises, or collect personal data without consent.
            </p>
          </Section>
          <Section title="Rewards and Payment">
            <p>
              Any ambassador reward, commission, or incentive is governed by the programme terms communicated to you in writing by CirclePass and is subject to verification, applicable taxes, and anti-fraud checks. Rewards are not earned on refunded, reversed, or fraudulent transactions.
            </p>
          </Section>
          <Section title="Confidentiality and Conduct">
            <p>
              You must keep non-public CirclePass information confidential and follow applicable laws, including the Nigeria Data Protection Act 2023. Misconduct, fraud, or misuse of the programme may result in removal and forfeiture of unpaid rewards.
            </p>
          </Section>
          <Section title="Changes and Contact">
            <p>
              CirclePass may update these terms and will publish the new version on this page. Questions can be sent to {CONTACT_EMAIL}.
            </p>
          </Section>
        </div>

        <div className="mt-12 space-y-6">
          <LegalAcceptBox document="ambassador_terms" documentLabel="Ambassador Terms" contextLabel="ambassador_terms_page" />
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
