"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import {
  adminPromoterPayoutAction,
  adminPromoterProfileAction,
  formatNaira,
  getAdminPromoters,
} from "@/lib/api/promoters";

const TABS = ["Overview", "Promoters", "Payouts", "Commissions"];

export default function AdminPromotersPage() {
  const { data: session, status } = useSession();
  const token = session?.accessToken as string;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("Overview");
  const [busy, setBusy] = useState(false);
  const [payoutFilter, setPayoutFilter] = useState("ALL");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      setData(await getAdminPromoters(token));
    } catch (err: any) {
      setError(err.message || "Could not load promoters");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const profileAction = async (profileId: number, action: string) => {
    if (!token) return;
    setBusy(true);
    try {
      await adminPromoterProfileAction(token, profileId, action);
      toast.success("Promoter updated");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const payoutAction = async (payoutId: number, action: string) => {
    if (!token) return;
    setBusy(true);
    try {
      await adminPromoterPayoutAction(token, payoutId, action, note);
      toast.success(`Payout ${action} recorded`);
      setNote("");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const payouts = useMemo(() => {
    const rows = data?.payouts || [];
    if (payoutFilter === "ALL") return rows;
    return rows.filter((p: any) => p.status === payoutFilter);
  }, [data, payoutFilter]);

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground p-6">Loading promoters...</p>;
  }
  if (error && !data) {
    return <p className="text-sm text-red-600 p-6">{error}</p>;
  }
  if (!data) return null;

  const t = data.totals || {};

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold">Promoters</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Oversight of promoter programmes, commissions and Paystack payouts across all organisers.
        </p>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          ["Pending", t.pending_kobo],
          ["Available", t.available_kobo],
          ["Processing", t.processing_kobo],
          ["Paid", t.paid_kobo],
          ["Reversed", t.reversed_kobo],
        ].map(([label, value]) => (
          <div key={String(label)} className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-lg font-bold mt-1">{formatNaira(Number(value || 0))}</p>
          </div>
        ))}
      </div>

      <nav className="flex flex-wrap gap-2 border-b border-border pb-2">
        {TABS.map((item) => (
          <button
            key={item}
            onClick={() => setTab(item)}
            className={`px-3 py-2 rounded-lg text-sm font-semibold ${
              tab === item ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"
            }`}
          >
            {item}
          </button>
        ))}
      </nav>

      {tab === "Overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="bg-card border border-border rounded-2xl p-5">
            <h2 className="font-bold mb-3">Active programmes</h2>
            {(data.programmes || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No enabled promoter programmes.</p>
            ) : (
              <div className="space-y-3">
                {(data.programmes || []).map((p: any) => (
                  <div key={p.id} className="border border-border rounded-xl p-3">
                    <div className="font-semibold text-sm">{p.event_title}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Default: {p.default_type === "PERCENTAGE" ? `${p.default_value}%` : formatNaira(p.default_value)} per ticket
                      {p.max_budget_kobo ? ` · Budget ${formatNaira(p.max_budget_kobo)}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="bg-card border border-border rounded-2xl p-5">
            <h2 className="font-bold mb-3">Partnerships</h2>
            {(data.partnerships || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No promoter partnerships yet.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {(data.partnerships || []).slice(0, 50).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 border border-border rounded-xl p-3 text-sm">
                    <div>
                      <div className="font-semibold">{p.promoter_name}</div>
                      <div className="text-xs text-muted-foreground">{p.event_title} · {p.code}</div>
                    </div>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-secondary">{p.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "Promoters" && (
        <section className="bg-card border border-border rounded-2xl p-5 overflow-x-auto">
          <h2 className="font-bold mb-4">Promoter profiles</h2>
          {(data.promoters || []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No promoters yet.</p>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Promoter</th>
                  <th className="py-2 pr-4">Bank</th>
                  <th className="py-2 pr-4">Partnerships</th>
                  <th className="py-2 pr-4">Available</th>
                  <th className="py-2 pr-4">Paid</th>
                  <th className="py-2 pr-4">Recovery owed</th>
                  <th className="py-2">Controls</th>
                </tr>
              </thead>
              <tbody>
                {(data.promoters || []).map((p: any) => (
                  <tr key={p.id} className="border-b border-border/60 last:border-0 align-top">
                    <td className="py-3 pr-4">
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xs text-muted-foreground">{p.email}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {p.bank_name ? (
                        <>
                          <div>{p.bank_name} · {String(p.account_number || "").slice(-4)}</div>
                          <div>{p.account_name}</div>
                          <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${p.bank_verified ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>
                            {p.bank_verified ? "Verified" : "Unverified"}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">No bank added</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">{p.partnerships_count}</td>
                    <td className="py-3 pr-4">{formatNaira(p.available_kobo)}</td>
                    <td className="py-3 pr-4">{formatNaira(p.paid_kobo)}</td>
                    <td className="py-3 pr-4">{formatNaira(p.recovery_owed_kobo)}</td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          disabled={busy}
                          onClick={() => profileAction(p.id, p.payouts_suspended ? "unsuspend" : "suspend")}
                          className="px-2.5 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary disabled:opacity-60"
                        >
                          {p.payouts_suspended ? "Unsuspend payouts" : "Suspend payouts"}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => profileAction(p.id, p.bank_verified ? "unverify_bank" : "verify_bank")}
                          className="px-2.5 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary disabled:opacity-60"
                        >
                          {p.bank_verified ? "Unverify bank" : "Verify bank"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {tab === "Payouts" && (
        <section className="bg-card border border-border rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold">Payouts</h2>
            <div className="flex flex-wrap gap-2">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reconciliation note (optional)"
                className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
              />
              <select
                value={payoutFilter}
                onChange={(e) => setPayoutFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
              >
                {["ALL", "PENDING", "PROCESSING", "COMPLETED", "FAILED", "REJECTED"].map((s) => (
                  <option key={s} value={s}>{s === "ALL" ? "All statuses" : s}</option>
                ))}
              </select>
            </div>
          </div>
          {payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No promoter payouts match this filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-2 pr-4">Promoter</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Reference / transfer</th>
                    <th className="py-2 pr-4">Bank</th>
                    <th className="py-2 pr-4">Attempts</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((p: any) => (
                    <tr key={p.id} className="border-b border-border/60 last:border-0 align-top">
                      <td className="py-3 pr-4">{p.promoter_email}</td>
                      <td className="py-3 pr-4 font-semibold">{formatNaira(p.amount_kobo)}</td>
                      <td className="py-3 pr-4">
                        {p.status}
                        {p.failure_reason && <div className="text-xs text-red-600">{p.failure_reason}</div>}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs">
                        <div>{p.reference}</div>
                        {p.transfer_code && <div className="text-muted-foreground">{p.transfer_code}</div>}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {p.bank_name} · {p.account_name} · {String(p.account_number || "").slice(-4)}
                      </td>
                      <td className="py-3 pr-4">{p.attempts || 0}</td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(p.status === "PENDING" || p.status === "PROCESSING") && (
                            <>
                              <button
                                disabled={busy}
                                onClick={() => payoutAction(p.id, "complete")}
                                className="px-2.5 py-1.5 rounded-lg bg-green-600 text-white text-xs font-semibold disabled:opacity-60"
                              >
                                Mark completed
                              </button>
                              <button
                                disabled={busy}
                                onClick={() => payoutAction(p.id, "fail")}
                                className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold disabled:opacity-60"
                              >
                                Mark failed
                              </button>
                            </>
                          )}
                          {(p.status === "FAILED" || p.status === "REJECTED") && (
                            <button
                              disabled={busy}
                              onClick={() => payoutAction(p.id, "retry")}
                              className="px-2.5 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary disabled:opacity-60"
                            >
                              Retry transfer
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "Commissions" && (
        <section className="bg-card border border-border rounded-2xl p-5 overflow-x-auto">
          <h2 className="font-bold mb-4">Commission ledger</h2>
          {(data.commissions || []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No commissions recorded yet.</p>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Promoter</th>
                  <th className="py-2 pr-4">Event</th>
                  <th className="py-2 pr-4">Order</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Payment ref</th>
                  <th className="py-2">Payout ref</th>
                </tr>
              </thead>
              <tbody>
                {(data.commissions || []).map((c: any) => (
                  <tr key={c.id} className="border-b border-border/60 last:border-0 align-top">
                    <td className="py-3 pr-4">{c.promoter_email}</td>
                    <td className="py-3 pr-4">{c.event_title}</td>
                    <td className="py-3 pr-4">#{c.order_id}</td>
                    <td className="py-3 pr-4 font-semibold">{formatNaira(c.amount_kobo)}</td>
                    <td className="py-3 pr-4">{c.status}</td>
                    <td className="py-3 pr-4 font-mono text-xs">{c.payment_reference || "-"}</td>
                    <td className="py-3 font-mono text-xs">{c.payout_reference || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
