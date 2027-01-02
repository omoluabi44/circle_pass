"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, formatConferenceDateTime, errorMessage } from "@/lib/conference";

const POINT_FIELDS: { key: string; label: string }[] = [
  { key: "paid_event_points", label: "Come to a paid event" },
  { key: "free_event_points", label: "Come to a free event" },
  { key: "friend_came_points", label: "Bring a friend who comes in" },
  { key: "match_met_points", label: "Meet somebody through Circle Match" },
  { key: "rating_points", label: "Rate an event you came to" },
  { key: "gallery_points", label: "Add photos or videos to the gallery" },
  { key: "vote_points", label: "Vote in a contest" },
];

const LEVEL_FIELDS: { key: string; label: string }[] = [
  { key: "regular_min", label: "Regular starts at" },
  { key: "insider_min", label: "Insider starts at" },
  { key: "icon_min", label: "Icon starts at" },
];

export default function AdminScorePage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});

  const applyConfig = (cfg: any) => {
    const next: Record<string, string> = {};
    for (const f of [...POINT_FIELDS, ...LEVEL_FIELDS]) next[f.key] = String(cfg?.[f.key] ?? 0);
    setForm(next);
  };

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    const res = await conferenceApi("/admin/score/", {}, token);
    if (!res.ok) setError(errorMessage(res.data, "Could not load Circle Score."));
    else {
      setData(res.data);
      applyConfig(res.data.config);
    }
    setLoading(false);
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const flash = (ok: boolean, msg: string) => {
    if (ok) { setNotice(msg); setActionError(""); } else { setActionError(msg); setNotice(""); }
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("config");
    try {
      const payload: Record<string, number> = {};
      for (const f of [...POINT_FIELDS, ...LEVEL_FIELDS]) payload[f.key] = Number(form[f.key] || 0);
      const res = await conferenceApi("/admin/score/", {
        method: "PATCH", body: JSON.stringify(payload),
      }, token);
      if (!res.ok) { flash(false, errorMessage(res.data, "Could not save Circle Score settings.")); return; }
      setData(res.data);
      applyConfig(res.data.config);
      flash(true, "Circle Score points and levels saved.");
    } finally { setBusy(""); }
  };

  const entryAction = async (entry: any, action: "approve" | "remove") => {
    if (!window.confirm(`${action === "approve" ? "Approve" : "Remove"} ${entry.points} points for ${entry.name}?`)) return;
    setBusy(`entry-${entry.id}-${action}`);
    try {
      const res = await conferenceApi(`/admin/score/entries/${entry.id}/action/`, {
        method: "POST", body: JSON.stringify({ action }),
      }, token);
      if (!res.ok) { flash(false, errorMessage(res.data, "Could not update that entry.")); return; }
      setData(res.data);
      flash(true, action === "approve" ? "Points approved." : "Points removed.");
    } finally { setBusy(""); }
  };

  if (loading) return <div className="v7-empty">Loading Circle Score…</div>;
  if (error || !data) {
    return (
      <div className="v7-empty">
        <h3 style={{ fontSize: 22, marginBottom: 6 }}>Circle Score</h3>
        <p className="v7-mu">{error || "Could not load Circle Score."}</p>
        <button type="button" className="bt v7-mt" onClick={load}>Try again</button>
      </div>
    );
  }

  const counts = data.level_counts || {};

  return (
    <div>
      <header>
        <span className="v7-eyebrow">Loyalty</span>
        <h1 style={{ fontSize: "clamp(28px,4vw,40px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Circle Score</h1>
        <p className="v7-mu">Points and levels for attending events. Points never go down on their own, and suspicious check-in patterns wait here for a person to check.</p>
      </header>

      {!data.enabled && (
        <div className="v7-card v7-mt" style={{ background: "var(--t1)", border: 0 }}>
          <p className="v7-small">Circle Score is switched off for the live site. Turn it on in <Link className="lk" href="/admin/switched-on">What is switched on</Link> when you are ready.</p>
        </div>
      )}
      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      <div className="v7-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", marginTop: 18 }}>
        <div className="v7-card tight">
          <strong style={{ fontSize: 30 }}>{data.people ?? 0}</strong>
          <p className="v7-small v7-mu">People with a score</p>
        </div>
        {["New", "Regular", "Insider", "Icon"].map((lvl) => (
          <div key={lvl} className="v7-card tight">
            <strong style={{ fontSize: 30 }}>{counts[lvl] ?? 0}</strong>
            <p className="v7-small v7-mu">{lvl}</p>
          </div>
        ))}
      </div>

      <form className="v7-card v7-mt" onSubmit={saveConfig}>
        <span className="v7-eyebrow">Points &amp; levels</span>
        <h2 style={{ fontSize: 22, margin: "4px 0 10px" }}>What each action gives</h2>
        <div className="v7-grid two" style={{ gap: 14 }}>
          <div className="v7-col">
            {POINT_FIELDS.map((f) => (
              <label key={f.key} className="v7-label">{f.label}
                <input className="in" type="number" min={0} value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              </label>
            ))}
          </div>
          <div className="v7-col">
            {LEVEL_FIELDS.map((f) => (
              <label key={f.key} className="v7-label">{f.label}
                <input className="in" type="number" min={0} value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              </label>
            ))}
            <p className="v7-small v7-mu">Levels must go up: Regular, then Insider, then Icon. Everybody starts at New with 0 points.</p>
          </div>
        </div>
        <button type="submit" className="bt v7-mt" disabled={busy === "config"}>{busy === "config" ? "Saving…" : "Save points & levels"}</button>
        <p className="v7-small v7-mu" style={{ marginTop: 8 }}>Only Super admins can change these. Every change is saved in the activity log.</p>
      </form>

      <div className="v7-card v7-mt">
        <span className="v7-eyebrow">Needs a look</span>
        <h2 style={{ fontSize: 22, margin: "4px 0 10px" }}>Held points</h2>
        {(data.held || []).length === 0 ? (
          <p className="v7-small v7-mu">Nothing is waiting for review. Points are held when one account checks in more than three times in a day at the same event.</p>
        ) : (
          <div className="v7-col" style={{ gap: 10 }}>
            {data.held.map((e: any) => (
              <div key={e.id} style={{ border: "1px solid var(--ln)", borderRadius: 16, padding: 12 }}>
                <div className="v7-between" style={{ alignItems: "flex-start" }}>
                  <div>
                    <strong>{e.name} <span className="v7-mu">({e.email})</span></strong>
                    <p className="v7-small v7-mu">{e.description || e.action} · +{e.points} points · {formatConferenceDateTime(e.created_at)}</p>
                    {e.reason && <p className="v7-small v7-mu">{e.reason}</p>}
                  </div>
                  <div className="v7-actions">
                    <button type="button" className="bt w2 v7-danger" style={{ minHeight: 36, padding: "0 11px", fontSize: 13 }} disabled={busy.startsWith(`entry-${e.id}`)} onClick={() => entryAction(e, "remove")}>Remove</button>
                    <button type="button" className="bt" style={{ minHeight: 36, padding: "0 11px", fontSize: 13 }} disabled={busy.startsWith(`entry-${e.id}`)} onClick={() => entryAction(e, "approve")}>Approve</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
