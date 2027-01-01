"use client";

import { useCallback, useEffect, useState } from "react";
import { conferenceApi, formatConferenceTime, errorMessage } from "@/lib/conference";

export function BigScreenClient({ slug }: { slug: string }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await conferenceApi(`/conferences/events/${encodeURIComponent(slug)}/screen/`);
    if (!res.ok) {
      setError(errorMessage(res.data, "This screen is not available."));
    } else {
      setData(res.data);
      setError("");
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const timer = setInterval(load, 1500);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "f" && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      if (e.key === "Escape" && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error && !data) {
    return <div className="cf-screen cf-screen-center"><h1>{error}</h1></div>;
  }
  if (!data) {
    return <div className="cf-screen cf-screen-center"><p>Loading big screen…</p></div>;
  }

  const mode = data.mode || "NOW_NEXT";
  const current = data.current;
  const next = data.next;
  const selected = data.session;
  const question = data.question || data.top_question;
  const poll = data.poll;

  return (
    <div className="cf-screen">
      <header className="cf-screen-head">
        <span className="cf-screen-brand">CirclePass</span>
        <span>{data.event_title}</span>
      </header>

      {mode === "NOW_NEXT" && (
        <main className="cf-screen-main">
          <div className="cf-screen-now">
            <span className="cf-screen-kicker">{current ? `Now in ${current.room_name || "the hall"}` : "Up next"}</span>
            <h1>{current ? current.title : next ? next.title : data.event_title}</h1>
            {current && (
              <p className="cf-screen-speakers">
                {(current.speakers || []).map((sp: any) => sp.name).join(" · ")}
              </p>
            )}
            {!current && next && <p className="cf-screen-time">{formatConferenceTime(next.start_time)}</p>}
          </div>
          {next && current && (
            <div className="cf-screen-next">
              <span>Next, {formatConferenceTime(next.start_time)}</span>
              <strong>{next.title}</strong>
              <p>{(next.speakers || []).map((sp: any) => sp.name).join(" · ")}</p>
            </div>
          )}
          {question && (
            <div className="cf-screen-topq">
              <span>Top question</span>
              <p>{question.body}</p>
            </div>
          )}
          {!current && !next && <p className="cf-screen-empty">The programme will appear here.</p>}
        </main>
      )}

      {mode === "QUESTION" && (
        <main className="cf-screen-main cf-screen-center-text">
          <span className="cf-screen-kicker">{selected ? selected.title : "Question"}</span>
          <h1 className="cf-screen-question">{question ? question.body : "Ask a question from your seat."}</h1>
          {question && <p className="cf-screen-speakers">{question.name || "Attendee"} · ▲ {question.votes_count}</p>}
        </main>
      )}

      {mode === "POLL" && (
        <main className="cf-screen-main cf-screen-center-text">
          <span className="cf-screen-kicker">Poll</span>
          <h1>{poll ? poll.question : "No poll is open right now."}</h1>
          {poll && (
            <div className="cf-screen-poll">
              {poll.options.map((opt: any) => {
                const pct = poll.total_votes > 0 ? Math.round((opt.votes_count / poll.total_votes) * 100) : 0;
                return (
                  <div key={opt.id} className="cf-screen-poll-row">
                    <div className="cf-screen-poll-label"><strong>{opt.text}</strong><span>{opt.votes_count} · {pct}%</span></div>
                    <div className="cf-screen-bar"><i style={{ width: `${Math.max(2, pct)}%` }} /></div>
                  </div>
                );
              })}
              <p className="cf-screen-speakers">{poll.total_votes} vote{poll.total_votes === 1 ? "" : "s"}</p>
            </div>
          )}
        </main>
      )}

      {mode === "MESSAGE" && (
        <main className="cf-screen-main cf-screen-center-text">
          <h1>{data.message_text || data.event_title}</h1>
        </main>
      )}

      {mode === "NAME" && (
        <main className="cf-screen-main cf-screen-center-text">
          <span className="cf-screen-kicker">{data.event_title}</span>
          <h1>{selected ? selected.title : data.event_title}</h1>
        </main>
      )}

      <footer className="cf-screen-foot">
        <span>Scan the session page to ask a question</span>
        <span>Press F for full screen</span>
      </footer>
    </div>
  );
}
