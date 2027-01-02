"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { QRCodeSVG } from "qrcode.react";
import { conferenceApi, formatConferenceDateTime, initials, errorMessage } from "@/lib/conference";

const LOOKING = [
  "Make friends", "Go together", "People in my work", "Music lovers",
  "Clients", "Investors", "Partners", "A job", "People to hire", "Advice",
];
type Tab = "people" | "requests" | "connected" | "meetings" | "settings";

export function MatchHubClient({ slug }: { slug: string }) {
  const { data: session, status: authStatus } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<any>(null);
  const [tab, setTab] = useState<Tab>("people");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");

  const [line, setLine] = useState("");
  const [lookingFor, setLookingFor] = useState<string[]>([]);
  const [ageOk, setAgeOk] = useState(false);
  const [search, setSearch] = useState("");
  const [people, setPeople] = useState<any[]>([]);
  const [requests, setRequests] = useState<any>({ incoming: [], outgoing: [], connected: [] });
  const [connected, setConnected] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [hiddenIds, setHiddenIds] = useState<number[]>([]);
  const [profileOpen, setProfileOpen] = useState<any>(null);
  const [selectedConn, setSelectedConn] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [messageText, setMessageText] = useState("");
  const [chatInfo, setChatInfo] = useState<any>(null);
  const [meetingForm, setMeetingForm] = useState({ place: "", start_time: "", note: "" });
  const [metOpen, setMetOpen] = useState(false);
  const [metCode, setMetCode] = useState("");
  const [metInput, setMetInput] = useState("");
  const [reportConn, setReportConn] = useState<any>(null);
  const [reportForm, setReportForm] = useState({ reason: "Unwanted messages", detail: "" });
  const [settingsForm, setSettingsForm] = useState({ line: "", looking_for: [] as string[], is_hidden: false });

  const flash = (msg: string, kind: "ok" | "err" = "ok") => {
    if (kind === "ok") { setNotice(msg); setActionError(""); }
    else { setActionError(msg); setNotice(""); }
  };

  const loadStatus = useCallback(async () => {
    if (!token) { setLoading(false); return; }
    setLoading(true);
    const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/status/`, {}, token);
    if (!res.ok) { setError(errorMessage(res.data, "Circle Match could not be loaded.")); setStatus(null); }
    else {
      setStatus(res.data); setError("");
      if (res.data?.profile) {
        setLine(res.data.profile.line || "");
        setLookingFor(res.data.profile.looking_for || []);
        setSettingsForm({
          line: res.data.profile.line || "",
          looking_for: res.data.profile.looking_for || [],
          is_hidden: Boolean(res.data.profile.is_hidden),
        });
      }
    }
    setLoading(false);
  }, [slug, token]);

  useEffect(() => {
    if (authStatus === "loading") return;
    if (authStatus === "unauthenticated" || !token) {
      // still fetch public status? requires no auth ok
    }
    (async () => {
      if (token) { await loadStatus(); return; }
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/status/`);
      if (res.ok) setStatus(res.data); else setError(errorMessage(res.data, "Circle Match could not be loaded."));
      setLoading(false);
    })();
  }, [authStatus, token, slug, loadStatus]);

  const loadTab = useCallback(async () => {
    if (!token || !status?.joined) return;
    if (tab === "people") {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/people/${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ""}`, {}, token);
      if (res.ok) setPeople(res.data.people || []);
    } else if (tab === "requests") {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/requests/`, {}, token);
      if (res.ok) setRequests(res.data);
    } else if (tab === "connected") {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/connected/`, {}, token);
      if (res.ok) setConnected(res.data.connected || []);
    } else if (tab === "meetings") {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/meetings/`, {}, token);
      if (res.ok) setMeetings(res.data.meetings || []);
    }
  }, [token, status?.joined, tab, slug, search]);

  useEffect(() => { loadTab(); }, [loadTab]);

  useEffect(() => {
    if (!token || !selectedConn) return;
    (async () => {
      const res = await conferenceApi(`/match/connections/${selectedConn.id}/messages/`, {}, token);
      if (res.ok) {
        setMessages(res.data.messages || []);
        setChatInfo(res.data);
        setSelectedConn((prev: any) => ({ ...prev, ...res.data.connection }));
      }
    })();
  }, [selectedConn?.id, token]);

  const toggleLooking = (value: string, setter: (v: string[]) => void, current: string[]) => {
    setter(current.includes(value) ? current.filter((x) => x !== value) : [...current, value]);
  };

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(""); setNotice("");
    if (line.trim().length < 2) { flash("Write one line about you.", "err"); return; }
    if (!ageOk) { flash(`Confirm that you are ${status?.lowest_age || 18} or older.`, "err"); return; }
    setBusy("join");
    try {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/join/`, {
        method: "POST", body: JSON.stringify({ line: line.trim(), looking_for: lookingFor, age_confirmed: ageOk }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not join Circle Match."), "err"); return; }
      flash(res.data?.message || "You joined Circle Match.");
      await loadStatus();
      await loadTab();
    } finally { setBusy(""); }
  };

  const connect = async (person: any) => {
    setBusy(`connect-${person.id}`); setActionError(""); setNotice("");
    try {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/connect/`, {
        method: "POST", body: JSON.stringify({ user_id: person.user_id }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not send request."), "err"); return; }
      flash(res.data?.message || "Request sent.");
      setProfileOpen(null);
      await loadTab();
    } finally { setBusy(""); }
  };

  const connAction = async (conn: any, action: "accept" | "decline" | "withdraw") => {
    setBusy(`conn-${conn.id}`); setActionError(""); setNotice("");
    try {
      const res = await conferenceApi(`/match/connections/${conn.id}/action/`, {
        method: "POST", body: JSON.stringify({ action }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not update request."), "err"); return; }
      flash(res.data?.message || "Updated.");
      await loadTab();
      if (action === "accept") setTab("connected");
    } finally { setBusy(""); }
  };

  const openChat = async (conn: any) => {
    setSelectedConn(conn);
    setMessages([]);
    setChatInfo(null);
    setMeetingForm({ place: "", start_time: "", note: "" });
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConn || !messageText.trim()) return;
    setBusy("msg"); setActionError("");
    try {
      const res = await conferenceApi(`/match/connections/${selectedConn.id}/messages/`, {
        method: "POST", body: JSON.stringify({ body: messageText.trim() }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not send message."), "err"); return; }
      setMessageText("");
      const all = await conferenceApi(`/match/connections/${selectedConn.id}/messages/`, {}, token);
      if (all.ok) { setMessages(all.data.messages || []); setChatInfo(all.data); }
    } finally { setBusy(""); }
  };

  const shareWhatsApp = async () => {
    if (!selectedConn) return;
    const phone = window.prompt("Your WhatsApp number (with country code, e.g. 2348012345678)", "");
    if (!phone) return;
    setBusy("wa"); setActionError("");
    try {
      const res = await conferenceApi(`/match/connections/${selectedConn.id}/whatsapp/`, {
        method: "POST", body: JSON.stringify({ phone }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not share WhatsApp."), "err"); return; }
      flash(res.data?.message || "WhatsApp number shared in chat.");
      setSelectedConn({ ...selectedConn, ...res.data.connection });
      const all = await conferenceApi(`/match/connections/${selectedConn.id}/messages/`, {}, token);
      if (all.ok) setMessages(all.data.messages || []);
    } finally { setBusy(""); }
  };

  const markMet = async (conn: any) => {
    setBusy(`met-${conn.id}`); setActionError(""); setNotice("");
    try {
      const res = await conferenceApi(`/match/connections/${conn.id}/met/`, { method: "POST", body: JSON.stringify({ met: true }) }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not save."), "err"); return; }
      flash(res.data?.message || "Saved in your people.");
      await loadTab();
    } finally { setBusy(""); }
  };

  const markNotMet = async (conn: any) => {
    setBusy(`met-${conn.id}`); setActionError(""); setNotice("");
    try {
      const res = await conferenceApi(`/match/connections/${conn.id}/met/`, { method: "POST", body: JSON.stringify({ met: false }) }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not save."), "err"); return; }
      flash(res.data?.message || "Thanks. We will not ask again.");
      await loadTab();
    } finally { setBusy(""); }
  };

  const notForMe = async (person: any) => {
    setBusy(`skip-${person.id}`); setActionError(""); setNotice("");
    try {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/skip/`, {
        method: "POST", body: JSON.stringify({ user_id: person.user_id }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not hide that person."), "err"); return; }
      setHiddenIds((prev) => prev.includes(person.id) ? prev : [...prev, person.id]);
      setProfileOpen(null);
      flash(res.data?.message || "Noted.");
      await loadTab();
    } finally { setBusy(""); }
  };

  const proposeMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConn) return;
    if (!meetingForm.place.trim() || !meetingForm.start_time) { flash("Choose a place and time to meet.", "err"); return; }
    setBusy("meeting"); setActionError("");
    try {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/meetings/`, {
        method: "POST",
        body: JSON.stringify({
          connection_id: selectedConn.id,
          place: meetingForm.place.trim(),
          start_time: new Date(meetingForm.start_time).toISOString(),
          note: meetingForm.note.trim(),
        }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not send meeting request."), "err"); return; }
      flash(res.data?.message || "Meeting request sent.");
      setMeetingForm({ place: "", start_time: "", note: "" });
      setTab("meetings");
      setSelectedConn(null);
    } finally { setBusy(""); }
  };

  const meetingAction = async (meeting: any, action: string) => {
    const payload: any = { action };
    if (action === "alternative") {
      const input = window.prompt("Another date & time (e.g. 2027-02-18 18:30)", "");
      if (!input) return;
      const dt = new Date(input.replace(" ", "T"));
      if (Number.isNaN(dt.getTime())) { flash("Enter a valid date & time.", "err"); return; }
      payload.start_time = dt.toISOString();
    }
    setBusy(`meeting-${meeting.id}`); setActionError(""); setNotice("");
    try {
      const res = await conferenceApi(`/match/meetings/${meeting.id}/action/`, {
        method: "POST", body: JSON.stringify(payload),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not answer meeting."), "err"); return; }
      flash(res.data?.message || "Updated.");
      await loadTab();
    } finally { setBusy(""); }
  };

  const openMetCode = async () => {
    setMetOpen(true); setMetCode(""); setMetInput(""); setActionError("");
    const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/met-code/`, {}, token);
    if (res.ok) setMetCode(res.data.code || "");
    else { setMetOpen(false); flash(errorMessage(res.data, "Could not load your code."), "err"); }
  };

  const scanMetCode = async () => {
    if (!metInput.trim()) { flash("Type their code.", "err"); return; }
    setBusy("metcode"); setActionError("");
    try {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/met-code/`, {
        method: "POST", body: JSON.stringify({ code: metInput.trim() }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "That code did not work."), "err"); return; }
      setMetOpen(false);
      flash(res.data?.message || "You are connected.");
      setTab("connected");
      await loadTab();
    } finally { setBusy(""); }
  };

  const submitReport = async (action: "report" | "block") => {
    if (!reportConn) return;
    setBusy("report"); setActionError("");
    try {
      const res = await conferenceApi(`/match/connections/${reportConn.id}/report/`, {
        method: "POST",
        body: JSON.stringify({ action, reason: reportForm.reason, detail: reportForm.detail }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not send report."), "err"); return; }
      setReportConn(null);
      setSelectedConn(null);
      flash(res.data?.message || "Done.");
      await loadTab();
    } finally { setBusy(""); }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("settings"); setActionError(""); setNotice("");
    try {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/profile/`, {
        method: "PATCH",
        body: JSON.stringify({ line: settingsForm.line.trim(), looking_for: settingsForm.looking_for, is_hidden: settingsForm.is_hidden }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not save settings."), "err"); return; }
      flash("Saved.");
      await loadStatus();
    } finally { setBusy(""); }
  };

  const leaveMatch = async () => {
    if (!window.confirm("Leave Circle Match for this event? Your profile will be hidden and people cannot connect with you.")) return;
    setBusy("leave");
    try {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/profile/`, {
        method: "PATCH", body: JSON.stringify({ leave: true }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not leave Circle Match."), "err"); return; }
      flash("You left Circle Match.");
      await loadStatus();
    } finally { setBusy(""); }
  };

  const paramHandledRef = useRef(false);
  useEffect(() => {
    if (paramHandledRef.current || !token || !status?.joined) return;
    const sp = new URLSearchParams(window.location.search);
    const code = sp.get("code");
    const chatId = sp.get("chat");
    if (!code && !chatId) return;
    paramHandledRef.current = true;
    (async () => {
      if (code === "1") { await openMetCode(); return; }
      if (chatId) {
        const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/connected/`, {}, token);
        if (res.ok) {
          const conn = (res.data.connected || []).find((c: any) => String(c.id) === String(chatId));
          if (conn) { setTab("connected"); await openChat(conn); }
        }
      }
    })();
  }, [status?.joined, token, slug]);

  if (authStatus === "loading" || loading) {
    return <main className="v7"><div className="v7-empty">Loading Circle Match…</div></main>;
  }
  if (error || !status) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Circle Match not available</h2>
          <p className="v7-mu">{error || "This event could not be found."}</p>
          <Link className="bt v7-mt" href="/events">Browse events</Link>
        </div>
      </main>
    );
  }
  const event = status.event || {};
  if (!status.enabled) {
    return (
      <main className="v7 narrow">
        <Link href={`/e/${slug}`} className="back">← {event.title || "Event"}</Link>
        <div className="v7-empty v7-mt sm">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Circle Match is not on for this event</h2>
          <p className="v7-mu">The organiser has not switched Circle Match on, or it is not open right now.</p>
          <Link className="bt v7-mt" href={`/e/${slug}`}>Open event page</Link>
        </div>
      </main>
    );
  }
  if (!token) {
    return (
      <main className="v7 narrow">
        <Link href={`/e/${slug}`} className="back">← {event.title || "Event"}</Link>
        <div className="v7-card v7-mt sm">
          <span className="v7-eyebrow">Circle Match</span>
          <h1 style={{ fontSize: "clamp(28px,4vw,42px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "6px 0 10px" }}>Meet people going to {event.title}</h1>
          <p className="v7-mu">Sign in with the account that has your ticket to join Circle Match.</p>
          <Link className="bt v7-mt" href={`/login?callbackUrl=${encodeURIComponent(`/match/events/${slug}`)}`}>Sign in to join</Link>
        </div>
      </main>
    );
  }
  if (!status.joined) {
    return (
      <main className="v7 pgin">
        <Link href={`/e/${slug}`} className="back">← {event.title}</Link>
        <section className="v7-hero v7-mt sm">
          <span className="v7-kicker">Circle Match</span>
          <h1>Meet people going to {event.title}, before you get there.</h1>
          <p>Say hello, connect when you both say yes, and meet safely on the day. Never a dating app — no swiping, no hearts, no ages.</p>
        </section>
        {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
        {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}
        {!status.has_ticket ? (
          <div className="v7-empty v7-mt" style={{ marginTop: 20 }}>
            <h2 style={{ fontSize: 24, marginBottom: 8 }}>A ticket is needed to join</h2>
            <p className="v7-mu">Only people with a ticket for {event.title} can join Circle Match.</p>
            <Link className="bt v7-mt" href={`/events/${slug}/checkout`}>Get a ticket</Link>
          </div>
        ) : (
          <form className="v7-card v7-mt" style={{ marginTop: 20 }} onSubmit={join}>
            <span className="v7-eyebrow">Join Circle Match</span>
            <h2 style={{ fontSize: 24, margin: "4px 0 10px" }}>About you, in one line</h2>
            <label className="v7-label">
              One line about you ({line.length}/60)
              <input className="in" value={line} onChange={(e) => setLine(e.target.value.slice(0, 60))} placeholder="e.g. Photographer from Yaba, here for the talks" maxLength={60} required />
            </label>
            <div className="v7-label v7-mt sm">
              Who do you want to meet?
              <div className="v7-row" style={{ gap: 8 }}>
                {LOOKING.map((opt) => (
                  <button key={opt} type="button" className={`ch ${lookingFor.includes(opt) ? "on" : ""}`} onClick={() => toggleLooking(opt, setLookingFor, lookingFor)}>{opt}</button>
                ))}
              </div>
            </div>
            <div className="v7-card tight v7-mt sm" style={{ background: "var(--t1)", border: 0 }}>
              <span className="v7-eyebrow">What people see</span>
              <div className="v7-row v7-mt sm">
                <div className="v7-avatar">{(session?.user as any)?.name?.slice(0, 2).toUpperCase() || "ME"}</div>
                <div>
                  <strong>{(session?.user as any)?.name || "You"}</strong>
                  <p className="v7-small v7-mu">{line || "Your one line shows here as you type."}</p>
                </div>
              </div>
              <p className="v7-small v7-mu" style={{ marginTop: 8 }}>Nobody sees your phone number or email, unless you share your WhatsApp yourself.</p>
            </div>
            <label className="v7-row v7-mt" style={{ gap: 8, fontWeight: 500, alignItems: "flex-start" }}>
              <input type="checkbox" checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} />
              <span>I am {status.lowest_age || 18} or older. People who joined for this event can see my name &amp; my line. I will be respectful.</span>
            </label>
            <button type="submit" className="bt v7-mt" disabled={busy === "join"}>{busy === "join" ? "Joining…" : "Join Circle Match"}</button>
            <p className="v7-small v7-mu" style={{ marginTop: 8 }}>Only people with a ticket can join. You can leave any time.</p>
          </form>
        )}
      </main>
    );
  }

  const incomingCount = requests.incoming?.length || 0;
  const eventEnded = Boolean(event.end_time && new Date(event.end_time).getTime() < Date.now());
  const visiblePeople = people.filter((p) => !hiddenIds.includes(p.id));
  const picked = visiblePeople.filter((p) => p.is_picked && p.state === "none").slice(0, 3);
  const rest = visiblePeople.filter((p) => !(p.is_picked && p.state === "none"));
  const renderPerson = (p: any, pickedCard = false) => (
    <article key={p.id} className="v7-card tight" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="v7-row">
        <div className="v7-avatar">{initials(p.name)}</div>
        <div style={{ minWidth: 0 }}>
          <div className="v7-row" style={{ gap: 6 }}>
            <strong>{p.name}</strong>
            {p.level && <span className="v7-tag">{p.level}</span>}
            {pickedCard && p.is_picked && <span className="v7-tag ok">Best match</span>}
          </div>
          <p className="v7-small v7-mu">{p.line}</p>
        </div>
      </div>
      <div className="v7-row" style={{ gap: 6 }}>
        {(p.looking_for || []).slice(0, 3).map((x: string) => <span key={x} className="v7-tag">{x}</span>)}
      </div>
      {(p.reasons || []).map((r: string, i: number) => <p key={i} className="v7-small v7-mu">{r}</p>)}
      <div className="v7-actions" style={{ marginTop: "auto" }}>
        <button type="button" className="bt w2" style={{ minHeight: 40, padding: "0 12px", fontSize: 13 }} onClick={() => setProfileOpen(p)}>View</button>
        {p.state === "none" && <button type="button" className="bt" style={{ minHeight: 40, padding: "0 12px", fontSize: 13 }} disabled={busy === `connect-${p.id}`} onClick={() => connect(p)}>Connect</button>}
        {p.state === "pending_sent" && <span className="v7-tag">Waiting</span>}
        {p.state === "pending_received" && <span className="v7-tag ok">Wants to connect</span>}
        {p.state === "connected" && <span className="v7-tag ok">Connected</span>}
        {p.state === "declined" && <span className="v7-tag">Not now</span>}
        {pickedCard && p.state === "none" && (
          <button type="button" className="lk v7-small" disabled={busy === `skip-${p.id}`} onClick={() => notForMe(p)}>Not for me</button>
        )}
      </div>
    </article>
  );

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <Link href={`/e/${slug}`} className="back">← {event.title}</Link>
      <div className="v7-between v7-mt sm" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">Circle Match</span>
          <h1 style={{ fontSize: "clamp(28px,4.4vw,44px)", letterSpacing: "-.045em", lineHeight: 1.05, margin: "6px 0 8px" }}>{event.title}</h1>
          <p className="v7-mu">{status.participant_count} {status.participant_count === 1 ? "person wants" : "people want"} to meet others at this event.</p>
        </div>
        <div className="v7-actions">
          <Link className="bt w2" href="/dashboard/people">Your people</Link>
          <button type="button" className="bt w2" onClick={openMetCode}>Add someone I met</button>
          <button type="button" className="bt" onClick={() => setTab("people")}>People</button>
        </div>
      </div>

      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      <div className="v7-tabs v7-mt">
        <button type="button" className={tab === "people" ? "on" : ""} onClick={() => setTab("people")}>People</button>
        <button type="button" className={tab === "requests" ? "on" : ""} onClick={() => setTab("requests")}>Requests{incomingCount ? ` (${incomingCount})` : ""}</button>
        <button type="button" className={tab === "connected" ? "on" : ""} onClick={() => setTab("connected")}>Connected ({connected.length})</button>
        <button type="button" className={tab === "meetings" ? "on" : ""} onClick={() => setTab("meetings")}>Meetings</button>
        <button type="button" className={tab === "settings" ? "on" : ""} onClick={() => setTab("settings")}>Settings</button>
      </div>

      {tab === "people" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-search" style={{ marginTop: 0 }}>
            <input className="in" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Describe who you want to meet (e.g. a designer in Lekki)" aria-label="Search people" />
            {search && <button type="button" className="bt w2" onClick={() => setSearch("")}>Clear</button>}
          </div>
          {visiblePeople.length === 0 ? (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>No people to show yet</h3>
              <p className="v7-small v7-mu">When other ticket holders join Circle Match for this event, they appear here.</p>
            </div>
          ) : (
            <>
              {picked.length > 0 && (
                <div>
                  <span className="v7-eyebrow">Picked for you</span>
                  <div className="v7-grid v7-mt sm">{picked.map((p) => renderPerson(p, true))}</div>
                </div>
              )}
              {rest.length > 0 && (
                <div>
                  <h2 style={{ fontSize: 21, marginBottom: 10 }}>Everybody you can meet</h2>
                  <div className="v7-grid">{rest.map((p) => renderPerson(p))}</div>
                </div>
              )}
            </>
          )}
          <div className="v7-card tin" style={{ background: "var(--t1)", border: 0 }}>
            <p className="v7-small v7-mu">Meet inside the venue. If anybody makes you uncomfortable, open their name &amp; tap Report.</p>
          </div>
        </section>
      )}

      {tab === "requests" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <h2 style={{ fontSize: 22, marginBottom: 4 }}>They want to connect</h2>
            {(requests.incoming || []).length === 0 ? <p className="v7-small v7-mu">No new requests right now.</p> : (
              <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                {requests.incoming.map((r: any) => (
                  <div key={r.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 16, padding: 12, gap: 10 }}>
                    <div className="v7-row">
                      <div className="v7-avatar">{initials(r.name)}</div>
                      <div><strong>{r.name} {r.level && <span className="v7-tag">{r.level}</span>}</strong><p className="v7-small v7-mu">Wants to connect</p></div>
                    </div>
                    <div className="v7-actions">
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `conn-${r.id}`} onClick={() => connAction(r, "decline")}>Not now</button>
                      <button type="button" className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `conn-${r.id}`} onClick={() => connAction(r, "accept")}>Accept</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="v7-small v7-mu" style={{ marginTop: 8 }}>If you tap Not now, they are not told.</p>
          </div>
          <div className="v7-card">
            <h2 style={{ fontSize: 22, marginBottom: 4 }}>Waiting for an answer</h2>
            {(requests.outgoing || []).length === 0 ? <p className="v7-small v7-mu">You have no waiting requests.</p> : (
              <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                {requests.outgoing.map((r: any) => (
                  <div key={r.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 16, padding: 12, gap: 10 }}>
                    <div className="v7-row">
                      <div className="v7-avatar">{initials(r.name)}</div>
                      <div><strong>{r.name} {r.level && <span className="v7-tag">{r.level}</span>}</strong><p className="v7-small v7-mu">Waiting for an answer</p></div>
                    </div>
                    <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `conn-${r.id}`} onClick={() => connAction(r, "withdraw")}>Take back</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === "connected" && (
        <section className="v7-col" style={{ gap: 18 }}>
          {connected.length === 0 ? (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>No connections yet</h3>
              <p className="v7-small v7-mu">When you and another person both say yes, they appear here with a private chat.</p>
            </div>
          ) : (
            <div className="v7-grid">
              {connected.map((c: any) => (
                <article key={c.id} className="v7-card tight" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="v7-row">
                    <div className="v7-avatar">{initials(c.name)}</div>
                    <div>
                      <strong>{c.name} {c.level && <span className="v7-tag">{c.level}</span>}</strong>
                      <p className="v7-small v7-mu">{c.met_at ? "You met. Saved in People" : c.did_not_meet ? "You said you did not meet" : "Connected"}</p>
                    </div>
                  </div>
                  {c.last_message && <p className="v7-small v7-mu">“{c.last_message.body}”</p>}
                  {eventEnded && !c.met_at && !c.did_not_meet && (
                    <div className="v7-card tight" style={{ background: "var(--t1)", border: 0 }}>
                      <span className="v7-eyebrow">Did you meet?</span>
                      <div className="v7-actions v7-mt sm">
                        <button type="button" className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `met-${c.id}`} onClick={() => markMet(c)}>Yes, we met</button>
                        <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `met-${c.id}`} onClick={() => markNotMet(c)}>No</button>
                      </div>
                    </div>
                  )}
                  <div className="v7-actions" style={{ marginTop: "auto" }}>
                    <button type="button" className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => openChat(c)}>Message</button>
                    {!c.met_at && !c.did_not_meet && !eventEnded && <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `met-${c.id}`} onClick={() => markMet(c)}>We have met</button>}
                    {c.can_open_whatsapp && <a className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={c.whatsapp_link} target="_blank" rel="noreferrer">Open WhatsApp</a>}
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="v7-card tin" style={{ background: "var(--t1)", border: 0 }}>
            <p className="v7-small v7-mu">Chats close {status.chat_close_days} days after the event. Share your WhatsApp to stay in touch after that.</p>
          </div>
        </section>
      )}

      {tab === "meetings" && (
        <section className="v7-col" style={{ gap: 14 }}>
          {meetings.length === 0 ? (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>No meetings yet</h3>
              <p className="v7-small v7-mu">Open a connected person and choose Meet to agree a place &amp; time. A meeting needs a yes from both.</p>
              <button type="button" className="bt v7-mt" onClick={() => setTab("connected")}>Open connected</button>
            </div>
          ) : meetings.map((m: any) => (
            <div key={m.id} className="v7-card tight">
              <div className="v7-between" style={{ alignItems: "flex-start" }}>
                <div>
                  <div className="v7-row" style={{ gap: 6 }}>
                    <strong>{m.other_name}</strong>
                    <span className={`v7-tag ${m.status === "ACCEPTED" ? "ok" : m.status === "DECLINED" ? "no" : ""}`}>
                      {m.status === "PROPOSED" ? (m.proposed_by_me ? "Waiting for answer" : "Wants to meet") : m.status === "ACCEPTED" ? "Agreed" : m.status === "ALTERNATIVE" ? "Another time" : m.status === "DECLINED" ? "Declined" : m.status === "COMPLETED" ? "Met" : m.status}
                    </span>
                  </div>
                  <p className="v7-small v7-mu v7-mt sm">{m.place} · {formatConferenceDateTime(m.start_time)}</p>
                  {m.note && <p className="v7-small v7-mu">{m.note}</p>}
                </div>
                <div className="v7-actions">
                  {m.is_mine_to_answer && (
                    <>
                      <button type="button" className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `meeting-${m.id}`} onClick={() => meetingAction(m, "accept")}>Accept</button>
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `meeting-${m.id}`} onClick={() => meetingAction(m, "alternative")}>Another time</button>
                      <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `meeting-${m.id}`} onClick={() => meetingAction(m, "decline")}>Cannot</button>
                    </>
                  )}
                  {m.status === "ACCEPTED" && (
                    <>
                      <Link className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/match/events/${slug}/find/${m.id}`}>Find them</Link>
                      <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `met-${m.connection_id}`} onClick={() => markMet({ id: m.connection_id })}>We have met</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === "settings" && (
        <section className="v7-card">
          <span className="v7-eyebrow">Circle Match settings</span>
          <h2 style={{ fontSize: 22, margin: "4px 0 10px" }}>Edit your line, hide for a while or leave</h2>
          <form className="v7-col" onSubmit={saveSettings}>
            {status.my_level && <p className="v7-small v7-mu">Circle Score level: <span className="v7-tag">{status.my_level}</span></p>}
            <label className="v7-label">Your line ({settingsForm.line.length}/60)
              <input className="in" value={settingsForm.line} onChange={(e) => setSettingsForm({ ...settingsForm, line: e.target.value.slice(0, 60) })} maxLength={60} />
            </label>
            <div className="v7-label">Who do you want to meet?
              <div className="v7-row" style={{ gap: 8 }}>
                {LOOKING.map((opt) => (
                  <button key={opt} type="button" className={`ch ${settingsForm.looking_for.includes(opt) ? "on" : ""}`} onClick={() => toggleLooking(opt, (v) => setSettingsForm({ ...settingsForm, looking_for: v }), settingsForm.looking_for)}>{opt}</button>
                ))}
              </div>
            </div>
            <label className="v7-row" style={{ gap: 8, fontWeight: 500 }}>
              <input type="checkbox" checked={settingsForm.is_hidden} onChange={(e) => setSettingsForm({ ...settingsForm, is_hidden: e.target.checked })} />
              Hide me for a while (you stay in Circle Match)
            </label>
            <div className="v7-row" style={{ justifyContent: "space-between", gap: 10 }}>
              <button type="submit" className="bt" disabled={busy === "settings"}>{busy === "settings" ? "Saving…" : "Save"}</button>
              <button type="button" className="bt w2 v7-danger" disabled={busy === "leave"} onClick={leaveMatch}>Leave Circle Match</button>
            </div>
          </form>
        </section>
      )}

      {profileOpen && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label={profileOpen.name} onClick={() => setProfileOpen(null)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start" }}>
              <div className="v7-row">
                <div className="v7-avatar" style={{ width: 58, height: 58 }}>{initials(profileOpen.name)}</div>
                <div>
                  <span className="v7-eyebrow">Circle Match profile</span>
                  <h3 style={{ margin: 0 }}>{profileOpen.name} {profileOpen.level && <span className="v7-tag">{profileOpen.level}</span>}</h3>
                </div>
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setProfileOpen(null)}>✕</button>
            </div>
            <p className="v7-mt sm">{profileOpen.line}</p>
            <div className="v7-row v7-mt sm" style={{ gap: 6 }}>
              {(profileOpen.looking_for || []).map((x: string) => <span key={x} className="v7-tag">{x}</span>)}
            </div>
            {(profileOpen.reasons || []).length > 0 && (
              <div className="v7-card tight v7-mt sm" style={{ background: "var(--t1)", border: 0 }}>
                <span className="v7-eyebrow">Why you should meet</span>
                {profileOpen.reasons.map((r: string, i: number) => <p key={i} className="v7-small">{r}</p>)}
              </div>
            )}
            <div className="v7-actions v7-mt">
              {profileOpen.state === "none" ? (
                <button type="button" className="bt" disabled={busy === `connect-${profileOpen.id}`} onClick={() => connect(profileOpen)}>Connect</button>
              ) : <span className="v7-tag">{profileOpen.state === "connected" ? "Connected" : profileOpen.state === "pending_sent" ? "Waiting for answer" : profileOpen.state === "pending_received" ? "They want to connect" : "Not now"}</span>}
              <button type="button" className="bt w2" onClick={() => setProfileOpen(null)}>Close</button>
            </div>
            <p className="v7-small v7-mu v7-mt sm">Nobody sees an email or phone number, unless they share their WhatsApp in the chat.</p>
          </div>
        </div>
      )}

      {selectedConn && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label={`Chat with ${selectedConn.name}`} onClick={() => setSelectedConn(null)}>
          <div className="v7-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start" }}>
              <div>
                <span className="v7-eyebrow">Connected at {event.title}</span>
                <h3 style={{ margin: 0 }}>{selectedConn.name}</h3>
                {chatInfo?.chat_close_at && <p className="v7-small v7-mu">Chat closes {formatConferenceDateTime(chatInfo.chat_close_at)}</p>}
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setSelectedConn(null)}>✕</button>
            </div>
            {!chatInfo?.chat_open && chatInfo ? (
              <div className="v7-err v7-mt sm">This chat has closed.{selectedConn.can_open_whatsapp ? " Open WhatsApp to stay in touch." : " Share your WhatsApp before the chat closes."}</div>
            ) : (
              <>
                <div className="v7-col v7-mt sm" style={{ gap: 8, maxHeight: 300, overflowY: "auto", border: "1px solid var(--ln)", borderRadius: 16, padding: 12, background: "var(--t1)" }}>
                  {messages.length === 0 ? <p className="v7-small v7-mu">Say something first. Text only — no pictures or files.</p> : messages.map((m: any) => (
                    <div key={m.id} style={{ alignSelf: m.mine ? "flex-end" : "flex-start", maxWidth: "82%", background: m.mine ? "var(--in)" : "#fff", color: m.mine ? "#fff" : "var(--ink)", borderRadius: 14, padding: "8px 12px" }}>
                      <p className="v7-small">{m.body}</p>
                    </div>
                  ))}
                </div>
                <form className="v7-row v7-mt sm" onSubmit={sendMessage}>
                  <input className="in" style={{ flex: 1 }} value={messageText} onChange={(e) => setMessageText(e.target.value)} placeholder="Write a message" maxLength={1000} />
                  <button type="submit" className="bt" disabled={busy === "msg"}>Send</button>
                </form>
                <div className="v7-actions v7-mt sm">
                  {selectedConn.can_open_whatsapp ? (
                    <a className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={selectedConn.whatsapp_link} target="_blank" rel="noreferrer">Open WhatsApp</a>
                  ) : (
                    <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === "wa"} onClick={shareWhatsApp}>{selectedConn.my_whatsapp_shared ? "Waiting for their WhatsApp" : "Share my WhatsApp"}</button>
                  )}
                  {!selectedConn.met_at && <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `met-${selectedConn.id}`} onClick={() => markMet(selectedConn)}>We have met</button>}
                  <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => { setReportConn(selectedConn); setReportForm({ reason: "Unwanted messages", detail: "" }); }}>Report</button>
                </div>
              </>
            )}
            {chatInfo?.chat_open && (
              <form className="v7-card tight v7-mt" style={{ background: "var(--t1)", border: 0 }} onSubmit={proposeMeeting}>
                <span className="v7-eyebrow">Meet at the event</span>
                <div className="v7-grid two v7-mt sm" style={{ gap: 10 }}>
                  <label className="v7-label">Place<input className="in" value={meetingForm.place} onChange={(e) => setMeetingForm({ ...meetingForm, place: e.target.value })} placeholder="e.g. Main entrance" /></label>
                  <label className="v7-label">Time<input className="in" type="datetime-local" value={meetingForm.start_time} onChange={(e) => setMeetingForm({ ...meetingForm, start_time: e.target.value })} /></label>
                </div>
                <div className="v7-row v7-mt sm">
                  <input className="in" style={{ flex: 1 }} value={meetingForm.note} onChange={(e) => setMeetingForm({ ...meetingForm, note: e.target.value })} placeholder="Note (optional)" />
                  <button type="submit" className="bt" disabled={busy === "meeting"}>Ask to meet</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {metOpen && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Add someone I met" onClick={() => setMetOpen(false)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start" }}>
              <div><span className="v7-eyebrow">Add someone I met</span><h3 style={{ margin: 0 }}>One code connects both of you</h3></div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setMetOpen(false)}>✕</button>
            </div>
            <p className="v7-small v7-mu v7-mt sm">They scan this code once, or you type theirs. You both save each other in People.</p>
            <div className="v7-card tight v7-mt sm" style={{ textAlign: "center" }}>
              {metCode ? (
                <>
                  <div style={{ display: "inline-block", background: "#fff", padding: 10, borderRadius: 16 }}>
                    <QRCodeSVG value={metCode} size={180} />
                  </div>
                  <p className="v7-small v7-mu" style={{ marginTop: 8, wordBreak: "break-all" }}>{metCode}</p>
                </>
              ) : <p className="v7-small v7-mu">Loading your code…</p>}
            </div>
            <div className="v7-label v7-mt sm">Or type their code
              <div className="v7-row">
                <input className="in" style={{ flex: 1 }} value={metInput} onChange={(e) => setMetInput(e.target.value)} placeholder="Paste their code" />
                <button type="button" className="bt" disabled={busy === "metcode"} onClick={scanMetCode}>Connect</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportConn && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label={`Report ${reportConn.name}`} onClick={() => setReportConn(null)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start" }}>
              <div><span className="v7-eyebrow">Keep Circle Match safe</span><h3 style={{ margin: 0 }}>Report {reportConn.name}</h3></div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setReportConn(null)}>✕</button>
            </div>
            <p className="v7-small v7-mu v7-mt sm">Our team reads it. {reportConn.name} is not told who reported. Your chat with them is sent with this report. No other chat is read.</p>
            <div className="v7-col v7-mt sm">
              <label className="v7-label">Reason
                <select className="in" value={reportForm.reason} onChange={(e) => setReportForm({ ...reportForm, reason: e.target.value })}>
                  <option>Rude or threatening</option>
                  <option>Unwanted messages</option>
                  <option>Selling something</option>
                  <option>Fake person</option>
                  <option>Looks under 18</option>
                  <option>Something else</option>
                </select>
              </label>
              <label className="v7-label">What happened? (optional)<textarea className="in" value={reportForm.detail} onChange={(e) => setReportForm({ ...reportForm, detail: e.target.value })} /></label>
              <div className="v7-actions">
                <button type="button" className="bt v7-danger" disabled={busy === "report"} onClick={() => submitReport("report")}>Report &amp; block</button>
                <button type="button" className="bt w2" disabled={busy === "report"} onClick={() => submitReport("block")}>Block only</button>
                <button type="button" className="bt w2" onClick={() => setReportConn(null)}>Cancel</button>
              </div>
              <p className="v7-small v7-mu">In danger now? Find security at the event, or call emergency services.</p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
