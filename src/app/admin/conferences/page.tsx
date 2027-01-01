"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { conferenceApi, formatConferenceDate, errorMessage } from "@/lib/conference";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "published", label: "Published" },
  { id: "draft", label: "Draft" },
  { id: "hidden", label: "Hidden" },
  { id: "cancelled", label: "Cancelled" },
];

export default function AdminConferencesPage() {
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
    const res = await conferenceApi(`/admin/conferences/?${params.toString()}`, {}, token);
    if (!res.ok) {
      setError(errorMessage(res.data, "Could not load conferences."));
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
    if (action === "hide") {
      const ok = window.confirm(`Hide “${item.title}” from the public site?`);
      if (!ok) return;
    }
    setBusy(`${action}-${item.id}`);
    setNotice("");
    setActionError("");
    try {
      const res = await conferenceApi(`/admin/conferences/${item.id}/action/`, {
        method: "POST", body: JSON.stringify({ action, reason }),
      }, token);
      if (!res.ok) { setActionError(errorMessage(res.data, "Could not complete that action.")); return; }
      setItems((prev) => prev.map((row) => row.id === item.id ? { ...row, ...res.data } : row));
      setNotice(action === "hide" ? "Conference hidden." : action === "unhide" ? "Conference is visible again." : action === "feature" ? "Featured on Home." : "Removed from Home feature.");
      setReloadKey((k) => k + 1);
    } finally { setBusy(""); }
  };

  const exportCsv = async () => {
    if (!token) return;
    setExportBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/conferences/export/`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) { setActionError("Could not export conferences."); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "conferences.csv"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } finally { setExportBusy(false); }
  };

  return (
    <div>
      <header className="v7-between" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">What is on CirclePass</span>
          <h1 style={{ fontSize: "clamp(28px,4vw,40px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Conferences</h1>
          <p className="v7-mu">Programme, speakers, sponsors &amp; what happens on the day.</p>
        </div>
        <div className="v7-actions">
          <button type="button" className="bt w2" disabled={exportBusy} onClick={exportCsv}>{exportBusy ? "Exporting…" : "Export CSV"}</button>
          <Link className="bt w2" href="/admin/switched-on">What is switched on</Link>
        </div>
      </header>

      <div className="v7-stat-grid v7-mt">
        <div className="v7-stat"><b>{Number(stats.conferences || 0).toLocaleString()}</b><span>Conferences</span></div>
        <div className="v7-stat"><b>{Number(stats.delegates || 0).toLocaleString()}</b><span>Delegates</span></div>
        <div className="v7-stat"><b>{Number(stats.sessions || 0).toLocaleString()}</b><span>Sessions</span></div>
        <div className="v7-stat"><b>{Number(stats.sponsors || 0).toLocaleString()}</b><span>Sponsors</span></div>
      </div>

      <div className="v7-tabs v7-mt">
        {FILTERS.map((f) => <button key={f.id} type="button" className={filter === f.id ? "on" : ""} onClick={() => setFilter(f.id)}>{f.label}</button>)}
      </div>

      <div className="v7-search" style={{ marginTop: 0 }}>
        <input className="in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conference, organiser or slug" aria-label="Search conferences" />
        {q && <button type="button" className="bt w2" onClick={() => setQ("")}>Clear</button>}
        <button type="button" className="bt w2" onClick={() => setReloadKey((k) => k + 1)}>Refresh</button>
      </div>

      {error && <div className="v7-err" role="alert">{error} <button type="button" className="lk" onClick={() => setReloadKey((k) => k + 1)}>Try again</button></div>}
      {notice && <div className="v7-ok" role="status" style={{ marginBottom: 12 }}>{notice}</div>}
      {actionError && <div className="v7-err" role="alert" style={{ marginBottom: 12 }}>{actionError}</div>}

      {loading ? (
        <div className="v7-empty">Loading conferences…</div>
      ) : items.length === 0 ? (
        <div className="v7-empty">
          <h3 style={{ fontSize: 22, marginBottom: 6 }}>No conferences found</h3>
          <p className="v7-small v7-mu">{query || filter !== "all" ? "Try a different search or filter." : "Conference events will appear here when organisers add a programme."}</p>
        </div>
      ) : (
        <div className="v7-table-wrap">
          <table className="v7-table" style={{ minWidth: 900 }}>
            <thead>
              <tr><th>Conference</th><th>Organiser</th><th>Date</th><th>Going</th><th>Sessions</th><th>Sponsors</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.title}</strong>
                    <div className="v7-small v7-mu">{c.slug}{c.is_featured ? " · On Home" : ""}</div>
                  </td>
                  <td className="v7-small">{c.organizer_name || "—"}</td>
                  <td className="v7-small">{c.start_time ? formatConferenceDate(c.start_time) : "No date yet"}</td>
                  <td>{Number(c.going || 0).toLocaleString()}</td>
                  <td>{Number(c.sessions_count || 0).toLocaleString()}</td>
                  <td>{Number(c.sponsors_count || 0).toLocaleString()}</td>
                  <td>
                    <span className={`v7-tag ${c.is_hidden ? "no" : c.status === "PUBLISHED" || c.status === "LIVE" ? "ok" : ""}`}>
                      {c.is_hidden ? "Hidden" : c.status === "PUBLISHED" || c.status === "LIVE" ? "Published" : c.status === "DRAFT" ? "Draft" : c.status === "CANCELLED" ? "Cancelled" : c.status}
                    </span>
                  </td>
                  <td>
                    <div className="v7-actions">
                      <Link className="bt" style={{ minHeight: 36, padding: "0 12px", fontSize: 12 }} href={`/admin/events/${c.id}/edit`}>Edit</Link>
                      <a className="lk v7-small" href={c.public_url} target="_blank" rel="noreferrer">Public page</a>
                      <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 10px", fontSize: 12 }} disabled={busy === `hide-${c.id}`} onClick={() => act(c, c.is_hidden ? "unhide" : "hide")}>{c.is_hidden ? "Unhide" : "Hide"}</button>
                      <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 10px", fontSize: 12 }} disabled={busy === `feature-${c.id}`} onClick={() => act(c, c.is_featured ? "unfeature" : "feature")}>{c.is_featured ? "Unfeature" : "Feature on Home"}</button>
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
