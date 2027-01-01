"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, formatConferenceTime, errorMessage } from "@/lib/conference";

export default function ConferenceLiveRemotePage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [sessionId, setSessionId] = useState<number | "">("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const [pollForm, setPollForm] = useState({ question: "", options: "" });

  const load = useCallback(async (silent = false) => {
    if (!token || !eventId) return;
    if (!silent) setLoading(true);
    const res = await conferenceApi(`/organizer/events/${eventId}/conference/`, {}, token);
    if (!res.ok) {
      if (!silent) setError(errorMessage(res.data, "Could not load the conference."));
    } else {
      setData(res.data);
      setError("");
      setSessionId((prev) => {
        if (prev !== "" && (res.data.sessions || []).some((s: any) => s.id === prev)) return prev;
        const active = res.data.live?.current || res.data.live?.session || res.data.sessions?.[0];
        return active ? active.id : "";
      });
    }
    if (!silent) setLoading(false);
  }, [eventId, token]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const timer = setInterval(() => load(true), 4000);
    return () => clearInterval(timer);
  }, [load]);

  const flash = (msg: string, kind: "ok" | "err" = "ok") => {
    if (kind === "ok") { setNotice(msg); setActionError(""); }
    else { setActionError(msg); setNotice(""); }
  };

  const patchLive = async (payload: any, okMessage = "Screen updated.") => {
    setBusy("live");
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/live/`, {
        method: "PATCH", body: JSON.stringify(payload),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not update the screen."), "err"); return; }
      setData((prev: any) => ({ ...prev, live: res.data }));
      flash(okMessage);
    } finally { setBusy(""); }
  };

  const sendMessage = async () => {
    if (!message.trim()) { flash("Type a message for the screen.", "err"); return; }
    await patchLive({ mode: "MESSAGE", message_text: message.trim() }, "Message is on the big screen.");
    setMessage("");
  };

  const questionStatus = async (q: any, status: "OPEN" | "ANSWERED" | "HIDDEN") => {
    setBusy(`q-${q.id}`);
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/questions/${q.id}/`, {
        method: "PATCH", body: JSON.stringify({ status }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not update this question."), "err"); return; }
      setData(res.data);
      flash(status === "ANSWERED" ? "Marked as answered." : status === "HIDDEN" ? "Question hidden." : "Question reopened.");
    } finally { setBusy(""); }
  };

  const createPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) { flash("Choose a session first.", "err"); return; }
    const options = pollForm.options.split("\n").map((x) => x.trim()).filter(Boolean);
    if (!pollForm.question.trim()) { flash("Enter the poll question.", "err"); return; }
    if (options.length < 2) { flash("Add at least two answers on separate lines.", "err"); return; }
    setBusy("poll-create");
    try {
      const res = await conferenceApi(`/organizer/events/${eventId}/conference/sessions/${sessionId}/polls/`, {
        method: "POST", body: JSON.stringify({ question: pollForm.question.trim(), options }),
      }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not create the poll."), "err"); return; }
      setData(res.data);
      setPollForm({ question: "", options: "" });
      flash("Poll created. Show it on the big screen when you are ready.");
    } finally { setBusy(""); }
  };

  const pollAction = async (poll: any, action: "close" | "open" | "delete") => {
    setBusy(`poll-${poll.id}`);
    try {
      const res = action === "delete"
        ? await conferenceApi(`/organizer/events/${eventId}/conference/polls/${poll.id}/`, { method: "DELETE" }, token)
        : await conferenceApi(`/organizer/events/${eventId}/conference/polls/${poll.id}/`, {
            method: "PATCH", body: JSON.stringify({ is_active: action === "open" }),
          }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not update the poll."), "err"); return; }
      setData(res.data);
      flash(action === "delete" ? "Poll deleted." : action === "close" ? "Poll closed." : "Poll reopened.");
    } finally { setBusy(""); }
  };

  if (loading) return <div className="v7"><div className="v7-empty">Loading live controls…</div></div>;
  if (error || !data) {
    return (
      <div className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Live controls not available</h2>
          <p className="v7-mu">{error || "Could not load this event."}</p>
          <Link className="bt v7-mt" href={`/organizer/events/${eventId}/programme`}>Back to programme</Link>
        </div>
      </div>
    );
  }

  const event = data.event;
  const sessions = [...(data.sessions || [])].sort((a: any, b: any) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
  const activeSession = sessions.find((s: any) => s.id === sessionId) || null;
  const live = data.live || {};

  return (
    <div className="v7" style={{ padding: 0 }}>
      <Link href={`/organizer/events/${eventId}/programme`} className="back">← {event.title} programme</Link>
      <div className="v7-between v7-mt sm" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">Live remote</span>
          <h1 style={{ fontSize: "clamp(26px,3.4vw,38px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Hall screen controls</h1>
          <p className="v7-small v7-mu">Control the big screen from your phone. Changes reach the screen in about a second.</p>
        </div>
        <a className="bt" href={`/conferences/events/${event.slug}/screen/`} target="_blank" rel="noreferrer">Open big screen</a>
      </div>

      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      <div className="v7-split v7-mt">
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <h2 style={{ fontSize: 21, marginBottom: 8 }}>What the hall sees now</h2>
            <div className="v7-row" style={{ gap: 8 }}>
              <span className="v7-tag ok">{live.mode === "NOW_NEXT" ? "Now & next" : live.mode === "QUESTION" ? "Question" : live.mode === "POLL" ? "Poll" : live.mode === "MESSAGE" ? "Message" : "Name only"}</span>
              {live.current && <span className="v7-small v7-mu">Now: {live.current.title}</span>}
              {live.next && <span className="v7-small v7-mu">Next: {live.next.title}</span>}
            </div>
            <div className="v7-row wrap v7-mt sm" style={{ gap: 8 }}>
              <button type="button" className={`ch ${live.mode === "NOW_NEXT" ? "on" : ""}`} disabled={busy === "live"} onClick={() => patchLive({ mode: "NOW_NEXT", session_id: activeSession?.id || null })}>Now &amp; next</button>
              <button type="button" className={`ch ${live.mode === "NAME" ? "on" : ""}`} disabled={busy === "live"} onClick={() => patchLive({ mode: "NAME", session_id: activeSession?.id || null })}>Name only</button>
            </div>
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 21, marginBottom: 8 }}>Message for the screen</h2>
            <div className="v7-row">
              <input className="in" style={{ flex: 1, minWidth: 200 }} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Lunch is served in the garden" maxLength={400} />
              <button type="button" className="bt" disabled={busy === "live"} onClick={sendMessage}>Show message</button>
            </div>
          </div>

          <div className="v7-card">
            <div className="v7-between">
              <div>
                <h2 style={{ fontSize: 21, marginBottom: 4 }}>Sessions</h2>
                <p className="v7-small v7-mu">Pick a session to manage its questions and polls.</p>
              </div>
              {activeSession && <button type="button" className="bt w2" disabled={busy === "live"} onClick={() => patchLive({ mode: "NOW_NEXT", session_id: activeSession.id })}>Show now &amp; next</button>}
            </div>
            <div className="v7-col v7-mt sm" style={{ gap: 8 }}>
              {sessions.length === 0 ? <p className="v7-small v7-mu">No sessions yet. Add sessions in the programme first.</p> : sessions.map((s: any) => (
                <button key={s.id} type="button" className={`cf-live-session ${sessionId === s.id ? "on" : ""}`} onClick={() => setSessionId(s.id)}>
                  <span>
                    <strong>{s.title}</strong>
                    <small className="v7-mu">{formatConferenceTime(s.start_time)} – {formatConferenceTime(s.end_time)}{s.room_name ? ` · ${s.room_name}` : ""}</small>
                  </span>
                  <span className="row g6">
                    {s.is_live && <span className="v7-tag ok">Now</span>}
                    {s.is_workshop && <span className="v7-tag">Workshop</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <span className="v7-eyebrow">Questions</span>
            <h2 style={{ fontSize: 21, margin: "4px 0 8px" }}>{activeSession ? activeSession.title : "Choose a session"}</h2>
            {!activeSession ? (
              <p className="v7-small v7-mu">Pick a session to see its questions.</p>
            ) : (activeSession.questions || []).length === 0 ? (
              <p className="v7-small v7-mu">No questions yet. Attendees can ask once the session starts.</p>
            ) : (
              <div className="v7-col" style={{ gap: 10 }}>
                {[...(activeSession.questions || [])].sort((a: any, b: any) => b.votes_count - a.votes_count).map((q: any) => (
                  <div key={q.id} style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: 12 }}>
                    <div className="v7-between" style={{ gap: 8, alignItems: "flex-start" }}>
                      <p style={{ fontWeight: 600 }}>{q.body}</p>
                      <span className="v7-tag">▲ {q.votes_count}</span>
                    </div>
                    <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{q.name || "Attendee"} · {q.status === "HIDDEN" ? "Hidden" : q.status === "ANSWERED" ? "Answered" : "Waiting"}</p>
                    <div className="v7-actions v7-mt sm">
                      {q.status !== "HIDDEN" && (
                        <button type="button" className="bt" style={{ minHeight: 36, padding: "0 11px", fontSize: 12 }} disabled={busy === "live"} onClick={() => patchLive({ mode: "QUESTION", session_id: activeSession.id, question_id: q.id }, "Question is on the big screen.")}>Show on screen</button>
                      )}
                      <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 11px", fontSize: 12 }} disabled={busy === `q-${q.id}`} onClick={() => questionStatus(q, q.status === "ANSWERED" ? "OPEN" : "ANSWERED")}>{q.status === "ANSWERED" ? "Reopen question" : "Mark answered"}</button>
                      <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 11px", fontSize: 12 }} disabled={busy === `q-${q.id}`} onClick={() => questionStatus(q, q.status === "HIDDEN" ? "OPEN" : "HIDDEN")}>{q.status === "HIDDEN" ? "Restore" : "Hide"}</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="v7-card">
            <span className="v7-eyebrow">Polls</span>
            <h2 style={{ fontSize: 21, margin: "4px 0 8px" }}>Ask the room one question</h2>
            {activeSession && (
              <form className="v7-col" onSubmit={createPoll}>
                <label className="v7-label">Poll question<input className="in" value={pollForm.question} onChange={(e) => setPollForm({ ...pollForm, question: e.target.value })} placeholder="What stops your customers from paying?" /></label>
                <label className="v7-label">Answers (one per line)<textarea className="in" value={pollForm.options} onChange={(e) => setPollForm({ ...pollForm, options: e.target.value })} placeholder={"The price\nNetwork\nTrust"} /></label>
                <button type="submit" className="bt" disabled={busy === "poll-create"}>{busy === "poll-create" ? "Creating…" : "Create poll"}</button>
              </form>
            )}
            {!activeSession ? (
              <p className="v7-small v7-mu">Pick a session to create a poll.</p>
            ) : (
              <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                {(activeSession.polls || []).length === 0 ? <p className="v7-small v7-mu">No polls for this session yet.</p> : activeSession.polls.map((p: any) => (
                  <div key={p.id} style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: 12 }}>
                    <div className="v7-between" style={{ gap: 8 }}>
                      <strong>{p.question}</strong>
                      <span className={`v7-tag ${p.is_active ? "ok" : ""}`}>{p.is_active ? "Open" : "Closed"}</span>
                    </div>
                    <div className="v7-col" style={{ gap: 4, marginTop: 8 }}>
                      {(p.options || []).map((opt: any) => <span key={opt.id} className="v7-small v7-mu">{opt.text} · {opt.votes_count}</span>)}
                    </div>
                    <div className="v7-actions v7-mt sm">
                      <button type="button" className="bt" style={{ minHeight: 36, padding: "0 11px", fontSize: 12 }} disabled={busy === "live"} onClick={() => patchLive({ mode: "POLL", session_id: activeSession.id, poll_id: p.id }, "Poll is on the big screen.")}>Show on screen</button>
                      <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 11px", fontSize: 12 }} disabled={busy === `poll-${p.id}`} onClick={() => pollAction(p, p.is_active ? "close" : "open")}>{p.is_active ? "Close poll" : "Reopen"}</button>
                      <button type="button" className="bt w2 v7-danger" style={{ minHeight: 36, padding: "0 11px", fontSize: 12 }} disabled={busy === `poll-${p.id}`} onClick={() => window.confirm("Delete this poll?") && pollAction(p, "delete")}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
