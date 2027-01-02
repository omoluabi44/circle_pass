"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { EventImage } from "@/components/ui/EventImage";
import { toggleSaveEvent } from "@/lib/api/engagement";
import AmbassadorLink from "./AmbassadorLink";
import { CircleScoreBox } from "@/components/score/CircleScoreBox";
import toast from "react-hot-toast";

function mediaUrl(raw?: string | null) {
  if (!raw) return "";
  if (raw.includes("circlepass-files-223784796667")) return "";
  if (raw.startsWith("http://localhost:")) return raw.replace("http://localhost:", "http://127.0.0.1:");
  if (raw.startsWith("http")) return raw;
  const base = process.env.NEXT_PUBLIC_API_URL?.replace("/api", "") || "https://api.thecirclepass.com";
  return `${base}${raw.startsWith("/") ? raw : `/media/${raw}`}`;
}

export default function AttendeeDashboard() {
  const { data: session, status } = useSession();
  const [data, setData] = useState<any>(null);
  const [saved, setSaved] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [hasStaffAccess, setHasStaffAccess] = useState(false);
  const [isPromoter, setIsPromoter] = useState(false);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") { window.location.href = "/login?callbackUrl=/dashboard"; return; }
    const token = (session as any)?.accessToken;
    if (!token) { setLoading(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const [dashRes, savedRes, staffRes, promoterRes] = await Promise.all([
          fetch(`${API_URL}/attendee/dashboard/`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_URL}/saved-events/`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_URL}/user/team-roles/`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_URL}/promoter/overview/`, { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (dashRes.ok) { const json = await dashRes.json(); if (!cancelled) setData(json); }
        else if (!cancelled) setError(true);
        if (savedRes.ok) {
          const raw = await savedRes.json();
          const list = Array.isArray(raw) ? raw : (raw.results || []);
          if (!cancelled) setSaved(list);
        }
        if (staffRes.ok) {
          const roles = await staffRes.json();
          if (!cancelled) setHasStaffAccess(Array.isArray(roles) && roles.length > 0);
        }
        if (promoterRes.ok && !cancelled) setIsPromoter(true);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [session, status]);

  const removeSaved = async (eventId: number) => {
    const token = (session as any)?.accessToken;
    if (!token) return;
    setSaved((prev) => prev.filter((item) => Number((item.event || item).id) !== eventId));
    try {
      await toggleSaveEvent(eventId, token);
      toast.success("Removed from saved.");
    } catch {
      toast.error("Could not remove saved event.");
    }
  };

  if (loading) {
    return <p className="mu c" style={{ padding: 60 }}>Loading your Circle…</p>;
  }

  if (error || !data) {
    return (
      <div className="bx tin c" style={{ padding: 44 }}>
        <h3>We could not load your Circle right now.</h3>
        <p className="mu mt8">Check your connection and try again.</p>
        <button type="button" className="bt mt16" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  const firstName = data.first_name || (session?.user as any)?.first_name || (session?.user?.name || "").trim().split(/\s+/)[0] || "there";
  const nextEvent = data.next_event;
  const savedEvents = saved.map((item: any) => item.event || item).filter((event: any) => event && event.id);
  const waitlistEntries: any[] = Array.isArray(data.waitlist_entries) ? data.waitlist_entries : [];
  const suggested: any[] = Array.isArray(data.suggested_events) ? data.suggested_events : [];

  return (
    <>
      <h1>Welcome back, {firstName}</h1>

      <CircleScoreBox />

      {nextEvent ? (
        <Link href={`/t/${nextEvent.ticket_id}`} className="bx ind row mt32" style={{ borderRadius: 28, gap: 24, position: "relative", overflow: "hidden" }}>
          <svg className="rings" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff" strokeWidth="54" opacity="0.09" aria-hidden="true">
            <circle cx="600" cy="300" r="170" /><circle cx="600" cy="300" r="300" /><circle cx="600" cy="300" r="430" /><circle cx="600" cy="300" r="560" /><circle cx="600" cy="300" r="690" />
          </svg>
          <div style={{ width: 104, position: "relative", flex: "none" }}>
            <div className="fl" style={{ borderRadius: 14, transform: "rotate(-4deg)" }}>
              <EventImage src={nextEvent.image || ""} alt={nextEvent.title} fallbackText={nextEvent.title} sizes="104px" />
            </div>
          </div>
          <div className="gr" style={{ position: "relative" }}>
            <p className="mu">Next event{nextEvent.ticket_type ? ` · ${nextEvent.ticket_type}` : ""}</p>
            <h2 style={{ fontSize: "clamp(26px,3vw,38px)", margin: "4px 0" }}>{nextEvent.title}</h2>
            <p>{nextEvent.date}{nextEvent.location ? ` · ${nextEvent.location}` : ""}</p>
            <span className="bt wh s mt16">Open ticket</span>
          </div>
        </Link>
      ) : (
        <div className="bx tin c mt32" style={{ padding: 40 }}>
          <h3>No tickets yet</h3>
          <p className="mu mt8">When you get a ticket, it shows here with its QR code.</p>
          <Link className="bt mt16" href="/events">Find events</Link>
        </div>
      )}

      <h2 style={{ fontSize: 28, margin: "48px 0 18px" }}>Saved</h2>
      {savedEvents.length > 0 ? (
        <div className="g5">
          {savedEvents.slice(0, 5).map((event: any) => (
            <div className="ev e5" key={event.id}>
              <button type="button" className="hrt on" aria-label={`Remove ${event.title} from saved`} onClick={() => removeSaved(Number(event.id))}>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S4 15 4 9a4.300 4.300 0 0 1 8-2 4.300 4.300 0 0 1 8 2c0 6-8 11-8 11z" /></svg>
              </button>
              <Link href={`/e/${event.slug || event.id}`}>
                <div className="fl">
                  <EventImage src={mediaUrl(event.cover_image)} alt={`${event.title} flyer`} fallbackText={event.title} sizes="(max-width: 640px) 45vw, 230px" />
                </div>
                <h4>{event.title}</h4>
                <p className="mu">
                  {event.start_time ? new Date(event.start_time).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }) : "Date to be announced"}
                </p>
                <p className="mu">{event.venue_name || event.venue?.name || (event.is_online ? "Online" : "Venue to be announced")}</p>
              </Link>
            </div>
          ))}
        </div>
      ) : (
        <div className="bx c" style={{ padding: 28 }}>
          <p className="mu">No saved events yet. Tap the heart on an event to keep it here.</p>
          <Link className="bt s mt16" href="/events">Find events</Link>
        </div>
      )}

      <div className="ls mt32 tl18">
        <Link href="/dashboard/tickets">
          <span className="gr">
            <h4>Your tickets</h4>
            <p className="mu sm">Passes for your upcoming events</p>
          </span>
          <span className="mu">{data.upcoming_tickets ?? 0}</span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <Link href="/dashboard/following">
          <span className="gr">
            <h4>Following</h4>
            <p className="mu sm">Organisers you follow. You hear about their new events first</p>
          </span>
          <span className="mu">{data.following ?? 0}</span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <Link href="/dashboard/saved">
          <span className="gr">
            <h4>Saved events</h4>
            <p className="mu sm">Events you kept for later</p>
          </span>
          <span className="mu">{data.saved_events ?? 0}</span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        {hasStaffAccess && (
          <Link href="/dashboard/staff">
            <span className="gr">
              <h4>Events I help with</h4>
              <p className="mu sm">Events where you are a co-host or scanner</p>
            </span>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        )}
        {isPromoter && (
          <Link href="/dashboard/promoter">
            <span className="gr">
              <h4>Promoter dashboard</h4>
              <p className="mu sm">Your link, sales and commission</p>
            </span>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        )}
        <AmbassadorLink />
        <Link href="/help">
          <span className="gr">
            <h4>Help</h4>
            <p className="mu sm">Guides, answers and support</p>
          </span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
      </div>

      {waitlistEntries.length > 0 && (
        <>
          <h2 style={{ fontSize: 28, margin: "48px 0 18px" }}>Your sold out list</h2>
          <div className="ls">
            {waitlistEntries.slice(0, 5).map((entry: any) => (
              <div key={entry.id}>
                <span className="gr">
                  <h4>{entry.event_title}</h4>
                  <p className="mu sm">
                    {entry.quantity} × {entry.ticket_type_name}
                    {entry.ticket_price > 0 ? ` · ₦${((entry.ticket_price * entry.quantity) / 100).toLocaleString()}` : " · Free"}
                    {entry.event_date ? ` · ${entry.event_date}` : ""}
                  </p>
                </span>
                {entry.status === "ACCEPTED" && entry.checkout_url ? (
                  <Link className="bt s" href={entry.checkout_url}>Complete purchase</Link>
                ) : (
                  <span className="tag grey">{String(entry.status || "PENDING").replace(/_/g, " ").toLowerCase()}</span>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {suggested.length > 0 && (
        <>
          <div className="row sb mt48" style={{ marginBottom: 18 }}>
            <h2 style={{ fontSize: 28 }}>Explore what&apos;s next</h2>
            <Link className="lk" href="/events">See all events</Link>
          </div>
          <div className="g3">
            {suggested.map((event: any) => (
              <div className="ev e5" key={event.id}>
                <Link href={`/e/${event.slug || event.id}`}>
                  <div className="fl">
                    <EventImage src={event.image || ""} alt={`${event.title} flyer`} fallbackText={event.title} sizes="(max-width: 640px) 100vw, 320px" />
                  </div>
                  <h4>{event.title}</h4>
                  <p className="mu">{event.date}</p>
                </Link>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
