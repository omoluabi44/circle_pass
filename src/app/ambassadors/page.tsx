import Link from "next/link";
import { ArrowRight, Handshake, Megaphone, Wallet } from "lucide-react";

export const metadata = {
  title: "Ambassador Programme | CirclePass",
  description: "Introduce organisers to CirclePass and earn rewards as a CirclePass Ambassador.",
};

export default function AmbassadorsPage() {
  return (
    <main className="min-h-screen bg-background">
      <section className="bg-primary text-primary-foreground py-20 px-4">
        <div className="max-w-4xl mx-auto text-center space-y-5">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/80">CirclePass Ambassadors</p>
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight">Bring organisers to CirclePass and earn</h1>
          <p className="text-base md:text-lg text-white/85 max-w-2xl mx-auto">
            Know event organisers who should be selling tickets on CirclePass? Introduce them, help them get set up and earn a reward when their events go live.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <a
              href="mailto:info@thecirclepass.com?subject=Ambassador%20programme%20application"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-primary font-bold hover:bg-[#EEEBFB] transition-colors"
            >
              Apply to become an ambassador <ArrowRight className="w-4 h-4" />
            </a>
            <Link
              href="/ambassador-terms"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-white/40 text-white font-bold hover:bg-white/10 transition-colors"
            >
              Read ambassador terms
            </Link>
          </div>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-4 py-16 grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { icon: Handshake, title: "Introduce organisers", text: "Share your ambassador link with organisers you know. When they sign up and publish events, they are linked to you." },
          { icon: Megaphone, title: "Help them launch", text: "Support your organisers with setting up their event page, flyers and ticket tiers so their first event sells." },
          { icon: Wallet, title: "Earn rewards", text: "Rewards are tracked on your ambassador dashboard and paid through the CirclePass payout engine once confirmed." },
        ].map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-2xl border border-border bg-card p-6 space-y-3">
            <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-foreground">{title}</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">{text}</p>
          </div>
        ))}
      </section>

      <section className="max-w-3xl mx-auto px-4 pb-20 text-center space-y-4">
        <h2 className="text-2xl font-bold text-foreground">Already an ambassador?</h2>
        <p className="text-sm text-muted-foreground">
          Sign in to see your referrals and rewards. New ambassadors can apply by email and the CirclePass team will set up your account.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/login" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors">
            Sign in <ArrowRight className="w-4 h-4" />
          </Link>
          <Link href="/ambassador-terms" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-border font-bold text-foreground hover:bg-secondary transition-colors">
            Ambassador terms
          </Link>
        </div>
      </section>
    </main>
  );
}
