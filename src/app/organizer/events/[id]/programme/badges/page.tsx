"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, formatConferenceDate, errorMessage } from "@/lib/conference";

export default function ConferenceBadgesPage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    if (!token || !eventId) return;
    setLoading(true);
    const res = await conferenceApi(`/organizer/events/${eventId}/conference/badges/`, {}, token);
    if (!res.ok) setError(errorMessage(res.data, "Could not load badges."));
    else setData(res.data);
    setLoading(false);
  }, [eventId, token]);

  useEffect(() => { load(); }, [load]);

  const badges = useMemo(() => {
    const rows = data?.badges || [];
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((b: any) =>
      [b.name, b.email, b.ticket_name, b.code].join(" ").toLowerCase().includes(needle)
    );
  }, [data, q]);

  if (loading) return <div className="v7"><div className="v7-empty">Loading badges…</div></div>;
  if (error || !data) {
    return (
      <div className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Badges not available</h2>
          <p className="v7-mu">{error || "Could not load this event."}</p>
          <Link className="bt v7-mt" href={`/organizer/events/${eventId}/programme`}>Back to programme</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="v7" style={{ padding: 0 }}>
      <div className="no-print">
        <Link href={`/organizer/events/${eventId}/programme`} className="back">← {data.event.title} programme</Link>
        <div className="v7-between v7-mt sm" style={{ alignItems: "flex-start" }}>
          <div>
            <span className="v7-eyebrow">Badges</span>
            <h1 style={{ fontSize: "clamp(26px,3.4vw,38px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Print name badges</h1>
            <p className="v7-small v7-mu">Name, ticket &amp; code for each person. Print all, or search for one person to print one again.</p>
          </div>
          <div className="v7-actions">
            <button type="button" className="bt" onClick={() => window.print()}>Print all badges</button>
          </div>
        </div>
        <div className="v7-search" style={{ marginTop: 16 }}>
          <input className="in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a person to print one again" />
          {q && <button type="button" className="bt w2" onClick={() => setQ("")}>Clear</button>}
        </div>
        {badges.length === 0 && <div className="v7-empty">No ticket holders found{q ? ` for “${q}”` : ""}.</div>}
      </div>

      <div className="cf-badges">
        {badges.map((b: any) => (
          <div key={b.id} className="cf-badge">
            <div className="cf-badge-top">{data.event.title}</div>
            <div className="cf-badge-mid">
              <strong>{b.name}</strong>
              <span>{b.ticket_name || "Guest"}</span>
            </div>
            <div className="cf-badge-bottom">
              <span>{b.code}</span>
              <small>{data.event.start_time ? formatConferenceDate(data.event.start_time) : ""}</small>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
