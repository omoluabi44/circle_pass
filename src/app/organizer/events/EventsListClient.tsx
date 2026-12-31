"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatLagosDate, formatLagosTime } from "@/lib/time";
import { EventImage } from "@/components/ui/EventImage";
import { DuplicateEventButton } from "@/components/organizer/DuplicateEventButton";

function mediaUrl(raw?: string | null) {
  if (!raw) return "";
  if (raw.includes("circlepass-files-223784796667")) return "";
  if (raw.startsWith("http://localhost:")) return raw.replace("http://localhost:", "http://127.0.0.1:");
  if (raw.startsWith("http")) return raw;
  const base = process.env.NEXT_PUBLIC_API_URL?.replace("/api", "") || "https://api.thecirclepass.com";
  return `${base}${raw.startsWith("/") ? raw : `/media/${raw}`}`;
}

function statusLabel(status?: string) {
  switch ((status || "").toUpperCase()) {
    case "PUBLISHED":
    case "LIVE": return "Published";
    case "COMPLETED":
    case "ARCHIVED": return "Completed";
    case "CANCELLED": return "Cancelled";
    default: return "Draft";
  }
}

export function EventsListClient({ events, token }: { events: any[]; token: string }) {
  const [tab, setTab] = useState<"coming" | "drafts" | "past">("coming");
  const now = Date.now();

  const classified = useMemo(() => events.map((event) => {
    const status = statusLabel(event.status);
    const end = event.end_time ? new Date(event.end_time).getTime() : (event.start_time ? new Date(event.start_time).getTime() : 0);
    const isPast = status === "Completed" || status === "Cancelled" || (end > 0 && end < now);
    const isDraft = status === "Draft";
    const bucket: "coming" | "drafts" | "past" = isDraft ? "drafts" : isPast ? "past" : "coming";
    const tiers: any[] = Array.isArray(event.ticket_types) ? event.ticket_types : [];
    const tierCapacity = tiers.reduce((sum, tier) => sum + (Number(tier.quantity) || 0), 0);
    const capacity = Number(event.capacity) || tierCapacity;
    const tierSold = tiers.reduce((sum, tier) => sum + (Number(tier.quantity_sold) || 0), 0);
    const sold = Number(event.tickets_sold_count) || tierSold;
    return { event, status, bucket, capacity, sold };
  }), [events]);

  const shown = classified.filter((row) => row.bucket === tab);
  const counts = {
    coming: classified.filter((row) => row.bucket === "coming").length,
    drafts: classified.filter((row) => row.bucket === "drafts").length,
    past: classified.filter((row) => row.bucket === "past").length,
  };

  return (
    <>
      <div className="row sb wrap">
        <div>
          <h1>Events</h1>
          <p className="mu mt4">Everything you are running. Open one to manage it, or edit it here.</p>
        </div>
        <Link className="bt" href="/organizer/events/create">Create event</Link>
      </div>

      <div className="mt24">
        <div className="sg">
          <button type="button" className={tab === "coming" ? "on" : ""} aria-pressed={tab === "coming"} onClick={() => setTab("coming")}>Coming ({counts.coming})</button>
          <button type="button" className={tab === "drafts" ? "on" : ""} aria-pressed={tab === "drafts"} onClick={() => setTab("drafts")}>Drafts ({counts.drafts})</button>
          <button type="button" className={tab === "past" ? "on" : ""} aria-pressed={tab === "past"} onClick={() => setTab("past")}>Past ({counts.past})</button>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="bx tin c mt24" style={{ padding: 36 }}>
          <h3>{tab === "coming" ? "No upcoming events yet" : tab === "drafts" ? "No drafts yet" : "No past events yet"}</h3>
          <p className="mu mt8">
            {tab === "coming" ? "Create an event, add tickets and share one link." : tab === "drafts" ? "Events you save as drafts show here." : "Events that have ended or were cancelled show here."}
          </p>
          {tab !== "past" && <Link className="bt mt16" href="/organizer/events/create">Create event</Link>}
        </div>
      ) : (
        <div className="ls mt16">
          {shown.map(({ event, status, capacity, sold }) => {
            const pct = capacity > 0 ? Math.min(100, Math.round((sold / capacity) * 100)) : 0;
            const dateText = event.start_time ? formatLagosDate(event.start_time) : "Date TBA";
            const timeText = event.start_time ? formatLagosTime(event.start_time) : "";
            const venue = event.is_online ? "Online event" : (event.venue?.name || event.location_name || event.venue_name || "Venue to be announced");
            const image = mediaUrl(event.cover_image);
            return (
              <div key={event.id} className="er24">
                <Link href={`/organizer/events/${event.id}`}>
                  <div style={{ width: 54, flex: "none" }}>
                    <div className="fl" style={{ borderRadius: 10 }}>
                      <EventImage src={image} alt={`${event.title} flyer`} fallbackText={event.title} sizes="54px" />
                    </div>
                  </div>
                  <span className="gr">
                    <h4>{event.title}</h4>
                    <p className="mu sm">{status} · {dateText}{timeText ? `, ${timeText}` : ""} · {venue}</p>
                  </span>
                  <span className="hs" style={{ width: 190 }}>
                    <span className="sm mu" style={{ display: "block", marginBottom: 6 }}>
                      {capacity > 0 ? `${sold} of ${capacity} ${sold >= capacity ? "sold out" : "sold"}` : event.capacity ? `${sold} registered` : `${sold} sold`}
                    </span>
                    <span className="br" style={{ display: "block" }}><i style={{ width: `${capacity > 0 ? pct : 0}%` }} /></span>
                  </span>
                  <span className="bt tn s mgb">Manage<span className="hs"> event</span></span>
                </Link>
                <Link className="bt w2 s" href={`/organizer/events/${event.id}/edit`} aria-label={`Edit ${event.title}`}>
                  <span>Edit</span>
                </Link>
                <DuplicateEventButton eventId={event.id} eventTitle={event.title} token={token} compact />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
