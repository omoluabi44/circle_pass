"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { API_URL } from "@/lib/api/config";
import { koboToNaira } from "@/lib/voting";
import {
  conferenceApi, formatConferenceDate, formatConferenceTime,
  formatConferenceDateTime, getAttendeeKey, initials, errorMessage,
} from "@/lib/conference";

type Tab = "plan" | "programme" | "today" | "after" | "people";

export function AttendeeConferenceClient({ slug }: { slug: string }) {
  const [extras, setExtras] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("programme");
  const [attendeeKey, setAttendeeKey] = useState("");
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [ratings, setRatings] = useState<Record<number, { rating: number; comment: string }>>({});
  const [ratingBusy, setRatingBusy] = useState<number | null>(null);
  const [ratingDone, setRatingDone] = useState<Record<number, string>>({});
  const [certificateEmail, setCertificateEmail] = useState("");
  const [clock, setClock] = useState(0);

  useEffect(() => {
    setAttendeeKey(getAttendeeKey());
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await conferenceApi(`/events/${encodeURIComponent(slug)}/extras/`);
    if (!res.ok) {
      setError(errorMessage(res.data, "This conference could not be found."));
      setExtras(null);
    } else {
      setExtras(res.data);
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!attendeeKey) return;
    (async () => {
      const res = await conferenceApi(`/events/${encodeURIComponent(slug)}/plan/?attendee_key=${encodeURIComponent(attendeeKey)}`);
      if (res.ok) {
        setSavedIds(Array.isArray(res.data?.saved_session_ids) ? res.data.saved_session_ids : []);
        if (res.data?.name) setName(res.data.name);
        if (res.data?.email) setEmail(res.data.email);
      }
    })();
  }, [attendeeKey, slug]);

  const conference = extras?.conference;
  const flags = extras?.flags || {};
  const event = extras?.event;
  const sessions: any[] = useMemo(() => conference?.sessions || [], [conference]);
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const now = clock || Date.now();
  const eventStart = event?.start_time ? new Date(event.start_time).getTime() : 0;
  const eventEnd = event?.end_time ? new Date(event.end_time).getTime() : 0;
  const phase = !eventStart ? "before" : now < eventStart ? "before" : eventEnd && now >= eventEnd ? "after" : "during";

  const togglePlan = async (session: any) => {
    setBusyId(session.id);
    setNotice("");
    setActionError("");
    try {
      const adding = !savedSet.has(session.id);
      const payload: any = {
        attendee_key: attendeeKey,
        session_id: session.id,
        action: adding ? "add" : "remove",
        name,
        email,
      };
      let res = await conferenceApi(`/events/${encodeURIComponent(slug)}/plan/`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!res.ok && res.status === 409 && res.data?.requires_choice) {
        const clash = res.data.overlaps?.[0];
        const ok = window.confirm(`${res.data.detail || "This session clashes with another in your plan."}\n\nReplace ${clash?.title || "the clashing session"} with “${session.title}”?`);
        if (!ok) return;
        res = await conferenceApi(`/events/${encodeURIComponent(slug)}/plan/`, {
          method: "POST",
          body: JSON.stringify({ ...payload, confirm_overlap: true }),
        });
      }
      if (!res.ok) {
        setActionError(errorMessage(res.data, "Could not update your plan."));
        return;
      }
      setSavedIds(Array.isArray(res.data?.saved_session_ids) ? res.data.saved_session_ids : []);
      setNotice(res.data?.message || (adding ? "Saved to your plan." : "Removed from your plan."));
    } finally {
      setBusyId(null);
    }
  };

  const submitRating = async (session: any) => {
    const entry = ratings[session.id] || { rating: 0, comment: "" };
    if (!entry.rating) {
      setActionError("Choose a star rating first.");
      return;
    }
    setRatingBusy(session.id);
    setActionError("");
    try {
      const res = await conferenceApi(`/conferences/sessions/${session.id}/rate/`, {
        method: "POST",
        body: JSON.stringify({ attendee_key: attendeeKey, rating: entry.rating, comment: entry.comment || "" }),
      });
      if (!res.ok) {
        setActionError(errorMessage(res.data, "Could not send your rating."));
        return;
      }
      setRatingDone((prev) => ({ ...prev, [session.id]: res.data?.message || "Thanks for rating this session." }));
    } finally {
      setRatingBusy(null);
    }
  };

  if (loading) return <main className="v7"><div className="v7-empty">Loading your conference…</div></main>;
  if (error || !extras || !event) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Conference not found</h2>
          <p className="v7-mu">{error || "This conference is not available."}</p>
          <Link className="bt v7-mt" href="/events">Browse events</Link>
        </div>
      </main>
    );
  }
  if (!flags.conferences || !conference) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Conference tools are not open yet</h2>
          <p className="v7-mu">This part of CirclePass is switched off right now.</p>
          <Link className="bt v7-mt" href={`/e/${slug}`}>Open event page</Link>
        </div>
      </main>
    );
  }

  const currentSession = sessions.find((s) => s.start_time && s.end_time && new Date(s.start_time).getTime() <= now && now < new Date(s.end_time).getTime());
  const nextSessions = sessions.filter((s) => s.start_time && new Date(s.start_time).getTime() > now).slice(0, 4);
  const plannedSessions = sessions.filter((s) => savedSet.has(s.id)).sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
  const endedSessions = sessions.filter((s) => s.end_time && new Date(s.end_time).getTime() <= now);
  const slides = (conference.speakers || []).filter((sp: any) => sp.slides_url);
  const sponsors = conference.sponsors || [];
  const days: any[] = conference.days || [];
  const groups = days.length
    ? days.map((d) => ({ key: `d-${d.id}`, title: `${formatConferenceDate(d.date)}${d.label ? ` · ${d.label}` : ""}`, items: sessions.filter((s) => s.day_id === d.id) }))
    : Array.from(new Set(sessions.map((s) => (s.start_time || "").slice(0, 10)))).map((date) => ({
        key: `t-${date}`, title: formatConferenceDate(date), items: sessions.filter((s) => (s.start_time || "").slice(0, 10) === date),
      }));
  const noDaySessions = sessions.filter((s) => !s.day_id);
  if (noDaySessions.length && days.length) {
    groups.push({ key: "other", title: "Other sessions", items: noDaySessions });
  }

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <Link href={`/e/${slug}`} className="back">← {event.title}</Link>

      <section className="v7-card v7-mt sm" style={{ padding: "clamp(18px,2.4vw,28px)" }}>
        <div className="v7-between" style={{ alignItems: "flex-start" }}>
          <div>
            <span className="v7-eyebrow">{phase === "before" ? "Before the event" : phase === "during" ? "On the day" : "After the event"}</span>
            <h1 style={{ fontSize: "clamp(28px,4vw,44px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "6px 0 8px" }}>{event.title}</h1>
            <p className="v7-mu">
              {formatConferenceDateTime(event.start_time)}
              {event.venue_name ? ` · ${event.venue_name}` : ""}
              {event.city ? `, ${event.city}` : ""}
            </p>
          </div>
          <div className="v7-row">
            <Link className="bt w2" href={`/e/${slug}`}>Event page</Link>
            <a className="bt" href="#my-code">My code</a>
          </div>
        </div>
      </section>

      <div className="v7-tabs v7-mt" role="tablist" style={{ marginTop: 22 }}>
        <button type="button" className={tab === "programme" ? "on" : ""} onClick={() => setTab("programme")}>Programme</button>
        <button type="button" className={tab === "plan" ? "on" : ""} onClick={() => setTab("plan")}>My plan ({savedIds.length})</button>
        <button type="button" className={tab === "today" ? "on" : ""} onClick={() => setTab("today")}>On the day</button>
        <button type="button" className={tab === "after" ? "on" : ""} onClick={() => setTab("after")}>After</button>
        <button type="button" className={tab === "people" ? "on" : ""} onClick={() => setTab("people")}>People &amp; sponsors</button>
      </div>

      {notice && <div className="v7-ok" role="status" style={{ marginBottom: 12 }}>{notice}</div>}
      {actionError && <div className="v7-err" role="alert" style={{ marginBottom: 12 }}>{actionError}</div>}

      {tab === "programme" && (
        <section className="v7-col" style={{ gap: 18 }}>
          {!conference.programme_published ? (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>Programme coming soon</h3>
              <p className="v7-small v7-mu">The organiser is still adding sessions. Check back soon.</p>
            </div>
          ) : sessions.length === 0 ? (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>No sessions yet</h3>
              <p className="v7-small v7-mu">When the organiser adds sessions, they appear here.</p>
            </div>
          ) : (
            groups.filter((g) => g.items.length > 0).map((group) => (
              <div key={group.key} className="v7-card">
                <h2 style={{ fontSize: 22, marginBottom: 12 }}>{group.title}</h2>
                <div className="v7-col" style={{ gap: 10 }}>
                  {group.items.map((s: any) => (
                    <div key={s.id} className="cf-attendee-session">
                      <div className="cf-attendee-time">
                        <b>{formatConferenceTime(s.start_time)}</b>
                        <small className="v7-mu">{formatConferenceTime(s.end_time)}</small>
                      </div>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <strong>{s.title}</strong>
                        <p className="v7-small v7-mu">
                          {[s.room_name, (s.speakers || []).map((sp: any) => sp.name).join(", ")].filter(Boolean).join(" · ")}
                        </p>
                        {s.description && <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{s.description}</p>}
                        <div className="v7-row" style={{ gap: 6, marginTop: 6 }}>
                          {s.is_workshop && <span className="v7-tag">Workshop</span>}
                          {s.places_left != null && <span className={`v7-tag ${s.is_full && !savedSet.has(s.id) ? "no" : ""}`}>{s.is_full && !savedSet.has(s.id) ? "Full" : `${s.places_left} places left`}</span>}
                          {savedSet.has(s.id) && <span className="v7-tag ok">In your plan</span>}
                        </div>
                      </div>
                      <div className="v7-actions" style={{ justifyContent: "flex-end" }}>
                        <button type="button" className={`bt ${savedSet.has(s.id) ? "w2" : ""}`} style={{ minHeight: 40, padding: "0 14px", fontSize: 13 }} disabled={busyId === s.id} onClick={() => togglePlan(s)}>
                          {busyId === s.id ? "Saving…" : savedSet.has(s.id) ? "Remove" : "Save to plan"}
                        </button>
                        <Link className="bt w2" style={{ minHeight: 40, padding: "0 14px", fontSize: 13 }} href={`/conferences/sessions/${s.id}`}>Open session</Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {tab === "plan" && (
        <section className="v7-split">
          <div className="v7-card">
            <span className="v7-eyebrow">My plan</span>
            <h2 style={{ fontSize: 24, margin: "4px 0 8px" }}>Your sessions</h2>
            <p className="v7-small v7-mu" style={{ marginBottom: 12 }}>We remind you 10 minutes before each session you save. If two sessions clash, you choose which one to keep.</p>
            {plannedSessions.length === 0 ? (
              <div className="v7-empty">
                <h3 style={{ fontSize: 20, marginBottom: 6 }}>No sessions saved yet</h3>
                <p className="v7-small v7-mu">Open the Programme tab and save the sessions you want to attend.</p>
                <button type="button" className="bt v7-mt" onClick={() => setTab("programme")}>Open programme</button>
              </div>
            ) : (
              <div className="v7-col" style={{ gap: 10 }}>
                {plannedSessions.map((s: any) => (
                  <div key={s.id} className="cf-attendee-session">
                    <div className="cf-attendee-time">
                      <b>{formatConferenceTime(s.start_time)}</b>
                      <small className="v7-mu">{formatConferenceDate(s.start_time)}</small>
                    </div>
                    <div style={{ flex: 1 }}>
                      <strong>{s.title}</strong>
                      <p className="v7-small v7-mu">{[s.room_name, (s.speakers || []).map((sp: any) => sp.name).join(", ")].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="v7-actions">
                      <Link className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/conferences/sessions/${s.id}`}>Open</Link>
                      <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busyId === s.id} onClick={() => togglePlan(s)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <aside className="v7-col" style={{ gap: 18 }}>
            <div className="v7-card" id="my-code">
              <span className="v7-eyebrow">My code</span>
              <h2 style={{ fontSize: 22, margin: "4px 0 8px" }}>Your ticket &amp; door code</h2>
              <p className="v7-small v7-mu">Your digital ticket has the QR code for the door and workshops. Open it in My tickets or Find my ticket — it works without internet once opened.</p>
              <div className="v7-actions v7-mt sm">
                <Link className="bt" href="/dashboard/tickets">Open My tickets</Link>
                <Link className="bt w2" href="/find-ticket">Find my ticket</Link>
              </div>
            </div>
            <div className="v7-card">
              <h2 style={{ fontSize: 20, marginBottom: 8 }}>Your details</h2>
              <div className="v7-col">
                <label className="v7-label">Your name<input className="in" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></label>
                <label className="v7-label">Your email<input className="in" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" /></label>
              </div>
              <p className="v7-small v7-mu" style={{ marginTop: 8 }}>Used for reminders and session ratings.</p>
            </div>
          </aside>
        </section>
      )}

      {tab === "today" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <span className="v7-eyebrow">On the day</span>
            <h2 style={{ fontSize: 24, margin: "4px 0 8px" }}>
              {currentSession ? "Happening now" : phase === "before" ? "The day has not started yet" : "Nothing on right now"}
            </h2>
            {currentSession ? (
              <div className="cf-live-now">
                <div className="v7-between" style={{ alignItems: "flex-start" }}>
                  <div>
                    <span className="v7-tag ok">Live now</span>
                    <h3 style={{ fontSize: 24, margin: "8px 0 4px" }}>{currentSession.title}</h3>
                    <p className="v7-small v7-mu">
                      Ends {formatConferenceTime(currentSession.end_time)}
                      {currentSession.room_name ? ` · ${currentSession.room_name}` : ""}
                    </p>
                  </div>
                  <Link className="bt" href={`/conferences/sessions/${currentSession.id}`}>Ask a question / vote in poll</Link>
                </div>
                {currentSession.description && <p className="v7-small v7-mu" style={{ marginTop: 10 }}>{currentSession.description}</p>}
              </div>
            ) : (
              <p className="v7-small v7-mu">Check the programme below for what is next.</p>
            )}
          </div>

          {nextSessions.length > 0 && (
            <div className="v7-card">
              <h2 style={{ fontSize: 21, marginBottom: 10 }}>Next</h2>
              <div className="v7-col" style={{ gap: 10 }}>
                {nextSessions.map((s: any) => (
                  <div key={s.id} className="cf-attendee-session">
                    <div className="cf-attendee-time">
                      <b>{formatConferenceTime(s.start_time)}</b>
                      <small className="v7-mu">{formatConferenceDate(s.start_time)}</small>
                    </div>
                    <div style={{ flex: 1 }}>
                      <strong>{s.title}</strong>
                      <p className="v7-small v7-mu">{[s.room_name, (s.speakers || []).map((sp: any) => sp.name).join(", ")].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Link className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/conferences/sessions/${s.id}`}>Open</Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="v7-card" id="my-code-today">
            <h2 style={{ fontSize: 21, marginBottom: 8 }}>My code</h2>
            <p className="v7-small v7-mu">Show your ticket QR at the entrance and at workshops. Keep it open on your phone — it works without internet.</p>
            <div className="v7-actions v7-mt sm">
              <Link className="bt" href="/dashboard/tickets">Open My tickets</Link>
              <Link className="bt w2" href="/find-ticket">Find my ticket</Link>
            </div>
          </div>
        </section>
      )}

      {tab === "after" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <span className="v7-eyebrow">After</span>
            <h2 style={{ fontSize: 24, margin: "4px 0 6px" }}>Rate your sessions</h2>
            <p className="v7-small v7-mu">The organiser sees the ratings, without your name.</p>
            {endedSessions.length === 0 ? (
              <p className="v7-small v7-mu v7-mt sm">Ratings open after sessions end.</p>
            ) : (
              <div className="v7-col v7-mt sm" style={{ gap: 12 }}>
                {endedSessions.map((s: any) => {
                  const entry = ratings[s.id] || { rating: 0, comment: "" };
                  return (
                    <div key={s.id} className="cf-rate-row">
                      <div>
                        <strong>{s.title}</strong>
                        <p className="v7-small v7-mu">{formatConferenceDate(s.start_time)} · {(s.speakers || []).map((sp: any) => sp.name).join(", ")}</p>
                      </div>
                      {ratingDone[s.id] ? (
                        <div className="v7-ok">{ratingDone[s.id]}</div>
                      ) : (
                        <>
                          <div className="v7-row" style={{ gap: 4 }}>
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button key={star} type="button" className={`ch ${entry.rating >= star ? "on" : ""}`} style={{ minHeight: 38, padding: "0 10px" }} onClick={() => setRatings((prev) => ({ ...prev, [s.id]: { ...entry, rating: star } }))} aria-label={`${star} star${star === 1 ? "" : "s"}`}>
                                ★
                              </button>
                            ))}
                          </div>
                          <div className="v7-row">
                            <input className="in" style={{ flex: 1, minWidth: 180 }} value={entry.comment} onChange={(e) => setRatings((prev) => ({ ...prev, [s.id]: { ...entry, comment: e.target.value } }))} placeholder="What did you think? (optional)" />
                            <button type="button" className="bt" disabled={ratingBusy === s.id} onClick={() => submitRating(s)}>{ratingBusy === s.id ? "Sending…" : "Send rating"}</button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 22, marginBottom: 8 }}>Your certificate</h2>
            <p className="v7-small v7-mu" style={{ marginBottom: 10 }}>Certificates are only for people who checked in. Enter the email on your ticket to open yours.</p>
            <div className="v7-row">
              <input className="in" style={{ flex: 1, minWidth: 220 }} type="email" value={certificateEmail || email} onChange={(e) => setCertificateEmail(e.target.value)} placeholder="you@email.com" />
              <a
                className="bt"
                href={`${API_URL}/events/${encodeURIComponent(slug)}/conference/certificate/?email=${encodeURIComponent(certificateEmail || email)}`}
                target="_blank"
                rel="noreferrer"
              >
                Open certificate
              </a>
            </div>
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 22, marginBottom: 8 }}>Slides</h2>
            {slides.length === 0 ? (
              <p className="v7-small v7-mu">Speakers have not shared slides yet.</p>
            ) : (
              <div className="v7-col" style={{ gap: 8 }}>
                {slides.map((sp: any) => (
                  <div key={sp.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: "10px 12px" }}>
                    <span><strong>{sp.name}</strong> <span className="v7-small v7-mu">· {sp.role || "Speaker"}</span></span>
                    <a className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={sp.slides_url} target="_blank" rel="noreferrer">Open slides</a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === "people" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <h2 style={{ fontSize: 22, marginBottom: 8 }}>Speakers</h2>
            {(conference.speakers || []).length === 0 ? (
              <p className="v7-small v7-mu">Speakers will appear here when the organiser publishes the programme.</p>
            ) : (
              <div className="v7-grid">
                {conference.speakers.map((sp: any) => (
                  <div key={sp.id} className="v7-card tight">
                    <div className="v7-row">
                      <div className="v7-avatar">{sp.photo_url ? <img src={sp.photo_url} alt={sp.name} /> : initials(sp.name)}</div>
                      <div>
                        <strong>{sp.name}</strong>
                        <p className="v7-small v7-mu">{[sp.role, sp.company].filter(Boolean).join(", ")}</p>
                      </div>
                    </div>
                    {sp.bio && <p className="v7-small v7-mu" style={{ marginTop: 8 }}>{sp.bio}</p>}
                    {sp.slides_url && <a className="lk v7-small" href={sp.slides_url} target="_blank" rel="noreferrer">Open slides</a>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="v7-card">
            <h2 style={{ fontSize: 22, marginBottom: 8 }}>Sponsors</h2>
            {sponsors.length === 0 ? (
              <p className="v7-small v7-mu">Sponsors will appear here soon.</p>
            ) : (
              <div className="v7-grid">
                {sponsors.map((sp: any) => (
                  <a key={sp.id} href={`${API_URL}/conferences/sponsors/${sp.id}/visit/`} target="_blank" rel="noopener noreferrer" className="v7-card tight">
                    <div className="v7-row">
                      {sp.logo_url ? <img src={sp.logo_url} alt={sp.name} style={{ width: 48, height: 48, objectFit: "contain", borderRadius: 12 }} /> : <div className="v7-avatar">{initials(sp.name)}</div>}
                      <div>
                        <strong>{sp.name}</strong>
                        <p className="v7-small v7-mu">{sp.level || "Sponsor"}</p>
                      </div>
                    </div>
                    {sp.tagline && <p className="v7-small v7-mu" style={{ marginTop: 8 }}>{sp.tagline}</p>}
                  </a>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="v7-card v7-mt" style={{ marginTop: 24 }}>
        <div className="v7-between">
          <div>
            <span className="v7-eyebrow">Event page</span>
            <p className="v7-small v7-mu">Need tickets, venue directions or to share this event?</p>
          </div>
          <div className="v7-actions">
            <Link className="bt w2" href={`/e/${slug}`}>Open event page</Link>
            <Link className="bt w2" href={`/conferences/events/${slug}/screen/`}>Big screen</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
