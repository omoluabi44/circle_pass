"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, formatConferenceDateTime, errorMessage } from "@/lib/conference";

export function CircleScoreBox() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ratings, setRatings] = useState<Record<number, number>>({});
  const [comments, setComments] = useState<Record<number, string>>({});
  const [referralEmail, setReferralEmail] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const load = useCallback(async () => {
    if (!token) { setLoading(false); return; }
    setLoading(true);
    const res = await conferenceApi("/score/me/", {}, token);
    if (res.ok) setData(res.data);
    setLoading(false);
  }, [token]);

  useEffect(() => { if (token) load(); }, [token, load]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("score") === "1" && data?.enabled) setOpen(true);
  }, [data?.enabled]);

  const hideToggle = async () => {
    if (!data) return;
    setBusy("hide"); setError(""); setNotice("");
    try {
      const res = await conferenceApi("/score/me/", {
        method: "PATCH", body: JSON.stringify({ hide_score: !data.hide_score }),
      }, token);
      if (!res.ok) { setError(errorMessage(res.data, "Could not save.")); return; }
      setData({ ...data, hide_score: Boolean(res.data.hide_score) });
      setNotice(res.data.hide_score ? "Your score & level are now hidden from other people. Points & perks stay." : "Your score is visible again.");
    } finally { setBusy(""); }
  };

  const rateEvent = async (event: any) => {
    const rating = ratings[event.id] || 0;
    if (!rating) { setError("Choose a star rating first."); return; }
    setBusy(`rate-${event.id}`); setError(""); setNotice("");
    try {
      const res = await conferenceApi(`/score/events/${encodeURIComponent(event.slug)}/rate/`, {
        method: "POST", body: JSON.stringify({ rating, comment: comments[event.id] || "" }),
      }, token);
      if (!res.ok) { setError(errorMessage(res.data, "Could not send rating.")); return; }
      setNotice(res.data?.message || "Thanks for rating.");
      await load();
    } finally { setBusy(""); }
  };

  const inviteFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("referral"); setError(""); setNotice("");
    try {
      const res = await conferenceApi("/score/referrals/", {
        method: "POST", body: JSON.stringify({ email: referralEmail }),
      }, token);
      if (!res.ok) { setError(errorMessage(res.data, "Could not save invite.")); return; }
      setNotice(res.data?.message || "Invite saved.");
      setReferralEmail("");
    } finally { setBusy(""); }
  };

  const downloadShare = () => {
    if (!data) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1080; canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, "#5046e5"); grad.addColorStop(1, "#100e24");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1080, 1080);
    ctx.fillStyle = "#ffffffcc"; ctx.font = "700 40px Arial, sans-serif";
    ctx.fillText("CirclePass", 80, 120);
    ctx.fillStyle = "#fff"; ctx.font = "700 76px Arial, sans-serif";
    ctx.fillText("Circle Score", 80, 250);
    ctx.font = "800 260px Arial, sans-serif";
    ctx.fillText(String(data.points || 0), 80, 560);
    ctx.font = "700 64px Arial, sans-serif";
    ctx.fillText(`${data.level?.level || "New"}`, 80, 680);
    ctx.fillStyle = "#ffffffcc"; ctx.font = "500 34px Arial, sans-serif";
    const name = (session?.user as any)?.name || "";
    if (name) ctx.fillText(name, 80, 760);
    if (data.level?.to_next > 0) ctx.fillText(`${data.level.to_next} more to ${data.level.next_level}`, 80, 820);
    ctx.fillStyle = "#ffffff99"; ctx.font = "500 28px Arial, sans-serif";
    ctx.fillText("Your Pass to the Next Experience", 80, 960);
    const a = document.createElement("a");
    a.download = `circlepass-score-${data.level?.level?.toLowerCase() || "score"}.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  };

  if (loading || !data?.enabled) return null;

  return (
    <>
      <div className="v7-card v7-mt" style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
        <div className="ms-score-ring"><b>{data.points}</b><span>points</span></div>
        <div className="gr">
          <span className="v7-eyebrow">Circle Score</span>
          <h2 style={{ fontSize: 24, margin: "4px 0 2px" }}>
            {data.level?.level || "New"} {data.hide_score ? <span className="v7-tag">Hidden</span> : null}
          </h2>
          <p className="v7-small v7-mu">
            {data.level?.to_next > 0 ? `${data.level.to_next} more to ${data.level.next_level}. ` : "Top level reached. "}
            Your loyalty points for attending events.
          </p>
        </div>
        <button type="button" className="bt" onClick={() => { setOpen(true); setError(""); setNotice(""); }}>Open Circle Score</button>
      </div>

      {open && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Circle Score" onClick={() => setOpen(false)}>
          <div className="v7-modal" style={{ maxWidth: 760 }} onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start" }}>
              <div>
                <span className="v7-eyebrow">Circle Score</span>
                <h3 style={{ margin: "4px 0 0" }}>{data.level?.level || "New"}</h3>
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
            </div>
            <div className="ms-score-hero v7-mt sm">
              <div className="ms-score-ring big"><b>{data.points}</b><span>{data.level?.level}</span></div>
              <div className="gr">
                <p className="b" style={{ fontSize: 18 }}>Your loyalty points for attending events. The more you attend, the more you unlock.</p>
                <div className="v7-bar" style={{ marginTop: 10 }}><i style={{ width: `${Math.min(100, Math.max(2, Number(data.level?.progress || 0)))}%` }} /></div>
                <p className="v7-small v7-mu" style={{ marginTop: 6 }}>{data.level?.to_next > 0 ? `${data.level.to_next} more to ${data.level.next_level}` : "You reached the top level."}</p>
                <div className="v7-actions v7-mt sm">
                  <button type="button" className="bt w2" onClick={downloadShare}>Share my score</button>
                  <button type="button" className="bt w2" disabled={busy === "hide"} onClick={hideToggle}>{data.hide_score ? "Show my score again" : "Hide my score"}</button>
                </div>
              </div>
            </div>

            {error && <div className="v7-err" style={{ marginTop: 10 }} role="alert">{error}</div>}
            {notice && <div className="v7-ok" style={{ marginTop: 10 }} role="status">{notice}</div>}

            <h4 style={{ fontSize: 19, marginTop: 20 }}>My points</h4>
            <p className="v7-small v7-mu">What you did, when, and how many. Your score never goes down.</p>
            <div className="v7-col v7-mt sm" style={{ gap: 6, maxHeight: 220, overflowY: "auto" }}>
              {(data.entries || []).length === 0 ? <p className="v7-small v7-mu">No points yet. Come to an event and check in at the door.</p> : data.entries.map((e: any) => (
                <div key={e.id} className="v7-between" style={{ borderBottom: "1px solid var(--ln)", padding: "7px 0", gap: 8 }}>
                  <span><strong className="v7-small">{e.description || e.action}</strong><small className="v7-mu" style={{ display: "block", fontSize: 12 }}>{formatConferenceDateTime(e.created_at)}</small></span>
                  <span className="v7-row" style={{ gap: 6 }}>
                    {e.status === "HELD" && <span className="v7-tag">Waiting for review</span>}
                    {e.status === "REMOVED" && <span className="v7-tag no">Removed</span>}
                    <b>+{e.points}</b>
                  </span>
                </div>
              ))}
            </div>

            <h4 style={{ fontSize: 19, marginTop: 20 }}>What it gives you</h4>
            <div className="v7-col v7-mt sm" style={{ gap: 8 }}>
              {(data.tiers || []).map((t: any) => (
                <div key={t.name} className={`ms-tier ${data.level?.level === t.name ? "on" : ""}`}>
                  <div className="v7-between"><strong>{t.name}</strong><span className="v7-small v7-mu">{t.min ? `From ${t.min}` : "Start"}</span></div>
                  <p className="v7-small v7-mu">{t.give}</p>
                </div>
              ))}
            </div>

            <h4 style={{ fontSize: 19, marginTop: 20 }}>How to earn</h4>
            <div className="v7-col v7-mt sm" style={{ gap: 6 }}>
              {(data.earn || []).map((r: any) => (
                <div key={r.key} className="v7-between v7-small" style={{ borderBottom: "1px solid var(--ln)", padding: "7px 0" }}>
                  <span>{r.label}</span><b>+{r.points}</b>
                </div>
              ))}
            </div>

            {(data.events_to_rate || []).some((e: any) => e.checked_in && !e.rated) && (
              <>
                <h4 style={{ fontSize: 19, marginTop: 20 }}>Rate an event you came to</h4>
                <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                  {data.events_to_rate.filter((e: any) => e.checked_in && !e.rated).map((ev: any) => (
                    <div key={ev.id} className="v7-card tight">
                      <strong>{ev.title}</strong>
                      <div className="v7-row" style={{ gap: 4, marginTop: 8 }}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} type="button" className={`ch ${(ratings[ev.id] || 0) >= n ? "on" : ""}`} style={{ minHeight: 36, padding: "0 10px" }} onClick={() => setRatings((prev) => ({ ...prev, [ev.id]: n }))}>★</button>
                        ))}
                      </div>
                      <div className="v7-row" style={{ marginTop: 8 }}>
                        <input className="in" style={{ flex: 1 }} value={comments[ev.id] || ""} onChange={(e) => setComments((prev) => ({ ...prev, [ev.id]: e.target.value }))} placeholder="What did you think? (optional)" />
                        <button type="button" className="bt" disabled={busy === `rate-${ev.id}`} onClick={() => rateEvent(ev)}>Send</button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <h4 style={{ fontSize: 19, marginTop: 20 }}>Bring a friend</h4>
            <p className="v7-small v7-mu">Invite a friend by email. When they come to an event and check in, you get the points.</p>
            <form className="v7-row v7-mt sm" onSubmit={inviteFriend}>
              <input className="in" style={{ flex: 1 }} type="email" value={referralEmail} onChange={(e) => setReferralEmail(e.target.value)} placeholder="friend@email.com" />
              <button type="submit" className="bt" disabled={busy === "referral"}>Invite</button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
