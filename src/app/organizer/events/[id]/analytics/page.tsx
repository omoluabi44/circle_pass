"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { getEventAnalytics } from "@/lib/api/events";

function naira(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

export default function AnalyticsPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    async function fetchAnalytics() {
      if (status === "loading") return;
      const token = (session as any)?.accessToken;
      if (!token || !id || id === "undefined") { setLoading(false); return; }
      try {
        const data = await getEventAnalytics(token, id);
        setAnalytics(data);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    }
    fetchAnalytics();
  }, [id, session, status]);

  if (loading) return <p className="mu c" style={{ padding: 40 }}>Loading Event Insights…</p>;

  if (error || !analytics) {
    return (
      <div className="bx tin c" style={{ padding: 40 }}>
        <h3>No analytics data available.</h3>
      </div>
    );
  }

  const checkInPercentage = analytics.tickets_sold > 0 ? Math.round((analytics.check_ins / analytics.tickets_sold) * 100) : 0;

  return (
    <>
      <div>
        <h1>Event Insights</h1>
        <p className="mu mt4">Real visits, ticket sales, tier breakdown and check-ins for this event.</p>
      </div>

      <div className="bx mt24">
        <div className="nm">
          <div><b className="num">{naira(analytics.total_revenue)}</b><span>total revenue</span></div>
          <div><b className="num">{analytics.tickets_sold}</b><span>tickets sold</span></div>
          <div><b className="num">{analytics.page_views}</b><span>page views</span></div>
          <div><b className="num">{analytics.check_ins}</b><span>checked in</span></div>
        </div>
      </div>

      <div className="two mt24">
        <div className="bx">
          <h2>Ticket sales breakdown</h2>
          {Array.isArray(analytics.ticket_tiers) && analytics.ticket_tiers.length > 0 ? (
            <div className="col g16 mt16">
              {analytics.ticket_tiers.map((tier: any) => {
                const pct = tier.quantity > 0 ? Math.min(100, Math.round((tier.sold / tier.quantity) * 100)) : 0;
                return (
                  <div key={tier.id}>
                    <div className="row sb sm" style={{ marginBottom: 7 }}>
                      <span className="b">{tier.name || tier.tier}</span>
                      <span className="num mu">{tier.sold} / {tier.quantity} sold</span>
                    </div>
                    <div className="br"><i style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mu mt16">No ticket tiers created yet.</p>
          )}
        </div>

        <div className="bx">
          <h2>Check-in status</h2>
          <div className="row sb mt16">
            <span className="mu">Checked in</span>
            <b className="num">{analytics.check_ins} of {analytics.tickets_sold}</b>
          </div>
          <div className="br mt12"><i style={{ width: `${checkInPercentage}%` }} /></div>
          <p className="mu sm mt8">{checkInPercentage}% of tickets sold have arrived.</p>
        </div>
      </div>
    </>
  );
}
