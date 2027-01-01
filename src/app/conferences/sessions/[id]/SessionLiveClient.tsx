"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { koboToNaira } from "@/lib/voting";
import {
  conferenceApi, formatConferenceDate, formatConferenceTime,
  getAttendeeKey, initials, errorMessage,
} from "@/lib/conference";

export function SessionLiveClient({ id }: { id: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attendeeKey, setAttendeeKey] = useState("");
  const [question, setQuestion] = useState("");
  const [askBusy, setAskBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [votedQuestions, setVotedQuestions] = useState<Record<string, boolean>>({});
  const [pollChoice, setPollChoice] = useState<number | "">("");
  const [pollBusy, setPollBusy] = useState(false);

  useEffect(() => {
    setAttendeeKey(getAttendeeKey());
    try {
      const raw = localStorage.getItem("cp_conference_question_votes");
      if (raw) setVotedQuestions(JSON.parse(raw));
    } catch {}
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const res = await conferenceApi(`/conferences/sessions/${encodeURIComponent(id)}/live/`);
    if (!res.ok) {
      if (!silent) {
        setError(errorMessage(res.data, "This session could not be found."));
        setData(null);
      }
    } else {
      setData(res.data);
      setError("");
    }
    if (!silent) setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!data?.is_started) return;
    const timer = setInterval(() => load(true), 5000);
    return () => clearInterval(timer);
  }, [data?.is_started, load]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    setNotice("");
    if (question.trim().length < 4) {
      setActionError("Type your question.");
      return;
    }
    setAskBusy(true);
    try {
      const res = await conferenceApi(`/conferences/sessions/${encodeURIComponent(id)}/questions/`, {
        method: "POST",
        body: JSON.stringify({ attendee_key: attendeeKey, body: question.trim() }),
      });
      if (!res.ok) {
        setActionError(errorMessage(res.data, "Could not send your question."));
        return;
      }
      setQuestion("");
      setNotice("Your question was sent.");
      await load(true);
    } finally {
      setAskBusy(false);
    }
  };

  const upvote = async (q: any) => {
    setActionError("");
    setNotice("");
    if (votedQuestions[String(q.id)]) {
      setNotice("You already voted for this question.");
      return;
    }
    const res = await conferenceApi(`/conferences/questions/${q.id}/vote/`, {
      method: "POST",
      body: JSON.stringify({ voter_key: attendeeKey }),
    });
    if (!res.ok) {
      setActionError(errorMessage(res.data, "Could not vote for this question."));
      return;
    }
    const next = { ...votedQuestions, [String(q.id)]: true };
    setVotedQuestions(next);
    try { localStorage.setItem("cp_conference_question_votes", JSON.stringify(next)); } catch {}
    setData((prev: any) => ({
      ...prev,
      questions: (prev.questions || []).map((item: any) => item.id === q.id ? { ...item, votes_count: res.data?.votes_count ?? item.votes_count + 1 } : item).sort((a: any, b: any) => b.votes_count - a.votes_count),
    }));
  };

  const votePoll = async (optionId: number) => {
    if (!data?.poll?.id) return;
    setActionError("");
    setNotice("");
    setPollBusy(true);
    try {
      const res = await conferenceApi(`/conferences/polls/${data.poll.id}/vote/`, {
        method: "POST",
        body: JSON.stringify({ voter_key: attendeeKey, option_id: optionId }),
      });
      if (!res.ok) {
        setActionError(errorMessage(res.data, "Could not record your vote."));
        return;
      }
      setNotice("Your vote was counted.");
      setData((prev: any) => ({ ...prev, poll: res.data?.poll || prev.poll }));
    } finally {
      setPollBusy(false);
    }
  };

  if (loading) return <main className="v7"><div className="v7-empty">Loading session…</div></main>;
  if (error || !data?.session) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Session not found</h2>
          <p className="v7-mu">{error || "This session is not available."}</p>
          <Link className="bt v7-mt" href="/events">Browse events</Link>
        </div>
      </main>
    );
  }

  const session = data.session;
  const event = data.event;
  const poll = data.poll;
  const started = Boolean(data.is_started);
  const ended = Boolean(data.is_ended);
  const status = ended ? "Session ended" : session.is_live ? "Happening now" : started ? "In progress" : "Starts later";

  return (
    <main className="v7 narrow pgin" tabIndex={-1}>
      <Link href={`/events/${event.slug}/attendee`} className="back">← {event.title}</Link>

      <section className="v7-card v7-mt sm">
        <div className="v7-row" style={{ gap: 6 }}>
          <span className={`v7-tag ${session.is_live ? "ok" : ""}`}>{status}</span>
          {session.is_workshop && <span className="v7-tag">Workshop</span>}
          {session.room_name && <span className="v7-tag">{session.room_name}</span>}
        </div>
        <h1 style={{ fontSize: "clamp(28px,4.4vw,44px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "12px 0 8px" }}>{session.title}</h1>
        <p className="v7-mu">
          {formatConferenceDate(session.start_time)} · {formatConferenceTime(session.start_time)} – {formatConferenceTime(session.end_time)}
        </p>
        {session.description && <p style={{ marginTop: 12 }}>{session.description}</p>}
        {session.speakers?.length > 0 && (
          <div className="v7-grid v7-mt" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))" }}>
            {session.speakers.map((sp: any) => (
              <div key={sp.id} className="v7-row">
                <div className="v7-avatar">{sp.photo_url ? <img src={sp.photo_url} alt={sp.name} /> : initials(sp.name)}</div>
                <div>
                  <strong>{sp.name}</strong>
                  <p className="v7-small v7-mu">{[sp.role, sp.company].filter(Boolean).join(", ")}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {!started ? (
        <div className="v7-empty v7-mt" style={{ marginTop: 20 }}>
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>This session has not started yet</h2>
          <p className="v7-mu">Questions and polls open when the session starts at {formatConferenceTime(session.start_time)}.</p>
          <Link className="bt w2 v7-mt" href={`/events/${event.slug}/attendee`}>Back to your plan</Link>
        </div>
      ) : (
        <>
          {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
          {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

          <section className="v7-card v7-mt" style={{ marginTop: 18 }}>
            <div className="v7-between">
              <div>
                <span className="v7-eyebrow">Ask a question</span>
                <h2 style={{ fontSize: 23, margin: "4px 0 4px" }}>Questions from the room</h2>
              </div>
              <span className="v7-tag">{data.questions?.length || 0} question{(data.questions?.length || 0) === 1 ? "" : "s"}</span>
            </div>
            {!ended && (
              <form className="v7-row v7-mt sm" onSubmit={ask}>
                <input className="in" style={{ flex: 1, minWidth: 220 }} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Type your question" maxLength={400} />
                <button type="submit" className="bt" disabled={askBusy}>{askBusy ? "Sending…" : "Send"}</button>
              </form>
            )}
            {ended && <p className="v7-small v7-mu v7-mt sm">This session has ended. Questions are closed.</p>}
            <div className="v7-col v7-mt sm" style={{ gap: 8 }}>
              {(data.questions || []).length === 0 ? (
                <p className="v7-small v7-mu">No questions yet. Be the first to ask.</p>
              ) : (
                data.questions.map((q: any) => (
                  <div key={q.id} className="cf-question-row">
                    <div style={{ flex: 1 }}>
                      <p>{q.body}</p>
                      <small className="v7-mu">
                        {q.name || "Attendee"} · {q.status === "ANSWERED" ? "Being answered" : "Waiting"}
                      </small>
                    </div>
                    <button type="button" className={`bt ${votedQuestions[String(q.id)] ? "tn" : "w2"}`} style={{ minHeight: 40, padding: "0 14px", fontSize: 13 }} onClick={() => upvote(q)}>
                      ▲ {q.votes_count}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {poll && (
            <section className="v7-card v7-mt" style={{ marginTop: 18 }}>
              <span className="v7-eyebrow">Poll</span>
              <h2 style={{ fontSize: 23, margin: "4px 0 10px" }}>{poll.question}</h2>
              <div className="v7-col" style={{ gap: 8 }}>
                {poll.options.map((opt: any) => {
                  const pct = poll.total_votes > 0 ? Math.round((opt.votes_count / poll.total_votes) * 100) : 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`cf-poll-option ${pollChoice === opt.id ? "on" : ""}`}
                      onClick={() => setPollChoice(opt.id)}
                      disabled={!data.poll_open || pollBusy}
                    >
                      <div className="v7-between">
                        <strong>{opt.text}</strong>
                        <span className="v7-small v7-mu">{opt.votes_count} · {pct}%</span>
                      </div>
                      <div className="v7-bar" style={{ marginTop: 6 }}><i style={{ width: `${Math.max(2, pct)}%` }} /></div>
                    </button>
                  );
                })}
              </div>
              <div className="v7-between v7-mt sm">
                <span className="v7-small v7-mu">{poll.total_votes} vote{poll.total_votes === 1 ? "" : "s"}{!data.poll_open ? " · Poll closed" : ""}</span>
                {data.poll_open && (
                  <button type="button" className="bt" disabled={!pollChoice || pollBusy} onClick={() => typeof pollChoice === "number" && votePoll(pollChoice)}>
                    {pollBusy ? "Sending…" : "Vote"}
                  </button>
                )}
              </div>
              <p className="v7-small v7-mu" style={{ marginTop: 8 }}>One vote for each person.</p>
            </section>
          )}

          <section className="v7-card v7-mt" style={{ marginTop: 18 }}>
            <div className="v7-between">
              <span className="v7-small v7-mu">Keep this page open to see new questions and poll results.</span>
              <Link className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/events/${event.slug}/attendee`}>My plan</Link>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
