"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "@/context/AuthContext";
import { formatNaira, getPromoterHubSales } from "@/lib/api/promoters";

const STATUSES = ["ALL", "PENDING", "AVAILABLE", "PROCESSING", "PAID", "REVERSED"];

export default function PromoterHubSalesPage() {
  const { data: session, status } = useSession();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [eventFilter, setEventFilter] = useState("ALL");

  const token = session?.accessToken as string;
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      setRows(await getPromoterHubSales(token));
    } catch (err: any) {
      setError(err.message || "Could not load sales");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const events = useMemo(
    () => Array.from(new Set(rows.map((r) => r.event_title))).sort(),
    [rows],
  );
  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (filter !== "ALL" && r.status !== filter) return false;
        if (eventFilter !== "ALL" && r.event_title !== eventFilter) return false;
        return true;
      }),
    [rows, filter, eventFilter],
  );

  if (loading) return <p className="text-sm text-muted-foreground">Loading sales...</p>;
  if (error) return <p className="text-sm text-muted-foreground">{error}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
        >
          <option value="ALL">All events</option>
          {events.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s === "ALL" ? "All statuses" : s}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">No attributed sales match this filter.</p>
      ) : (
        <div className="bg-card border border-border rounded-2xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-secondary/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Ticket category</th>
                <th className="px-4 py-3">Purchase date</th>
                <th className="px-4 py-3">Sale status</th>
                <th className="px-4 py-3">Sale value</th>
                <th className="px-4 py-3">Commission</th>
                <th className="px-4 py-3">Commission status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold">{r.event_title}</td>
                  <td className="px-4 py-3">{r.tier || "-"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {r.purchase_date ? new Date(r.purchase_date).toLocaleDateString("en-NG") : "-"}
                  </td>
                  <td className="px-4 py-3">{r.sale_status}</td>
                  <td className="px-4 py-3">{formatNaira(r.sale_value_kobo)}</td>
                  <td className="px-4 py-3 font-semibold">{formatNaira(r.amount_kobo)}</td>
                  <td className="px-4 py-3">
                    {r.status}
                    {r.payout_reference && (
                      <div className="text-xs text-muted-foreground">Payout {r.payout_reference}</div>
                    )}
                    {r.note && (
                      <div className="text-xs text-muted-foreground max-w-xs">{r.note}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
