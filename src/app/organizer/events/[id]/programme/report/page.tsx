"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { conferenceApi, formatConferenceDate, formatConferenceTime, errorMessage } from "@/lib/conference";

export default function ConferenceReportPage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [report, setReport] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token || !eventId) return;
    setLoading(true);
    const res = await conferenceApi(`/organizer/events/${eventId}/conference/report/`, {}, token);
    if (!res.ok) setError(errorMessage(res.data, "Could not load the report."));
    else setReport(res.data);
    setLoading(false);
  }, [eventId, token]);

  useEffect(() => { load(); }, [load]);

  const downloadCsv = async () => {
    if (!token || !eventId) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/organizer/events/${eventId}/conference/report/?format=csv`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { setError("Could not download the report."); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `conference-report-${report?.event?.slug || eventId}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally { setBusy(false); }
  };

  if (loading) return <div className="v7"><div className="v7-empty">Loading report…</div></div>;
  if (error || !report) {
    return (
      <div className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Report not available</h2>
          <p className="v7-mu">{error || "Could not load this report."}</p>
          <Link className="bt v7-mt" href={`/organizer/events/${eventId}/programme`}>Back to programme</Link>
        </div>
      </div>
    );
  }

  const summary = report.summary || {};
  const sessions = report.sessions || [];
  const maxRating = 5;

  return (
    <div className="v7" style={{ padding: 0 }}>
      <Link href={`/organizer/events/${eventId}/programme`} className="back">← {report.event.title} programme</Link>
      <div className="v7-between v7-mt sm" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">Conference report</span>
          <h1 style={{ fontSize: "clamp(26px,3.4vw,38px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>How it went</h1>
          <p className="v7-small v7-mu">{report.event.start_time ? formatConferenceDate(report.event.start_time) : ""}</p>
        </div>
        <div className="v7-actions no-print">
          <button type="button" className="bt w2" onClick={() => window.print()}>Save as PDF</button>
          <button type="button" className="bt" disabled={busy} onClick={downloadCsv}>{busy ? "Preparing…" : "Download sheet"}</button>
        </div>
      </div>

      <div className="v7-stat-grid v7-mt">
        <div className="v7-stat"><b>{Number(summary.check_in_percent || 0)}%</b><span>Checked in ({Number(summary.checked_in || 0)} of {Number(summary.tickets_sold || 0)})</span></div>
        <div className="v7-stat"><b>{summary.average_rating != null ? Number(summary.average_rating).toFixed(1) : "—"}</b><span>Average rating</span></div>
        <div className="v7-stat"><b>{Number(summary.questions_asked || 0).toLocaleString()}</b><span>Questions asked</span></div>
        <div className="v7-stat"><b>{Number(summary.sessions || 0).toLocaleString()}</b><span>Sessions</span></div>
        <div className="v7-stat"><b>{Number(summary.people_met || 0).toLocaleString()}</b><span>Community members</span></div>
      </div>

      <div className="v7-card v7-mt" style={{ marginTop: 18 }}>
        <span className="v7-eyebrow">In short</span>
        <h2 style={{ fontSize: 22, margin: "4px 0 8px" }}>What the numbers say</h2>
        {(report.notes || []).length === 0 ? (
          <p className="v7-small v7-mu">Not enough activity yet to summarise. Check back after the event.</p>
        ) : (
          <ul style={{ paddingLeft: 18, display: "grid", gap: 6 }}>
            {report.notes.map((note: string, i: number) => <li key={i} className="v7-small">{note}</li>)}
          </ul>
        )}
      </div>

      <div className="v7-card v7-mt" style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: 22, marginBottom: 10 }}>Ratings by session</h2>
        {sessions.length === 0 ? (
          <p className="v7-small v7-mu">No sessions yet.</p>
        ) : (
          <div className="v7-col" style={{ gap: 12 }}>
            {sessions.map((s: any) => (
              <div key={s.id}>
                <div className="v7-between" style={{ gap: 8 }}>
                  <span><strong>{s.title}</strong> <span className="v7-small v7-mu">· {formatConferenceTime(s.start_time)}{s.room_name ? ` · ${s.room_name}` : ""}</span></span>
                  <span className="v7-small" style={{ fontWeight: 700 }}>{s.rating != null ? `★ ${s.rating}` : "No ratings"} <span className="v7-mu">· {s.plans_count} saved{s.capacity ? ` / ${s.capacity}` : ""}</span></span>
                </div>
                <div className="v7-bar" style={{ marginTop: 6 }}><i style={{ width: `${s.rating ? Math.min(100, (Number(s.rating) / maxRating) * 100) : 2}%` }} /></div>
                {s.is_full && <p className="v7-small v7-mu" style={{ marginTop: 4 }}>Full — {s.plans_count} people saved this session.</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="v7-card v7-mt" style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: 22, marginBottom: 10 }}>What people said</h2>
        {(report.comments || []).length === 0 ? (
          <p className="v7-small v7-mu">No written comments yet.</p>
        ) : (
          <div className="v7-col" style={{ gap: 10 }}>
            {report.comments.map((c: any, i: number) => (
              <blockquote key={i} style={{ borderLeft: "3px solid var(--in)", paddingLeft: 12 }}>
                <p className="v7-small">“{c.comment}”</p>
                <footer className="v7-small v7-mu">★ {c.rating} · {c.session}</footer>
              </blockquote>
            ))}
          </div>
        )}
      </div>

      <div className="v7-card v7-mt no-print">
        <div className="v7-between">
          <p className="v7-small v7-mu">Open Event Insights for page visits, sales and check-in details.</p>
          <Link className="bt w2" href={`/organizer/events/${eventId}/analytics`}>Open Event Insights</Link>
        </div>
      </div>
    </div>
  );
}
