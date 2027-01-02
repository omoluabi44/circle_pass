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
  const [sendTicket, setSendTicket] = useState<any>(null);
  const [sendForm, setSendForm] = useState({ name: "", email: "" });
  const [sendBusy, setSendBusy] = useState(false);
  const [sendResult, setSendResult] = useState<{ ok: boolean; text: string } | null>(null);

  const mapTicket = (t: any) => {
    const startDate = new Date(t.event_start_time);
    const endDate = t.event_end_time ? new Date(t.event_end_time) : startDate;
    const now = new Date();
    return {
      id: t.id,
      orderId: t.order_id ?? t.id,
      title: t.event_title,
      date: formatLagosDate(startDate),
      time: `${formatLagosTime(startDate)} WAT`,
      venue: t.event_venue || "Online",
      type: formatTicketTypeLabel(t.ticket_type_tier, t.ticket_type_name),
      circleLevel: t.circle_level || "",
      attendeeName: t.attendee_name || "",
      attendeeEmail: (t.attendee_email || "").toLowerCase(),
      status: t.status,
      image: t.event_image,
      isPast: endDate < now,
      isLive: startDate <= now && now < endDate,
      eventStart: t.event_start_time,
      eventEnd: t.event_end_time || null,
      qr_token: t.qr_token,
      checkedInAt: t.checked_in_at || null,
      isOnline: Boolean(t.event_is_online),
    };
  };

  const loadTickets = async (token: string) => {
    try {
      const res = await fetch(`${API_URL}/tickets/`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const data = await res.json();
      const results = data.results || data;
      setTickets((Array.isArray(results) ? results : []).map(mapTicket));
    } catch {
      // leave existing state
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") { window.location.href = "/login?callbackUrl=/dashboard/tickets"; return; }
    const token = (session as any)?.accessToken;
    if (!token) { setLoading(false); return; }
    loadTickets(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, status]);

  const sessionEmail = (session?.user?.email || "").toLowerCase();
  const unusedStatuses = ["ISSUED", "ACTIVE"];
  const ownedCountByOrder = tickets.reduce<Record<string, number>>((acc, ticket) => {
    const owned = unusedStatuses.includes(ticket.status) && (!ticket.attendeeEmail || ticket.attendeeEmail === sessionEmail);
    if (owned) acc[String(ticket.orderId)] = (acc[String(ticket.orderId)] || 0) + 1;
    return acc;
  }, {});

  const openSendTicket = (ticket: any) => {
    setSendTicket(ticket);
    setSendForm({ name: "", email: "" });
    setSendResult(null);
  };

  const submitSendTicket = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = (session as any)?.accessToken;
    if (!token || !sendTicket || sendBusy) return;
    if (!sendForm.name.trim() || !sendForm.email.trim()) {
      setSendResult({ ok: false, text: "Enter your friend's full name and email." });
      return;
    }
    setSendBusy(true);
    setSendResult(null);
    try {
      const res = await fetch(`${API_URL}/tickets/${sendTicket.id}/send-to-friend/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: sendForm.name.trim(), email: sendForm.email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSendResult({ ok: false, text: data.detail || "Could not send the ticket. Try again." });
        return;
      }
      if (data.ticket) {
        const updated = mapTicket(data.ticket);
        setTickets((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      } else {
        await loadTickets(token);
      }
      setSendResult({ ok: true, text: data.detail || "Ticket sent. The old QR code no longer works." });
      setSendForm({ name: "", email: "" });
    } catch {
      setSendResult({ ok: false, text: "Can't reach CirclePass right now. Check your connection." });
    } finally {
      setSendBusy(false);
    }
  };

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
                  <p className="b c" style={{ fontSize: 19 }}>
                    {ticket.attendeeName || "Guest"}
                    {ticket.circleLevel && <span className="tag grey" style={{ marginLeft: 8 }}>{ticket.circleLevel}</span>}
                  </p>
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
                  {unusedStatuses.includes(ticket.status) && (!ticket.attendeeEmail || ticket.attendeeEmail === sessionEmail) && (ownedCountByOrder[String(ticket.orderId)] || 0) >= 2 && (
                    <button type="button" className="bt w2 s" onClick={() => openSendTicket(ticket)}>Send one to a friend</button>
                  )}
                  <button
                    type="button"
                    className="bt w2 s"
                    onClick={() => handleResendOrder(String(ticket.orderId))}
                    disabled={resendingOrder === String(ticket.orderId)}
                  >
                    {resendingOrder === String(ticket.orderId) ? "Sending…" : "Resend ticket"}
                  </button>
                  <Link className="bt w2 s" href={`/dashboard/orders/${ticket.orderId}`}>See order &amp; receipt</Link>
                </div>
                {resend && (
                  <p className="c sm mt8" role="status" style={{ color: resend.ok ? "var(--ok)" : "var(--no)" }}>{resend.text}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {sendTicket && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Send one to a friend" onClick={() => setSendTicket(null)}>
          <div className="sh1" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setSendTicket(null)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Send one to a friend</h2>
            <p className="mu sm mt8">
              This makes a new QR code for your friend and cancels the old one. Your friend gets {sendTicket.type} for {sendTicket.title} by email.
            </p>
            <form onSubmit={submitSendTicket} className="mt16">
              <label className="f">
                <span>Friend&apos;s full name</span>
                <input className="in" value={sendForm.name} onChange={(e) => setSendForm({ ...sendForm, name: e.target.value })} placeholder="Name on the ticket" autoComplete="off" required />
              </label>
              <label className="f mt16">
                <span>Friend&apos;s email</span>
                <input className="in" type="email" value={sendForm.email} onChange={(e) => setSendForm({ ...sendForm, email: e.target.value })} placeholder="friend@email.com" autoComplete="off" required />
              </label>
              {sendResult && (
                <p className="sm mt12" role="status" style={{ color: sendResult.ok ? "var(--ok)" : "var(--no)" }}>{sendResult.text}</p>
              )}
              <div className="row wrap mt16">
                <button type="submit" className="bt" disabled={sendBusy}>{sendBusy ? "Sending…" : "Send ticket"}</button>
                <button type="button" className="bt w2" onClick={() => setSendTicket(null)}>{sendResult?.ok ? "Done" : "Cancel"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
