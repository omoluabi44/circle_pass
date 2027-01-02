"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, errorMessage } from "@/lib/conference";

export default function EventMatchSettingsPage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session, status: authStatus } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    if (!token || !eventId) return;
    setLoading(true);
    setError("");
    const res = await conferenceApi(`/organizer/events/${eventId}/match/`, {}, token);
    if (!res.ok) setError(errorMessage(res.data, "Could not load Circle Match settings."));
    else setData(res.data);
    setLoading(false);
  }, [eventId, token]);

  useEffect(() => {
    if (authStatus !== "loading") load();
  }, [authStatus, load]);

  const toggle = async () => {
    if (!data) return;
    const next = !data.is_enabled;
    const ok = window.confirm(
      next
        ? "Switch Circle Match ON for this event? Ticket holders will be able to join and meet each other."
        : "Switch Circle Match OFF for this event? People already connected can still chat, but nobody new can join."
    );
    if (!ok) return;
    setBusy(true);
    setNotice("");
    setActionError("");
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/match/`, {
        method: "PATCH",
        body: JSON.stringify({ is_enabled: next }),
      }, token);
      if (!res.ok) {
        setActionError(errorMessage(res.data, "Could not change Circle Match."));
        return;
      }
      setData((prev: any) => ({ ...prev, is_enabled: Boolean(res.data.is_enabled) }));
      setNotice(res.data.message || "Saved.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="v7-empty">Loading Circle Match settings…</div>;
  if (error || !data) {
    return (
      <div className="v7-empty">
        <h3 style={{ fontSize: 22, marginBottom: 6 }}>Circle Match settings</h3>
        <p className="v7-mu">{error || "Could not load Circle Match settings."}</p>
        <button type="button" className="bt v7-mt" onClick={load}>Try again</button>
      </div>
    );
  }

  const on = Boolean(data.is_enabled);
  const globalOn = Boolean(data.global_enabled);

  return (
    <div className="v7">
      <header>
        <span className="v7-eyebrow">Event tool</span>
        <h1 style={{ fontSize: "clamp(26px,3.6vw,38px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>
          Circle Match
        </h1>
        <p className="v7-mu" style={{ maxWidth: 680 }}>
          Help ticket holders at {data.event?.title || "this event"} find people who want the same things, connect when both say yes, and meet safely on the day.
        </p>
      </header>

      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      {!globalOn && (
        <div className="v7-card v7-mt sm" style={{ background: "var(--t1)", border: 0 }}>
          <p className="v7-small">
            Circle Match is switched off for the whole site by CirclePass. You can prepare the setting now; it stays closed to attendees until CirclePass switches it on.
          </p>
        </div>
      )}

      <div className="v7-card v7-mt sm">
        <div className="v7-between" style={{ alignItems: "flex-start" }}>
          <div style={{ maxWidth: 560 }}>
            <div className="v7-row" style={{ gap: 8 }}>
              <h2 style={{ fontSize: 22 }}>Circle Match for this event</h2>
              <span className={`v7-tag ${on ? "ok" : ""}`}>{on ? "On" : "Off"}</span>
            </div>
            <p className="v7-small v7-mu" style={{ marginTop: 4 }}>
              Only people with a ticket for this event can join. No phone numbers or emails are shown unless someone shares their WhatsApp in a chat.
            </p>
          </div>
          <button type="button" className={`bt ${on ? "w2 v7-danger" : ""}`} disabled={busy} onClick={toggle}>
            {busy ? "Saving…" : on ? "Switch off" : "Switch on"}
          </button>
        </div>
      </div>

      <div className="v7-grid two v7-mt sm">
        <div className="v7-card tight">
          <span className="v7-eyebrow">Right now</span>
          <div className="v7-row v7-mt sm" style={{ gap: 24 }}>
            <div>
              <strong style={{ fontSize: 28 }}>{data.stats?.joined ?? 0}</strong>
              <p className="v7-small v7-mu">People joined</p>
            </div>
            <div>
              <strong style={{ fontSize: 28 }}>{data.stats?.connected ?? 0}</strong>
              <p className="v7-small v7-mu">Connections made</p>
            </div>
          </div>
          {on && globalOn && data.event?.slug && (
            <Link className="bt w2 v7-mt sm" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/match/events/${data.event.slug}`}>
              Open Circle Match
            </Link>
          )}
        </div>
        <div className="v7-card tight">
          <span className="v7-eyebrow">How it is set up</span>
          <p className="v7-small v7-mu v7-mt sm">
            Lowest age: {data.config?.lowest_age ?? 18}+. Chats close {data.config?.chat_close_days ?? 7} days after the event. Up to {data.config?.daily_request_limit ?? 20} connection requests per person per day.
          </p>
          <p className="v7-small v7-mu" style={{ marginTop: 6 }}>
            These rules are set by CirclePass. Reports are reviewed by CirclePass; a report blocks both people from each other.
          </p>
        </div>
      </div>
    </div>
  );
}
