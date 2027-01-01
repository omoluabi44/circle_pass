"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { API_URL } from "@/lib/api/config";
import { koboToNaira } from "@/lib/voting";
import {
  conferenceApi, formatConferenceDate, formatConferenceTime,
  formatConferenceDateTime, initials, errorMessage,
} from "@/lib/conference";

type Props = { slug: string };

export function EventExtrasSections({ slug }: Props) {
  const [extras, setExtras] = useState<any>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyForm, setApplyForm] = useState({ name: "", email: "", student_id: "", note: "" });
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [applyDone, setApplyDone] = useState("");
  const [leadSponsor, setLeadSponsor] = useState<any>(null);
  const [leadForm, setLeadForm] = useState({ name: "", email: "", phone: "" });
  const [leadBusy, setLeadBusy] = useState(false);
  const [leadError, setLeadError] = useState("");
  const [leadDone, setLeadDone] = useState("");

  useEffect(() => {
    let on = true;
    (async () => {
      const res = await conferenceApi(`/events/${encodeURIComponent(slug)}/extras/`);
      if (on && res.ok) setExtras(res.data);
    })();
    return () => { on = false; };
  }, [slug]);

  const submitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyError("");
    if (applyForm.name.trim().length < 2) { setApplyError("Enter your full name."); return; }
    if (!applyForm.email.includes("@")) { setApplyError("Enter a valid email address."); return; }
    if (!applyForm.student_id.trim()) { setApplyError("Enter your student ID or proof details."); return; }
    setApplyBusy(true);
    try {
      const res = await conferenceApi(`/events/${encodeURIComponent(slug)}/conference/apply/`, {
        method: "POST",
        body: JSON.stringify(applyForm),
      });
      if (!res.ok) { setApplyError(errorMessage(res.data, "Could not send your application.")); return; }
      setApplyDone(res.data?.message || "Application sent. The organiser will reply by email.");
      setApplyOpen(false);
    } finally {
      setApplyBusy(false);
    }
  };

  const submitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadSponsor) return;
    setLeadError("");
    if (leadForm.name.trim().length < 2) { setLeadError("Enter your name."); return; }
    if (!leadForm.email.includes("@")) { setLeadError("Enter a valid email address."); return; }
    setLeadBusy(true);
    try {
      const res = await conferenceApi(`/conferences/sponsors/${leadSponsor.id}/lead/`, {
        method: "POST",
        body: JSON.stringify(leadForm),
      });
      if (!res.ok) { setLeadError(errorMessage(res.data, "Could not share your details.")); return; }
      setLeadDone(res.data?.message || "Your details were shared.");
      setLeadSponsor(null);
      setLeadForm({ name: "", email: "", phone: "" });
    } finally {
      setLeadBusy(false);
    }
  };

  if (!extras) return null;
  const conference = extras.conference;
  const series = extras.series;
  const community = extras.community;
  const flags = extras.flags || {};
  const showConference = Boolean(conference && flags.conferences);
  const showSeries = Boolean(series && flags.recurring);
  const showCommunity = Boolean(community && flags.communities);

  if (!showConference && !showSeries && !showCommunity) return null;

  const sessions: any[] = conference?.sessions || [];
  const days: any[] = conference?.days || [];
  const sessionGroups = days.length
    ? days.map((day) => ({ key: `day-${day.id}`, date: day.date, label: day.label, sessions: sessions.filter((s) => s.day_id === day.id) }))
    : Array.from(new Set(sessions.map((s) => (s.start_time || "").slice(0, 10)))).map((date) => ({
        key: `date-${date}`, date, label: "", sessions: sessions.filter((s) => (s.start_time || "").slice(0, 10) === date),
      }));
  const unassigned = sessions.filter((s) => !s.day_id);
  if (unassigned.length && days.length) {
    sessionGroups.push({ key: "unscheduled", date: "", label: "Other sessions", sessions: unassigned });
  }

  return (
    <>
      {showConference && (
        <>
          <div className="blk">
            <div className="bx tin row wrap" style={{ padding: 18, gap: 14 }}>
              <span className="gr">
                <strong>Attending this conference?</strong>
                <p className="mu sm mt4">Save sessions to your plan, ask questions live, vote in polls and open your certificate.</p>
              </span>
              <Link className="bt s" href={`/events/${slug}/attendee`}>Open your conference hub</Link>
            </div>
          </div>
          {conference.programme_published ? (
            <>
              {conference.speakers?.length > 0 && (
                <div className="blk">
                  <h2>Speakers</h2>
                  <div className="cf-speakers">
                    {conference.speakers.map((sp: any) => (
                      <div key={sp.id} className="cf-speaker">
                        {sp.photo_url ? (
                          <img src={sp.photo_url} alt={sp.name} className="cf-speaker-photo" />
                        ) : (
                          <span className="cf-speaker-photo cf-speaker-initials">{initials(sp.name)}</span>
                        )}
                        <h4>{sp.name}</h4>
                        {(sp.role || sp.company) && <p className="mu sm">{[sp.role, sp.company].filter(Boolean).join(", ")}</p>}
                        {sp.bio && <p className="mu sm cf-clamp">{sp.bio}</p>}
                        {sp.slides_url && (
                          <a className="lk sm" href={sp.slides_url} target="_blank" rel="noopener noreferrer">View slides</a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="blk">
                <h2>Programme</h2>
                {sessions.length === 0 ? (
                  <div className="bx tin" style={{ padding: 18 }}>
                    <p className="mu sm">The programme is being prepared. Check back soon.</p>
                  </div>
                ) : (
                  <div className="col g24">
                    {sessionGroups.filter((g) => g.sessions.length > 0).map((group) => (
                      <div key={group.key}>
                        <div className="row sb wrap g8" style={{ marginBottom: 10 }}>
                          <h3 style={{ fontSize: 20 }}>{group.date ? formatConferenceDate(group.date) : group.label}</h3>
                          {group.label && group.date && <span className="tag g">{group.label}</span>}
                        </div>
                        <div className="col g8">
                          {group.sessions.map((s: any) => (
                            <Link key={s.id} href={`/conferences/sessions/${s.id}`} className="cf-session-row">
                              <span className="cf-session-time">
                                <b>{formatConferenceTime(s.start_time)}</b>
                                <small>{formatConferenceTime(s.end_time)}</small>
                              </span>
                              <span className="gr">
                                <strong>{s.title}</strong>
                                <small className="mu" style={{ display: "block" }}>
                                  {[s.room_name, (s.speakers || []).map((sp: any) => sp.name).join(", ")].filter(Boolean).join(" · ")}
                                </small>
                              </span>
                              <span className="row g6 wrap">
                                {s.is_workshop && <span className="tag">Workshop</span>}
                                {s.places_left != null && (
                                  <span className={`tag ${s.is_full ? "no" : ""}`}>{s.is_full ? "Full" : `${s.places_left} places left`}</span>
                                )}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="blk">
              <div className="bx tin" style={{ padding: 22 }}>
                <h3>Programme coming soon</h3>
                <p className="mu sm mt8">The organiser is still putting the sessions together. Check back for speakers, times and rooms.</p>
              </div>
            </div>
          )}

          {conference.sponsors?.length > 0 && (
            <div className="blk">
              <h2>Sponsors</h2>
              <div className="cf-sponsors">
                {conference.sponsors.map((sp: any) => (
                  <div key={sp.id} className="cf-sponsor">
                    <a href={`${API_URL}/conferences/sponsors/${sp.id}/visit/`} target="_blank" rel="noopener noreferrer" className="cf-sponsor-main">
                      {sp.logo_url ? <img src={sp.logo_url} alt={sp.name} /> : <span className="cf-sponsor-logo-text">{initials(sp.name)}</span>}
                      <span>
                        {sp.level && <small className="mu" style={{ display: "block", textTransform: "uppercase", letterSpacing: ".06em", fontSize: 11, fontWeight: 700 }}>{sp.level}</small>}
                        <strong>{sp.name}</strong>
                        {sp.tagline && <small className="mu" style={{ display: "block" }}>{sp.tagline}</small>}
                      </span>
                    </a>
                    <button type="button" className="bt w2 s" onClick={() => { setLeadSponsor(sp); setLeadError(""); setLeadForm({ name: "", email: "", phone: "" }); }}>
                      Share details
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {conference.student_application_enabled && conference.student_ticket_type && (
            <div className="blk">
              <div className="bx tin row wrap" style={{ padding: 18, gap: 14 }}>
                <span className="gr">
                  <strong>{conference.student_ticket_type.name}</strong>
                  <p className="mu sm mt4">
                    Send your student ID first. We reply by email. {koboToNaira(conference.student_ticket_type.price)}
                  </p>
                </span>
                {applyDone ? (
                  <span className="tag" style={{ color: "var(--ok)", background: "var(--okb)" }}>{applyDone}</span>
                ) : (
                  <button type="button" className="bt s" onClick={() => { setApplyOpen(true); setApplyError(""); }}>
                    Apply first
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {showSeries && (
        <div className="blk">
          <h2>Dates</h2>
          <p className="mu sm" style={{ marginBottom: 12 }}>
            One page and one link for every date. Pick the date that works for you.
          </p>
          <div className="col g8">
            {(series.upcoming || []).slice(0, 8).map((item: any) => (
              <div key={item.id} className="bx row wrap" style={{ padding: 16, gap: 12 }}>
                <span className="gr">
                  <strong>{formatConferenceDateTime(item.start_time)}</strong>
                  <p className="mu sm">{item.title} · {item.venue_name || "Venue to be announced"}</p>
                </span>
                <span className="tag">{item.min_price_kobo === 0 ? "Free" : item.min_price_kobo != null ? `From ${koboToNaira(item.min_price_kobo)}` : "Tickets"}</span>
                <Link className="bt s" href={`/e/${item.slug}`}>Open date</Link>
              </div>
            ))}
            {(series.upcoming || []).length === 0 && <p className="mu sm">No upcoming dates yet.</p>}
          </div>
          <Link className="lk mt12" href={`/series/${series.slug}`}>See all dates →</Link>
        </div>
      )}

      {showCommunity && (
        <div className="blk">
          <div className="bx tin row wrap" style={{ padding: 18, gap: 14 }}>
            <span className="gr">
              <span className="tag">Community</span>
              <h3 style={{ marginTop: 6 }}>{community.name}</h3>
              <p className="mu sm">{community.member_count} member{community.member_count === 1 ? "" : "s"} · {community.meetups_count} meet-up{community.meetups_count === 1 ? "" : "s"}</p>
            </span>
            <Link className="bt s" href={`/communities/${community.slug}`}>Open community</Link>
          </div>
        </div>
      )}

      {applyOpen && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Student ticket application" onClick={() => !applyBusy && setApplyOpen(false)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 8 }}>
              <div>
                <span className="v7-eyebrow">Student ticket</span>
                <h3 style={{ marginTop: 4 }}>Apply first</h3>
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setApplyOpen(false)} disabled={applyBusy}>✕</button>
            </div>
            <p className="v7-small v7-mu" style={{ marginBottom: 12 }}>
              Send your student details. The organiser replies by email. If approved, you get a private link to pay for your ticket.
            </p>
            {applyError && <div className="v7-err" style={{ marginBottom: 12 }} role="alert">{applyError}</div>}
            <form className="v7-col" onSubmit={submitApplication} noValidate>
              <label className="v7-label">Full name<input className="in" value={applyForm.name} onChange={(e) => setApplyForm({ ...applyForm, name: e.target.value })} required /></label>
              <label className="v7-label">Email<input className="in" type="email" value={applyForm.email} onChange={(e) => setApplyForm({ ...applyForm, email: e.target.value })} required /></label>
              <label className="v7-label">Student ID or school details<input className="in" value={applyForm.student_id} onChange={(e) => setApplyForm({ ...applyForm, student_id: e.target.value })} placeholder="e.g. UNILAG / 2021-1234" required /></label>
              <label className="v7-label">Anything else (optional)<textarea className="in" value={applyForm.note} onChange={(e) => setApplyForm({ ...applyForm, note: e.target.value })} /></label>
              <button type="submit" className="bt" disabled={applyBusy}>{applyBusy ? "Sending…" : "Send application"}</button>
            </form>
          </div>
        </div>
      )}

      {leadSponsor && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label={`Share details with ${leadSponsor.name}`} onClick={() => !leadBusy && setLeadSponsor(null)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 8 }}>
              <div>
                <span className="v7-eyebrow">Sponsor</span>
                <h3 style={{ marginTop: 4 }}>Share details with {leadSponsor.name}</h3>
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setLeadSponsor(null)} disabled={leadBusy}>✕</button>
            </div>
            {leadError && <div className="v7-err" style={{ marginBottom: 12 }} role="alert">{leadError}</div>}
            <form className="v7-col" onSubmit={submitLead} noValidate>
              <label className="v7-label">Your name<input className="in" value={leadForm.name} onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })} required /></label>
              <label className="v7-label">Email<input className="in" type="email" value={leadForm.email} onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} required /></label>
              <label className="v7-label">Phone (optional)<input className="in" value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} /></label>
              <button type="submit" className="bt" disabled={leadBusy}>{leadBusy ? "Sharing…" : "Share details"}</button>
            </form>
          </div>
        </div>
      )}
      {leadDone && (
        <div className="v7-ok" style={{ position: "fixed", left: "50%", bottom: 24, transform: "translateX(-50%)", zIndex: 90 }}>
          {leadDone}
        </div>
      )}
    </>
  );
}
