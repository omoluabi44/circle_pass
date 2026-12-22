"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "react-hot-toast";
import { Users, Clock, Wallet, CheckCircle2, RefreshCw } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import {
  formatNaira,
  getPromoterOverview,
  savePromoterProgramme,
} from "@/lib/api/promoters";

export default function PromotersOverviewPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!session?.accessToken || !id) return;
    setLoading(true);
    try {
      setData(await getPromoterOverview(session.accessToken as string, id));
    } catch (err: any) {
      toast.error(err.message || "Could not load promoters");
    } finally {
      setLoading(false);
    }
  }, [id, session?.accessToken]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const toggleProgramme = async () => {
    if (!session?.accessToken || !data?.programme) return;
    setBusy(true);
    try {
      await savePromoterProgramme(session.accessToken as string, id, {
        enabled: !data.programme.enabled,
      });
      toast.success(data.programme.enabled ? "Promoter programme paused" : "Promoter programme enabled");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not update promoter programme");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Loading promoter overview...</p>;
  }
  if (!data) {
    return <p className="text-sm text-muted-foreground">No promoter data available.</p>;
  }

  const t = data.totals || {};
  const invitations = data.invitations || [];
  const pendingInvites = invitations.filter((i: any) => i.status === "PENDING").length;
  const acceptedInvites = invitations.filter((i: any) => i.status === "ACCEPTED").length;
  const activePromoters = (data.promoters || []).filter((p: any) => p.status === "ACTIVE").length;
  const pendingTerms = (data.promoters || []).filter((p: any) => p.terms_pending).length;

  const cards = [
    { label: "Pending commissions", value: formatNaira(t.pending_kobo), icon: Clock },
    { label: "Available balance", value: formatNaira(t.available_kobo), icon: Wallet },
    { label: "Processing payouts", value: formatNaira(t.processing_kobo), icon: RefreshCw },
    { label: "Commissions paid", value: formatNaira(t.paid_kobo), icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-6">
      <section className="bg-card border border-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-foreground">Promoter programme</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {data.programme.enabled
              ? "Active. Invited promoters can earn commission on eligible ticket sales."
              : "Disabled. Turn it on to invite promoters for this event."}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Commission: {data.programme.default_type === "PERCENTAGE"
              ? `${data.programme.default_value}%`
              : formatNaira(data.programme.default_value)}{" "}
            per eligible ticket
            {data.programme.max_budget_kobo
              ? ` · Max budget ${formatNaira(data.programme.max_budget_kobo)}`
              : ""}
          </p>
        </div>
        <button
          onClick={toggleProgramme}
          disabled={busy}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60 ${
            data.programme.enabled
              ? "border border-border hover:bg-secondary"
              : "bg-primary text-primary-foreground hover:bg-primary/90"
          }`}
        >
          {data.programme.enabled ? "Pause promoter programme" : "Enable promoter programme"}
        </button>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-card border border-border rounded-2xl p-5">
              <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase tracking-wide">
                <Icon className="w-4 h-4" /> {c.label}
              </div>
              <p className="text-2xl font-bold text-foreground mt-2">{c.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ["Active promoters", activePromoters],
          ["Tickets sold", t.tickets_sold || 0],
          ["Attributed sales", formatNaira(t.sales_value_kobo)],
          ["Link clicks", t.clicks || 0],
          ["Reversed", formatNaira(t.reversed_kobo)],
        ].map(([label, value]) => (
          <div key={String(label)} className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground font-medium">{label}</p>
            <p className="text-lg font-bold text-foreground mt-1">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-2xl p-5">
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">Invitations</p>
          <p className="text-2xl font-bold mt-1">{invitations.length}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {pendingInvites} pending · {acceptedInvites} accepted
          </p>
          <Link href={`/organizer/events/${id}/promotions/promoters/invitations`} className="inline-block mt-3 text-sm font-semibold text-primary hover:underline">
            Manage invitations
          </Link>
        </div>
        <div className="bg-card border border-border rounded-2xl p-5">
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">Pending terms changes</p>
          <p className="text-2xl font-bold mt-1">{pendingTerms}</p>
          <p className="text-sm text-muted-foreground mt-1">
            Promoters keep old terms until they accept updates in their Promoter Hub.
          </p>
        </div>
        <div className="bg-card border border-border rounded-2xl p-5">
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">Commission settings</p>
          <p className="text-sm text-muted-foreground mt-1">
            Set percentage or fixed rates per ticket category, campaign dates and a maximum budget.
          </p>
          <Link href={`/organizer/events/${id}/promotions/promoters/settings`} className="inline-block mt-3 text-sm font-semibold text-primary hover:underline">
            Edit commission settings
          </Link>
        </div>
      </div>

      <section className="bg-card border border-border rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-primary" /> Promoters
          </h2>
          <Link href={`/organizer/events/${id}/promotions/promoters/invitations`} className="text-sm font-semibold text-primary hover:underline">
            View all
          </Link>
        </div>
        {(data.promoters || []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No promoters have accepted an invitation yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Promoter</th>
                  <th className="py-2 pr-4">Code</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Tickets</th>
                  <th className="py-2 pr-4">Sales</th>
                  <th className="py-2 pr-4">Pending</th>
                  <th className="py-2">Paid</th>
                </tr>
              </thead>
              <tbody>
                {(data.promoters || []).slice(0, 8).map((p: any) => (
                  <tr key={p.id} className="border-b border-border/60 last:border-0">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-foreground">{p.promoter_name}</div>
                      <div className="text-xs text-muted-foreground">{p.promoter_email}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">{p.code}</td>
                    <td className="py-3 pr-4">{p.status}</td>
                    <td className="py-3 pr-4">{p.tickets_sold}</td>
                    <td className="py-3 pr-4">{formatNaira(p.sales_value_kobo)}</td>
                    <td className="py-3 pr-4">{formatNaira(p.pending_kobo)}</td>
                    <td className="py-3">{formatNaira(p.paid_kobo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
