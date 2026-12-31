"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Loader2, RefreshCw, Search } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";

function naira(kobo: number) {
  return `₦${Math.round((Number(kobo) || 0) / 100).toLocaleString("en-NG")}`;
}

export default function AdminTransactionsPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>({ count: 0, pages: 1, results: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "25" });
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`${API_URL}/admin/orders/?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not load transactions.");
      setData(json);
    } catch (e: any) {
      setError(e?.message || "Could not load transactions.");
    } finally {
      setLoading(false);
    }
  }, [token, page, q]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = Array.isArray(data?.results) ? data.results : [];

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Transactions</h1>
          <p className="text-muted-foreground mt-1">Orders, payments and gateway references in one place.</p>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            load();
          }}
        >
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Order, buyer or event"
              className="pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground w-56"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90">
            Search
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border text-sm font-semibold hover:bg-secondary disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </button>
        </form>
      </header>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          {error}
        </div>
      ) : loading && rows.length === 0 ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading transactions…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">
          No transactions found.
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Order status</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o: any) => (
                <tr key={o.id} className="border-t border-border align-top">
                  <td className="px-4 py-3 font-semibold text-foreground whitespace-nowrap">{o.order_number}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">{o.buyer_name || "—"}</p>
                    <p className="text-xs text-muted-foreground">{o.buyer_email || ""}</p>
                  </td>
                  <td className="px-4 py-3 text-foreground">{o.event?.title || "—"}</td>
                  <td className="px-4 py-3 font-semibold text-foreground whitespace-nowrap">{naira(o.total_amount)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex px-2 py-1 rounded-full text-xs font-semibold bg-secondary text-secondary-foreground">
                      {o.status || "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {o.payment ? (
                      <>
                        <p className="text-foreground">{o.payment.provider} · {o.payment.status}</p>
                        <p className="text-xs text-muted-foreground">{o.payment.channel || ""} {o.payment.reference ? `· ${o.payment.reference}` : ""}</p>
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                    {o.created_at ? formatLagosDateTime(o.created_at) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {Number(data?.count || 0).toLocaleString()} transactions · page {Number(data?.page || page)} of {Math.max(1, Number(data?.pages || 1))}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border disabled:opacity-40"
          >
            <ArrowLeft className="w-4 h-4" /> Prev
          </button>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= Number(data?.pages || 1) || loading}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border disabled:opacity-40"
          >
            Next <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
