"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, formatConferenceDateTime, errorMessage } from "@/lib/conference";

export default function AdminMatchPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  const [rules, setRules] = useState({ lowest_age: "18", chat_close_days: "7", daily_request_limit: "20" });

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    const res = await conferenceApi("/admin/match/", {}, token);
    if (!res.ok) setError(errorMessage(res.data, "Could not load Circle Match."));
    else {
      setData(res.data);
      setRules({
        lowest_age: String(res.data.config?.lowest_age ?? 18),
        chat_close_days: String(res.data.config?.chat_close_days ?? 7),
        daily_request_limit: String(res.data.config?.daily_request_limit ?? 20),
      });
    }
    setLoading(false);
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const flash = (ok: boolean, msg: string) => {
    if (ok) { setNotice(msg); setActionError(""); } else { setActionError(msg); setNotice(""); }
  };

  const saveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("rules");
    try {
      const res = await conferenceApi("/admin/match/", {
        method: "PATCH",
        body: JSON.stringify({
          lowest_age: Number(rules.lowest_age),
          chat_close_days: Number(rules.chat_close_days),
          daily_request_limit: Number(rules.daily_request_limit),
        }),
      }, token);
      if (!res.ok) { flash(false, errorMessage(res.data, "Could not save rules.")); return; }
      setData(res.data);
      flash(true, "Circle Match rules saved.");
    } finally { setBusy(""); }
  };

  const reportAction = async (report: any, action: "warn" | "remove" | "dismiss") => {
    const label = action === "warn" ? "Send a warning to" : action === "remove" ? "Remove from Circle Match at every event:" : "Dismiss report against";
    if (!window.confirm(`${label} ${report.reported_name}?`)) return;
    setBusy(`report-${report.id}-${action}`);
    try {
      const res = await conferenceApi(`/admin/match/reports/${report.id}/action/`, {
        method: "POST", body: JSON.stringify({ action }),
      }, token);
      if (!res.ok) { flash(false, errorMessage(res.data, "Could not update the report.")); return; }
      setData(res.data);
      flash(true, action === "warn" ? "Warning sent." : action === "remove" ? "Person removed from Circle Match." : "Report dismissed.");
    } finally { setBusy(""); }
  };

  const eventToggle = async (ev: any) => {
    const action = ev.is_enabled ? "disable" : "enable";
    if (!window.confirm(`${ev.is_enabled ? "Switch off" : "Switch on"} Circle Match for ${ev.title}?`)) return;
    setBusy(`event-${ev.event_id}`);
    try {
      const res = await conferenceApi(`/admin/match/events/${ev.event_id}/toggle/`, {
        method: "POST", body: JSON.stringify({ action }),
      }, token);
      if (!res.ok) { flash(false, errorMessage(res.data, "Could not change that event.")); return; }
      setData(res.data);
      flash(true, `Circle Match ${action === "enable" ? "switched on" : "switched off"} for ${ev.title}.`);
    } finally { setBusy(""); }
  };

  if (loading) return <div className="v7-empty">Loading Circle Match…</div>;
  if (error || !data) {
    return (
      <div className="v7-empty">
        <h3 style={{ fontSize: 22, marginBottom: 6 }}>Circle Match</h3>
        <p className="v7-mu">{error || "Could not load Circle Match."}</p>
        <button type="button" className="bt v7-mt" onClick={load}>Try again</button>
      </div>
    );
  }

  const stats = data.stats || {};

  return (
    <div>
      <header>
        <span className="v7-eyebrow">Safety &amp; matchmaking</span>
        <h1 style={{ fontSize: "clamp(28px,4vw,40px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Circle Match</h1>
        <p className="v7-mu">Review safety reports, set the rules and see which events have Circle Match on.</p>
      </header>

      {!data.enabled && (
        <div className="v7-card v7-mt" style={{ background: "var(--t1)", border: 0 }}>
          <p className="v7-small">Circle Match is switched off for the live site. Turn it on in <Link className="lk" href="/admin/switched-on">What is switched on</Link> when you are ready.</p>
        </div>
      )}
      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      <div className="v7-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", marginTop: 18 }}>
        {[
          { label: "People joined", value: stats.people_joined ?? 0 },
          { label: "Connections", value: stats.connections ?? 0 },
          { label: "Meetings set", value: stats.meetings_set ?? 0 },
          { label: "Open reports", value: stats.reports_open ?? 0 },
        ].map((s) => (
          <div key={s.label} className="v7-card tight">
            <strong style={{ fontSize: 30 }}>{s.value}</strong>
            <p className="v7-small v7-mu">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="v7-grid two v7-mt">
        <form className="v7-card" onSubmit={saveRules}>
          <span className="v7-eyebrow">Rules</span>
          <h2 style={{ fontSize: 22, margin: "4px 0 10px" }}>Circle Match rules</h2>
          <div className="v7-col">
            <label className="v7-label">Lowest age (18 or older)
              <input className="in" type="number" min={18} value={rules.lowest_age} onChange={(e) => setRules({ ...rules, lowest_age: e.target.value })} />
            </label>
            <label className="v7-label">Days after the event before chats close
              <input className="in" type="number" min={1} value={rules.chat_close_days} onChange={(e) => setRules({ ...rules, chat_close_days: e.target.value })} />
            </label>
            <label className="v7-label">Connection requests a person can send a day
              <input className="in" type="number" min={1} value={rules.daily_request_limit} onChange={(e) => setRules({ ...rules, daily_request_limit: e.target.value })} />
            </label>
          </div>
          <button type="submit" className="bt v7-mt" disabled={busy === "rules"}>{busy === "rules" ? "Saving…" : "Save rules"}</button>
          <p className="v7-small v7-mu" style={{ marginTop: 8 }}>Only Super admins can change these rules. Every change is saved in the activity log.</p>
        </form>

        <div className="v7-card">
          <span className="v7-eyebrow">Events</span>
          <h2 style={{ fontSize: 22, margin: "4px 0 10px" }}>Events with Circle Match</h2>
          {(data.events || []).length === 0 ? (
            <p className="v7-small v7-mu">No organiser has switched Circle Match on for an event yet.</p>
          ) : (
            <div className="v7-col" style={{ gap: 8 }}>
              {data.events.map((ev: any) => (
                <div key={ev.event_id} className="v7-between" style={{ borderBottom: "1px solid var(--ln)", padding: "8px 0", gap: 10 }}>
                  <div>
                    <Link className="lk" href={`/e/${ev.slug}`}><strong>{ev.title}</strong></Link>
                    <p className="v7-small v7-mu">
                      <span className="v7-tag" style={{ marginRight: 6 }}>{ev.is_enabled ? "On" : "Off"}</span>
                      {ev.joined} joined · {ev.connected} connected
                    </p>
                  </div>
                  <button type="button" className={`bt w2 ${ev.is_enabled ? "v7-danger" : ""}`} style={{ minHeight: 36, padding: "0 12px", fontSize: 13 }} disabled={busy === `event-${ev.event_id}`} onClick={() => eventToggle(ev)}>
                    {ev.is_enabled ? "Switch off" : "Switch on"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="v7-card v7-mt">
        <span className="v7-eyebrow">Safety</span>
        <h2 style={{ fontSize: 22, margin: "4px 0 10px" }}>Reports</h2>
        {(data.reports || []).length === 0 ? (
          <p className="v7-small v7-mu">No safety reports yet.</p>
        ) : (
          <div className="v7-col" style={{ gap: 12 }}>
            {data.reports.map((r: any) => (
              <div key={r.id} style={{ border: "1px solid var(--ln)", borderRadius: 16, padding: 14 }}>
                <div className="v7-between" style={{ alignItems: "flex-start" }}>
                  <div>
                    <div className="v7-row" style={{ gap: 8 }}>
                      <strong>{r.reason}</strong>
                      <span className={`v7-tag ${r.status === "NEW" ? "no" : r.status === "REMOVED" || r.status === "WARNED" ? "ok" : ""}`}>{r.status}</span>
                      {r.reported_before > 0 && <span className="v7-tag no">{r.reported_before} earlier report{r.reported_before === 1 ? "" : "s"}</span>}
                    </div>
                    <p className="v7-small v7-mu" style={{ marginTop: 4 }}>
                      {r.reporter_name} reported {r.reported_name} ({r.reported_email}){r.event_title ? ` at ${r.event_title}` : ""} · {formatConferenceDateTime(r.created_at)}
                    </p>
                    {r.detail && <p className="v7-small" style={{ marginTop: 6 }}>{r.detail}</p>}
                  </div>
                  <div className="v7-actions">
                    <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 11px", fontSize: 13 }} disabled={busy.startsWith(`report-${r.id}`)} onClick={() => reportAction(r, "dismiss")}>Dismiss</button>
                    <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 11px", fontSize: 13 }} disabled={busy.startsWith(`report-${r.id}`)} onClick={() => reportAction(r, "warn")}>Warn</button>
                    <button type="button" className="bt v7-danger" style={{ minHeight: 36, padding: "0 11px", fontSize: 13 }} disabled={busy.startsWith(`report-${r.id}`)} onClick={() => reportAction(r, "remove")}>Remove person</button>
                  </div>
                </div>
                {(r.messages || []).length > 0 && (
                  <div className="v7-col v7-mt sm" style={{ gap: 4, background: "var(--t1)", borderRadius: 12, padding: 10 }}>
                    {r.messages.map((m: any, i: number) => (
                      <p key={i} className="v7-small"><strong>{m.sender}:</strong> {m.body}</p>
                    ))}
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
