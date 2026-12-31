"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

function naira(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

export default function OrganizerAnalyticsPage() {
  const { data: session } = useSession();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [range, setRange] = useState<"7d" | "30d" | "all">("7d");

  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (!token) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetch(`${API_URL}/organizer/analytics/?range=${range}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => { if (!res.ok) throw new Error(); return res.json(); })
      .then((json) => { if (!cancelled) setData(json); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session, range]);

  if (loading) return <p className="mu c" style={{ padding: 50 }}>Loading Event Insights…</p>;
  if (error || !data) {
    return (
      <div className="bx tin c" style={{ padding: 40 }}>
        <h3>We could not load Event Insights right now.</h3>
        <button type="button" className="bt mt16" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  const metrics = data?.metrics || { total_tickets: 0, total_revenue: 0, checkin_rate: 0, checked_in_attendees: 0 };
  const trends: any[] = Array.isArray(data?.trends) ? data.trends : [];
  const topEvents: any[] = Array.isArray(data?.top_events) ? data.top_events : [];
  const maxRevenue = Math.max(...trends.map((t: any) => Number(t.revenue) || 0), 1);

  return (
    <>
      <div className="row sb wrap">
        <div>
          <h1>Event Insights</h1>
          <p className="mu mt4">See what sells &amp; why across all your events.</p>
        </div>
        <div className="sg">
          {([["7d", "7 days"], ["30d", "30 days"], ["all", "All time"]] as const).map(([key, label]) => (
            <button key={key} type="button" className={range === key ? "on" : ""} aria-pressed={range === key} onClick={() => setRange(key)}>{label}</button>
          ))}
        </div>
      </div>

      <div className="nm mt24 bx">
        <div><b className="num">{Number(metrics.total_tickets || 0).toLocaleString()}</b><span>tickets sold</span></div>
        <div><b className="num">{naira(metrics.total_revenue)}</b><span>total revenue</span></div>
        <div><b className="num">{metrics.checkin_rate ?? 0}%</b><span>check-in rate</span></div>
        <div><b className="num">{Number(metrics.checked_in_attendees || 0).toLocaleString()}</b><span>checked in</span></div>
      </div>

      <div className="two mt24">
        <div className="bx">
          <div className="row sb wrap">
            <h2>Revenue trends</h2>
            <span className="mu sm">{range === "7d" ? "Last 7 days" : range === "30d" ? "Last 30 days" : "All time"}</span>
          </div>
          {trends.length === 0 ? (
            <p className="mu mt16">No sales in this period yet.</p>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 200, marginTop: 24 }}>
                {trends.map((val: any, i: number) => {
                  const heightPct = Math.max(((Number(val.revenue) || 0) / maxRevenue) * 100, 2);
                  return (
                    <div key={i} title={`${val.day}: ${naira(val.revenue)}`} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
                      <div style={{ width: "100%", height: `${heightPct}%`, background: "var(--in)", borderRadius: "8px 8px 0 0", opacity: 0.85 }} />
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 6, borderTop: "1px solid var(--ln)", paddingTop: 10, marginTop: 8 }}>
                {trends.map((val: any, i: number) => (
                  <span key={i} className="mu sm" style={{ flex: 1, textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{val.day}</span>
                ))}
              </div>
            </>
          )}
        </div>

        <div>
          <h2>Top performing events</h2>
          {topEvents.length === 0 ? (
            <div className="bx tin mt16"><p className="mu">No ticket sales yet.</p></div>
          ) : (
            <div className="ls mt16">
              {topEvents.map((event: any, i: number) => (
                <div key={i}>
                  <span className="gr">
                    <h4>{event.name}</h4>
                    <p className="mu sm">{event.sales} {event.sales === 1 ? "ticket" : "tickets"}</p>
                  </span>
                  <span className="tag">{event.sales} sold</span>
                </div>
              ))}
            </div>
          )}
          <div className="ls mt16">
            <a href="/organizer/wallet"><span className="gr"><h4>Wallet</h4><p className="mu sm">Balance &amp; withdrawals</p></span><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a>
            <a href="/organizer/events"><span className="gr"><h4>My events</h4><p className="mu sm">Open an event to see its own insights</p></span><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a>
          </div>
        </div>
      </div>
    </>
  );
}
