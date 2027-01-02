"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatTicketTypeLabel } from "@/lib/tickets";
import DownloadTicketButton from "@/components/tickets/DownloadTicketButton";

function lagos(d?: string | null, opts?: Intl.DateTimeFormatOptions) {
  if (!d) return "";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString("en-NG", { timeZone: "Africa/Lagos", hour12: true, ...opts });
}

function compactDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

type AccessState = "checking" | "granted" | "signed-out" | "denied" | "missing";

export default function PublicTicketView() {
  const params = useParams();
  const { data: session, status } = useSession();
  const [ticket, setTicket] = useState<any>(null);
  const [state, setState] = useState<AccessState>("checking");
  const [message, setMessage] = useState("");
  const [shareLabel, setShareLabel] = useState("Share");
  const [calOpen, setCalOpen] = useState(false);

  const qrToken = Array.isArray(params?.qr_token) ? params.qr_token[0] : params?.qr_token;
  const accessToken = session?.accessToken;

  useEffect(() => {
    if (status === "loading") return;
    if (!qrToken) { setState("missing"); return; }
    if (!accessToken) { setState("signed-out"); return; }

    let cancelled = false;
    const fetchTicket = async () => {
      try {
        const res = await fetch(`${API_URL}/tickets/public/${qrToken}/`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        });
        if (res.status === 401) { if (!cancelled) setState("signed-out"); return; }
        if (res.status === 403) {
          if (!cancelled) { setMessage("This pass belongs to someone else. Sign in with the email address used to buy it."); setState("denied"); }
          return;
        }
        if (res.status === 404) { if (!cancelled) setState("missing"); return; }
        if (!res.ok) throw new Error("Ticket not found or invalid.");
        const data = await res.json();
        if (!cancelled) { setTicket(data); setState("granted"); }
      } catch (err: any) {
        if (!cancelled) { setMessage(err.message || ""); setState("missing"); }
      }
    };
    fetchTicket();
    const interval = setInterval(fetchTicket, 5000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [qrToken, accessToken, status]);

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) await navigator.share({ title: ticket?.event_title || "CirclePass ticket", url });
      else if (navigator.clipboard) await navigator.clipboard.writeText(url);
      else window.prompt("Copy this ticket link", url);
      setShareLabel("Link copied");
      setTimeout(() => setShareLabel("Share"), 2000);
    } catch {}
  };

  if (state === "checking") {
    return (
      <div className="cp-public">
        <main className="w pgin c" style={{ paddingBlock: 80, maxWidth: 560 }}>
          <p className="mu">Opening your ticket…</p>
        </main>
      </div>
    );
  }

  if (state === "signed-out") {
    const redirectParam = encodeURIComponent(`/t/${qrToken}`);
    return (
      <div className="cp-public">
        <main className="w pgin c" style={{ paddingBlock: "8vh 80px", maxWidth: 560 }}>
          <span className="av" style={{ width: 76, height: 76, margin: "auto", background: "var(--t2)", color: "var(--in)" }}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.500" width="14" height="10" rx="3" /><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500" /></svg>
          </span>
          <h1 className="mt16" style={{ fontSize: "clamp(30px,4vw,42px)" }}>Sign in to view this ticket</h1>
          <p className="lead mt12">For your security, passes are only visible to the attendee who bought them, the event organiser and CirclePass admins.</p>
          <div className="col g8 mt24">
            <Link className="bt lg fw" href={`/login?redirect=${redirectParam}`}>Sign in to continue</Link>
            <Link className="bt w2 lg fw" href="/find-ticket">Find my ticket with my email</Link>
          </div>
        </main>
      </div>
    );
  }

  if (state === "denied" || state === "missing" || !ticket) {
    return (
      <div className="cp-public">
        <main className="w pgin c" style={{ paddingBlock: "8vh 80px", maxWidth: 560 }}>
          <span className="av" style={{ width: 76, height: 76, margin: "auto", background: "var(--nob)", color: "var(--no)" }}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </span>
          <h1 className="mt16" style={{ fontSize: "clamp(30px,4vw,42px)" }}>
            {state === "denied" ? "You don't have access to this ticket" : "Ticket not found"}
          </h1>
          <p className="lead mt12">{state === "denied" ? message : "This ticket link is invalid or has expired."}</p>
          <div className="col g8 mt24">
            <Link className="bt lg fw" href={`/login?redirect=${encodeURIComponent(`/t/${qrToken}`)}`}>Sign in with another account</Link>
            <Link className="bt w2 lg fw" href="/">Go home</Link>
          </div>
        </main>
      </div>
    );
  }

  const startDate = ticket.event_start_time ? new Date(ticket.event_start_time) : null;
  const hasValidStart = startDate !== null && !Number.isNaN(startDate.getTime());
  const endDate = hasValidStart ? new Date((startDate as Date).getTime() + 2 * 60 * 60 * 1000) : null;
  const tierLabel = formatTicketTypeLabel(ticket.ticket_type_tier, ticket.ticket_type_name);
  const isCheckedIn = ticket.status === "USED" || Boolean(ticket.checked_in_at);
  const checkedInTime = lagos(ticket.checked_in_at, { hour: "numeric", minute: "2-digit" });
  const checkedInDate = lagos(ticket.checked_in_at, { day: "numeric", month: "short" });
  const dateText = hasValidStart ? lagos(ticket.event_start_time, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : "Date to be announced";
  const timeText = hasValidStart ? lagos(ticket.event_start_time, { hour: "numeric", minute: "2-digit" }) : "";
  const venueText = ticket.event_is_online ? "Online event" : (ticket.event_venue || "Venue to be announced");
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(venueText)}`;
  const googleCalUrl = hasValidStart
    ? `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ticket.event_title || "Event")}&dates=${compactDate(startDate as Date)}/${compactDate(endDate as Date)}&location=${encodeURIComponent(venueText)}`
    : "";
  const outlookCalUrl = hasValidStart
    ? `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(ticket.event_title || "Event")}&startdt=${encodeURIComponent((startDate as Date).toISOString())}&enddt=${encodeURIComponent((endDate as Date).toISOString())}&location=${encodeURIComponent(venueText)}`
    : "";
  const downloadIcs = () => {
    if (!hasValidStart || !endDate) return;
    const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CirclePass//Ticket//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:circlepass-${ticket.qr_token || compactDate(startDate as Date)}@thecirclepass.com`,
      `DTSTAMP:${compactDate(new Date())}`,
      `DTSTART:${compactDate(startDate as Date)}`,
      `DTEND:${compactDate(endDate)}`,
      `SUMMARY:${esc(ticket.event_title || "Event")}`,
      `LOCATION:${esc(venueText)}`,
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `${(ticket.event_title || "event").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(href);
    setCalOpen(false);
  };

  return (
    <div className="cp-public">
      <main tabIndex={-1} className="pgin">
        <div className="w" style={{ paddingBlock: "30px 100px", maxWidth: 560 }}>
          <h1 className="c">{isCheckedIn ? "You are in" : "Your ticket"}</h1>
          <p className="lead c mt8">
            {isCheckedIn ? "This ticket has been used, so nobody else can enter with it." : "Show the QR code at the entrance."}
          </p>

          <div className="mt24">
            <div className="pass p13 tilt">
              <div className="t13">
                <span className="row" style={{ gap: 6 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo-white.svg" alt="" style={{ width: 24, height: 24 }} />
                  <span className="lw">CirclePass</span>
                </span>
                <b>{isCheckedIn ? "Checked in" : tierLabel}</b>
              </div>
              <h3>{ticket.event_title || "Your event"}</h3>
              <div className="q q13">
                {isCheckedIn ? (
                  <div className="c" style={{ width: "100%" }}>
                    <svg viewBox="0 0 120 120" aria-label="Checked in" style={{ width: 150, maxWidth: "70%", margin: "0 auto" }}>
                      <circle cx="60" cy="60" r="56" fill="none" stroke="var(--t2)" strokeWidth="8" />
                      <circle cx="60" cy="60" r="43" fill="var(--in)" />
                      <path d="M41 61.5 54 74.5 80 47" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <b style={{ display: "block", marginTop: 10 }}>Checked in</b>
                    {(checkedInDate || checkedInTime) && (
                      <span className="mu sm">{[checkedInDate, checkedInTime].filter(Boolean).join(", ")}</span>
                    )}
                  </div>
                ) : (
                  <div className="c">
                    <div style={{ display: "inline-block", padding: 12, borderRadius: 18, background: "#fff" }}>
                      <QRCodeSVG value={ticket.qr_token} size={220} level="H" style={{ width: "100%", maxWidth: 220, height: "auto" }} />
                    </div>
                    <p className="mu sm mt8">Turn your screen brightness up for faster scanning.</p>
                  </div>
                )}
              </div>
              <p className="b c" style={{ fontSize: 20 }}>
                {ticket.attendee_name || "Guest"}
                {ticket.circle_level ? <span className="tag grey" style={{ marginLeft: 8 }}>{ticket.circle_level}</span> : null}
              </p>
              <span className="lt18 c" style={{ marginInline: "auto" }}>{tierLabel}</span>
              <p className="mu sm c mt4">{ticket.qr_token}</p>
              <div className="v13">
                <div>
                  <p className="mu sm">Date</p>
                  <p className="b">{dateText}{timeText ? `, ${timeText}` : ""}</p>
                </div>
                <div>
                  <p className="mu sm">Venue</p>
                  <p className="b">{venueText}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="row wrap mt24" style={{ justifyContent: "center" }}>
            {!ticket.event_is_online && venueText && (
              <a className="bt s" href={mapsUrl} target="_blank" rel="noopener noreferrer">
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.500" /></svg>
                Directions
              </a>
            )}
            {hasValidStart && (
              <button type="button" className="bt w2 s" onClick={() => setCalOpen(true)}>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 3v4M16 3v4" /></svg>
                Add to calendar
              </button>
            )}
            <button type="button" className="bt w2 s" onClick={handleShare}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v7a1.500 1.500 0 0 0 1.500 1.500h11A1.500 1.500 0 0 0 19 19v-7" /></svg>
              {shareLabel}
            </button>
          </div>

          <div className="mt16 c">
            <DownloadTicketButton
              qrToken={ticket.qr_token || ""}
              eventTitle={ticket.event_title || "Event"}
              tierLabel={tierLabel}
              designCategory={ticket.ticket_type_design}
              attendeeName={ticket.attendee_name || "Guest"}
              dateText={hasValidStart ? `${dateText} • ${timeText} WAT` : "Date to be announced"}
              venueText={ticket.event_is_online ? "Online Event" : (ticket.event_venue || "Venue to be announced")}
              filename={`circlepass-${(ticket.event_title || "ticket").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`}
            />
          </div>

          <div className="bx tin mt32">
            <h3>Keep all your tickets in one place</h3>
            <p className="mu sm mt8">Sign in with this email, and this ticket is already inside My Tickets.</p>
            <div className="row wrap mt16">
              <Link className="bt s" href="/dashboard/tickets">Open My Tickets</Link>
              <Link className="bt w2 s" href="/events">Discover events</Link>
            </div>
          </div>

          <p className="mu c sm mt24">
            Anyone you share this link with must sign in as you, the organiser, or an admin to open it.
          </p>
        </div>
      </main>

      {calOpen && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Add to calendar" onClick={() => setCalOpen(false)}>
          <div className="sh1" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setCalOpen(false)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Add to calendar</h2>
            <div className="col g8 mt16">
              {googleCalUrl && <a className="bt w2 s fw" href={googleCalUrl} target="_blank" rel="noopener noreferrer" onClick={() => setCalOpen(false)}>Google Calendar</a>}
              {outlookCalUrl && <a className="bt w2 s fw" href={outlookCalUrl} target="_blank" rel="noopener noreferrer" onClick={() => setCalOpen(false)}>Outlook</a>}
              <button type="button" className="bt w2 s fw" onClick={downloadIcs}>Apple Calendar (.ics)</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
