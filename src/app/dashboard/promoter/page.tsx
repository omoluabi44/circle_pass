"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { acceptPromoterTerms, formatNaira, getPromoterHubOverview } from "@/lib/api/promoters";

export default function PromoterHubOverviewPage() {
  const { data: session, status } = useSession();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const token = session?.accessToken as string;

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      setData(await getPromoterHubOverview(token));
    } catch (err: any) {
      setError(err.message || "Could not load Promoter Hub");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { if (status !== "loading") load(); }, [load, status]);

  const acceptTerms = async (partnershipId?: number) => {
    if (!token) return;
    setBusy(true);
    try {
      await acceptPromoterTerms(token, partnershipId);
      toast.success("Updated terms accepted");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not accept terms");
    } finally { setBusy(false); }
  };

  if (loading) return <p className="mu c" style={{ padding: 40 }}>Loading Promoter Hub…</p>;

  if (error || !data) {
    return (
      <div className="bx tin c" style={{ padding: 40 }}>
        <h3>Promoter Hub is invitation-only</h3>
        <p className="mu mt8">{error || "Accept a promoter invitation from an organiser to unlock your Promoter Hub."}</p>
        <Link className="bt mt16" href="/dashboard">Back to My Circle</Link>
      </div>
    );
  }

  const t = data.totals || {};
  const cards = [
    { label: "Total earnings", value: formatNaira(t.total_earnings_kobo) },
    { label: "Pending commissions", value: formatNaira(t.pending_kobo) },
    { label: "Available balance", value: formatNaira(t.available_kobo) },
    { label: "Commissions paid", value: formatNaira(t.paid_kobo) },
  ];

  return (
    <>
      {Array.isArray(data.pending_terms) && data.pending_terms.length > 0 && (
        <div className="bx mb24" style={{ borderColor: "var(--warning)", background: "var(--t1)", padding: 20 }}>
          <h3>Updated commission terms need your acceptance</h3>
          {data.pending_terms.map((p: any) => (
            <div key={p.id} className="row sb wrap mt12" style={{ gap: 12 }}>
              <div className="gr">
                <b>{p.event_title}</b>
                <p className="mu sm mt4" style={{ whiteSpace: "pre-line" }}>{p.pending_terms?.terms_text || "The organiser updated the commission terms for this event."}</p>
              </div>
              <button type="button" className="bt s" disabled={busy} onClick={() => acceptTerms(p.id)}>Accept updated terms</button>
            </div>
          ))}
        </div>
      )}

      <div className="bx">
        <div className="nm" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
          {cards.map((card) => (
            <div key={card.label}>
              <b className="num">{card.value}</b>
              <span>{card.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="nm mt24">
        <div><b className="num">{data.tickets_sold || 0}</b><span>tickets sold</span></div>
        <div><b className="num">{formatNaira(data.sales_value_kobo)}</b><span>attributed sales value</span></div>
        <div><b className="num">{data.partnerships_count || 0}</b><span>active partnerships</span></div>
        <div><b className="num">{formatNaira(data.recovery_owed_kobo)}</b><span>recovery owed</span></div>
      </div>

      <div className="ls mt32">
        <Link href="/dashboard/promoter/events">
          <span className="gr"><h4>My events</h4><p className="mu sm">Events you promote</p></span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <Link href="/dashboard/promoter/links">
          <span className="gr"><h4>My links</h4><p className="mu sm">Copy and share your unique links and codes for each event</p></span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <Link href="/dashboard/promoter/sales">
          <span className="gr"><h4>Sales &amp; commissions</h4><p className="mu sm">See every sale through your links</p></span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <Link href="/dashboard/promoter/payouts">
          <span className="gr">
            <h4>Payouts</h4>
            <p className="mu sm">
              {data.bank?.bank_verified
                ? `Bank verified · ${formatNaira(t.available_kobo)} available`
                : "Add and verify your Nigerian bank account to withdraw available commissions"}
            </p>
          </span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
      </div>
    </>
  );
}
