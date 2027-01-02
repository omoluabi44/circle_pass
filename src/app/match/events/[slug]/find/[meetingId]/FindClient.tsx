"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, errorMessage } from "@/lib/conference";

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
function metres(a: any, b: any) {
  const p = rad(b.lat - a.lat);
  const l = rad(b.lng - a.lng);
  const h = Math.sin(p / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(l / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearing(a: any, b: any) {
  const l = rad(b.lng - a.lng);
  const y = Math.sin(l) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(l);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function FindClient({ slug, meetingId }: { slug: string; meetingId: string }) {
  const { data: session, status: authStatus } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [started, setStarted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [info, setInfo] = useState<any>(null);
  const [me, setMe] = useState<any>(null);
  const [compass, setCompass] = useState<number | null>(null);
  const [course, setCourse] = useState<number | null>(null);
  const [ended, setEnded] = useState<"met" | "stopped" | "">("");
  const watchRef = useRef<number | null>(null);
  const lastRef = useRef<any>(null);
  const timersRef = useRef<any[]>([]);
  const startedRef = useRef(false);
  const turnHandlerRef = useRef<((e: any) => void) | null>(null);

  const ping = useCallback(async (loc: any) => {
    if (!token) return null;
    const res = await conferenceApi(`/match/meetings/${meetingId}/find/ping/`, {
      method: "POST", body: JSON.stringify({ lat: loc.lat, lng: loc.lng, acc: loc.acc }),
    }, token);
    return res.ok ? res.data : null;
  }, [meetingId, token]);

  const pollState = useCallback(async () => {
    if (!token || !startedRef.current) return;
    const res = await conferenceApi(`/match/meetings/${meetingId}/find/state/`, {}, token);
    if (!res.ok) { setError(errorMessage(res.data, "Finding stopped.")); return; }
    setInfo(res.data);
    if (res.data.ring) {
      setNotice(`${res.data.other_name || "They"} made your phone ring.`);
      try { navigator.vibrate?.([300, 120, 300, 120, 600]); } catch {}
    }
  }, [meetingId, token]);

  const stopAll = useCallback(async (why: "stopped" | "met" = "stopped") => {
    startedRef.current = false;
    setStarted(false);
    if (watchRef.current !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    timersRef.current.forEach((t) => clearInterval(t));
    timersRef.current = [];
    if (turnHandlerRef.current) {
      window.removeEventListener("deviceorientationabsolute" as any, turnHandlerRef.current);
      window.removeEventListener("deviceorientation" as any, turnHandlerRef.current);
      turnHandlerRef.current = null;
    }
    if (!token) return;
    if (why === "met") {
      const res = await conferenceApi(`/match/meetings/${meetingId}/find/met/`, { method: "POST" }, token);
      if (!res.ok) { setError(errorMessage(res.data, "Could not finish.")); return; }
      setEnded("met");
      setNotice(res.data?.message || "You found each other.");
    } else {
      await conferenceApi(`/match/meetings/${meetingId}/find/stop/`, { method: "POST" }, token);
      setEnded("stopped");
    }
  }, [meetingId, token]);

  const handlePosition = useCallback((pos: GeolocationPosition) => {
    const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.max(1, pos.coords.accuracy || 30) };
    if (lastRef.current) {
      if (metres(lastRef.current, p) > 4) setCourse(bearing(lastRef.current, p));
    }
    lastRef.current = p;
    setMe(p);
    ping(p).then((res) => {
      if (res?.other_location) setInfo((prev: any) => prev ? { ...prev, other_location: res.other_location } : prev);
    });
  }, [ping]);

  const start = async () => {
    setError(""); setNotice("");
    if (!token) { setError("Sign in to find each other."); return; }
    if (!navigator.geolocation) { setError("This phone cannot share its location."); return; }
    setStarting(true);
    try {
      const res = await conferenceApi(`/match/meetings/${meetingId}/find/start/`, { method: "POST" }, token);
      if (!res.ok) { setError(errorMessage(res.data, "Could not start finding.")); return; }
      try { await (window as any).DeviceOrientationEvent?.requestPermission?.(); } catch {}
      if (turnHandlerRef.current) {
        window.removeEventListener("deviceorientationabsolute" as any, turnHandlerRef.current);
        window.removeEventListener("deviceorientation" as any, turnHandlerRef.current);
      }
      const onTurn = (e: any) => {
        const h = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? 360 - e.alpha : null);
        if (h != null) setCompass((prev) => (prev == null ? h : (prev + (((h - prev + 540) % 360 - 180)) * 0.25 + 360) % 360));
      };
      turnHandlerRef.current = onTurn;
      window.addEventListener("deviceorientationabsolute" as any, onTurn);
      window.addEventListener("deviceorientation" as any, onTurn);
      startedRef.current = true;
      setStarted(true);
      setInfo((prev: any) => ({ ...prev, ...res.data, mine_active: true }));
      watchRef.current = navigator.geolocation.watchPosition(handlePosition, (err) => {
        if (err.code === 1) { setError("Your phone refused location. Allow location to find each other."); stopAll("stopped"); }
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
      const t1 = setInterval(() => { if (lastRef.current) ping(lastRef.current); }, 2500);
      const t2 = setInterval(pollState, 1800);
      timersRef.current = [t1, t2];
      pollState();
    } finally { setStarting(false); }
  };

  useEffect(() => {
    if (authStatus === "loading") return;
    if (token) pollState();
    return () => {
      if (watchRef.current !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchRef.current);
      timersRef.current.forEach((t) => clearInterval(t));
      if (turnHandlerRef.current) {
        window.removeEventListener("deviceorientationabsolute" as any, turnHandlerRef.current);
        window.removeEventListener("deviceorientation" as any, turnHandlerRef.current);
        turnHandlerRef.current = null;
      }
    };
  }, [authStatus, token, pollState]);

  if (authStatus === "loading") return <main className="v7"><div className="v7-empty">Loading…</div></main>;
  if (!token) {
    return (
      <main className="v7 narrow">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Sign in to find each other</h2>
          <Link className="bt v7-mt" href={`/login?callbackUrl=${encodeURIComponent(`/match/events/${slug}/find/${meetingId}`)}`}>Sign in</Link>
        </div>
      </main>
    );
  }

  const other = info?.other_location;
  const otherFresh = other?.at ? Date.now() - new Date(other.at).getTime() < 16000 : false;
  let state: "waiting" | "live" | "unsure" | "near" | "stopped" | "met" = "waiting";
  let distance = 0;
  let steps = 0;
  let angle: number | null = null;
  if (ended) state = ended;
  else if (!me) state = "waiting";
  else if (!info?.both_started || !other || !otherFresh) state = "unsure";
  else {
    distance = metres(me, other);
    steps = Math.max(1, Math.round(distance / 0.75));
    const face = compass ?? course;
    if (distance <= 10 && me.acc <= 38 && other.acc <= 38) state = "near";
    else if (me.acc > 25 || other.acc > 25) state = "unsure";
    else {
      state = "live";
      angle = face == null ? null : (bearing(me, other) - face + 360) % 360;
    }
  }

  return (
    <main className="v7 narrow pgin">
      <Link href={`/match/events/${slug}`} className="back">← Circle Match</Link>
      <div className="v7-card v7-mt sm" style={{ padding: "clamp(22px,4vw,40px)" }}>
        <span className="v7-eyebrow">Find {info?.other_name || "them"}</span>
        <h1 style={{ fontSize: "clamp(28px,4.2vw,42px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "6px 0 8px" }}>
          {state === "waiting" && (started ? `Waiting for ${info?.other_name || "them"}` : `Find ${info?.other_name || "them"}`)}
          {state === "live" && `About ${steps} steps`}
          {state === "unsure" && `${info?.other_name || "They"} is close`}
          {state === "near" && `Look up. ${info?.other_name || "They"} is right here`}
          {state === "stopped" && "Finding stopped"}
          {state === "met" && "You found each other"}
        </h1>
        {notice && <div className="v7-ok" role="status" style={{ marginBottom: 10 }}>{notice}</div>}
        {error && <div className="v7-err" role="alert" style={{ marginBottom: 10 }}>{error}</div>}

        {!started && !ended && (
          <>
            <p className="v7-mu">Your phones will guide you to each other. Only you two can see it, and it stops when you meet.</p>
            <div className="v7-card tight v7-mt sm" style={{ background: "var(--t1)", border: 0 }}>
              <p className="v7-small v7-mu">Live, only you two can see this. Nothing is started until both people tap Start finding. We never save your location.</p>
            </div>
            <button type="button" className="bt v7-mt" disabled={starting} onClick={start}>{starting ? "Starting…" : "Start finding"}</button>
            <p className="v7-small v7-mu" style={{ marginTop: 8 }}>Your phone will ask to use your location.</p>
          </>
        )}

        {started && (
          <>
            {state === "live" && (
              <div className="ms-find-live">
                <div className="ms-compass" aria-hidden="true"><span style={{ transform: `rotate(${angle ?? 0}deg)` }}>↑</span></div>
                <p><b>{info?.place || "the agreed place"}</b></p>
                <p className="v7-small v7-mu">{info?.other_name || "They"} is walking to you too.</p>
              </div>
            )}
            {state === "waiting" && (
              <div className="v7-empty">
                <p className="v7-mu">Ask {info?.other_name || "them"} to tap <strong>Start finding</strong> on their phone too. Finding starts for both of you.</p>
              </div>
            )}
            {state === "unsure" && (
              <div className="v7-card tight v7-mt sm" style={{ background: "var(--t1)", border: 0 }}>
                <p className="v7-mu">The signal is weak here, so we hid the arrow. Go to <strong>{info?.place || "the place you agreed"}</strong>.</p>
                {other && <p className="v7-small v7-mu" style={{ marginTop: 6 }}>They are about {Math.max(1, Math.round(metres(me || other, other) / 0.75))} steps away.</p>}
              </div>
            )}
            {state === "near" && (
              <div className="v7-card tight v7-mt sm" style={{ background: "var(--t1)", border: 0 }}>
                <p className="b">{info?.other_name || "They"} is right here near you.</p>
                <p className="v7-small v7-mu">{info?.place || "Near the agreed place"}.</p>
                <p className="v7-small v7-mu" style={{ marginTop: 6 }}>The phone cannot do the last few steps. Look around, or make their phone ring.</p>
              </div>
            )}
            <div className="v7-actions v7-mt">
              <button type="button" className="bt w2" onClick={async () => {
                const res = await conferenceApi(`/match/meetings/${meetingId}/find/ring/`, { method: "POST" }, token);
                setNotice(res.ok ? (res.data?.message || "Their phone will ring.") : errorMessage(res.data, "Could not ring."));
              }}>Make {info?.other_name || "their"} phone ring</button>
              <button type="button" className="bt" onClick={() => stopAll("met")}>We have met</button>
              <button type="button" className="bt w2 v7-danger" onClick={() => stopAll("stopped")}>Close</button>
            </div>
          </>
        )}

        {ended && (
          <div className="v7-actions v7-mt">
            <Link className="bt" href={`/match/events/${slug}`}>Back to Circle Match</Link>
          </div>
        )}
        <p className="v7-small v7-mu" style={{ marginTop: 14 }}>Location stops when you meet, when either of you closes it, or after 30 minutes.</p>
      </div>
    </main>
  );
}
