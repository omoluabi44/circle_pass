"use client";

import { useState } from "react";
import Link from "next/link";
import { API_URL } from "@/lib/api/config";

const STATES = ["Lagos", "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];

export default function AmbassadorApplyForm() {
  const [fullName, setFullName] = useState("");
  const [schoolOrWork, setSchoolOrWork] = useState("");
  const [state, setState] = useState("Lagos");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!ageConfirmed) {
      setError("Please confirm that you are 18 or older and agree to the ambassador terms.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/ambassadors/apply/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          school_or_work: schoolOrWork,
          state,
          phone,
          email,
          age_confirmed: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || data.detail || "Could not send your application. Please try again.");
        return;
      }
      setDone(data.message || "Application received. We will review it and email you the next step.");
      setFullName("");
      setSchoolOrWork("");
      setPhone("");
      setEmail("");
      setAgeConfirmed(false);
    } catch {
      setError("Could not reach CirclePass. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="bx" style={{ borderRadius: 30, padding: "clamp(22px,3vw,36px)" }}>
        <h2 style={{ fontSize: 28 }}>Application received</h2>
        <p className="mu mt12">{done}</p>
        <p className="mu sm mt16">Applications are reviewed by the CirclePass team. You will get an email when there is an update.</p>
        <div className="row wrap g8 mt24">
          <Link href="/ambassadors" className="bt w2 s">Back to ambassadors</Link>
          <Link href="/login" className="bt s">Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bx" style={{ borderRadius: 30, padding: "clamp(22px,3vw,36px)" }}>
      <h2 style={{ fontSize: 28 }}>Become an ambassador</h2>
      <p className="mu sm mt8">Applications are sent to the CirclePass team. We reply with the next step.</p>
      <form className="col g16 mt24" onSubmit={submit}>
        <label className="f">
          <span>Full name</span>
          <input className="in" placeholder="Your full name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </label>
        <label className="f">
          <span>School or work</span>
          <input className="in" placeholder="School, workplace or Not a student" value={schoolOrWork} onChange={(e) => setSchoolOrWork(e.target.value)} />
        </label>
        <div className="g2 st">
          <label className="f">
            <span>State</span>
            <select className="in" value={state} onChange={(e) => setState(e.target.value)}>
              {STATES.map((st) => <option key={st}>{st}</option>)}
            </select>
          </label>
          <label className="f">
            <span>Phone number</span>
            <input className="in" inputMode="tel" placeholder="080..." required value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        </div>
        <label className="f">
          <span>Email</span>
          <input className="in" type="email" placeholder="you@email.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="row" style={{ alignItems: "flex-start", gap: 10 }}>
          <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} />
          <span className="sm"><b>I am 18 or older</b><span className="mu sm" style={{ display: "block" }}>I agree to the <Link href="/ambassador-terms" style={{ color: "var(--in)", fontWeight: 600 }}>ambassador terms</Link>.</span></span>
        </label>
        {error && <p className="sm" style={{ color: "var(--no)" }} role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="bt lg fw">{busy ? "Sending application..." : "Send application"}</button>
      </form>
    </div>
  );
}
