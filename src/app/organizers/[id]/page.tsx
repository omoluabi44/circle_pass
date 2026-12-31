"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { toggleFollowOrganizer, toggleSaveEvent } from "@/lib/api/engagement";
import { EventImage } from "@/components/ui/EventImage";
import toast from "react-hot-toast";

function processImageUrl(url?: string | null) {
  if (!url) return "";
  if (url.includes("circlepass-files-223784796667")) return ""; // retired bucket -> indigo fallback
  if (url.startsWith("http://localhost:")) return url.replace("http://localhost:", "http://127.0.0.1:");
  if (url.startsWith("/")) return url;
  if (!url.startsWith("http")) {
    const base = process.env.NEXT_PUBLIC_API_URL?.replace("/api", "") || "https://api.thecirclepass.com";
    return `${base}/media/${url}`;
  }
  return url;
}

function initialsFor(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("") || "CP";
}

function formatDate(dateString?: string) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" });
}

function formatTime(dateString?: string) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" });
}

export default function OrganizerProfilePage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { data: session, status } = useSession();

  const [organizer, setOrganizer] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const [messageOpen, setMessageOpen] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [messageResult, setMessageResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchProfile = async () => {
      try {
        const headers: Record<string, string> = {};
        if (session?.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;
        let res = await fetch(`${API_URL}/organizers/${id}/`, { headers });
        if (res.status === 401 && headers.Authorization) {
          res = await fetch(`${API_URL}/organizers/${id}/`);
        }
        if (!res.ok) throw new Error("Organiser not found");
        const data = await res.json();
        if (cancelled) return;
        setOrganizer(data);
        setFollowerCount(data.follower_count || 0);
        setIsFollowing(!!data.is_followed);
        const all = [...(data.upcoming_events || []), ...(data.past_events || [])].map((event: any) => ({
          ...event,
          cover_image: processImageUrl(event.cover_image),
        }));
        setEvents(all);
      } catch {
        if (!cancelled) setNotFound(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    if (status !== "loading") fetchProfile();
    return () => { cancelled = true; };
  }, [id, session, status]);

  useEffect(() => {
    if (organizer?.name) document.title = `${organizer.name} | CirclePass`;
  }, [organizer?.name]);

  const upcomingEvents = events.filter((event) => event.status === "upcoming");
  const pastEvents = events.filter((event) => event.status === "past");
  const nextEvent = upcomingEvents[0];

  const handleFollow = async () => {
    if (status !== "authenticated" || !session?.accessToken) {
      router.push(`/login?callbackUrl=${encodeURIComponent(`/organizers/${id}`)}`);
      return;
    }
    const newFollowing = !isFollowing;
    setIsFollowing(newFollowing);
    setFollowerCount((prev) => (newFollowing ? prev + 1 : Math.max(0, prev - 1)));
    try {
      await toggleFollowOrganizer(Number(id), session.accessToken);
    } catch {
      setIsFollowing(!newFollowing);
      setFollowerCount((prev) => (newFollowing ? Math.max(0, prev - 1) : prev + 1));
      toast.error("Could not update follow. Try again.");
    }
  };

  const handleSave = async (eventId: number) => {
    if (status !== "authenticated" || !session?.accessToken) {
      router.push(`/login?callbackUrl=${encodeURIComponent(`/organizers/${id}`)}`);
      return;
    }
    const isSaved = savedIds.includes(eventId);
    setSavedIds((prev) => (isSaved ? prev.filter((value) => value !== eventId) : [...prev, eventId]));
    try {
      await toggleSaveEvent(eventId, session.accessToken);
    } catch {
      setSavedIds((prev) => (isSaved ? [...prev, eventId] : prev.filter((value) => value !== eventId)));
      toast.error("Could not save event. Try again.");
    }
  };

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title: organizer?.name || "CirclePass organiser", url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch {
      // share cancelled
    }
  };

  const openMessage = () => {
    if (!nextEvent) return;
    if (status !== "authenticated" || !session?.accessToken) {
      router.push(`/login?callbackUrl=${encodeURIComponent(`/organizers/${id}`)}`);
      return;
    }
    setMessageResult(null);
    setMessageOpen(true);
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!nextEvent || !messageText.trim() || sending) return;
    setSending(true);
    setMessageResult(null);
    try {
      const res = await fetch(`${API_URL}/events/${nextEvent.id}/message/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.accessToken}`,
        },
        body: JSON.stringify({ message: messageText.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessageResult({ ok: false, text: data.error || data.detail || "Could not send your message. Try again." });
        return;
      }
      setMessageResult({ ok: true, text: "Message sent. The organiser will reply by email." });
      setMessageText("");
    } catch {
      setMessageResult({ ok: false, text: "Can't reach CirclePass right now. Check your connection." });
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="cp-public">
        <main className="pgin w" style={{ paddingBlock: 80 }}>
          <p className="mu c">Loading organiser…</p>
        </main>
      </div>
    );
  }

  if (notFound || !organizer) {
    return (
      <div className="cp-public">
        <main className="pgin w" style={{ paddingBlock: 80 }}>
          <div className="fin">
            <h2>Organiser not found</h2>
            <p className="lead mt12" style={{ color: "var(--t2)" }}>This organiser page does not exist or is no longer public.</p>
            <div className="row wrap mt24" style={{ justifyContent: "center" }}>
              <Link className="bt wh lg" href="/events">Discover events</Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const cover = nextEvent?.cover_image || upcomingEvents.find((event) => event.cover_image)?.cover_image || pastEvents.find((event) => event.cover_image)?.cover_image || "";
  const logo = processImageUrl(organizer.logo);
  const city = organizer.city || organizer.state || "";

  const EventCard = ({ event, past = false }: { event: any; past?: boolean }) => {
    const saved = savedIds.includes(event.id);
    return (
      <div className="ev e5" style={{ opacity: past ? 0.78 : 1 }}>
        <button
          type="button"
          className={`hrt ${saved ? "on" : ""}`}
          aria-label={saved ? `Remove ${event.title} from saved` : `Save ${event.title}`}
          aria-pressed={saved}
          onClick={() => handleSave(event.id)}
        >
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S4 15 4 9a4.300 4.300 0 0 1 8-2 4.300 4.300 0 0 1 8 2c0 6-8 11-8 11z" /></svg>
        </button>
        <Link href={`/e/${event.slug || event.id}`}>
          <div className="fl">
            <EventImage src={event.cover_image} alt={`${event.title} flyer`} fallbackText={event.title} sizes="(max-width: 640px) 45vw, 240px" />
          </div>
          <h4>{event.title}</h4>
          <p className="mu">{formatDate(event.start_time)}, {formatTime(event.start_time)}</p>
          <p className="mu">{event.venue_name || (event.is_online ? "Online" : "Venue to be announced")}</p>
          {past && <p className="pr">Past event</p>}
        </Link>
      </div>
    );
  };

  return (
    <div className="cp-public">
      <main tabIndex={-1} className="w pgin" style={{ paddingBottom: 90 }}>
        <div style={{ borderRadius: 34, overflow: "hidden", height: "clamp(230px,34vw,440px)", position: "relative", background: "linear-gradient(135deg, var(--in), #2f2a8f)" }}>
          {cover ? (
            <EventImage src={cover} alt={`${organizer.name} cover`} fallbackText={organizer.name} sizes="100vw" preload />
          ) : (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#fff", fontWeight: 650, fontSize: "clamp(32px,6vw,72px)", letterSpacing: "-.05em", textAlign: "center", padding: 24 }}>
              {organizer.name}
            </div>
          )}
        </div>

        <div className="c" style={{ marginTop: -56, position: "relative" }}>
          <span className="av" style={{ width: 112, height: 112, margin: "auto", background: "#5046e5", color: "#fff", border: "6px solid var(--pg, #fff)", fontSize: 34, position: "relative", overflow: "hidden" }}>
            {logo ? (
              <EventImage src={logo} alt={organizer.name} fallbackText={initialsFor(organizer.name)} sizes="112px" />
            ) : initialsFor(organizer.name)}
          </span>
          <h1 className="mt16">{organizer.name}</h1>
          {organizer.bio && <p className="lead mt8" style={{ maxWidth: 620, marginInline: "auto" }}>{organizer.bio}</p>}
          <p className="mu mt8">
            {followerCount} {followerCount === 1 ? "follower" : "followers"}, {events.length} {events.length === 1 ? "event" : "events"}{city ? `, ${city}` : ""}
          </p>
          <div className="row wrap mt24" style={{ justifyContent: "center" }}>
            <button type="button" className="bt" style={{ background: "#5046e5" }} aria-pressed={isFollowing} onClick={handleFollow}>
              {isFollowing ? "Following" : "Follow"}
            </button>
            {nextEvent && (
              <button type="button" className="bt w2" onClick={openMessage}>Message</button>
            )}
            <button type="button" className="ib o" aria-label="Share organiser page" onClick={handleShare}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v7a1.500 1.500 0 0 0 1.500 1.500h11A1.500 1.500 0 0 0 19 19v-7" /></svg>
            </button>
          </div>
          {(organizer.instagram || organizer.website) && (
            <div className="row mt16" style={{ justifyContent: "center" }}>
              {organizer.instagram && (
                <a className="ib o" aria-label="Instagram" href={organizer.instagram.startsWith("http") ? organizer.instagram : `https://instagram.com/${String(organizer.instagram).replace(/^@/, "")}`} target="_blank" rel="noopener noreferrer">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5" /><circle cx="12" cy="12" r="3.500" /><circle cx="17" cy="7" r="1" /></svg>
                </a>
              )}
              {organizer.website && (
                <a className="ib o" aria-label="Website" href={organizer.website.startsWith("http") ? organizer.website : `https://${organizer.website}`} target="_blank" rel="noopener noreferrer">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.500" /><path d="M4 12h16M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17" /></svg>
                </a>
              )}
            </div>
          )}
        </div>

        {nextEvent && (
          <Link href={`/e/${nextEvent.slug || nextEvent.id}`} className="bx row mt48" style={{ padding: 0, overflow: "hidden", background: "#5046e5", color: "#fff", border: 0, alignItems: "stretch" }}>
            <div style={{ width: "clamp(120px,24vw,250px)", flex: "none", position: "relative", minHeight: 180 }}>
              <EventImage src={nextEvent.cover_image} alt={`${nextEvent.title} flyer`} fallbackText={nextEvent.title} sizes="250px" />
            </div>
            <div className="gr" style={{ padding: "clamp(18px,3vw,44px)", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start" }}>
              <p>Next event</p>
              <h2 style={{ margin: "6px 0" }}>{nextEvent.title}</h2>
              <p>{formatDate(nextEvent.start_time)}, {formatTime(nextEvent.start_time)}{nextEvent.venue_name ? `, ${nextEvent.venue_name}` : ""}</p>
              <span className="bt wh mt16">Get tickets</span>
            </div>
          </Link>
        )}

        {upcomingEvents.length > 0 && (
          <>
            <h2 id="oe" className="mt48" style={{ marginBottom: 22 }}>Coming up</h2>
            <div className="g5">
              {upcomingEvents.map((event) => <EventCard key={event.id} event={event} />)}
            </div>
          </>
        )}

        {pastEvents.length > 0 && (
          <>
            <h2 className="mt48" style={{ marginBottom: 22 }}>Past events</h2>
            <div className="g5">
              {pastEvents.map((event) => <EventCard key={event.id} event={event} past />)}
            </div>
          </>
        )}

        {events.length === 0 && (
          <div className="bx tin mt48 c" style={{ padding: 44 }}>
            <h3>No public events yet</h3>
            <p className="mu mt8">When this organiser publishes an event, it will show here.</p>
          </div>
        )}

        <div id="oa" className="nar c mt48">
          <h2>About</h2>
          <p className="lead mt12">
            {organizer.bio || `${organizer.name} runs events on CirclePass.`}
          </p>
        </div>

        <p className="c mu sm mt48">
          Tickets &amp; voting by <Link href="/" className="b">CirclePass</Link>
        </p>
      </main>

      {messageOpen && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Message organiser" onClick={() => setMessageOpen(false)}>
          <div className="sh1" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setMessageOpen(false)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Message {organizer.name}</h2>
            <p className="mu sm mt8">Ask about {nextEvent?.title}.</p>
            <form onSubmit={sendMessage} className="mt16">
              <label className="f">
                <span>Your message</span>
                <textarea className="in" value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder="Tell the organiser what you need" required />
              </label>
              {messageResult && (
                <p className="sm mt12" role="status" style={{ color: messageResult.ok ? "var(--ok)" : "var(--no)" }}>{messageResult.text}</p>
              )}
              <button type="submit" className="bt mt16" disabled={sending || !messageText.trim()}>
                {sending ? "Sending…" : "Send message"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
