"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { koboToNaira } from "@/lib/voting";
import {
  conferenceApi, uploadEventAsset, formatConferenceDate,
  formatConferenceTime, toLocalInput, toIso, initials, errorMessage,
} from "@/lib/conference";

type Tab = "programme" | "speakers" | "sponsors" | "applications";

const EMPTY_SESSION = {
  id: 0, title: "", description: "", day_id: "", room_id: "",
  start_time: "", end_time: "", capacity: "0", is_workshop: false, speaker_ids: [] as number[],
};

export default function ConferenceProgrammePage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<Tab>("programme");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  // profile
  const [profile, setProfile] = useState({ programme_published: false, student_application_enabled: false, student_ticket_type_id: "", about_extra: "" });
  // days / rooms
  const [dayForm, setDayForm] = useState({ date: "", label: "" });
  const [roomForm, setRoomForm] = useState({ name: "", capacity: "0" });
  // session modal
  const [sessionForm, setSessionForm] = useState<any>(EMPTY_SESSION);
  const [sessionModal, setSessionModal] = useState(false);
  // speaker modal
  const [speakerModal, setSpeakerModal] = useState<any>(null);
  const [speakerUploading, setSpeakerUploading] = useState(false);
  // sponsor modal
  const [sponsorModal, setSponsorModal] = useState<any>(null);
  const [sponsorUploading, setSponsorUploading] = useState(false);

  const load = useCallback(async () => {
    if (!token || !eventId) return;
    setLoading(true);
    setError("");
    const res = await conferenceApi(`/organizer/events/${eventId}/conference/`, {}, token);
    if (!res.ok) {
      setError(errorMessage(res.data, "Could not load this event’s conference programme."));
      setData(null);
    } else {
      setData(res.data);
      const p = res.data.profile || {};
      setProfile({
        programme_published: Boolean(p.programme_published),
        student_application_enabled: Boolean(p.student_application_enabled),
        student_ticket_type_id: p.student_ticket_type_id ? String(p.student_ticket_type_id) : "",
        about_extra: p.about_extra || "",
      });
    }
    setLoading(false);
  }, [eventId, token]);

  useEffect(() => {
    if (token) load();
  }, [token, load]);

  const flash = (msg: string, kind: "ok" | "err" = "ok") => {
    if (kind === "ok") { setNotice(msg); setActionError(""); }
    else { setActionError(msg); setNotice(""); }
  };

  const apply = (res: any, okMessage: string) => {
    if (!res.ok) {
      flash(errorMessage(res.data, "That action could not be completed."), "err");
      return false;
    }
    if (res.data && (res.data.profile || res.data.event)) {
      setData(res.data);
    }
    if (okMessage) flash(okMessage);
    return true;
  };

  const saveProfile = async () => {
    setBusy("profile");
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/`, {
        method: "PATCH",
        body: JSON.stringify({
          programme_published: profile.programme_published,
          student_application_enabled: profile.student_application_enabled,
          student_ticket_type_id: profile.student_ticket_type_id ? Number(profile.student_ticket_type_id) : null,
          about_extra: profile.about_extra,
        }),
      }, token);
      apply(res, profile.programme_published ? "Programme is published." : "Draft saved. Your page shows Programme coming soon.");
    } finally { setBusy(""); }
  };

  const addDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayForm.date) { flash("Choose a date.", "err"); return; }
    setBusy("day");
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/days/`, {
        method: "POST", body: JSON.stringify({ date: dayForm.date, label: dayForm.label }),
      }, token);
      if (apply(res, "Day added.")) setDayForm({ date: "", label: "" });
    } finally { setBusy(""); }
  };

  const deleteDay = async (day: any) => {
    if (!window.confirm(`Remove ${formatConferenceDate(day.date)}? Sessions stay but lose this day link.`)) return;
    setBusy(`day-${day.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/days/${day.id}/`, { method: "DELETE" }, token);
      apply(res, "Day removed.");
    } finally { setBusy(""); }
  };

  const addRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.name.trim()) { flash("Enter a room name.", "err"); return; }
    setBusy("room");
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/rooms/`, {
        method: "POST", body: JSON.stringify({ name: roomForm.name.trim(), capacity: Number(roomForm.capacity) || 0 }),
      }, token);
      if (apply(res, "Room added.")) setRoomForm({ name: "", capacity: "0" });
    } finally { setBusy(""); }
  };

  const deleteRoom = async (room: any) => {
    if (!window.confirm(`Remove room “${room.name}”? Sessions in this room lose the room link.`)) return;
    setBusy(`room-${room.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/rooms/${room.id}/`, { method: "DELETE" }, token);
      apply(res, "Room removed.");
    } finally { setBusy(""); }
  };

  const openSession = (s?: any) => {
    if (s) {
      setSessionForm({
        id: s.id, title: s.title, description: s.description || "",
        day_id: s.day_id ? String(s.day_id) : "", room_id: s.room_id ? String(s.room_id) : "",
        start_time: toLocalInput(s.start_time), end_time: toLocalInput(s.end_time),
        capacity: String(s.capacity || 0), is_workshop: Boolean(s.is_workshop),
        speaker_ids: s.speaker_ids || [],
      });
    } else {
      setSessionForm({ ...EMPTY_SESSION, speaker_ids: [] });
    }
    setActionError("");
    setSessionModal(true);
  };

  const saveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sessionForm.title.trim().length < 2) { flash("Enter a session title.", "err"); return; }
    if (!sessionForm.start_time || !sessionForm.end_time) { flash("Choose the start and end times.", "err"); return; }
    setBusy("session");
    try {
      const payload: any = {
        title: sessionForm.title.trim(), description: sessionForm.description.trim(),
        day_id: sessionForm.day_id ? Number(sessionForm.day_id) : null,
        room_id: sessionForm.room_id ? Number(sessionForm.room_id) : null,
        start_time: toIso(sessionForm.start_time), end_time: toIso(sessionForm.end_time),
        capacity: Math.max(0, parseInt(sessionForm.capacity || "0", 10) || 0),
        is_workshop: Boolean(sessionForm.is_workshop),
        speaker_ids: sessionForm.speaker_ids || [],
      };
      const path = sessionForm.id
        ? `/organizer/events/${eventId}/conference/sessions/${sessionForm.id}/`
        : `/organizer/events/${eventId}/conference/sessions/`;
      const res = await conferenceApi(path, { method: sessionForm.id ? "PATCH" : "POST", body: JSON.stringify(payload) }, token);
      if (apply(res, sessionForm.id ? "Session updated." : "Session added.")) setSessionModal(false);
    } finally { setBusy(""); }
  };

  const deleteSession = async (s: any) => {
    if (!window.confirm(`Remove session “${s.title}”?`)) return;
    setBusy(`session-${s.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/sessions/${s.id}/`, { method: "DELETE" }, token);
      apply(res, "Session removed.");
    } finally { setBusy(""); }
  };

  const openSpeaker = (sp?: any) => {
    setSpeakerModal(sp ? {
      id: sp.id, name: sp.name, role: sp.role || "", company: sp.company || "",
      email: sp.email || "", bio: sp.bio || "", photo_url: sp.photo_url || "",
      slides_url: sp.slides_url || "", slides_public: sp.slides_public !== false,
    } : { id: 0, name: "", role: "", company: "", email: "", bio: "", photo_url: "", slides_url: "", slides_public: true });
    setActionError("");
  };

  const uploadSpeakerPhoto = async (file?: File) => {
    if (!file || !token) return;
    setSpeakerUploading(true);
    try {
      const url = await uploadEventAsset(file, token);
      setSpeakerModal((prev: any) => ({ ...prev, photo_url: url }));
    } catch (e: any) {
      flash(e?.message || "Could not upload that photo.", "err");
    } finally { setSpeakerUploading(false); }
  };

  const saveSpeaker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!speakerModal?.name || speakerModal.name.trim().length < 2) { flash("Enter the speaker’s name.", "err"); return; }
    setBusy("speaker");
    try {
      const payload = {
        name: speakerModal.name.trim(), role: speakerModal.role.trim(), company: speakerModal.company.trim(),
        email: speakerModal.email.trim(), bio: speakerModal.bio.trim(), photo_url: speakerModal.photo_url,
        slides_url: speakerModal.slides_url, slides_public: speakerModal.slides_public,
      };
      const path = speakerModal.id
        ? `/organizer/events/${eventId}/conference/speakers/${speakerModal.id}/`
        : `/organizer/events/${eventId}/conference/speakers/`;
      const res = await conferenceApi(path, { method: speakerModal.id ? "PATCH" : "POST", body: JSON.stringify(payload) }, token);
      if (apply(res, speakerModal.id ? "Speaker updated." : "Speaker added.")) setSpeakerModal(null);
    } finally { setBusy(""); }
  };

  const deleteSpeaker = async (sp: any) => {
    if (!window.confirm(`Remove speaker ${sp.name}?`)) return;
    setBusy(`speaker-${sp.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/speakers/${sp.id}/`, { method: "DELETE" }, token);
      apply(res, "Speaker removed.");
    } finally { setBusy(""); }
  };

  const copySpeakerLink = async (sp: any) => {
    try { await navigator.clipboard.writeText(sp.invite_url); flash(`Speaker link for ${sp.name} copied.`); }
    catch { window.prompt(`Speaker link for ${sp.name}`, sp.invite_url); }
  };

  const inviteSpeaker = async (sp: any) => {
    setBusy(`invite-${sp.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/speakers/${sp.id}/invite/`, { method: "POST" }, token);
      if (res.ok) flash(res.data?.message || "Speaker link sent.");
      else flash(errorMessage(res.data, "Could not send the speaker link."), "err");
    } finally { setBusy(""); }
  };

  const openSponsor = (sp?: any) => {
    setSponsorModal(sp ? {
      id: sp.id, name: sp.name, logo_url: sp.logo_url || "", level: sp.level || "Partner",
      tagline: sp.tagline || "", link_url: sp.link_url || "", is_visible: sp.is_visible !== false,
    } : { id: 0, name: "", logo_url: "", level: "Partner", tagline: "", link_url: "", is_visible: true });
    setActionError("");
  };

  const uploadSponsorLogo = async (file?: File) => {
    if (!file || !token) return;
    setSponsorUploading(true);
    try {
      const url = await uploadEventAsset(file, token);
      setSponsorModal((prev: any) => ({ ...prev, logo_url: url }));
    } catch (e: any) {
      flash(e?.message || "Could not upload that logo.", "err");
    } finally { setSponsorUploading(false); }
  };

  const saveSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsorModal?.name || sponsorModal.name.trim().length < 2) { flash("Enter the sponsor name.", "err"); return; }
    setBusy("sponsor");
    try {
      const payload = {
        name: sponsorModal.name.trim(), logo_url: sponsorModal.logo_url || "",
        level: sponsorModal.level || "Partner", tagline: sponsorModal.tagline || "",
        link_url: sponsorModal.link_url || "", is_visible: sponsorModal.is_visible !== false,
      };
      const path = sponsorModal.id
        ? `/organizer/events/${eventId}/conference/sponsors/${sponsorModal.id}/`
        : `/organizer/events/${eventId}/conference/sponsors/`;
      const res = await conferenceApi(path, { method: sponsorModal.id ? "PATCH" : "POST", body: JSON.stringify(payload) }, token);
      if (apply(res, sponsorModal.id ? "Sponsor updated." : "Sponsor added.")) setSponsorModal(null);
    } finally { setBusy(""); }
  };

  const deleteSponsor = async (sp: any) => {
    if (!window.confirm(`Remove sponsor ${sp.name}?`)) return;
    setBusy(`sponsor-${sp.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/sponsors/${sp.id}/`, { method: "DELETE" }, token);
      apply(res, "Sponsor removed.");
    } finally { setBusy(""); }
  };

  const applicationAction = async (app: any, action: "approve" | "reject") => {
    if (action === "reject" && !window.confirm(`Decline ${app.name}’s student application?`)) return;
    if (action === "approve" && !window.confirm(`Approve ${app.name}? They will get a private link to pay for their student ticket.`)) return;
    setBusy(`app-${app.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/applications/${app.id}/`, {
        method: "POST", body: JSON.stringify({ action }),
      }, token);
      apply(res, action === "approve" ? "Approved. The private invitation link was emailed." : "Application declined.");
    } finally { setBusy(""); }
  };

  if (loading) return <div className="v7"><div className="v7-empty">Loading conference programme…</div></div>;
  if (error || !data) {
    return (
      <div className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Programme not available</h2>
          <p className="v7-mu">{error || "Could not load this event."}</p>
          <Link className="bt v7-mt" href="/organizer/events">Back to events</Link>
        </div>
      </div>
    );
  }

  const event = data.event;
  const stats = data.stats || {};
  const sessions = data.sessions || [];
  const pendingApps = (data.applications || []).filter((a: any) => a.status === "PENDING");
  const sortedSessions = [...sessions].sort((a: any, b: any) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  return (
    <div className="v7" style={{ padding: 0 }}>
      <div className="v7-between" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">Conference programme</span>
          <h1 style={{ fontSize: "clamp(26px,3.4vw,38px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>{event.title}</h1>
          <p className="v7-small v7-mu">
            {event.start_time ? formatConferenceDate(event.start_time) : "No date yet"} · {event.organizer_name}
          </p>
        </div>
        <div className="v7-actions">
          <Link className="bt w2" href={`/e/${event.slug}`} target="_blank" rel="noreferrer">View page</Link>
          <Link className="bt w2" href={`/organizer/events/${eventId}/programme/checkin`}>Check-in</Link>
          <Link className="bt w2" href={`/organizer/events/${eventId}/programme/live`}>Live remote</Link>
          <Link className="bt w2" href={`/organizer/events/${eventId}/programme/badges`}>Badges</Link>
          <Link className="bt" href={`/organizer/events/${eventId}/programme/report`}>Report</Link>
        </div>
      </div>

      <div className="v7-stat-grid v7-mt">
        <div className="v7-stat"><b>{Number(stats.tickets_sold || 0).toLocaleString()}</b><span>Registered</span></div>
        <div className="v7-stat"><b>{Number(stats.checked_in || 0).toLocaleString()}</b><span>Checked in</span></div>
        <div className="v7-stat"><b>{Number(stats.sessions || 0).toLocaleString()}</b><span>Sessions</span></div>
        <div className="v7-stat"><b>{Number(stats.speakers || 0).toLocaleString()}</b><span>Speakers</span></div>
        <div className="v7-stat"><b>{Number(stats.applications_waiting || 0).toLocaleString()}</b><span>Applications waiting</span></div>
        <div className="v7-stat"><b>{Number(stats.saved_plans || 0).toLocaleString()}</b><span>Saved sessions</span></div>
      </div>

      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      <div className="v7-tabs v7-mt">
        {(["programme", "speakers", "sponsors", "applications"] as Tab[]).map((t) => (
          <button key={t} type="button" className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "programme" ? "Programme" : t === "speakers" ? `Speakers (${data.speakers?.length || 0})` : t === "sponsors" ? `Sponsors (${data.sponsors?.length || 0})` : `Applications${pendingApps.length ? ` (${pendingApps.length})` : ""}`}
          </button>
        ))}
      </div>

      {tab === "programme" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <div className="v7-between" style={{ alignItems: "flex-start" }}>
              <div style={{ maxWidth: 640 }}>
                <h2 style={{ fontSize: 22, marginBottom: 4 }}>Programme status</h2>
                <p className="v7-small v7-mu">
                  {profile.programme_published
                    ? "Your programme is live on the event page. Update it any time."
                    : "You can publish before it is ready. Until then, your event page says Programme coming soon."}
                </p>
              </div>
              <span className={`v7-tag ${profile.programme_published ? "ok" : ""}`}>{profile.programme_published ? "Published" : "Not published"}</span>
            </div>

            <div className="v7-divider" />
            <div className="v7-grid two" style={{ gap: 12 }}>
              <label className="v7-label">
                Student ticket type (for “Apply first”)
                <select className="in" value={profile.student_ticket_type_id} onChange={(e) => setProfile({ ...profile, student_ticket_type_id: e.target.value })}>
                  <option value="">Not set</option>
                  {(data.ticket_types || []).map((tt: any) => (
                    <option key={tt.id} value={tt.id}>{tt.name} — {koboToNaira(tt.price)}</option>
                  ))}
                </select>
                <span className="v7-small v7-mu">Make this ticket private in Event tickets so only approved students get the invitation link.</span>
              </label>
              <div className="v7-col" style={{ gap: 10 }}>
                <label className="v7-row" style={{ gap: 8, fontWeight: 500 }}>
                  <input type="checkbox" checked={profile.programme_published} onChange={(e) => setProfile({ ...profile, programme_published: e.target.checked })} />
                  Publish the programme on the event page
                </label>
                <label className="v7-row" style={{ gap: 8, fontWeight: 500 }}>
                  <input type="checkbox" checked={profile.student_application_enabled} onChange={(e) => setProfile({ ...profile, student_application_enabled: e.target.checked })} />
                  Accept student applications (“Apply first”)
                </label>
              </div>
            </div>
            <label className="v7-label v7-mt sm">
              Extra conference note (optional)
              <textarea className="in" value={profile.about_extra} onChange={(e) => setProfile({ ...profile, about_extra: e.target.value })} placeholder="e.g. Lunch included, both days." />
            </label>
            <div className="v7-row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" className="bt" disabled={busy === "profile"} onClick={saveProfile}>{busy === "profile" ? "Saving…" : "Save programme settings"}</button>
            </div>
          </div>

          <div className="v7-grid two" style={{ gap: 18 }}>
            <div className="v7-card">
              <h2 style={{ fontSize: 21, marginBottom: 10 }}>Days</h2>
              <form className="v7-row wrap" onSubmit={addDay} style={{ alignItems: "flex-end" }}>
                <label className="v7-label" style={{ flex: 1, minWidth: 150 }}>Date<input className="in" type="date" value={dayForm.date} onChange={(e) => setDayForm({ ...dayForm, date: e.target.value })} /></label>
                <label className="v7-label" style={{ flex: 1, minWidth: 150 }}>Label (optional)<input className="in" value={dayForm.label} onChange={(e) => setDayForm({ ...dayForm, label: e.target.value })} placeholder="Day 1" /></label>
                <button type="submit" className="bt" disabled={busy === "day"}>Add</button>
              </form>
              <div className="v7-col v7-mt sm" style={{ gap: 8 }}>
                {(data.days || []).length === 0 ? <p className="v7-small v7-mu">No days yet. Add the dates of your conference.</p> : data.days.map((d: any) => (
                  <div key={d.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: "9px 12px" }}>
                    <span><strong>{formatConferenceDate(d.date)}</strong> {d.label && <span className="v7-small v7-mu">· {d.label}</span>}</span>
                    <button type="button" className="lk v7-small v7-danger" disabled={busy === `day-${d.id}`} onClick={() => deleteDay(d)}>Remove</button>
                  </div>
                ))}
              </div>
            </div>

            <div className="v7-card">
              <h2 style={{ fontSize: 21, marginBottom: 10 }}>Rooms</h2>
              <form className="v7-row wrap" onSubmit={addRoom} style={{ alignItems: "flex-end" }}>
                <label className="v7-label" style={{ flex: 1, minWidth: 150 }}>Room name<input className="in" value={roomForm.name} onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })} placeholder="e.g. Room 2" /></label>
                <label className="v7-label" style={{ width: 110 }}>Capacity<input className="in" type="number" min={0} value={roomForm.capacity} onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })} /></label>
                <button type="submit" className="bt" disabled={busy === "room"}>Add</button>
              </form>
              <div className="v7-col v7-mt sm" style={{ gap: 8 }}>
                {(data.rooms || []).length === 0 ? <p className="v7-small v7-mu">No rooms yet. Add rooms once, then pick them for each session. Two sessions cannot use the same room at the same time.</p> : data.rooms.map((r: any) => (
                  <div key={r.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: "9px 12px" }}>
                    <span><strong>{r.name}</strong> {r.capacity > 0 && <span className="v7-small v7-mu">· capacity {r.capacity}</span>}</span>
                    <button type="button" className="lk v7-small v7-danger" disabled={busy === `room-${r.id}`} onClick={() => deleteRoom(r)}>Remove</button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="v7-card">
            <div className="v7-between" style={{ marginBottom: 10 }}>
              <div>
                <h2 style={{ fontSize: 21 }}>Sessions</h2>
                <p className="v7-small v7-mu">Title, time, room, speakers &amp; limit. Two sessions cannot use the same room at the same time.</p>
              </div>
              <button type="button" className="bt" onClick={() => openSession()}>Add session</button>
            </div>
            {sortedSessions.length === 0 ? (
              <div className="v7-empty">No sessions yet. Add the first session to build your programme.</div>
            ) : (
              <div className="v7-col" style={{ gap: 10 }}>
                {sortedSessions.map((s: any) => (
                  <div key={s.id} className="cf-manage-session">
                    <div className="gr">
                      <div className="v7-row" style={{ gap: 6 }}>
                        <span className="v7-tag">{formatConferenceDate(s.start_time)}</span>
                        <span className="v7-tag">{formatConferenceTime(s.start_time)} – {formatConferenceTime(s.end_time)}</span>
                        {s.room_name && <span className="v7-tag">{s.room_name}</span>}
                        {s.is_workshop && <span className="v7-tag">Workshop</span>}
                        {s.capacity > 0 && <span className={`v7-tag ${s.is_full ? "no" : ""}`}>{s.plan_count}/{s.capacity} seats</span>}
                      </div>
                      <strong style={{ display: "block", marginTop: 6, fontSize: 18 }}>{s.title}</strong>
                      <p className="v7-small v7-mu">
                        {(s.speakers || []).map((sp: any) => sp.name).join(", ") || "No speakers yet"}
                        {s.average_rating ? ` · ★ ${s.average_rating}` : ""}
                      </p>
                    </div>
                    <div className="v7-actions">
                      <Link className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/organizer/events/${eventId}/programme/live`}>Questions &amp; polls</Link>
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => openSession(s)}>Edit</button>
                      <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `session-${s.id}`} onClick={() => deleteSession(s)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === "speakers" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <div className="v7-between">
              <div>
                <h2 style={{ fontSize: 21 }}>Speakers</h2>
                <p className="v7-small v7-mu">Add a speaker, then email them a private link to fill their photo, bio and slides.</p>
              </div>
              <button type="button" className="bt" onClick={() => openSpeaker()}>Add speaker</button>
            </div>
            {(data.speakers || []).length === 0 ? (
              <div className="v7-empty v7-mt">No speakers yet.</div>
            ) : (
              <div className="v7-grid v7-mt">
                {data.speakers.map((sp: any) => (
                  <div key={sp.id} className="v7-card tight">
                    <div className="v7-row">
                      <div className="v7-avatar">{sp.photo_url ? <img src={sp.photo_url} alt={sp.name} /> : initials(sp.name)}</div>
                      <div style={{ minWidth: 0 }}>
                        <strong>{sp.name}</strong>
                        <p className="v7-small v7-mu">{[sp.role, sp.company].filter(Boolean).join(", ") || "No role yet"}</p>
                      </div>
                    </div>
                    <p className="v7-small v7-mu v7-mt sm">{sp.email || "No email added"}</p>
                    <p className="v7-small v7-mu">{sp.slides_url ? "Slides added" : "No slides yet"} · {(sp.sessions || []).length} session{(sp.sessions || []).length === 1 ? "" : "s"}</p>
                    <div className="v7-actions v7-mt sm">
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => copySpeakerLink(sp)}>Copy link</button>
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={!sp.email || busy === `invite-${sp.id}`} onClick={() => inviteSpeaker(sp)}>{busy === `invite-${sp.id}` ? "Sending…" : "Email link"}</button>
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => openSpeaker(sp)}>Edit</button>
                      <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => deleteSpeaker(sp)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === "sponsors" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <div className="v7-between">
              <div>
                <h2 style={{ fontSize: 21 }}>Sponsors</h2>
                <p className="v7-small v7-mu">Show partner logos on your event page and the big screen, and see how many people opened them or shared details.</p>
              </div>
              <button type="button" className="bt" onClick={() => openSponsor()}>Add sponsor</button>
            </div>
            {(data.sponsors || []).length === 0 ? (
              <div className="v7-empty v7-mt">No sponsors yet.</div>
            ) : (
              <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                {data.sponsors.map((sp: any) => (
                  <div key={sp.id} className="cf-manage-session">
                    <div className="v7-row gr">
                      {sp.logo_url ? <img src={sp.logo_url} alt={sp.name} style={{ width: 54, height: 54, objectFit: "contain", borderRadius: 12, border: "1px solid var(--ln)" }} /> : <div className="v7-avatar">{initials(sp.name)}</div>}
                      <div>
                        <div className="v7-row" style={{ gap: 6 }}>
                          <strong>{sp.name}</strong>
                          <span className="v7-tag">{sp.level || "Partner"}</span>
                          {!sp.is_visible && <span className="v7-tag no">Hidden</span>}
                        </div>
                        <p className="v7-small v7-mu">{sp.tagline || "No short line"}</p>
                        <p className="v7-small v7-mu">{sp.views_count} opened their page · {sp.leads_count} shared details</p>
                      </div>
                    </div>
                    <div className="v7-actions">
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => openSponsor(sp)}>Edit</button>
                      <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => deleteSponsor(sp)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === "applications" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <div className="v7-between">
              <div>
                <h2 style={{ fontSize: 21 }}>Student applications</h2>
                <p className="v7-small v7-mu">Approve to send a private invitation link to pay for the student ticket. Decline to close the request.</p>
              </div>
              <span className="v7-tag">{pendingApps.length} waiting</span>
            </div>
            {(data.applications || []).length === 0 ? (
              <div className="v7-empty v7-mt">No student applications yet.</div>
            ) : (
              <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                {data.applications.map((app: any) => (
                  <div key={app.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 16, padding: 12, gap: 12, alignItems: "flex-start" }}>
                    <div>
                      <div className="v7-row" style={{ gap: 6 }}>
                        <strong>{app.name}</strong>
                        <span className={`v7-tag ${app.status === "APPROVED" ? "ok" : app.status === "REJECTED" ? "no" : ""}`}>{app.status === "PENDING" ? "Waiting" : app.status === "APPROVED" ? "Approved" : "Declined"}</span>
                      </div>
                      <p className="v7-small v7-mu">{app.email} · {app.student_id}</p>
                      {app.note && <p className="v7-small v7-mu">{app.note}</p>}
                    </div>
                    {app.status === "PENDING" && (
                      <div className="v7-actions">
                        <button type="button" className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `app-${app.id}`} onClick={() => applicationAction(app, "approve")}>Approve</button>
                        <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `app-${app.id}`} onClick={() => applicationAction(app, "reject")}>Decline</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {sessionModal && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Session" onClick={() => !busy && setSessionModal(false)}>
          <div className="v7-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 8 }}>
              <h3>{sessionForm.id ? "Edit session" : "Add session"}</h3>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setSessionModal(false)}>✕</button>
            </div>
            <form className="v7-col" onSubmit={saveSession} noValidate>
              <label className="v7-label">Title<input className="in" value={sessionForm.title} onChange={(e) => setSessionForm({ ...sessionForm, title: e.target.value })} placeholder="e.g. Building for the next million" required /></label>
              <label className="v7-label">Description (optional)<textarea className="in" value={sessionForm.description} onChange={(e) => setSessionForm({ ...sessionForm, description: e.target.value })} /></label>
              <div className="v7-grid two" style={{ gap: 12 }}>
                <label className="v7-label">Day
                  <select className="in" value={sessionForm.day_id} onChange={(e) => setSessionForm({ ...sessionForm, day_id: e.target.value })}>
                    <option value="">No day</option>
                    {(data.days || []).map((d: any) => <option key={d.id} value={d.id}>{formatConferenceDate(d.date)} {d.label ? `· ${d.label}` : ""}</option>)}
                  </select>
                </label>
                <label className="v7-label">Room
                  <select className="in" value={sessionForm.room_id} onChange={(e) => setSessionForm({ ...sessionForm, room_id: e.target.value })}>
                    <option value="">No room</option>
                    {(data.rooms || []).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </label>
                <label className="v7-label">Starts<input className="in" type="datetime-local" value={sessionForm.start_time} onChange={(e) => setSessionForm({ ...sessionForm, start_time: e.target.value })} required /></label>
                <label className="v7-label">Ends<input className="in" type="datetime-local" value={sessionForm.end_time} onChange={(e) => setSessionForm({ ...sessionForm, end_time: e.target.value })} required /></label>
                <label className="v7-label">Limit (0 = no limit)<input className="in" type="number" min={0} value={sessionForm.capacity} onChange={(e) => setSessionForm({ ...sessionForm, capacity: e.target.value })} /></label>
                <label className="v7-row" style={{ gap: 8, fontWeight: 500, alignItems: "center", paddingTop: 24 }}>
                  <input type="checkbox" checked={sessionForm.is_workshop} onChange={(e) => setSessionForm({ ...sessionForm, is_workshop: e.target.checked })} />
                  This is a workshop
                </label>
              </div>
              <div className="v7-label">
                Speakers
                <div className="v7-row" style={{ gap: 8 }}>
                  {(data.speakers || []).length === 0 ? <span className="v7-small v7-mu">Add speakers first.</span> : data.speakers.map((sp: any) => {
                    const on = (sessionForm.speaker_ids || []).includes(sp.id);
                    return (
                      <button key={sp.id} type="button" className={`ch ${on ? "on" : ""}`} onClick={() => setSessionForm({ ...sessionForm, speaker_ids: on ? sessionForm.speaker_ids.filter((x: number) => x !== sp.id) : [...(sessionForm.speaker_ids || []), sp.id] })}>
                        {sp.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="v7-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="bt w2" onClick={() => setSessionModal(false)}>Cancel</button>
                <button type="submit" className="bt" disabled={busy === "session"}>{busy === "session" ? "Saving…" : "Save session"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {speakerModal && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Speaker" onClick={() => !busy && setSpeakerModal(null)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 8 }}>
              <h3>{speakerModal.id ? "Edit speaker" : "Add speaker"}</h3>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setSpeakerModal(null)}>✕</button>
            </div>
            <form className="v7-col" onSubmit={saveSpeaker} noValidate>
              <div className="v7-row">
                <div className="v7-avatar" style={{ width: 64, height: 64 }}>{speakerModal.photo_url ? <img src={speakerModal.photo_url} alt="" /> : initials(speakerModal.name)}</div>
                <input id="prog-speaker-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }} onChange={(e) => { uploadSpeakerPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                <button type="button" className="bt w2" disabled={speakerUploading} onClick={() => document.getElementById("prog-speaker-photo")?.click()}>{speakerUploading ? "Uploading…" : speakerModal.photo_url ? "Change photo" : "Upload photo"}</button>
                {speakerModal.photo_url && <button type="button" className="lk v7-small" onClick={() => setSpeakerModal({ ...speakerModal, photo_url: "" })}>Remove</button>}
              </div>
              <div className="v7-grid two" style={{ gap: 12 }}>
                <label className="v7-label">Name<input className="in" value={speakerModal.name} onChange={(e) => setSpeakerModal({ ...speakerModal, name: e.target.value })} required /></label>
                <label className="v7-label">Email (for private link)<input className="in" type="email" value={speakerModal.email} onChange={(e) => setSpeakerModal({ ...speakerModal, email: e.target.value })} /></label>
                <label className="v7-label">Role<input className="in" value={speakerModal.role} onChange={(e) => setSpeakerModal({ ...speakerModal, role: e.target.value })} placeholder="e.g. Design lead" /></label>
                <label className="v7-label">Company<input className="in" value={speakerModal.company} onChange={(e) => setSpeakerModal({ ...speakerModal, company: e.target.value })} /></label>
              </div>
              <label className="v7-label">Bio<textarea className="in" value={speakerModal.bio} onChange={(e) => setSpeakerModal({ ...speakerModal, bio: e.target.value })} /></label>
              <label className="v7-label">Slides URL (optional)<input className="in" value={speakerModal.slides_url} onChange={(e) => setSpeakerModal({ ...speakerModal, slides_url: e.target.value })} placeholder="https://…" /></label>
              <label className="v7-row" style={{ gap: 8, fontWeight: 500 }}>
                <input type="checkbox" checked={speakerModal.slides_public} onChange={(e) => setSpeakerModal({ ...speakerModal, slides_public: e.target.checked })} />
                Let attendees open slides after the session
              </label>
              <div className="v7-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="bt w2" onClick={() => setSpeakerModal(null)}>Cancel</button>
                <button type="submit" className="bt" disabled={busy === "speaker" || speakerUploading}>{busy === "speaker" ? "Saving…" : "Save speaker"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {sponsorModal && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Sponsor" onClick={() => !busy && setSponsorModal(null)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 8 }}>
              <h3>{sponsorModal.id ? "Edit sponsor" : "Add sponsor"}</h3>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setSponsorModal(null)}>✕</button>
            </div>
            <form className="v7-col" onSubmit={saveSponsor} noValidate>
              <div className="v7-row">
                {sponsorModal.logo_url ? <img src={sponsorModal.logo_url} alt="" style={{ width: 64, height: 64, objectFit: "contain", borderRadius: 14, border: "1px solid var(--ln)" }} /> : <div className="v7-avatar">{initials(sponsorModal.name)}</div>}
                <input id="prog-sponsor-logo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }} onChange={(e) => { uploadSponsorLogo(e.target.files?.[0]); e.target.value = ""; }} />
                <button type="button" className="bt w2" disabled={sponsorUploading} onClick={() => document.getElementById("prog-sponsor-logo")?.click()}>{sponsorUploading ? "Uploading…" : sponsorModal.logo_url ? "Change logo" : "Upload logo"}</button>
                {sponsorModal.logo_url && <button type="button" className="lk v7-small" onClick={() => setSponsorModal({ ...sponsorModal, logo_url: "" })}>Remove</button>}
              </div>
              <div className="v7-grid two" style={{ gap: 12 }}>
                <label className="v7-label">Name<input className="in" value={sponsorModal.name} onChange={(e) => setSponsorModal({ ...sponsorModal, name: e.target.value })} required /></label>
                <label className="v7-label">Level<input className="in" value={sponsorModal.level} onChange={(e) => setSponsorModal({ ...sponsorModal, level: e.target.value })} placeholder="Headline, Gold, Partner" /></label>
              </div>
              <label className="v7-label">Short line<input className="in" value={sponsorModal.tagline} onChange={(e) => setSponsorModal({ ...sponsorModal, tagline: e.target.value })} placeholder="What they do, in one line" /></label>
              <label className="v7-label">Link<input className="in" value={sponsorModal.link_url} onChange={(e) => setSponsorModal({ ...sponsorModal, link_url: e.target.value })} placeholder="https://…" /></label>
              <label className="v7-row" style={{ gap: 8, fontWeight: 500 }}>
                <input type="checkbox" checked={sponsorModal.is_visible} onChange={(e) => setSponsorModal({ ...sponsorModal, is_visible: e.target.checked })} />
                Show on the event page and big screen
              </label>
              <div className="v7-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="bt w2" onClick={() => setSponsorModal(null)}>Cancel</button>
                <button type="submit" className="bt" disabled={busy === "sponsor" || sponsorUploading}>{busy === "sponsor" ? "Saving…" : "Save sponsor"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
