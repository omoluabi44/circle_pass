"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, errorMessage } from "@/lib/conference";

const SWITCHES = [
  { key: "voting_enabled", title: "Voting & nominations", text: "Public voting pages, nominations, paid votes and the /voting directory." },
  { key: "conferences_enabled", title: "Conferences", text: "Conference programme, speakers, sponsors, attendee hub, live questions, polls, big screen and certificates on event pages." },
  { key: "communities_enabled", title: "Communities", text: "Public community pages and joining a club or group." },
  { key: "recurring_events_enabled", title: "Recurring events", text: "Public one-link series pages that list every date for a recurring event." },
  { key: "circle_match_enabled", title: "Circle Match", text: "Ticket holders meeting each other at events: join, connect, chat, agree a meeting and find each other on the day. Organisers also need it switched on for their event." },
  { key: "circle_score_enabled", title: "Circle Score", text: "Loyalty points and levels for attending events, rating, gallery, votes and meeting people, shown in My Circle." },
  { key: "circle_ai_enabled", title: "Circle AI", text: "Public Circle AI and organiser Circle AI: ask about events, tickets, sales and prepare changes with approval before anything is sent or published." },
];

export default function AdminSwitchedOnPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [flags, setFlags] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    const res = await conferenceApi("/admin/features/", {}, token);
    if (!res.ok) setError(errorMessage(res.data, "Could not load feature switches."));
    else setFlags(res.data);
    setLoading(false);
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (key: string) => {
    if (!flags) return;
    const next = !flags[key];
    const label = SWITCHES.find((s) => s.key === key)?.title || key;
    const ok = window.confirm(next ? `Switch ${label} ON for the live site?` : `Switch ${label} OFF for the live site?`);
    if (!ok) return;
    setBusy(key);
    setNotice("");
    setActionError("");
    try {
      const res = await conferenceApi("/admin/features/", {
        method: "PATCH",
        body: JSON.stringify({ [key]: next }),
      }, token);
      if (!res.ok) {
        setActionError(errorMessage(res.data, "Could not change that switch."));
        return;
      }
      setFlags((prev: any) => ({ ...prev, ...res.data }));
      setNotice(`${label} is now switched ${next ? "on" : "off"}.`);
    } finally { setBusy(""); }
  };

  return (
    <div>
      <header>
        <span className="v7-eyebrow">Control</span>
        <h1 style={{ fontSize: "clamp(28px,4vw,40px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>What is switched on</h1>
        <p className="v7-mu">Turn new parts of CirclePass on for the live site when they are ready. Only Super admins can change these switches.</p>
      </header>

      {error && <div className="v7-err v7-mt" role="alert">{error} <button type="button" className="lk" onClick={load}>Try again</button></div>}
      {notice && <div className="v7-ok v7-mt" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt" role="alert">{actionError}</div>}

      {loading ? (
        <div className="v7-empty v7-mt">Loading switches…</div>
      ) : flags ? (
        <div className="v7-col v7-mt" style={{ gap: 14 }}>
          {SWITCHES.map((s) => {
            const on = Boolean(flags[s.key]);
            return (
              <div key={s.key} className="v7-card">
                <div className="v7-between" style={{ alignItems: "flex-start" }}>
                  <div style={{ maxWidth: 640 }}>
                    <div className="v7-row" style={{ gap: 8 }}>
                      <h2 style={{ fontSize: 21 }}>{s.title}</h2>
                      <span className={`v7-tag ${on ? "ok" : ""}`}>{on ? "On" : "Off"}</span>
                    </div>
                    <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{s.text}</p>
                    {s.key === "circle_ai_enabled" && !flags.circle_ai_key_ready && (
                      <div className="v7-err" style={{ marginTop: 8 }} role="status">
                        The AI model key is not set up on the server yet. Circle AI stays hidden from people until the key is added, even if this switch is on.
                      </div>
                    )}
                  </div>
                  <button type="button" className={`bt ${on ? "w2 v7-danger" : ""}`} disabled={busy === s.key} onClick={() => toggle(s.key)}>
                    {busy === s.key ? "Saving…" : on ? "Switch off" : "Switch on"}
                  </button>
                </div>
              </div>
            );
          })}
          <div className="v7-card" style={{ background: "var(--t1)", border: 0 }}>
            <p className="v7-small v7-mu">
              Organisers can still set up contests, conference programmes, communities, recurring series and Circle Match events while a switch is off. Only the public pages and public actions stay closed until you switch them on. Every change is saved in the activity log.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
