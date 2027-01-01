"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { conferenceApi, errorMessage } from "@/lib/conference";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "reported", label: "Reported" },
  { id: "hidden", label: "Hidden" },
  { id: "closed", label: "Closed" },
];

export default function AdminCommunitiesPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({});
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ filter });
    if (query) params.set("q", query);
    const res = await conferenceApi(`/admin/communities/?${params.toString()}`, {}, token);
    if (!res.ok) {
      setError(errorMessage(res.data, "Could not load communities."));
      setItems([]);
    } else {
      setItems(Array.isArray(res.data?.results) ? res.data.results : []);
      setStats(res.data?.stats || {});
    }
    setLoading(false);
  }, [token, filter, query]);

  useEffect(() => { load(); }, [load, reloadKey]);

  const act = async (item: any, action: string) => {
    let reason = "";
    if (action === "report") {
      reason = window.prompt(`Why are you reporting ${item.name}?`) || "";
      if (!reason.trim()) return;
    }
    if (action === "hide" && !window.confirm(`Hide ${item.name} from the public site?`)) return;
    if (action === "close" && !window.confirm(`Close ${item.name}? Its public page will stop showing events.`)) return;
    setBusy(`${action}-${item.id}`);
    setNotice("");
    setActionError("");
    try {
      const res = await conferenceApi(`/admin/communities/${item.id}/action/`, {
        method: "POST", body: JSON.stringify({ action, reason }),
      }, token);
      if (!res.ok) { setActionError(errorMessage(res.data, "Could not complete that action.")); return; }
      setItems((prev) => prev.map((row) => row.id === item.id ? { ...row, ...res.data } : row));
      setNotice(action === "report" ? "Community marked as reported." : action === "hide" ? "Community hidden." : action === "close" ? "Community closed." : "Community restored.");
      setReloadKey((k) => k + 1);
    } finally { setBusy(""); }
  };

  const exportCsv = async () => {
    if (!token) return;
    setExportBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/communities/export/`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) { setActionError("Could not export communities."); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "communities.csv"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } finally { setExportBusy(false); }
  };

  return (
    <div>
      <header className="v7-between" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">What is on CirclePass</span>
          <h1 style={{ fontSize: "clamp(28px,4vw,40px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Communities</h1>
          <p className="v7-mu">Clubs &amp; groups that meet again &amp; again.</p>
        </div>
        <div className="v7-actions">
          <button type="button" className="bt w2" disabled={exportBusy} onClick={exportCsv}>{exportBusy ? "Exporting…" : "Export CSV"}</button>
          <Link className="bt w2" href="/admin/switched-on">What is switched on</Link>
        </div>
      </header>

      <div className="v7-stat-grid v7-mt">
        <div className="v7-stat"><b>{Number(stats.communities || 0).toLocaleString()}</b><span>Communities</span></div>
        <div className="v7-stat"><b>{Number(stats.people || 0).toLocaleString()}</b><span>People</span></div>
        <div className="v7-stat"><b>{Number(stats.meetups_this_month || 0).toLocaleString()}</b><span>Meet-ups this month</span></div>
      </div>

      <div className="v7-tabs v7-mt">
        {FILTERS.map((f) => <button key={f.id} type="button" className={filter === f.id ? "on" : ""} onClick={() => setFilter(f.id)}>{f.label}</button>)}
      </div>

      <div className="v7-search" style={{ marginTop: 0 }}>
        <input className="in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search community, organiser or slug" aria-label="Search communities" />
        {q && <button type="button" className="bt w2" onClick={() => setQ("")}>Clear</button>}
        <button type="button" className="bt w2" onClick={() => setReloadKey((k) => k + 1)}>Refresh</button>
      </div>

      {error && <div className="v7-err" role="alert">{error} <button type="button" className="lk" onClick={() => setReloadKey((k) => k + 1)}>Try again</button></div>}
      {notice && <div className="v7-ok" role="status" style={{ marginBottom: 12 }}>{notice}</div>}
      {actionError && <div className="v7-err" role="alert" style={{ marginBottom: 12 }}>{actionError}</div>}

      {loading ? (
        <div className="v7-empty">Loading communities…</div>
      ) : items.length === 0 ? (
        <div className="v7-empty">
          <h3 style={{ fontSize: 22, marginBottom: 6 }}>No communities found</h3>
          <p className="v7-small v7-mu">{query || filter !== "all" ? "Try a different search or filter." : "Clubs and groups created by organisers will appear here."}</p>
        </div>
      ) : (
        <div className="v7-table-wrap">
          <table className="v7-table" style={{ minWidth: 840 }}>
            <thead>
              <tr><th>Community</th><th>Organiser</th><th>Place</th><th>People</th><th>Meet-ups</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                    <div className="v7-small v7-mu">{c.slug}</div>
                    {c.report_reason && <div className="v7-small v7-mu">Report: {c.report_reason}</div>}
                  </td>
                  <td className="v7-small">{c.organizer_name || "—"}</td>
                  <td className="v7-small">{[c.venue_name, c.city].filter(Boolean).join(", ") || "—"}</td>
                  <td>{Number(c.member_count || 0).toLocaleString()}</td>
                  <td>{Number(c.events_count || 0).toLocaleString()}</td>
                  <td>
                    <span className={`v7-tag ${c.status === "ACTIVE" ? "ok" : c.status === "REPORTED" || c.status === "HIDDEN" ? "no" : ""}`}>
                      {c.status === "ACTIVE" ? "Open" : c.status === "REPORTED" ? "Reported" : c.status === "HIDDEN" ? "Hidden" : c.status === "CLOSED" ? "Closed" : c.status}
                    </span>
                  </td>
                  <td>
                    <div className="v7-actions">
                      <a className="lk v7-small" href={c.public_url} target="_blank" rel="noreferrer">Public page</a>
                      {c.status === "ACTIVE" && <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 10px", fontSize: 12 }} disabled={busy === `report-${c.id}`} onClick={() => act(c, "report")}>Report</button>}
                      {c.status !== "HIDDEN" && c.status !== "CLOSED" && <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 10px", fontSize: 12 }} disabled={busy === `hide-${c.id}`} onClick={() => act(c, "hide")}>Hide</button>}
                      {c.status !== "CLOSED" && <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 10px", fontSize: 12 }} disabled={busy === `close-${c.id}`} onClick={() => act(c, "close")}>Close</button>}
                      {(c.status === "HIDDEN" || c.status === "CLOSED" || c.status === "REPORTED") && <button type="button" className="bt" style={{ minHeight: 36, padding: "0 10px", fontSize: 12 }} disabled={busy === `restore-${c.id}`} onClick={() => act(c, "restore")}>Restore</button>}
                    </div>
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
