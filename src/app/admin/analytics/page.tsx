"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

function naira(kobo: number) {
  return `₦${Math.round((Number(kobo) || 0) / 100).toLocaleString("en-NG")}`;
}

const PERIODS = [
  { value: "daily", label: "Today" },
  { value: "weekly", label: "This week" },
  { value: "monthly", label: "This month" },
  { value: "yearly", label: "This year" },
  { value: "all", label: "All time" },
];

export default function AdminAnalyticsPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [period, setPeriod] = useState("monthly");
  const [overview, setOverview] = useState<any>(null);
  const [revenue, setRevenue] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [overviewRes, revenueRes] = await Promise.all([
        fetch(`${API_URL}/admin/overview/`, { headers, cache: "no-store" }),
        fetch(`${API_URL}/admin/revenue/?period=${period}`, { headers, cache: "no-store" }),
      ]);
      const overviewJson = await overviewRes.json();
      if (!overviewRes.ok) throw new Error(overviewJson.detail || "Could not load platform analytics.");
      const revenueJson = await revenueRes.json();
      if (!revenueRes.ok) throw new Error(revenueJson.detail || "Could not load revenue figures.");
      setOverview(overviewJson);
      setRevenue(revenueJson);
    } catch (e: any) {
      setError(e?.message || "Could not load platform analytics.");
    } finally {
      setLoading(false);
    }
  }, [token, period]);

  useEffect(() => {
    load();
  }, [load]);

  const windows = overview?.windows || {};
  const today = windows.today || {};
  const last7 = windows["7d"] || {};
  const last30 = windows["30d"] || {};

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Event Intelligence</h1>
          <p className="text-muted-foreground mt-1">Platform visits, tickets, users and sales from live data.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground"
            aria-label="Revenue period"
          >
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-semibold hover:bg-secondary disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Retry
          </button>
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          {error}
        </div>
      ) : loading && !overview ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading analytics…
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total site visits" value={Number(overview?.total_event_visits || 0).toLocaleString()} sub="Event page visits" />
            <StatCard label="Visits today" value={Number(today.event_page_visits ?? today.visits ?? overview?.total_event_visits ?? 0).toLocaleString()} sub={`7 days: ${Number(last7.visits ?? 0).toLocaleString()} · 30 days: ${Number(last30.visits ?? 0).toLocaleString()}`} />
            <StatCard label="Tickets sold (all time)" value={Number(overview?.total_tickets_sold || 0).toLocaleString()} sub={`Today: ${Number(today.tickets_sold || 0).toLocaleString()} · 30 days: ${Number(last30.tickets_sold || 0).toLocaleString()}`} />
            <StatCard label="Users" value={Number(overview?.total_users || 0).toLocaleString()} sub={`New today: ${Number(today.new_users || 0)} · 30 days: ${Number(last30.new_users || 0)}`} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Events" value={Number(overview?.active_events || 0).toLocaleString()} sub={`${Number(overview?.live_events_count || 0)} live · ${Number(overview?.upcoming_events_count || 0)} upcoming`} />
            <StatCard label="Checked in" value={Number(overview?.total_ticket_scans || 0).toLocaleString()} sub="Total ticket scans" />
            <StatCard label="Gross sales" value={naira(revenue?.gross_sales || 0)} sub={`${Number(revenue?.paid_orders || 0).toLocaleString()} paid orders`} />
            <StatCard label="Platform fees" value={naira(revenue?.circlepass_fees || 0)} sub="Owner / finance only" />
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-2xl font-extrabold text-foreground mt-2">{value}</p>
      {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    </div>
  );
}
