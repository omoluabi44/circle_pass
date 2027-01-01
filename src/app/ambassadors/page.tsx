import type { Metadata } from "next";
import Link from "next/link";
import AmbassadorApplyForm from "./AmbassadorApplyForm";

export const metadata: Metadata = {
  title: "Ambassador Programme | CirclePass",
  description: "Introduce organisers to CirclePass and earn rewards as a CirclePass Ambassador.",
};

export default function AmbassadorsPage() {
  return (
    <div className="cp-public">
      <main tabIndex={-1} className="pgin">
        <section className="w" style={{ paddingBlock: "clamp(40px,6vw,84px) 90px" }}>
          <div className="two" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: "clamp(32px,6vw,96px)" }}>
            <div>
              <h1 style={{ fontSize: "clamp(42px,5.6vw,80px)", letterSpacing: "-.052em", lineHeight: ".96" }}>
                Bring organisers. Earn on every ticket.
              </h1>
              <p className="lead mt16">Introduce people who run events. You earn each time their tickets sell.</p>
              <div className="ls mt32">
                <div>
                  <span className="gr">
                    <h4>Starter</h4>
                    <p className="mu sm">You earn ₦5 on every ₦1,000 of tickets.</p>
                  </span>
                </div>
                <div>
                  <span className="gr">
                    <h4>Silver</h4>
                    <p className="mu sm">You earn ₦6.25 on every ₦1,000 of tickets. Silver starts from ₦500,000 of tickets sold.</p>
                  </span>
                </div>
              </div>
              <p className="mu mt16">Withdraw any amount, any time. You do not have to be a student. Ambassadors earn on tickets, not votes.</p>
              <p className="mt16">
                <Link className="lk" href="/ambassador-terms">Read the ambassador terms</Link>
              </p>
              <p className="mt8">
                <Link className="lk" href="/login">Already approved? Sign in to your account</Link>
              </p>
            </div>

            <AmbassadorApplyForm />
          </div>
        </section>
      </main>
    </div>
  );
}
