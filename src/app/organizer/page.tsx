"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

function naira(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

function initials(name?: string) {
  return (name || "CP").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("") || "CP";
}

export default function OrganizerDashboard() {
  const { data: session, status } = useSession();
  const [profile, setProfile] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") { window.location.href = "/login?callbackUrl=/organizer"; return; }
    const token = (session as any)?.accessToken;
    if (!token) { setLoading(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const [dashRes, profileRes] = await Promise.all([
          fetch(`${API_URL}/organizer/dashboard/`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_URL}/organizer/profile/`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
        ]);
        if (!dashRes.ok) throw new Error("failed");
        const json = await dashRes.json();
        if (cancelled) return;
        setData(json);
        if (profileRes && profileRes.ok) {
          const p = await profileRes.json().catch(() => null);
          if (!cancelled && p) setProfile(p);
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [session, status]);

  if (loading) return <p className="mu c" style={{ padding: 50 }}>Loading your dashboard…</p>;

  if (error || !data) {
    return (
      <div className="bx tin c" style={{ padding: 40 }}>
        <h3>We could not load your dashboard right now.</h3>
        <p className="mu mt8">Check your connection and try again.</p>
        <button type="button" className="bt mt16" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  const organiserName = profile?.company_name || (session?.user as any)?.name || (session?.user?.name || "").trim() || "Organiser";
  const activeEvents: any[] = Array.isArray(data.active_events) ? data.active_events : [];
  const referrals: any[] = Array.isArray(data.referrals) ? data.referrals : [];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const tools = [
    { href: "/organizer/passcontrol", title: "PassControl", sub: "Scan tickets with your phone" },
    { href: "/organizer/marketing", title: "Email marketing", sub: "Bring past buyers back" },
    { href: "/organizer/analytics", title: "Event Insights", sub: "See what sells & why" },
    { href: "/organizer/audience", title: "Audience", sub: "Followers & contacts" },
    { href: "/organizer/team", title: "Team & staff", sub: "Co-hosts & scanners" },
    { href: "/organizer/wallet", title: "Wallet", sub: "Balance & withdrawals" },
    { href: "/organizer/inbox", title: "Inbox", sub: "Messages from attendees" },
    { href: "/organizer/support", title: "Support", sub: "Get help from CirclePass" },
  ];

  return (
    <>
      <div className="row sb wrap">
        <div>
          <h1>{greeting}, {organiserName}</h1>
          <p className="mu mt4">Your sales, tickets &amp; money today.</p>
        </div>
        <Link className="bt" href="/organizer/events/create">Create event</Link>
      </div>

      <div className="two mt24">
        <div className="bx ind" style={{ borderRadius: 28, padding: "clamp(24px,2.6vw,36px)", position: "relative", overflow: "hidden" }}>
          <svg className="rings" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff" strokeWidth="54" opacity="0.09" aria-hidden="true">
            <circle cx="600" cy="300" r="170" /><circle cx="600" cy="300" r="300" /><circle cx="600" cy="300" r="430" /><circle cx="600" cy="300" r="560" /><circle cx="600" cy="300" r="690" />
          </svg>
          <div style={{ position: "relative" }}>
            <p className="mu">Ready to withdraw</p>
            <p className="num" style={{ fontSize: "clamp(40px,5.2vw,68px)", fontWeight: 650, letterSpacing: "-.055em", lineHeight: 1.12 }}>{naira(data.available_balance)}</p>
            <div className="row wrap mt16">
              <Link className="bt wh" href="/organizer/wallet">Withdraw</Link>
              <Link className="bt gl" href="/organizer/wallet">See wallet</Link>
            </div>
          </div>
        </div>

        <div className="bx" style={{ borderRadius: 28, padding: "clamp(24px,2.6vw,36px)", alignSelf: "stretch", display: "grid", alignContent: "center" }}>
          <div className="nm" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <div><b className="num">{data.tickets_sold ?? 0}</b><span>tickets sold</span></div>
            <div><b className="num">{data.followers_count ?? 0}</b><span>followers{data.followers_new_7d ? ` (+${data.followers_new_7d} this week)` : ""}</span></div>
            <div><b className="num">{data.checkin_rate ?? 0}%</b><span>check-in rate</span></div>
            <div><b className="num">{activeEvents.length}</b><span>recent events</span></div>
          </div>
        </div>
      </div>

      <h2 className="mt32">Tools</h2>
      <div className="g4 mt16">
        {tools.map((tool) => (
          <Link key={tool.href} href={tool.href} className="bx row" style={{ borderRadius: 22, padding: 16, gap: 12 }}>
            <span className="si6" style={{ width: 40, height: 40, borderRadius: 13, background: "var(--t1)", color: "var(--in)", display: "grid", placeItems: "center", flex: "none" }}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
            </span>
            <span className="gr">
              <b style={{ display: "block", fontSize: 15 }}>{tool.title}</b>
              <span className="mu sm">{tool.sub}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="row sb mt48" style={{ marginBottom: 14 }}>
        <h2>Active</h2>
        <Link className="lk" href="/organizer/events">See all</Link>
      </div>

      {activeEvents.length > 0 ? (
        <div className="ls">
          {activeEvents.map((evt: any) => {
            const sold = Number(evt.tickets_sold) || 0;
            const capacity = Number(evt.capacity) || 0;
            const pct = capacity > 0 ? Math.min(100, Math.round((sold / capacity) * 100)) : 0;
            return (
              <Link key={evt.id} href={`/organizer/events/${evt.id}`}>
                <div style={{ width: 54, flex: "none" }}>
                  <div className="fl" style={{ borderRadius: 10, display: "grid", placeItems: "center", background: "var(--in)", color: "#fff", fontWeight: 650 }}>
                    {initials(evt.title)}
                  </div>
                </div>
                <span className="gr">
                  <h4>{evt.title}</h4>
                  <p className="mu sm">{evt.status} · {naira(evt.revenue)}</p>
                </span>
                <span className="hs" style={{ width: 190 }}>
                  <span className="sm mu row sb" style={{ marginBottom: 6 }}>
                    <span>{sold}{capacity ? ` of ${capacity}` : ""} sold</span>
                  </span>
                  <div className="br" style={{ height: 6, borderRadius: 99, background: "var(--t2)", overflow: "hidden" }}>
                    <i style={{ display: "block", height: "100%", width: `${pct}%`, borderRadius: 99, background: "var(--in)" }} />
                  </div>
                </span>
                <span className="bt tn s">Manage</span>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="bx tin c" style={{ padding: 36 }}>
          <h3>No events yet</h3>
          <p className="mu mt8">Create your first event, add tickets and share one link.</p>
          <Link className="bt mt16" href="/organizer/events/create">Create event</Link>
        </div>
      )}

      {referrals.length > 0 && (
        <>
          <div className="row sb mt48" style={{ marginBottom: 14 }}>
            <h2>Referral codes</h2>
            <Link className="lk" href="/organizer/events">Manage codes</Link>
          </div>
          <div className="ls">
            {referrals.slice(0, 8).map((ref: any, index: number) => (
              <div key={index}>
                <span className="gr">
                  <h4>{ref.referral_code}{ref.referral_name ? ` · ${ref.referral_name}` : ""}</h4>
                  <p className="mu sm">{ref.event_title} · {ref.tickets ?? ref.sales ?? 0} tickets</p>
                </span>
                <b className="b num">{naira(ref.revenue)}</b>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
