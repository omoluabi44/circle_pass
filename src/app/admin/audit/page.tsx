"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, Search, RefreshCw, AlertCircle } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";

type AuditRow = {
  id: number;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  before: any;
  after: any;
  ip_address?: string;
  created_at: string;
};

export default function AdminAuditPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [count, setCount] = useState(0);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError("");
      const url = new URL(`${API_URL}/admin/audit-logs/`);
      if (search.trim()) url.searchParams.set("search", search.trim());
      if (actionFilter) url.searchParams.set("action", actionFilter);
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load audit logs");
      const data = await res.json();
      setRows(data.results || []);
      setActions(data.actions || []);
      setCount(data.count || 0);
    } catch (e: any) {
      setError(e.message || "Failed to load audit logs");
    } finally {
      setLoading(false);
    }
  }, [token, search, actionFilter]);

  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [token, load]);

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      <header>
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2.5">
          <FileText className="w-7 h-7 text-primary" /> Audit Logs
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Every admin action and sensitive organiser action, with who, what, when and the before/after values. Records are read-only.
        </p>
      </header>

      <div className="bg-card border border-border rounded-2xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, action, summary or entity..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
        >
          <option value="">All actions</option>
          {actions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button
          type="button"
          onClick={load}
          className="p-2 rounded-xl border border-border hover:bg-secondary text-muted-foreground"
          title="Refresh"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-xl px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {count} record{count === 1 ? "" : "s"}
        </div>
        {loading ? (
          <div className="p-12 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">No audit records found.</div>
        ) : (
          <div className="divide-y divide-border">
            {rows.map((row) => (
              <div key={row.id} className="px-4 py-3 hover:bg-secondary/30">
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                  className="w-full text-left flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4"
                >
                  <span className="text-xs text-muted-foreground whitespace-nowrap w-40">{formatLagosDateTime(row.created_at)}</span>
                  <span className="font-semibold text-foreground text-sm">{row.actor_name || "System"}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary w-fit">{row.action}</span>
                  <span className="text-sm text-muted-foreground flex-1 truncate">{row.summary}</span>
                  <span className="text-[11px] text-muted-foreground">{row.entity_type} {row.entity_id}</span>
                </button>
                {expanded === row.id && (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="font-bold text-muted-foreground mb-1">Before</p>
                      <pre className="bg-secondary/60 rounded-xl p-3 overflow-x-auto whitespace-pre-wrap">{JSON.stringify(row.before, null, 2)}</pre>
                    </div>
                    <div>
                      <p className="font-bold text-muted-foreground mb-1">After</p>
                      <pre className="bg-secondary/60 rounded-xl p-3 overflow-x-auto whitespace-pre-wrap">{JSON.stringify(row.after, null, 2)}</pre>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}