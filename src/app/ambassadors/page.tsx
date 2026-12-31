import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Ambassador Programme | CirclePass",
  description: "Introduce organisers to CirclePass and earn rewards as a CirclePass Ambassador.",
};

const STATES = ["Lagos", "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];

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

            <div className="bx" style={{ borderRadius: 30, padding: "clamp(22px,3vw,36px)" }}>
              <h2 style={{ fontSize: 28 }}>Become an ambassador</h2>
              <p className="mu sm mt8">Applications are sent to the CirclePass team by email. We reply with the next step.</p>
              <form
                className="col g16 mt24"
                action="mailto:info@thecirclepass.com"
                method="post"
                encType="text/plain"
              >
                <label className="f">
                  <span>Full name</span>
                  <input className="in" name="Full name" placeholder="Your full name" required />
                </label>
                <label className="f">
                  <span>School or work</span>
                  <input className="in" name="School or work" placeholder="School, workplace or “Not a student”" />
                </label>
                <div className="g2 st">
                  <label className="f">
                    <span>State</span>
                    <select className="in" name="State" defaultValue="Lagos">
                      {STATES.map((state) => <option key={state}>{state}</option>)}
                    </select>
                  </label>
                  <label className="f">
                    <span>Phone number</span>
                    <input className="in" name="Phone" inputMode="tel" placeholder="080..." required />
                  </label>
                </div>
                <label className="f">
                  <span>Email</span>
                  <input className="in" name="Email" type="email" placeholder="you@email.com" required />
                </label>
                <label className="row" style={{ alignItems: "flex-start", gap: 10 }}>
                  <input type="checkbox" name="Age" required />
                  <span className="sm"><b>I am 18 or older</b><span className="mu sm" style={{ display: "block" }}>I agree to the <Link href="/ambassador-terms" style={{ color: "var(--in)", fontWeight: 600 }}>ambassador terms</Link>.</span></span>
                </label>
                <button type="submit" className="bt lg fw">Send application</button>
              </form>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
