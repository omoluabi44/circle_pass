"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { formatNaira, getPromoterOverview } from "@/lib/api/promoters";

const STATUSES = ["ALL", "PENDING", "AVAILABLE", "PROCESSING", "PAID", "REVERSED", "FAILED"];

export default function PromoterSalesPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const token = session?.accessToken as string;
  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      setData(await getPromoterOverview(token, id));
    } catch (err: any) {
      toast.error(err.message || "Could not load promoter sales");
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const rows = useMemo(() => {
    const commissions = data?.commissions || [];
    const q = search.trim().toLowerCase();
    return commissions.filter((c: any) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.promoter_name || "").toLowerCase().includes(q) ||
        String(c.promoter_email || "").toLowerCase().includes(q) ||
        String(c.order_id || "").includes(q) ||
        String(c.tier || "").toLowerCase().includes(q)
      );
    });
  }, [data, statusFilter, search]);

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Loading promoter sales...</p>;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ["Tickets sold", data.totals?.tickets_sold || 0],
          ["Sales value", formatNaira(data.totals?.sales_value_kobo)],
          ["Pending", formatNaira(data.totals?.pending_kobo)],
          ["Available", formatNaira(data.totals?.available_kobo)],
          ["Paid", formatNaira(data.totals?.paid_kobo)],
        ].map(([label, value]) => (
          <div key={String(label)} className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground font-medium">{label}</p>
            <p className="text-lg font-bold mt-1">{value}</p>
          </div>
        ))}
      </div>

      <section className="bg-card border border-border rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-bold">Sales & commissions</h2>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search promoter, order or tier"
              className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s === "ALL" ? "All statuses" : s}</option>
              ))}
            </select>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No promoter commissions match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Promoter</th>
                  <th className="py-2 pr-4">Order</th>
                  <th className="py-2 pr-4">Tier</th>
                  <th className="py-2 pr-4">Sale value</th>
                  <th className="py-2 pr-4">Commission</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Payment ref</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c: any) => (
                  <tr key={c.id} className="border-b border-border/60 last:border-0 align-top">
                    <td className="py-3 pr-4">
                      <div className="font-semibold">{c.promoter_name}</div>
                      <div className="text-xs text-muted-foreground">{c.promoter_email}</div>
                    </td>
                    <td className="py-3 pr-4">#{c.order_id}</td>
                    <td className="py-3 pr-4">{c.tier || "-"}</td>
                    <td className="py-3 pr-4">{formatNaira(c.sale_value_kobo)}</td>
                    <td className="py-3 pr-4 font-semibold">{formatNaira(c.amount_kobo)}</td>
                    <td className="py-3 pr-4">
                      {c.status}
                      {c.payout_reference && (
                        <div className="text-xs text-muted-foreground">Payout {c.payout_reference}</div>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">{c.payment_reference || "-"}</td>
                    <td className="py-3 text-xs text-muted-foreground">
                      {c.created_at ? new Date(c.created_at).toLocaleDateString("en-NG") : "-"}
                    </td>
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
