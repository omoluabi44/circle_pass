"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Mail, RotateCcw, Search, ShieldAlert, X } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";
import { toast } from "react-hot-toast";

function naira(kobo: number) {
  return `₦${Math.round((Number(kobo) || 0) / 100).toLocaleString("en-NG")}`;
}

export default function AdminOrdersPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>({ count: 0, pages: 1, results: [] });
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emailValue, setEmailValue] = useState("");
  const [refundReason, setRefundReason] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "20" });
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`${API_URL}/admin/orders/?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not load orders.");
      setData(json);
    } catch (e: any) {
      toast.error(e?.message || "Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, [token, q, statusFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openOrder = async (id: number) => {
    if (!token) return;
    setLoadingDetail(true);
    try {
      const res = await fetch(`${API_URL}/admin/orders/${id}/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not load order.");
      setSelected(json);
      setEmailValue(json.buyer_email || "");
      setRefundReason("");
    } catch (e: any) {
      toast.error(e?.message || "Could not load order.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const runAction = async (action: string, extra: Record<string, any> = {}) => {
    if (!token || !selected) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/orders/${selected.id}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, ...extra }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Action failed.");
      toast.success(json.detail || "Done.");
      const detailRes = await fetch(`${API_URL}/admin/orders/${selected.id}/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (detailRes.ok) {
        const fresh = await detailRes.json();
        setSelected(fresh);
        setEmailValue(fresh.buyer_email || "");
      }
      load();
    } catch (e: any) {
      toast.error(e?.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <header>
        <h1 className="text-3xl font-bold text-foreground">Orders &amp; Tickets</h1>
        <p className="text-muted-foreground mt-1">Search by name, email, phone or order ID. Open an order to resend tickets, change the email, mark checked in or log a refund.</p>
      </header>

      <form
        onSubmit={(e) => { e.preventDefault(); setPage(1); load(); }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, email, phone or CP-00000001"
            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-border bg-background text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground"
        >
          <option value="">All statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="PENDING">Pending</option>
          <option value="FAILED">Failed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <button type="submit" className="px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90">
          Search
        </button>
      </form>

      <div className="bg-background border border-border rounded-xl overflow-hidden overflow-x-auto">
        {loading ? (
          <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
        ) : data.results?.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">No orders match your search.</div>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-muted text-muted-foreground font-bold text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Tickets</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.results.map((o: any) => (
                <tr key={o.id} className="hover:bg-secondary/50">
                  <td className="px-4 py-3 font-bold text-foreground">{o.order_number}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">{o.buyer_name || "Guest"}</p>
                    <p className="text-xs text-muted-foreground">{o.buyer_email}{o.buyer_phone ? ` · ${o.buyer_phone}` : ""}</p>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{o.event?.title}</td>
                  <td className="px-4 py-3 font-bold text-foreground">{naira(o.total_amount)}</td>
                  <td className="px-4 py-3 text-muted-foreground">{o.checked_in_count}/{o.ticket_count} in</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                      o.status === "COMPLETED" ? "bg-success/10 text-success" :
                      o.status === "PENDING" ? "bg-amber-500/10 text-amber-600" :
                      "bg-destructive/10 text-destructive"
                    }`}>{o.status}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{formatLagosDateTime(o.created_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => openOrder(o.id)} className="px-3 py-1.5 bg-primary/10 text-primary rounded-lg text-xs font-bold hover:bg-primary/20">
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{data.count} order(s) · Page {data.page} of {data.pages}</span>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border disabled:opacity-40">
            <ArrowLeft className="w-4 h-4" /> Prev
          </button>
          <button type="button" disabled={page >= (data.pages || 1)} onClick={() => setPage((p) => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border disabled:opacity-40">
            Next <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {(selected || loadingDetail) && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end" onClick={() => { if (!busy) setSelected(null); }}>
          <div className="w-full max-w-xl bg-background h-full overflow-y-auto p-6 space-y-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-foreground">{selected ? selected.order_number : "Order"}</h2>
              <button type="button" onClick={() => setSelected(null)} className="p-2 rounded-lg hover:bg-secondary"><X className="w-4 h-4" /></button>
            </div>
            {loadingDetail || !selected ? (
              <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><p className="text-xs text-muted-foreground">Buyer</p><p className="font-bold text-foreground">{selected.buyer_name || "Guest"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Email</p><p className="font-medium text-foreground break-all">{selected.buyer_email || "-"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Phone</p><p className="font-medium text-foreground">{selected.buyer_phone || "-"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Status</p><p className="font-bold text-foreground">{selected.status}</p></div>
                  <div><p className="text-xs text-muted-foreground">Event</p><p className="font-medium text-foreground">{selected.event?.title}</p></div>
                  <div><p className="text-xs text-muted-foreground">Placed</p><p className="font-medium text-foreground">{formatLagosDateTime(selected.created_at)}</p></div>
                </div>

                <div className="rounded-xl border border-border p-4 space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{naira(selected.subtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span>-{naira(selected.discount_amount)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">CirclePass fee</span><span>{naira(selected.fee_amount)}</span></div>
                  <div className="flex justify-between font-bold border-t border-border pt-1"><span>Total</span><span>{naira(selected.total_amount)}</span></div>
                  {selected.payment && (
                    <p className="text-xs text-muted-foreground pt-2">
                      Payment: {selected.payment.status} · {selected.payment.provider} · {selected.payment.reference}
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-bold text-foreground mb-2">Tickets</h3>
                  <div className="space-y-2">
                    {(selected.tickets || []).map((t: any) => (
                      <div key={t.id} className="rounded-lg border border-border p-3 text-xs flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">{t.attendee_name || "Attendee"} · {String(t.ticket_type_name || "").toUpperCase()}</p>
                          <p className="text-muted-foreground truncate">{t.attendee_email || "-"}</p>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full font-bold ${t.status === "USED" ? "bg-success/10 text-success" : t.status === "INVALIDATED" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>{t.status}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-border p-4">
                  <h3 className="text-sm font-bold text-foreground">Actions</h3>
                  <button type="button" disabled={busy} onClick={() => runAction("resend")} className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-border text-sm font-bold hover:bg-secondary disabled:opacity-60">
                    <Mail className="w-4 h-4" /> Resend tickets
                  </button>
                  <div className="flex gap-2">
                    <input type="email" value={emailValue} onChange={(e) => setEmailValue(e.target.value)} placeholder="New ticket email" className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                    <button type="button" disabled={busy || !emailValue.trim()} onClick={() => runAction("change_email", { email: emailValue.trim() })} className="px-4 py-2 rounded-lg bg-secondary border border-border text-sm font-bold hover:bg-secondary/70 disabled:opacity-60">
                      Change email
                    </button>
                  </div>
                  <button type="button" disabled={busy} onClick={() => runAction("mark_checked_in")} className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-border text-sm font-bold hover:bg-secondary disabled:opacity-60">
                    <CheckCircle2 className="w-4 h-4" /> Mark checked in
                  </button>
                  <div className="flex gap-2 pt-2 border-t border-border">
                    <input type="text" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Refund reason" className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                    <button type="button" disabled={busy || !refundReason.trim()} onClick={() => runAction("refund", { reason: refundReason.trim() })} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-destructive/10 text-destructive border border-destructive/20 text-sm font-bold hover:bg-destructive/20 disabled:opacity-60">
                      <RotateCcw className="w-4 h-4" /> Log refund
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" /> Every action is written to the audit log.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
