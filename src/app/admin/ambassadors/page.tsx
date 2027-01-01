"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import toast from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

const TABS = [
  { key: "PENDING", label: "Waiting" },
  { key: "APPROVED", label: "Approved" },
  { key: "DECLINED", label: "Declined" },
];

export default function AdminAmbassadorsPage() {
  const { data: session } = useSession();
  const [tab, setTab] = useState("PENDING");
  const [rows, setRows] = useState<any[]>([]);
  const [counts, setCounts] = useState<any>({ pending: 0, approved: 0, declined: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const token = (session as any)?.accessToken;

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/admin/ambassadors/?status=${tab}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load ambassador applications.");
      setRows(data.applications || []);
      setCounts(data.counts || {});
    } catch (err: any) {
      setError(err.message || "Could not load ambassador applications.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [token, tab]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: number, action: "approve" | "decline") => {
    if (!token) return;
    if (action === "decline" && !confirm("Decline this ambassador application?")) return;
    setBusyId(id);
    try {
      const res = await fetch(`${API_URL}/admin/ambassadors/${id}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update the application.");
      toast.success(action === "approve" ? "Ambassador approved" : "Application declined");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not update the application.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Ambassadors</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Review applications to the ambassador programme. Approved ambassadors get a link and their own page.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-background text-sm font-semibold hover:bg-secondary disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {TABS.map((t) => {
          const count = counts[t.key.toLowerCase()] ?? 0;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
                tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"
              }`}
            >
              {t.label} ({count})
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm">
          {error}
        </div>
      )}

      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 flex justify-center text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {tab === "PENDING" ? "No ambassador applications are waiting." : `No ${tab.toLowerCase()} ambassadors yet.`}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-secondary/50 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Applicant</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Code / Link</th>
                  <th className="px-4 py-3">Applied</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="border-t border-border align-top">
                    <td className="px-4 py-4">
                      <div className="font-bold text-foreground">{a.full_name}</div>
                      <div className="text-xs text-muted-foreground">{a.email}</div>
                      {a.school_or_work && <div className="text-xs text-muted-foreground mt-0.5">{a.school_or_work}</div>}
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">{a.phone}</td>
                    <td className="px-4 py-4 text-muted-foreground">{a.state || "-"}</td>
                    <td className="px-4 py-4">
                      {a.code ? (
                        <div>
                          <div className="font-mono text-xs">{a.code}</div>
                          <div className="text-[11px] text-muted-foreground break-all max-w-[220px]">{a.link}</div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs text-muted-foreground">
                      {a.created_at ? new Date(a.created_at).toLocaleDateString("en-NG") : "-"}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap justify-end gap-2">
                        {a.status !== "APPROVED" && (
                          <button
                            type="button"
                            disabled={busyId === a.id}
                            onClick={() => act(a.id, "approve")}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                        )}
                        {a.status !== "DECLINED" && (
                          <button
                            type="button"
                            disabled={busyId === a.id}
                            onClick={() => act(a.id, "decline")}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-destructive/40 text-destructive text-xs font-bold hover:bg-destructive/10 disabled:opacity-60"
                          >
                            <X className="w-3.5 h-3.5" /> Decline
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
      </div>
    </div>
  );
}
