"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { toast } from "react-hot-toast";

function naira(kobo: number) {
  return `₦${Math.round((Number(kobo) || 0) / 100).toLocaleString("en-NG")}`;
}

export default function AdminMoneyReportsPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (start) params.set("start", start);
      if (end) params.set("end", end);
      const res = await fetch(`${API_URL}/admin/money-reports/?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not load money reports.");
      setData(json);
    } catch (e: any) {
      toast.error(e?.message || "Could not load money reports.");
    } finally {
      setLoading(false);
    }
  }, [token, period, start, end]);

  useEffect(() => {
    load();
  }, [load]);

  const downloadCsv = async () => {
    if (!token) return;
    setDownloading(true);
    try {
      const params = new URLSearchParams({ period, format: "csv" });
      if (start) params.set("start", start);
      if (end) params.set("end", end);
      const res = await fetch(`${API_URL}/admin/money-reports/?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not export CSV.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `circlepass-money-${period}-${data?.start || ""}-to-${data?.end || ""}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      toast.error(e?.message || "Could not export CSV.");
    } finally {
      setDownloading(false);
    }
  };

  const totals = data?.totals || {};

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Money Reports</h1>
          <p className="text-muted-foreground mt-1">Revenue, CirclePass fees, refunds and payouts by day, week or month in Lagos time, matching gateway settlements.</p>
        </div>
        <button
          type="button"
          onClick={downloadCsv}
          disabled={downloading || !data}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-60"
        >
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Export CSV
        </button>
      </header>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-end bg-card border border-border rounded-xl p-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Group by</label>
          <select value={period} onChange={(e) => setPeriod(e.target.value as any)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Start date</label>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">End date</label>
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
        {data?.start && <span className="text-xs text-muted-foreground sm:ml-auto">Showing {data.start} to {data.end}</span>}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ["Gross revenue", naira(totals.gross_revenue)],
          ["CirclePass fees", naira(totals.circlepass_fees)],
          ["Refunds", naira(totals.refunds)],
          ["Payouts", naira(totals.payouts)],
          ["Tickets sold", String(totals.tickets_sold ?? 0)],
        ].map(([label, value]) => (
          <div key={label} className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className="text-xl font-extrabold text-foreground mt-1">{value}</p>
          </div>
        ))}
      </div>

      <div className="bg-background border border-border rounded-xl overflow-hidden overflow-x-auto">
        {loading ? (
          <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
        ) : (
          <table className="w-full text-sm text-left min-w-[760px]">
            <thead className="bg-muted text-muted-foreground font-bold text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Orders</th>
                <th className="px-4 py-3">Tickets</th>
                <th className="px-4 py-3">Gross revenue</th>
                <th className="px-4 py-3">CirclePass fees</th>
                <th className="px-4 py-3">Refunds</th>
                <th className="px-4 py-3">Payouts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data?.rows || []).map((r: any) => (
                <tr key={r.bucket} className="hover:bg-secondary/40">
                  <td className="px-4 py-3 font-bold text-foreground whitespace-nowrap">{r.bucket}</td>
                  <td className="px-4 py-3">{r.orders}</td>
                  <td className="px-4 py-3">{r.tickets_sold}</td>
                  <td className="px-4 py-3 font-medium">{naira(r.gross_revenue)}</td>
                  <td className="px-4 py-3">{naira(r.circlepass_fees)}</td>
                  <td className="px-4 py-3 text-destructive">{naira(r.refunds)}</td>
                  <td className="px-4 py-3">{naira(r.payouts)} <span className="text-xs text-muted-foreground">({r.payouts_count})</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
