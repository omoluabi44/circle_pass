"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeCanvas } from "qrcode.react";
import { useSession } from "@/context/AuthContext";
import { API_URL, getMediaBaseUrl } from "@/lib/api/config";
import { getEventOverview, updateEvent } from "@/lib/api/events";
import { formatLagosDate, formatLagosTime } from "@/lib/time";
import { DuplicateEventButton } from "@/components/organizer/DuplicateEventButton";
import { EventImage } from "@/components/ui/EventImage";
import toast from "react-hot-toast";

function naira(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

function mediaUrl(raw?: string | null) {
  if (!raw) return "";
  if (raw.includes("circlepass-files-223784796667")) return "";
  if (raw.startsWith("http://localhost:")) return raw.replace("http://localhost:", "http://127.0.0.1:");
  if (raw.startsWith("http")) return raw;
  const base = getMediaBaseUrl();
  return `${base}${raw.startsWith("/") ? raw : `/media/${raw}`}`;
}

export default function RealTimeEventDashboard() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [overview, setOverview] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [publicUrl, setPublicUrl] = useState("");

  const fetchOverview = useCallback(async () => {
    if (status === "loading") return;
    const token = (session as any)?.accessToken;
    if (!token || !id || id === "undefined") { setLoading(false); return; }
    try {
      setError(null);
      const data = await getEventOverview(token, id);
      setOverview(data);
      try {
        const res = await fetch(`${API_URL}/events/${id}/analytics/`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) setAnalytics(await res.json());
      } catch {}
    } catch (err: any) {
      setError(err?.message || "Failed to fetch event overview");
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, [id, session, status]);

  useEffect(() => { fetchOverview(); }, [fetchOverview]);

  useEffect(() => {
    if (overview?.slug && typeof window !== "undefined") setPublicUrl(`${window.location.origin}/e/${overview.slug}`);
  }, [overview?.slug]);

  if (loading) return <p className="mu c" style={{ padding: 50 }}>Loading overview…</p>;

  if (error || !overview) {
    return (
      <div className="bx tin c" style={{ padding: 40 }}>
        <h3>{error || "Event not found or failed to load."}</h3>
        <div className="row wrap mt16" style={{ justifyContent: "center" }}>
          <Link className="bt w2" href="/organizer/events">Back to events</Link>
          <button type="button" className="bt" onClick={() => { setLoading(true); fetchOverview(); }}>Try again</button>
        </div>
      </div>
    );
  }

  const ticketsSold = overview.tickets_sold || 0;
  const capacity = overview.total_capacity || 0;
  const checkIns = overview.check_ins || 0;
  const checkInPercent = ticketsSold > 0 ? Math.min(100, Math.round((checkIns / ticketsSold) * 100)) : 0;
  const soldPercent = capacity > 0 ? Math.min(100, Math.round((ticketsSold / capacity) * 100)) : 0;
  const rawStatus = overview.status || "DRAFT";
  const isDraft = rawStatus === "DRAFT";
  const isCompleted = ["COMPLETED", "ARCHIVED", "CANCELLED"].includes(rawStatus);
  const startDate = overview.start_time ? new Date(overview.start_time) : null;
  const daysToGo = startDate ? Math.max(0, Math.ceil((startDate.getTime() - Date.now()) / 86400000)) : 0;
  const revenue = analytics?.total_revenue || 0;
  const visits = analytics?.page_views ?? 0;
  const flyer = mediaUrl(overview.cover_image);

  const toggleSales = async () => {
    if (!session?.accessToken) return;
    setUpdating(true);
    try {
      const updated = await updateEvent(session.accessToken, id, { sales_paused: !overview.sales_paused });
      setOverview({ ...overview, sales_paused: updated.sales_paused });
      toast.success(updated.sales_paused ? "Sales paused." : "Sales resumed.");
    } catch (err: any) {
      toast.error(err.message || "Failed to update sales status.");
    } finally { setUpdating(false); }
  };

  const toggleWaitlist = async () => {
    if (!session?.accessToken) return;
    setUpdating(true);
    try {
      const updated = await updateEvent(session.accessToken, id, { waitlist_enabled: !overview.waitlist_enabled });
      setOverview({ ...overview, waitlist_enabled: updated.waitlist_enabled });
      toast.success(updated.waitlist_enabled ? "Sold out list enabled." : "Sold out list disabled.");
    } catch (err: any) {
      toast.error(err.message || "Failed to update sold out list.");
    } finally { setUpdating(false); }
  };

  const endEvent = async () => {
    if (!session?.accessToken) return;
    if (!confirm("Are you sure you want to end this event? This action cannot be undone.")) return;
    setUpdating(true);
    try {
      const updated = await updateEvent(session.accessToken, id, { status: "COMPLETED" });
      setOverview({ ...overview, status: updated.status });
      toast.success("Event ended.");
    } catch (err: any) {
      toast.error(err.message || "Failed to end event.");
    } finally { setUpdating(false); }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${publicUrl}?src=other`);
      toast.success("Link copied!");
      setIsShareOpen(false);
    } catch {
      toast.error("Couldn't copy the link.");
    }
  };

  const downloadQRCode = () => {
    const canvas = document.getElementById("organizer-event-qr-code") as HTMLCanvasElement;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `event-${overview?.slug || "share"}-qr.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setIsShareOpen(false);
    toast.success("QR code downloaded!");
  };

  const sendMeetingLink = async () => {
    if (!session?.accessToken) return;
    setSendingLink(true);
    try {
      const res = await fetch(`${API_URL}/events/${id}/send_meeting_link/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not send the link.");
      toast.success(data.detail || "Meeting link sent.");
      fetchOverview();
    } catch (e: any) {
      toast.error(e.message || "Could not send the link.");
    } finally { setSendingLink(false); }
  };

  const tools = [
    { href: `/organizer/events/${id}/edit`, title: "Edit event", sub: "Name, flyer, date & venue" },
    { href: `/organizer/events/${id}/tickets`, title: "Tickets & prices", sub: "Add, change or pause" },
    { href: `/organizer/events/${id}/attendees`, title: "Attendees", sub: "Everyone who bought a ticket" },
    { href: `/organizer/events/${id}/promotions`, title: "Promotions & codes", sub: "Discount codes and promoters" },
    { href: `/organizer/events/${id}/announcements`, title: "Email attendees", sub: "Tell everybody with a ticket" },
    { href: `/organizer/events/${id}/gallery`, title: "Event gallery", sub: "Approve photos & videos" },
    { href: `/organizer/events/${id}/passcontrol`, title: "PassControl", sub: "Scan tickets & check people in" },
    { href: `/organizer/events/${id}/analytics`, title: "Event Insights", sub: "See what sells & why" },
    { href: `/organizer/events/${id}/team`, title: "Team", sub: "Co-hosts and scanners" },
    { href: `/organizer/events/${id}/waitlist`, title: "Sold out list", sub: "People waiting for tickets" },
    { href: `/organizer/events/${id}/private-access`, title: "Private access", sub: "Codes and private links" },
    { href: `/organizer/events/${id}/settings`, title: "Event settings", sub: "Rules and preferences" },
  ];

  return (
    <>
      <div style={{ display: "none" }}>
        <QRCodeCanvas id="organizer-event-qr-code" value={publicUrl ? `${publicUrl}?src=qr` : `https://thecirclepass.com/e/${overview?.slug || ""}?src=qr`} size={512} level="H" includeMargin />
      </div>

      <div className="row wrap g16" style={{ marginBottom: 22 }}>
        <div style={{ width: 76, flex: "none" }}>
          <div className="fl" style={{ borderRadius: 14 }}>
            <EventImage src={flyer} alt={`${overview.title} flyer`} fallbackText={overview.title} sizes="76px" />
          </div>
        </div>
        <div className="gr" style={{ minWidth: 200 }}>
          <div className="row wrap g8">
            <h1>{overview.title || "Event overview"}</h1>
            <span className={`tag ${rawStatus === "LIVE" ? "ok" : rawStatus === "DRAFT" ? "" : "grey"}`}>{rawStatus.replace("_", " ")}</span>
          </div>
          <p className="mu mt4">
            {overview.start_time ? `${formatLagosDate(overview.start_time)}, ${formatLagosTime(overview.start_time)}` : "Date to be announced"}
            {overview.is_online ? " · Online event" : ""}
          </p>
        </div>
        <div className="row wrap eh24">
          {overview.slug && (
            <Link className="bt w2 s" href={`/e/${overview.slug}`} aria-label="View page">
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="2.800" /></svg>
              <span className="hs">View page</span>
            </Link>
          )}
          <button
            type="button"
            className="bt s w2"
            disabled={isDraft}
            onClick={() => { if (isDraft) { toast.error("Publish this event to share it."); return; } setIsShareOpen(true); }}
          >
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v7a1.500 1.500 0 0 0 1.500 1.500h11A1.500 1.500 0 0 0 19 19v-7" /></svg>
            Share
          </button>
          <Link className="bt s" href={`/organizer/events/${id}/edit`}>Edit event</Link>
        </div>
      </div>

      <div className="row wrap g8">
        <Link className="bt w2 s" href={`/organizer/events/${id}/team?invite=co_host`}>Add co-host</Link>
        <Link className="bt w2 s" href={`/organizer/events/${id}/team?invite=scanner`}>Add scanner</Link>
        {session?.accessToken && <DuplicateEventButton eventId={id} eventTitle={overview.title} token={session.accessToken} />}
        {overview.meeting_link && overview.link_release === "MANUAL" && (
          <button type="button" className="bt w2 s" disabled={sendingLink} onClick={sendMeetingLink}>
            {sendingLink ? "Sending…" : "Send meeting link now"}
          </button>
        )}
        {!isDraft && !isCompleted && (
          <button type="button" className="bt w2 s" disabled={updating} onClick={toggleSales}>
            {overview.sales_paused ? "Resume sales" : "Pause sales"}
          </button>
        )}
        {!isDraft && !isCompleted && (
          <button type="button" className="bt w2 s" disabled={updating} onClick={toggleWaitlist}>
            {overview.waitlist_enabled ? "Sold out list on" : "Enable sold out list"}
          </button>
        )}
        {!isCompleted && (
          <button type="button" className="bt red s" disabled={updating} onClick={endEvent}>End event</button>
        )}
      </div>

      <div className="bx mt24">
        <div className="nm">
          <div><b className="num">{ticketsSold}</b><span>of {capacity || "—"} tickets sold</span></div>
          <div><b className="num">{naira(revenue)}</b><span>in sales</span></div>
          <div><b className="num">{visits}</b><span>visits</span></div>
          <div><b className="num">{daysToGo}</b><span>days to go</span></div>
        </div>
        <div className="br mt24"><i style={{ width: `${soldPercent}%` }} /></div>
        <p className="mu sm mt8">{ticketsSold} sold{capacity ? ` · ${soldPercent}% of capacity` : ""}</p>
      </div>

      <div className="bx mt24">
        <div className="row sb wrap">
          <div>
            <p className="mu sm">Check-in progress</p>
            <h2 style={{ fontSize: 26 }}>{checkIns} checked in of {ticketsSold} sold</h2>
          </div>
          <span className="tag ok">{checkInPercent}%</span>
        </div>
        <div className="br mt16"><i style={{ width: `${checkInPercent}%` }} /></div>
        <p className="mu sm mt8">{Math.max(0, ticketsSold - checkIns)} still to arrive</p>
      </div>

      <div className="row sb mt32" style={{ marginBottom: 16 }}>
        <h2>Manage this event</h2>
        <Link className="lk" href={`/organizer/events/${id}/edit`}>Edit event</Link>
      </div>
      <div className="tc25">
        {tools.map((tool) => (
          <Link key={tool.href} href={tool.href}>
            <span className="ic">
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
            </span>
            <span className="gr">
              <b>{tool.title}</b>
              <small>{tool.sub}</small>
            </span>
          </Link>
        ))}
      </div>

      {Array.isArray(analytics?.ticket_tiers) && analytics.ticket_tiers.length > 0 && (
        <div className="two mt32">
          <div>
            <h2>Ticket tiers</h2>
            <div className="ls mt16">
              {analytics.ticket_tiers.map((tier: any) => (
                <div key={tier.id}>
                  <span className="gr">
                    <h4>{tier.name || tier.tier}</h4>
                    <p className="mu sm">{tier.sold || 0} of {tier.quantity || 0} sold</p>
                  </span>
                  <span className="br" style={{ width: 160, flex: "none" }}>
                    <i style={{ width: `${tier.quantity > 0 ? Math.min(100, Math.round(((tier.sold || 0) / tier.quantity) * 100)) : 0}%` }} />
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h2>Quick links</h2>
            <div className="ls mt16">
              <Link href={`/organizer/events/${id}/passcontrol`}>
                <span className="gr"><h4>Open PassControl</h4><p className="mu sm">Scan tickets at the door</p></span>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </Link>
              <Link href={`/organizer/events/${id}/analytics`}>
                <span className="gr"><h4>Open Event Insights</h4><p className="mu sm">Visits, sales and ticket tiers</p></span>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </Link>
              <Link href={`/organizer/events/${id}/attendees`}>
                <span className="gr"><h4>Attendees</h4><p className="mu sm">Search and export the list</p></span>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </Link>
            </div>
          </div>
        </div>
      )}

      {isShareOpen && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Share event" onClick={() => setIsShareOpen(false)}>
          <div className="sh1" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setIsShareOpen(false)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Share {overview.title}</h2>
            <p className="mu sm mt8 break-all">{publicUrl}</p>
            <div className="col g8 mt16">
              <button type="button" className="bt w2 s fw" onClick={handleCopyLink}>Copy link</button>
              <a className="bt w2 s fw" href={`https://wa.me/?text=${encodeURIComponent("Check out this event: " + `${publicUrl}?src=whatsapp`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
              <a className="bt w2 s fw" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent("Check out this event: " + `${publicUrl}?src=x`)}`} target="_blank" rel="noopener noreferrer">X</a>
              <button type="button" className="bt tn s fw" onClick={downloadQRCode}>Download QR code</button>
              <Link className="bt tn s fw" href={`/organizer/events/${id}/qr-flyer`} onClick={() => setIsShareOpen(false)}>Place QR on flyer</Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
