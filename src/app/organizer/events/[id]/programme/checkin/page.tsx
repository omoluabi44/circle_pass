"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, formatConferenceTime, errorMessage } from "@/lib/conference";

export default function ConferenceCheckinPage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);

  const load = useCallback(async (silent = false) => {
    if (!token || !eventId) return;
    if (!silent) setLoading(true);
    const [conf, ov] = await Promise.all([
      conferenceApi(`/organizer/events/${eventId}/conference/`, {}, token),
      conferenceApi(`/events/${eventId}/overview/`, {}, token),
    ]);
    if (!conf.ok) setError(errorMessage(conf.data, "Could not load check-in data."));
    else { setData(conf.data); setError(""); }
    if (ov.ok) setOverview(ov.data);
    if (!silent) setLoading(false);
  }, [eventId, token]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const timer = setInterval(() => load(true), 15000);
    return () => clearInterval(timer);
  }, [load]);

  if (loading) return <div className="v7"><div className="v7-empty">Loading check-in…</div></div>;
  if (error || !data) {
    return (
      <div className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Check-in not available</h2>
          <p className="v7-mu">{error || "Could not load this event."}</p>
          <Link className="bt v7-mt" href={`/organizer/events/${eventId}/programme`}>Back to programme</Link>
        </div>
      </div>
    );
  }

  const event = data.event;
  const stats = data.stats || {};
  const arrived = Number(overview?.check_ins ?? stats.checked_in ?? 0);
  const sold = Number(overview?.tickets_sold ?? stats.tickets_sold ?? 0);
  const sessions = [...(data.sessions || [])].sort((a: any, b: any) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  return (
    <div className="v7" style={{ padding: 0 }}>
      <Link href={`/organizer/events/${eventId}/programme`} className="back">← {event.title} programme</Link>
      <div className="v7-between v7-mt sm" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">Conference check-in</span>
          <h1 style={{ fontSize: "clamp(26px,3.4vw,38px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Run the door &amp; workshops</h1>
          <p className="v7-small v7-mu">Numbers update by themselves. Scanning and manual check-in stay in PassControl.</p>
        </div>
        <div className="v7-actions">
          <Link className="bt" href={`/organizer/events/${eventId}/passcontrol`}>Open PassControl</Link>
          <Link className="bt w2" href={`/organizer/events/${eventId}/programme/badges`}>Print badges</Link>
          <Link className="bt w2" href={`/organizer/events/${eventId}/programme/live`}>Live remote</Link>
        </div>
      </div>

      <div className="v7-stat-grid v7-mt">
        <div className="v7-stat"><b>{arrived.toLocaleString()}</b><span>Arrived</span></div>
        <div className="v7-stat"><b>{sold.toLocaleString()}</b><span>Registered</span></div>
        <div className="v7-stat"><b>{sold ? Math.round((arrived / sold) * 100) : 0}%</b><span>Check-in rate</span></div>
        <div className="v7-stat"><b>{Number(stats.saved_plans || 0).toLocaleString()}</b><span>Session seats saved</span></div>
      </div>

      <div className="v7-card v7-mt" style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: 21, marginBottom: 8 }}>Workshops &amp; sessions with a limit</h2>
        {sessions.length === 0 ? (
          <p className="v7-small v7-mu">No sessions yet.</p>
        ) : (
          <div className="v7-col" style={{ gap: 10 }}>
            {sessions.map((s: any) => (
              <div key={s.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: 12 }}>
                <div>
                  <div className="v7-row" style={{ gap: 6 }}>
                    {s.is_workshop && <span className="v7-tag">Workshop</span>}
                    <span className="v7-tag">{formatConferenceTime(s.start_time)}</span>
                    {s.room_name && <span className="v7-tag">{s.room_name}</span>}
                  </div>
                  <strong style={{ display: "block", marginTop: 6 }}>{s.title}</strong>
                </div>
                <div style={{ textAlign: "right" }}>
                  <b>{s.plan_count || 0}{s.capacity ? ` / ${s.capacity}` : ""}</b>
                  <p className="v7-small v7-mu">{s.capacity ? (s.is_full ? "Full" : `${s.places_left} seats left`) : "No limit"}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="v7-card v7-mt" style={{ marginTop: 18 }}>
        <div className="v7-between" style={{ alignItems: "flex-start" }}>
          <div style={{ maxWidth: 620 }}>
            <h2 style={{ fontSize: 21, marginBottom: 4 }}>Walk-ins &amp; door sales</h2>
            <p className="v7-small v7-mu">Use your existing event checkout or PassControl to add a walk-in, take payment and check them in. Badges can be printed again from the Badges page.</p>
          </div>
          <div className="v7-actions">
            <Link className="bt w2" href={`/organizer/events/${eventId}/passcontrol`}>PassControl</Link>
            <Link className="bt w2" href={`/e/${event.slug}`}>Open event page</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
