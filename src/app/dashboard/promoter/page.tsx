"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "react-hot-toast";
import { AlertCircle, CheckCircle2, Clock, Wallet } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import {
  acceptPromoterTerms,
  formatNaira,
  getPromoterHubOverview,
} from "@/lib/api/promoters";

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

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const acceptTerms = async (partnershipId?: number) => {
    if (!token) return;
    setBusy(true);
    try {
      await acceptPromoterTerms(token, partnershipId);
      toast.success("Updated terms accepted");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not accept terms");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading Promoter Hub...</p>;
  }
  if (error || !data) {
    return (
      <div className="bg-card border border-border rounded-2xl p-8 text-center">
        <h2 className="font-bold text-lg">Promoter Hub is invitation-only</h2>
        <p className="text-sm text-muted-foreground mt-2">
          {error || "Accept a promoter invitation from an organiser to unlock your Promoter Hub."}
        </p>
        <Link href="/dashboard" className="inline-block mt-4 text-primary font-semibold text-sm">
          Back to My Circle
        </Link>
      </div>
    );
  }

  const t = data.totals || {};
  const cards = [
    { label: "Total earnings", value: formatNaira(t.total_earnings_kobo), icon: Wallet },
    { label: "Pending commissions", value: formatNaira(t.pending_kobo), icon: Clock },
    { label: "Available balance", value: formatNaira(t.available_kobo), icon: CheckCircle2 },
    { label: "Commissions paid", value: formatNaira(t.paid_kobo), icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-6">
      {Array.isArray(data.pending_terms) && data.pending_terms.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-3">
          <h2 className="font-bold text-amber-900 flex items-center gap-2">
            <AlertCircle className="w-5 h-5" /> Updated commission terms need your acceptance
          </h2>
          {data.pending_terms.map((p: any) => (
            <div key={p.id} className="bg-white/60 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm text-amber-950">
                <div className="font-semibold">{p.event_title}</div>
                <div className="text-xs mt-1 whitespace-pre-line">
                  {p.pending_terms?.terms_text || "The organiser updated the commission terms for this event."}
                </div>
              </div>
              <button
                onClick={() => acceptTerms(p.id)}
                disabled={busy}
                className="shrink-0 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60"
              >
                Accept updated terms
              </button>
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-card border border-border rounded-2xl p-5">
              <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase tracking-wide">
                <Icon className="w-4 h-4" /> {c.label}
              </div>
              <p className="text-2xl font-bold mt-2">{c.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Tickets sold</p>
          <p className="text-lg font-bold mt-1">{data.tickets_sold || 0}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Attributed sales value</p>
          <p className="text-lg font-bold mt-1">{formatNaira(data.sales_value_kobo)}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Active partnerships</p>
          <p className="text-lg font-bold mt-1">{data.partnerships_count || 0}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Recovery owed</p>
          <p className="text-lg font-bold mt-1">{formatNaira(data.recovery_owed_kobo)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link href="/dashboard/promoter/links" className="bg-card border border-border rounded-2xl p-5 hover:border-primary transition-colors">
          <h2 className="font-bold">My Links</h2>
          <p className="text-sm text-muted-foreground mt-1">Copy and share your unique links and codes for each event.</p>
        </Link>
        <Link href="/dashboard/promoter/payouts" className="bg-card border border-border rounded-2xl p-5 hover:border-primary transition-colors">
          <h2 className="font-bold">Payouts</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {data.bank?.bank_verified
              ? `Bank verified · ${formatNaira(t.available_kobo)} available`
              : "Add and verify your Nigerian bank account to withdraw available commissions."}
          </p>
        </Link>
      </div>
    </div>
  );
}
