"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDate, formatLagosTime } from "@/lib/time";
import { formatTicketTypeLabel } from "@/lib/tickets";

function compactDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export default function MyTicketsPage() {
  const { data: session, status } = useSession();
  const [activeTab, setActiveTab] = useState<"upcoming" | "past">("upcoming");
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [resendingOrder, setResendingOrder] = useState<string | null>(null);
  const [resendInfo, setResendInfo] = useState<Record<string, { ok: boolean; text: string }>>({});

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") { window.location.href = "/login?callbackUrl=/dashboard/tickets"; return; }
    const token = (session as any)?.accessToken;
    if (!token) { setLoading(false); return; }
    const fetchTickets = async () => {
      try {
        const res = await fetch(`${API_URL}/tickets/`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) {
          const data = await res.json();
          const results = data.results || data;
          const now = new Date();
          setTickets((Array.isArray(results) ? results : []).map((t: any) => {
            const startDate = new Date(t.event_start_time);
            const endDate = t.event_end_time ? new Date(t.event_end_time) : startDate;
            const isLive = startDate <= now && now < endDate;
            return {
              id: t.id,
              orderId: t.order_id ?? t.id,
              title: t.event_title,
              date: formatLagosDate(startDate),
              time: `${formatLagosTime(startDate)} WAT`,
              venue: t.event_venue || "Online",
              type: formatTicketTypeLabel(t.ticket_type_tier, t.ticket_type_name),
              attendeeName: t.attendee_name || "",
              status: t.status,
              image: t.event_image,
              isPast: endDate < now,
              isLive,
              eventStart: t.event_start_time,
              eventEnd: t.event_end_time || null,
              qr_token: t.qr_token,
              checkedInAt: t.checked_in_at || null,
              isOnline: Boolean(t.event_is_online),
            };
          }));
        }
      } catch {
        // leave empty state
      } finally {
        setLoading(false);
      }
    };
    fetchTickets();
  }, [session, status]);

  const handleResendOrder = async (orderId: string) => {
    const token = (session as any)?.accessToken;
    if (!token || resendingOrder) return;
    setResendingOrder(orderId);
    try {
      const res = await fetch(`${API_URL}/tickets/resend-order/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ order_id: orderId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setResendInfo((prev) => ({ ...prev, [orderId]: { ok: false, text: data.detail || "Could not resend the ticket. Try again in a minute." } }));
      else setResendInfo((prev) => ({ ...prev, [orderId]: { ok: true, text: data.detail || "Ticket email resent." } }));
    } catch {
      setResendInfo((prev) => ({ ...prev, [orderId]: { ok: false, text: "Can't reach CirclePass right now. Check your connection." } }));
    } finally {
      setResendingOrder(null);
    }
  };

  const shown = tickets
    .filter((ticket) => (activeTab === "upcoming" ? !ticket.isPast : ticket.isPast))
    .sort((a, b) => {
      if (activeTab === "past") return new Date(b.eventStart || 0).getTime() - new Date(a.eventStart || 0).getTime();
      if (Boolean(a.isLive) !== Boolean(b.isLive)) return a.isLive ? -1 : 1;
      return new Date(a.eventStart || 0).getTime() - new Date(b.eventStart || 0).getTime();
    });

  return (
    <>
      <div className="hh25 c">
        <h1 className="c">Your tickets</h1>
        <p className="mu in25">Show the QR code at the entrance. It opens without internet.</p>
      </div>

      <div className="c mt24">
        <div className="sg">
          <button type="button" className={activeTab === "upcoming" ? "on" : ""} aria-pressed={activeTab === "upcoming"} onClick={() => setActiveTab("upcoming")}>Upcoming</button>
          <button type="button" className={activeTab === "past" ? "on" : ""} aria-pressed={activeTab === "past"} onClick={() => setActiveTab("past")}>Past</button>
        </div>
      </div>

      {loading ? (
        <p className="mu c" style={{ padding: 50 }}>Loading tickets…</p>
      ) : shown.length === 0 ? (
        <div className="bx tin c mt32" style={{ padding: 44 }}>
          <h3>{activeTab === "upcoming" ? "No tickets yet" : "No past tickets yet"}</h3>
          <p className="mu mt8">
            {activeTab === "upcoming" ? "When you get a ticket, it shows here with its QR code." : "Events you attended will show here after the day."}
          </p>
          <Link className="bt mt16" href="/events">Find events</Link>
        </div>
      ) : (
        <div className="mt32">
          {shown.map((ticket) => {
            const isCheckedIn = ticket.status === "USED" || Boolean(ticket.checkedInAt);
            const start = ticket.eventStart ? new Date(ticket.eventStart) : null;
            const end = ticket.eventEnd ? new Date(ticket.eventEnd) : (start ? new Date(start.getTime() + 2 * 60 * 60 * 1000) : null);
            const googleCal = start && end
              ? `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ticket.title)}&dates=${compactDate(start)}/${compactDate(end)}&location=${encodeURIComponent(ticket.venue)}`
              : "";
            const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ticket.venue)}`;
            const resend = resendInfo[String(ticket.orderId)];
            return (
              <div key={ticket.id} className="mb48" style={{ marginBottom: 44 }}>
                <div className="pass p13 tilt">
                  <div className="t13">
                    <span className="row" style={{ gap: 6 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/logo-white.svg" alt="" style={{ width: 24, height: 24 }} />
                      <span className="lw">CirclePass</span>
                    </span>
                    <b>{isCheckedIn ? "Checked in" : ticket.type}</b>
                  </div>
                  <h3>{ticket.title}</h3>
                  <div className="q q13">
                    {isCheckedIn ? (
                      <div className="c" style={{ width: "100%" }}>
                        <svg viewBox="0 0 120 120" aria-label="Checked in" style={{ width: 140, maxWidth: "65%", margin: "0 auto" }}>
                          <circle cx="60" cy="60" r="56" fill="none" stroke="var(--t2)" strokeWidth="8" />
                          <circle cx="60" cy="60" r="43" fill="var(--in)" />
                          <path d="M41 61.5 54 74.5 80 47" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <b style={{ display: "block", marginTop: 8 }}>Checked in</b>
                        {ticket.checkedInAt && <span className="mu sm">{formatLagosDate(ticket.checkedInAt)} · {formatLagosTime(ticket.checkedInAt)}</span>}
                      </div>
                    ) : (
                      <div className="c">
                        <div style={{ display: "inline-block", padding: 10, borderRadius: 16, background: "#fff" }}>
                          <QRCodeSVG value={ticket.qr_token || String(ticket.id)} size={190} level="H" style={{ width: "100%", maxWidth: 190, height: "auto" }} />
                        </div>
                        <p className="mu sm mt8">Tap Open pass for the full screen version.</p>
                      </div>
                    )}
                  </div>
                  <p className="b c" style={{ fontSize: 19 }}>{ticket.attendeeName || "Guest"}</p>
                  <span className="lt18 c" style={{ marginInline: "auto" }}>{ticket.type}</span>
                  {ticket.isLive && <span className="tag ok c" style={{ margin: "8px auto 0", display: "table" }}>Happening now</span>}
                  <div className="v13">
                    <div>
                      <p className="mu sm">Date</p>
                      <p className="b">{ticket.date}, {ticket.time}</p>
                    </div>
                    <div>
                      <p className="mu sm">Venue</p>
                      <p className="b">{ticket.venue}</p>
                    </div>
                  </div>
                </div>

                <div className="row wrap mt16" style={{ justifyContent: "center" }}>
                  <Link className="bt s" href={`/t/${ticket.qr_token || ticket.id}`}>Open pass</Link>
                  {!ticket.isOnline && ticket.venue && (
                    <a className="bt w2 s" href={mapsUrl} target="_blank" rel="noopener noreferrer">Directions</a>
                  )}
                  {googleCal && activeTab === "upcoming" && (
                    <a className="bt w2 s" href={googleCal} target="_blank" rel="noopener noreferrer">Add to calendar</a>
                  )}
                  <button
                    type="button"
                    className="bt w2 s"
                    onClick={() => handleResendOrder(String(ticket.orderId))}
                    disabled={resendingOrder === String(ticket.orderId)}
                  >
                    {resendingOrder === String(ticket.orderId) ? "Sending…" : "Resend ticket"}
                  </button>
                </div>
                {resend && (
                  <p className="c sm mt8" role="status" style={{ color: resend.ok ? "var(--ok)" : "var(--no)" }}>{resend.text}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
