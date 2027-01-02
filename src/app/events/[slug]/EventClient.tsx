"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { Calendar, MapPin, Clock, Share2, Ticket, ArrowLeft, Users, Bookmark, Music2, Link as LinkIcon, MessageCircle, QrCode, Mic2, Sparkles, ShieldAlert, ShieldCheck, Shirt, Image as ImageIcon } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { InstagramIcon } from "@/components/ui/InstagramIcon";
import { EventImage } from "@/components/ui/EventImage";
import { AddToCalendarButton } from "@/components/events/AddToCalendarButton";
import { EventLineup } from "@/components/events/EventLineup";
import { EventGallery } from "@/components/events/EventGallery";
import { EventExtrasSections } from "@/components/conference/EventExtrasSections";
import { EventMatchEntry } from "@/components/match/EventMatchEntry";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { toggleSaveEvent, toggleFollowOrganizer } from "@/lib/api/engagement";
import { API_URL, getMediaBaseUrl } from "@/lib/api/config";
import { getPublicEvents } from "@/lib/api/events";
import { trackEvent } from "@/lib/tracking";
import toast from "react-hot-toast";

function EventCountdown({ targetDate, endDate }: { targetDate?: string; endDate?: string }) {
  const [timeLeft, setTimeLeft] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    isPast: boolean;
    isEnded: boolean;
  } | null>(null);

  useEffect(() => {
    if (!targetDate) return;

    const calculate = () => {
      const target = new Date(targetDate).getTime();
      const end = endDate ? new Date(endDate).getTime() : NaN;
      if (isNaN(target)) return;

      const now = new Date().getTime();
      if (!isNaN(end) && now > end) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true, isEnded: true });
        return;
      }

      const diff = target - now;

      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true, isEnded: false });
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      setTimeLeft({ days, hours, minutes, seconds, isPast: false, isEnded: false });
    };

    calculate();
    const timer = setInterval(calculate, 1000);
    return () => clearInterval(timer);
  }, [targetDate, endDate]);

  if (!timeLeft) return null;

  if (timeLeft.isEnded) {
    return <div className="cd"><p className="b">This event has ended</p></div>;
  }
  if (timeLeft.isPast) {
    return <div className="cd"><p className="b">Happening now</p></div>;
  }
  return (
    <div className="cd">
      <p className="b">Starts in</p>
      <div>
        <span><b className="num">{String(timeLeft.days).padStart(2, "0")}</b>Days</span>
        <span><b className="num">{String(timeLeft.hours).padStart(2, "0")}</b>Hours</span>
        <span><b className="num">{String(timeLeft.minutes).padStart(2, "0")}</b>Minutes</span>
        <span><b className="num tkc">{String(timeLeft.seconds).padStart(2, "0")}</b>Seconds</span>
      </div>
    </div>
  );
}
// Fetch real event details from the backend
export default function EventDetailsPage({ initialSlug }: { initialSlug?: string }) {

  const params = useParams();
  const slug = initialSlug || (params?.slug as string);
  const router = useRouter();

  const { data: session } = useSession();
  const [event, setEvent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const viewedEventRef = useRef<string | null>(null);
  const [recommendedEvents, setRecommendedEvents] = useState<any[]>([]);
  
  const [isMessageModalOpen, setIsMessageModalOpen] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [checkoutQuery, setCheckoutQuery] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [accessLabel, setAccessLabel] = useState("");
  const [accessAllowedIds, setAccessAllowedIds] = useState<number[] | null>(null);
  const [accessGranted, setAccessGranted] = useState(false);
  const [inviteToken, setInviteToken] = useState("");
  const [inviteInfo, setInviteInfo] = useState<any>(null);
  const [inviteError, setInviteError] = useState("");
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [accessInput, setAccessInput] = useState("");
  const [accessError, setAccessError] = useState("");
  const [accessChecking, setAccessChecking] = useState(false);
  const [passwordUnlocked, setPasswordUnlocked] = useState(false);
  const [privatePassword, setPrivatePassword] = useState("");
  const [privatePasswordError, setPrivatePasswordError] = useState("");
  const [verifyingPassword, setVerifyingPassword] = useState(false);

  // Carry promoter/affiliate `?ref=` and private event `?access=` codes through.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const ref = sp.get("ref");
    const access = sp.get("access") || "";
    const invite = sp.get("invite") || "";
    const q = new URLSearchParams();
    if (ref) q.set("ref", ref);
    if (access) q.set("access", access);
    if (invite) q.set("invite", invite);
    const qs = q.toString();
    if (qs) setCheckoutQuery(`?${qs}`);
    if (access) { setAccessCode(access); setAccessInput(access); }
    if (invite) setInviteToken(invite);
    // Last eligible promoter click wins for 30 days (Part 4 item 49).
    if (ref && slug) {
      try {
        localStorage.setItem(
          `cp_ref_${slug}`,
          JSON.stringify({ code: ref.trim(), ts: Date.now() }),
        );
      } catch {}
      fetch(`${API_URL}/promoters/click/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: ref.trim(), event_slug: slug }),
      }).catch(() => {});
    }
  }, [slug]);

  const handlePrivateUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingPassword(true);
    setPrivatePasswordError("");
    try {
      const res = await fetch(`${API_URL}/events/${slug}/private-access/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: privatePassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "That password is not correct.");
      if (data.private_code) {
        setAccessCode(data.private_code);
        setAccessInput(data.private_code);
        setCheckoutQuery((prev) => {
          const sp = new URLSearchParams(prev.startsWith("?") ? prev.slice(1) : prev);
          sp.set("access", data.private_code);
          return `?${sp.toString()}`;
        });
      }
      setPasswordUnlocked(true);
    } catch (err: any) {
      setPrivatePasswordError(err?.message || "That password is not correct.");
    } finally {
      setVerifyingPassword(false);
    }
  };

  const checkoutHref = `/events/${slug}/checkout${checkoutQuery}`;

  // Private access and personal invitation state (Part 4 item 51)
  useEffect(() => {
    let cancelled = false;
    const verifyAccess = async () => {
      if (!slug || (!accessCode && !inviteToken)) {
        if (!cancelled) {
          setAccessGranted(false);
          setAccessAllowedIds(null);
        }
        return;
      }
      setAccessChecking(true);
      try {
        const body: any = {};
        if (accessCode) body.access_code = accessCode;
        if (inviteToken) body.invitation_token = inviteToken;
        if (session?.user?.email) body.email = session.user.email;
        const res = await fetch(`${API_URL}/events/${slug}/private-ticket-access/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          if (res.ok && data.valid) {
            setAccessGranted(true);
            setAccessAllowedIds(Array.isArray(data.allowed_ticket_type_ids) ? data.allowed_ticket_type_ids : null);
            setAccessLabel(data.label || "");
            setAccessError("");
            if (data.access_type && data.access_type !== "INVITATION" && data.access_type !== "EVENT_LINK") {
              setCheckoutQuery((prev) => {
                const sp = new URLSearchParams(prev.startsWith("?") ? prev.slice(1) : prev);
                sp.set("access", accessCode || inviteToken);
                return `?${sp.toString()}`;
              });
            }
          } else {
            setAccessGranted(false);
            setAccessAllowedIds(null);
            if (accessCode) setAccessError(data.detail || "This private access code is not valid.");
          }
        }
      } catch {
        if (!cancelled && accessCode) setAccessError("Could not verify private access. Please try again.");
      } finally {
        if (!cancelled) setAccessChecking(false);
      }
    };
    verifyAccess();
    return () => { cancelled = true; };
  }, [slug, accessCode, inviteToken, session?.user?.email]);

  useEffect(() => {
    if (!inviteToken || !slug) { setInviteInfo(null); return; }
    let cancelled = false;
    fetch(`${API_URL}/events/${slug}/private-invitation/?token=${encodeURIComponent(inviteToken)}`)
      .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => ({})) }))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (ok) { setInviteInfo(data); setInviteError(""); }
        else setInviteError(data.detail || "This invitation link is not valid.");
      })
      .catch(() => { if (!cancelled) setInviteError("Could not check this invitation link."); });
    return () => { cancelled = true; };
  }, [inviteToken, slug]);

  const submitAccessCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = accessInput.trim();
    if (!value) { setAccessError("Enter your private access code."); return; }
    setAccessChecking(true);
    setAccessError("");
    try {
      const body: any = { access_code: value };
      if (session?.user?.email) body.email = session.user.email;
      const res = await fetch(`${API_URL}/events/${slug}/private-ticket-access/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valid) throw new Error(data.detail || "This private access code is not valid.");
      setAccessCode(value);
      setAccessGranted(true);
      setAccessAllowedIds(Array.isArray(data.allowed_ticket_type_ids) ? data.allowed_ticket_type_ids : null);
      setAccessLabel(data.label || "");
      setCheckoutQuery((prev) => {
        const sp = new URLSearchParams(prev.startsWith("?") ? prev.slice(1) : prev);
        sp.set("access", value);
        return `?${sp.toString()}`;
      });
      setAccessModalOpen(false);
    } catch (err: any) {
      setAccessError(err?.message || "This private access code is not valid.");
    } finally {
      setAccessChecking(false);
    }
  };

  // Pre-sale / interest list (Part 4 item 47)
  const [interestOpen, setInterestOpen] = useState(false);
  const [interestSubmitting, setInterestSubmitting] = useState(false);
  const [interestDone, setInterestDone] = useState(false);
  const [interestError, setInterestError] = useState("");
  const [interestForm, setInterestForm] = useState({
    email: "",
    name: "",
    phone: "",
    city: "",
    answers: {} as Record<string, string>,
  });
  const interestFields: string[] = Array.isArray(event?.interest_list_fields) ? event.interest_list_fields : [];
  const interestQuestions: string[] = Array.isArray(event?.interest_custom_questions) ? event.interest_custom_questions : [];

  const submitInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    setInterestSubmitting(true);
    setInterestError("");
    try {
      const res = await fetch(`${API_URL}/events/${slug}/interest/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(interestForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.detail || "Could not join the list. Please try again.");
      setInterestDone(true);
      toast.success("You're on the list!");
    } catch (err: any) {
      setInterestError(err?.message || "Could not join the list. Please try again.");
    } finally {
      setInterestSubmitting(false);
    }
  };

  const downloadQRCode = () => {
    const canvas = document.getElementById("event-qr-code") as HTMLCanvasElement;
    if (canvas) {
      const pngUrl = canvas
        .toDataURL("image/png")
        .replace("image/png", "image/octet-stream");
      const downloadLink = document.createElement("a");
      downloadLink.href = pngUrl;
      downloadLink.download = `event-${event?.slug || "share"}-qr.png`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      setIsShareOpen(false);
      toast.success("QR Code downloaded!");
    }
  };

  useEffect(() => {
    // Fetch event details
    const fetchEvent = async () => {
      try {
        const headers: any = {};
        if (session?.accessToken) {
          headers['Authorization'] = `Bearer ${session.accessToken}`;
        }
        const sp = new URLSearchParams(window.location.search);
        const accessParam = sp.get("access") || "";
        const inviteParam = sp.get("invite") || "";
        const eventUrl = `${API_URL}/events/?slug=${slug}&public=true${accessParam ? `&private_code=${encodeURIComponent(accessParam)}` : ""}${inviteParam ? `&invite_token=${encodeURIComponent(inviteParam)}` : ""}`;
        let res = await fetch(eventUrl, { cache: 'no-store', headers });
        if (res.status === 401 && headers['Authorization']) {
            res = await fetch(eventUrl, { cache: 'no-store' });
        }
        if (!res.ok) throw new Error("Event not found");
        const data = await res.json();
        
        // Handle list response or single object
        const eventData = Array.isArray(data) ? data[0] : (data.results ? data.results[0] : data);
        if (!eventData) throw new Error("Event not found");
        
        if (typeof eventData.cover_image === 'string') {
          if (eventData.cover_image.startsWith('http://localhost:')) {
            eventData.cover_image = eventData.cover_image.replace('http://localhost:', 'http://127.0.0.1:');
          } else if (eventData.cover_image.startsWith('/media/')) {
            const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://127.0.0.1:8000';
            eventData.cover_image = `${baseUrl}${eventData.cover_image}`;
          }
        }
        
        setEvent(eventData);
        setIsSaved(eventData.is_saved || false);
        setIsFollowing(eventData.is_followed || false);
        setFollowerCount(eventData.follower_count || 0);

        // Fetch recommendations
        try {
          const recsRes = await getPublicEvents({ limit: 5, upcoming: true });
          const recs = Array.isArray(recsRes) ? recsRes : (recsRes.results || []);
          setRecommendedEvents(recs.filter((e: any) => e.id !== eventData.id).slice(0, 4));
        } catch (e) {
          console.error("Failed to fetch recommendations", e);
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    if (session !== undefined) {
      fetchEvent();
    }
  }, [slug, session]);

  // Conversion tracking: one event_view per event page load.
  useEffect(() => {
    if (!event?.id) return;
    const key = String(event.id);
    if (viewedEventRef.current === key) return;
    viewedEventRef.current = key;
    trackEvent("event_view", { eventId: event.id });
  }, [event?.id]);

  const handleSaveEvent = async () => {
    if (!session?.accessToken) {
      router.push("/login");
      return;
    }
    
    const newIsSaved = !isSaved;
    setIsSaved(newIsSaved);
    
    try {
      await toggleSaveEvent(Number(event.id), session.accessToken);
      if (newIsSaved) {
        trackEvent("save_event", { eventId: event.id });
      }
    } catch (err) {
      console.error(err);
      setIsSaved(!newIsSaved);
    }
  };

  const handleFollowOrganizer = async () => {
    if (!session?.accessToken) {
      router.push("/login");
      return;
    }
    
    const newIsFollowing = !isFollowing;
    const orgId = event.organizer || event.organizer_id;
    
    if (!orgId) return; // If we don't have the ID, we can't follow
    
    setIsFollowing(newIsFollowing);
    setFollowerCount(prev => newIsFollowing ? prev + 1 : Math.max(0, prev - 1));
    
    try {
      await toggleFollowOrganizer(Number(orgId), session.accessToken);
    } catch (err) {
      console.error(err);
      setIsFollowing(!newIsFollowing);
      setFollowerCount(prev => newIsFollowing ? Math.max(0, prev - 1) : prev + 1);
    }
  };

  const handleSendMessage = async () => {
    if (!messageText.trim()) return;
    setIsSendingMessage(true);
    try {
      const res = await fetch(`${API_URL}/events/${event.id}/message/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.accessToken}`
        },
        body: JSON.stringify({ message: messageText })
      });
      if (!res.ok) throw new Error('Failed to send message');
      toast.success("Message sent successfully!");
      setIsMessageModalOpen(false);
      setMessageText("");
    } catch (err) {
      toast.error("Failed to send message.");
    } finally {
      setIsSendingMessage(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-secondary/30">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-secondary/30">
        <h1 className="text-2xl font-bold text-foreground mb-4">Event Not Found</h1>
        <p className="text-muted-foreground mb-8">The event you are looking for does not exist or has been removed.</p>
        <Link href="/" className="px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition">
          Browse Events
        </Link>
      </div>
    );
  }

  const eventBaseUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/e/${event.slug || slug}`
    : `https://thecirclepass.com/e/${event.slug || slug}`;

  // Format dates
  const startDate = new Date(event.start_time);
  const endDate = new Date(event.end_time);
  
  const NG_TZ = 'Africa/Lagos';
  const dateStr = startDate.toLocaleDateString("en-US", { weekday: 'short', month: 'long', day: 'numeric', timeZone: NG_TZ });
  const timeStr = `${startDate.toLocaleTimeString("en-US", { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: NG_TZ })} - ${endDate.toLocaleTimeString("en-US", { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: NG_TZ })}`;

  const shareUrl = (src: string) => {
    try {
      const u = new URL(eventBaseUrl);
      if ((event as any).visibility === "PRIVATE" && accessCode) u.searchParams.set("access", accessCode);
      u.searchParams.set("src", src);
      return u.toString();
    } catch {
      const join = eventBaseUrl.includes("?") ? "&" : "?";
      return `${eventBaseUrl}${join}src=${src}`;
    }
  };
  const shareText = (url: string) => `${event.title} - ${dateStr}, ${timeStr}. Get tickets: ${url}`;
  const shareFlyerToApps = async (channel: string) => {
    const url = shareUrl(channel);
    const caption = shareText(url);
    trackEvent("share_click", { eventId: event.id, metadata: { channel } });
    const flyer = event.cover_image;
    const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (isMobile && flyer && typeof navigator !== "undefined" && "share" in navigator) {
      try {
        const res = await fetch(flyer);
        const blob = await res.blob();
        const ext = (blob.type || "image/jpeg").includes("png") ? "png" : "jpg";
        const file = new File([blob], `circlepass-flyer.${ext}`, { type: blob.type || "image/jpeg" });
        if ((navigator as any).canShare && (navigator as any).canShare({ files: [file] })) {
          await (navigator as any).share({ files: [file], text: caption, title: event.title });
          setIsShareOpen(false);
          return;
        }
      } catch {
        // fall through to desktop fallback
      }
    }
    try { await navigator.clipboard.writeText(caption); } catch {}
    if (flyer) {
      try {
        const a = document.createElement("a");
        a.href = flyer;
        a.download = `${(event.slug || "circlepass-event")}-flyer.jpg`;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch {}
    }
    setIsShareOpen(false);
    alert("Caption copied and flyer opened for download. Post it on Instagram or TikTok with the caption.");
  };

  const isEventEnded = new Date() > endDate;
  const isDraft = event.status === 'DRAFT';
  const cleanTierLabel = (ticket: any) => {
    const raw = ticket.tier && ticket.tier !== 'CUSTOM'
      ? ticket.tier.replace(/_/g, ' ')
      : (ticket.name || ticket.tier || 'TICKET');
    return String(raw).replace(/_/g, ' ').trim().toUpperCase();
  };

  // Find lowest price, and whether free and paid tiers are mixed
  const prices = event.ticket_types?.map((t: any) => Number(t.price) || 0) || [0];
  const lowestPrice = Math.min(...prices);
  const highestPrice = Math.max(...prices);
  const priceStr = highestPrice === 0
    ? "Free"
    : lowestPrice === 0
    ? "Free and paid tickets"
    : `From ₦${(lowestPrice / 100).toLocaleString()}`;

  if (event && event.requires_password && !passwordUnlocked) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md bg-card border border-border rounded-3xl p-8 shadow-sm text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
            <ShieldCheck className="w-7 h-7 text-primary" />
          </div>
          <h1 className="text-2xl font-extrabold text-foreground">This event is private</h1>
          <p className="text-sm text-muted-foreground">Enter the password from your invitation to view {event.title}.</p>
          <form onSubmit={handlePrivateUnlock} className="space-y-3 text-left">
            <input
              type="password"
              required
              value={privatePassword}
              onChange={(e) => setPrivatePassword(e.target.value)}
              placeholder="Event password"
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/20"
            />
            {privatePasswordError && (
              <p className="text-xs text-destructive">{privatePasswordError}</p>
            )}
            <button
              type="submit"
              disabled={verifyingPassword}
              className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {verifyingPassword ? "Checking..." : "Unlock event"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const flyerSrc = event.cover_image
    ? (String(event.cover_image).startsWith("http")
        ? String(event.cover_image).replace("http://localhost:", "http://127.0.0.1:")
        : `${getMediaBaseUrl()}${String(event.cover_image).startsWith("/media/") ? "" : (String(event.cover_image).startsWith("/") ? "/media" : "/media/")}${String(event.cover_image)}`)
    : "";
  const dayNum = startDate.toLocaleDateString("en-US", { day: "numeric", timeZone: "Africa/Lagos" });
  const monthShort = startDate.toLocaleDateString("en-US", { month: "short", timeZone: "Africa/Lagos" });
  const organizerId = event.organizer || event.organizer_id;
  const organizerInitials = String(event.organizer_name || "CP").trim().split(/\s+/).slice(0, 2).map((w: string) => w.charAt(0).toUpperCase()).join("") || "CP";
  const organizerLogoSrc = event.organizer_logo
    ? (String(event.organizer_logo).startsWith("http") ? String(event.organizer_logo) : `${getMediaBaseUrl()}${String(event.organizer_logo).startsWith("/") ? String(event.organizer_logo) : `/${String(event.organizer_logo)}`}`)
    : "";
  const venueTitle = event.is_online
    ? (event.meeting_platform ? `Online event · ${event.meeting_platform}` : "Online event")
    : (event.venue?.name || event.location_name || "Venue to be announced");
  const venueAddress = event.is_online
    ? "Joining link is sent to ticket holders"
    : [event.venue?.location, event.venue?.address, event.city, event.state].filter(Boolean).join(", ");
  const isTbaVenue = !event.is_online && (!event.venue?.name || /tba|to be announced/i.test(String(event.venue?.name || "")));
  const directionsUrl = event.venue?.latitude && event.venue?.longitude
    ? `https://www.google.com/maps/dir/?api=1&destination=${event.venue.latitude},${event.venue.longitude}`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([event.venue?.name, event.venue?.location].filter(Boolean).join(" "))}`;
  const mapEmbedQuery = event.venue?.latitude && event.venue?.longitude
    ? `${event.venue.latitude},${event.venue.longitude}`
    : [event.venue?.name, event.venue?.location].filter(Boolean).join(" ");

  const now = new Date();
  const formatSaleDate = (d: Date) => {
    const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
    const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
    return `${day}, ${time}`;
  };
  const formatNaira = (kobo: number) => `₦${(Number(kobo || 0) / 100).toLocaleString("en-NG")}`;
  const ticketName = (ticket: any) => {
    const typed = (ticket.name || "").trim();
    if (typed) return typed;
    const fallback = String(ticket.tier || "General admission").replace(/_/g, " ").toLowerCase();
    return fallback.charAt(0).toUpperCase() + fallback.slice(1);
  };

  const allTiers = event.ticket_types || [];
  const tierSoldOutBase = (ticket: any) => {
    const end = ticket.sale_end ? new Date(ticket.sale_end) : null;
    return Boolean(
      ticket.is_sold_out ||
      (end && now > end) ||
      (ticket.quantity > 0 && (ticket.quantity_sold ?? 0) >= ticket.quantity)
    );
  };
  const waitingForPrevious = (ticket: any) => {
    if (!ticket.sale_start_on_previous_sellout) return false;
    const oi = allTiers.findIndex((t: any) => t.id === ticket.id);
    if (oi <= 0) return false;
    return !tierSoldOutBase(allTiers[oi - 1]);
  };
  const tierIsSoldOut = (ticket: any) => {
    if (waitingForPrevious(ticket)) return false;
    return tierSoldOutBase(ticket);
  };
  const totalCapacity = allTiers.reduce((acc: number, t: any) => acc + (t.quantity || 0), 0) || 0;
  const totalSold = allTiers.reduce((acc: number, t: any) => acc + (t.quantity_sold || 0), 0) || 0;
  const isSoldOut = Boolean(allTiers.length > 0 && ((totalCapacity > 0 && totalSold >= totalCapacity) || allTiers.every((t: any) => tierIsSoldOut(t))));
  const availableTiers = allTiers.filter((t: any) => !tierIsSoldOut(t));
  const activeTiers = availableTiers.filter((t: any) => !t.sale_start || now >= new Date(t.sale_start));
  const upcomingTiers = availableTiers.filter((t: any) => t.sale_start && now < new Date(t.sale_start));
  const allNotStarted = !isSoldOut && availableTiers.length > 0 && activeTiers.length === 0 && upcomingTiers.length > 0;
  let headlineSaleText: string | null = null;
  if (!isSoldOut) {
    if (allNotStarted) {
      const earliestStart = upcomingTiers.map((t: any) => new Date(t.sale_start)).sort((a: Date, b: Date) => a.getTime() - b.getTime())[0];
      if (earliestStart) headlineSaleText = `Opens ${formatSaleDate(earliestStart)}`;
    } else if (activeTiers.length > 0) {
      const activeWithEnd = activeTiers
        .filter((t: any) => t.sale_end && now <= new Date(t.sale_end))
        .map((t: any) => new Date(t.sale_end))
        .sort((a: Date, b: Date) => a.getTime() - b.getTime());
      if (activeWithEnd.length > 0) headlineSaleText = `Closes ${formatSaleDate(activeWithEnd[0])}`;
    }
  }
  const waitlistEnabled = Boolean(event.waitlist_enabled);
  const isPast = now > endDate;
  const canSeeTier = (ticket: any) => {
    if (!ticket.is_private) return true;
    if (!accessGranted) return false;
    return accessAllowedIds === null || accessAllowedIds.includes(ticket.id);
  };
  const orderedTiers = [...allTiers].sort((a: any, b: any) => Number(tierIsSoldOut(a)) - Number(tierIsSoldOut(b)));
  const visibleTiers = orderedTiers.filter(canSeeTier);
  const hiddenPrivateCount = orderedTiers.length - visibleTiers.length;
  const anyTierAlmost = visibleTiers.some((ticket: any) => (
    !tierIsSoldOut(ticket) && ticket.quantity > 0 && (ticket.quantity_sold ?? 0) < ticket.quantity && (ticket.quantity_sold ?? 0) / ticket.quantity >= 0.8
  ));
  const isFreeEvent = lowestPrice === 0 && highestPrice === 0;

  const handleReportEvent = async () => {
    if (!session?.accessToken) {
      toast.error("Sign in to report an event.");
      router.push(`/login?callbackUrl=${encodeURIComponent(`/e/${event.slug || slug}`)}`);
      return;
    }
    if (typeof window !== "undefined" && !window.confirm("Report this event to CirclePass?")) return;
    try {
      const res = await fetch(`${API_URL}/support-tickets/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` },
        body: JSON.stringify({
          issue_type: "Event report",
          description: `Event reported from the event page: ${event.title} (${event.slug || slug}).`,
        }),
      });
      if (!res.ok) throw new Error("failed");
      toast.success("Report sent. Our team will check it.");
    } catch {
      toast.error("Could not send the report. Try again.");
    }
  };

  const renderCta = (extraClass = "") => {
    if (event.interest_list_enabled && !isPast) {
      return (
        <button type="button" className={`bt lg fw ${extraClass}`} onClick={() => { setInterestOpen(true); setInterestDone(false); setInterestError(""); }}>
          Join the interest list
        </button>
      );
    }
    if (event.sales_paused) {
      return <button type="button" className={`bt lg fw ${extraClass}`} disabled>Sales paused</button>;
    }
    if (isPast) {
      return <button type="button" className={`bt lg fw ${extraClass}`} disabled>This event has ended</button>;
    }
    if (isSoldOut && waitlistEnabled) {
      return <Link href={checkoutHref} className={`bt lg fw ${extraClass}`}>Join the sold out list</Link>;
    }
    if (isSoldOut) {
      return <button type="button" className={`bt lg fw ${extraClass}`} disabled>Sold out</button>;
    }
    if (allNotStarted) {
      return <button type="button" className={`bt lg fw ${extraClass}`} disabled>Sales yet to start</button>;
    }
    if (isDraft) {
      return <button type="button" className={`bt lg fw ${extraClass}`} disabled>Draft event</button>;
    }
    return (
      <Link href={checkoutHref} onClick={() => trackEvent("get_tickets_click", { eventId: event.id })} className={`bt lg fw ${extraClass}`}>
        {isFreeEvent ? "Get free ticket" : `Get tickets from ${formatNaira(lowestPrice)}`}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <div style={{ display: "none" }}>
        <QRCodeCanvas id="event-qr-code" value={`${shareUrl("qr")}`} size={512} level={"H"} includeMargin={true} />
      </div>

      <div className="epw" style={{ "--im": flyerSrc ? `url("${flyerSrc}")` : "linear-gradient(135deg,#5046e5,#2f2a8f)" } as React.CSSProperties}>
        <div className="w">
          <div className="ep">
            <div className="lf">
              <Link className="back" href="/events">
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
                All events
              </Link>
              <div className="fl mt8">
                <EventImage src={flyerSrc} alt={`${event.title} flyer`} fallbackText={event.title} sizes="(max-width: 1020px) 100vw, 440px" preload />
              </div>
              <div className="mt12">{renderCta("lb8")}</div>
              <div className="row wrap mt16" style={{ justifyContent: "center" }}>
                <button type="button" className="bt w2 s" aria-pressed={isSaved} onClick={handleSaveEvent}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={isSaved ? { fill: "var(--in)", stroke: "var(--in)" } : undefined}><path d="M12 20S4 15 4 9a4.300 4.300 0 0 1 8-2 4.300 4.300 0 0 1 8 2c0 6-8 11-8 11z" /></svg>
                  {isSaved ? "Saved" : "Save"}
                </button>
                <button type="button" className="bt w2 s" disabled={isDraft} onClick={() => { if (isDraft) { toast.error("Publish this event to share it"); return; } setIsShareOpen(true); }}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v7a1.500 1.500 0 0 0 1.500 1.500h11A1.500 1.500 0 0 0 19 19v-7" /></svg>
                  Share
                </button>
                <AddToCalendarButton event={event} />
              </div>
              {isDraft && <p className="mu sm mt12 c">This event is still a draft. Publish it in your organiser dashboard to share and sell tickets.</p>}
            </div>

            <div className="epm">
              {inviteToken && (
                <div className="bx tin mb16" style={{ padding: 16 }}>
                  {inviteInfo ? (
                    <p className="sm"><b>{inviteInfo.name}</b> invited you. {inviteInfo.remaining} of {inviteInfo.allowance} tickets left on this invitation.</p>
                  ) : inviteError ? (
                    <p className="sm" style={{ color: "var(--no)" }}>{inviteError}</p>
                  ) : (
                    <p className="sm mu">Checking your invitation…</p>
                  )}
                </div>
              )}
              {accessLabel && accessGranted && (
                <div className="bx tin mb16" style={{ padding: 16 }}>
                  <p className="sm">Private access unlocked: <b>{accessLabel}</b></p>
                </div>
              )}
              {accessError && (
                <div className="bx mb16" style={{ padding: 16, borderColor: "var(--no)" }}>
                  <p className="sm" style={{ color: "var(--no)" }}>{accessError}</p>
                </div>
              )}

              <h1>{event.title}</h1>
              {Array.isArray(event.tags) && event.tags.length > 0 && (
                <div className="row wrap g8 mt16">
                  {event.tags.map((tag: string) => <span key={tag} className="tag g">{tag}</span>)}
                </div>
              )}
              <Link href={`/organizers/${organizerId}`} className="row mt16" style={{ width: "fit-content" }}>
                <span className="av">
                  {organizerLogoSrc ? (
                    <EventImage src={organizerLogoSrc} alt={event.organizer_name} fallbackText={organizerInitials} sizes="46px" />
                  ) : organizerInitials}
                </span>
                <span>Hosted by <b className="b">{event.organizer_name}</b></span>
              </Link>

              <div className="g2 st mt24 fx2">
                <div className="fact">
                  <span className="dt">{monthShort}<b>{dayNum}</b></span>
                  <span className="gr">
                    <h4>{dateStr}</h4>
                    <p className="mu sm">{timeStr}</p>
                  </span>
                </div>
                {(!event.is_online && !isTbaVenue) ? (
                  <a className="fact" href={directionsUrl} target="_blank" rel="noopener noreferrer">
                    <span className="ic"><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.500" /></svg></span>
                    <span className="gr">
                      <h4>{venueTitle}</h4>
                      <p className="mu sm">{venueAddress || "Venue details"}</p>
                    </span>
                  </a>
                ) : (
                  <div className="fact">
                    <span className="ic"><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.500" /></svg></span>
                    <span className="gr">
                      <h4>{venueTitle}</h4>
                      <p className="mu sm">{venueAddress || (event.is_online ? "Online" : "Venue to be announced")}</p>
                    </span>
                  </div>
                )}
              </div>

              <EventCountdown targetDate={event.start_time} endDate={event.end_time} />

              <section className="tkp">
                <div className="row sb wrap">
                  <h2>{isPast ? "Tickets" : "Choose your ticket"}</h2>
                  {anyTierAlmost && !isPast && !isSoldOut && <span className="tag no">Almost sold out</span>}
                  {isSoldOut && !isPast && <span className="tag no">Sold out</span>}
                </div>
                <p className="mu sm mt4">
                  {isPast ? "This event has ended." : isSoldOut ? "Tickets for this event are sold out." : headlineSaleText || `${priceStr} · ${totalCapacity > 0 ? `${Math.max(0, totalCapacity - totalSold)} left` : "Tickets available"}`}
                </p>
                {visibleTiers.length > 0 ? (
                  <div className="col g8 mt12">
                    {visibleTiers.map((ticket: any) => {
                      const saleStart = ticket.sale_start ? new Date(ticket.sale_start) : null;
                      const saleEnd = ticket.sale_end ? new Date(ticket.sale_end) : null;
                      const waitingPrev = waitingForPrevious(ticket);
                      const isNotStarted = Boolean((saleStart && now < saleStart) || waitingPrev);
                      const soldOut = tierIsSoldOut(ticket);
                      const remaining = ticket.quantity > 0 ? Math.max(0, ticket.quantity - (ticket.quantity_sold ?? 0)) : null;
                      const canBuy = !soldOut && !isNotStarted && !isPast && !event.sales_paused && !event.interest_list_enabled && !isDraft;
                      const content = (
                        <>
                          <div className="a">
                            <h4 style={{ fontSize: 19 }}>{ticketName(ticket)}</h4>
                            {ticket.description && <p className="mu sm mt4">{ticket.description}</p>}
                            <div className="row wrap g8 mt8">
                              {soldOut && <span className="tag no">Sold out</span>}
                              {!soldOut && remaining !== null && remaining <= 10 && remaining > 0 && <span className="tag">Only {remaining} left</span>}
                              {!soldOut && waitingPrev && <span className="tag">Coming soon</span>}
                              {!soldOut && !waitingPrev && isNotStarted && saleStart && <span className="tag">Opens {formatSaleDate(saleStart)}</span>}
                              {!soldOut && !isNotStarted && saleEnd && <span className="tag">Closes {formatSaleDate(saleEnd)}</span>}
                              {ticket.is_private && <span className="tag">Private access</span>}
                            </div>
                          </div>
                          <div className="z">
                            <b className="b" style={{ fontSize: 20, letterSpacing: "-.02em" }}>{Number(ticket.price) === 0 ? "Free" : formatNaira(Number(ticket.price))}</b>
                          </div>
                        </>
                      );
                      return canBuy ? (
                        <Link key={ticket.id} href={checkoutHref} onClick={() => trackEvent("get_tickets_click", { eventId: event.id })} className="tkt tk7" aria-label={`Choose ${ticketName(ticket)}`}>
                          {content}
                        </Link>
                      ) : (
                        <button key={ticket.id} type="button" className="tkt tk7" disabled aria-label={`${ticketName(ticket)} unavailable`} style={{ opacity: soldOut ? 0.55 : 0.85 }}>
                          {content}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mu mt12">Ticket details are not available yet.</p>
                )}
                {hiddenPrivateCount > 0 && (
                  <div className="bx tin mt16 c" style={{ padding: 16 }}>
                    <p className="sm mu">
                      {hiddenPrivateCount === 1 ? "1 private ticket category is locked." : `${hiddenPrivateCount} private ticket categories are locked.`}
                    </p>
                    <button type="button" className="bt s mt12" onClick={() => { setAccessModalOpen(true); setAccessError(""); }}>
                      Enter access code
                    </button>
                  </div>
                )}
              </section>

              {event.description && event.description.trim() && (
                <div className="blk">
                  <h2>About</h2>
                  <p style={{ fontSize: 18, maxWidth: "62ch", whiteSpace: "pre-wrap" }}>{event.description}</p>
                  {(event.age_restriction || event.dress_code) && (
                    <div className="row wrap g8 mt16">
                      {event.age_restriction && String(event.age_restriction).trim().toLowerCase() !== "none" && <span className="tag g" style={{ fontSize: 14, padding: "6px 13px" }}>Age: {event.age_restriction}</span>}
                      {event.dress_code && String(event.dress_code).trim().toLowerCase() !== "none" && <span className="tag g" style={{ fontSize: 14, padding: "6px 13px" }}>Dress code: {event.dress_code}</span>}
                    </div>
                  )}
                </div>
              )}

              <EventMatchEntry slug={slug} />

              <EventExtrasSections slug={slug} />

              {Array.isArray((event as any).lineup_members) && (event as any).lineup_members.length > 0 && (
                <div className="blk">
                  <EventLineup members={(event as any).lineup_members} />
                </div>
              )}

              {event.lineup && !["none", "n/a", "no"].includes(String(event.lineup).trim().toLowerCase()) && (
                <div className="blk">
                  <h2>Line-up</h2>
                  <p style={{ whiteSpace: "pre-wrap", fontSize: 18 }}>{event.lineup}</p>
                </div>
              )}

              {event.whatsapp_group_link && (
                <div className="blk">
                  <div className="bx tin row mrow">
                    <span className="ic" style={{ width: 46, height: 46, borderRadius: 14, background: "#25D366", color: "#fff", display: "grid", placeItems: "center", flex: "none" }}>
                      <MessageCircle className="i" />
                    </span>
                    <span className="gr">
                      <h3>WhatsApp group</h3>
                      <p className="mu sm">Open to everybody</p>
                    </span>
                    <a className="bt w2 s" href={event.whatsapp_group_link} target="_blank" rel="noopener noreferrer">Join group</a>
                  </div>
                </div>
              )}

              {!event.is_online && !isTbaVenue && (
                <div className="blk">
                  <h2>Venue</h2>
                  <div className="bx" style={{ padding: 0, overflow: "hidden" }}>
                    <div className="row sb wrap" style={{ padding: 18 }}>
                      <div className="gr" style={{ minWidth: 200 }}>
                        <p className="b">{event.venue?.name}</p>
                        <p className="mu sm">{venueAddress}</p>
                      </div>
                      <a className="bt s" href={directionsUrl} target="_blank" rel="noopener noreferrer">Directions</a>
                    </div>
                    <iframe
                      title="Event venue map"
                      src={`https://www.google.com/maps?q=${encodeURIComponent(mapEmbedQuery)}&output=embed`}
                      style={{ width: "100%", height: 230, border: 0, display: "block" }}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                  </div>
                </div>
              )}

              {event?.id && (
                <div className="blk">
                  <EventGallery eventId={Number(event.id)} eventTitle={event.title} eventSlug={event.slug || slug} />
                </div>
              )}

              <div className="blk">
                <h2>Hosted by</h2>
                <div className="bx hb21">
                  <div className="row wrap">
                    <Link href={`/organizers/${organizerId}`} className="row gr" style={{ minWidth: 200 }}>
                      <span className="av">
                        {organizerLogoSrc ? (
                          <EventImage src={organizerLogoSrc} alt={event.organizer_name} fallbackText={organizerInitials} sizes="46px" />
                        ) : organizerInitials}
                      </span>
                      <span>
                        <h4>{event.organizer_name}</h4>
                        <p className="mu sm">{followerCount} {followerCount === 1 ? "follower" : "followers"}</p>
                        {Array.isArray(event.co_hosts) && event.co_hosts.length > 0 && (
                          <p className="mu sm">with {event.co_hosts.join(", ")}</p>
                        )}
                      </span>
                    </Link>
                    <div className="row wrap">
                      <button type="button" className="bt s" aria-pressed={isFollowing} onClick={handleFollowOrganizer}>
                        {isFollowing ? "Following" : "Follow"}
                      </button>
                      <button
                        type="button"
                        className="bt w2 s"
                        onClick={() => {
                          if (!session?.accessToken) {
                            toast.error("Please sign in to message the organiser.");
                            router.push(`/login?callbackUrl=${encodeURIComponent(`/e/${event.slug || slug}`)}`);
                            return;
                          }
                          setIsMessageModalOpen(true);
                        }}
                      >
                        Message
                      </button>
                    </div>
                  </div>
                  {(event.organizer_instagram || event.organizer_website) && (
                    <div className="row wrap mt16">
                      {event.organizer_instagram && (
                        <a className="ib o" aria-label="Organiser on Instagram" href={String(event.organizer_instagram).startsWith("http") ? event.organizer_instagram : `https://instagram.com/${String(event.organizer_instagram).replace(/^@/, "")}`} target="_blank" rel="noopener noreferrer">
                          <InstagramIcon className="i" />
                        </a>
                      )}
                      {event.organizer_website && (
                        <a className="ib o" aria-label="Organiser website" href={String(event.organizer_website).startsWith("http") ? event.organizer_website : `https://${event.organizer_website}`} target="_blank" rel="noopener noreferrer">
                          <LinkIcon className="i" />
                        </a>
                      )}
                    </div>
                  )}
                  <div className="row sb wrap mt16" style={{ borderTop: "1px solid var(--ln)", paddingTop: 14 }}>
                    <Link className="lk" href={`/organizers/${organizerId}`}>Open organiser page</Link>
                    <button type="button" className="lk" style={{ color: "var(--mu)" }} onClick={handleReportEvent}>Report this event</button>
                  </div>
                </div>
              </div>

              {recommendedEvents.length > 0 && (
                <div className="blk">
                  <h2>More events like this</h2>
                  <div className="g5">
                    {recommendedEvents.map((recEvent: any) => {
                      const recImage = recEvent.cover_image
                        ? (String(recEvent.cover_image).startsWith("http") ? String(recEvent.cover_image) : `${getMediaBaseUrl()}${String(recEvent.cover_image).startsWith("/media/") ? "" : "/media/"}${String(recEvent.cover_image)}`)
                        : "";
                      const recStart = recEvent.start_time ? new Date(recEvent.start_time) : null;
                      const recDate = recStart
                        ? `${recStart.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" })}, ${recStart.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" })}`
                        : "";
                      return (
                        <div className="ev e5" key={recEvent.id}>
                          <Link href={`/e/${recEvent.slug}`}>
                            <div className="fl">
                              <EventImage src={recImage} alt={`${recEvent.title} flyer`} fallbackText={recEvent.title} sizes="(max-width: 640px) 45vw, 230px" />
                            </div>
                            <h4>{recEvent.title}</h4>
                            <p className="mu">{recDate}</p>
                            <p className="mu">{recEvent.venue?.name || (recEvent.is_online ? "Online" : "Venue to be announced")}</p>
                          </Link>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {!isEventEnded && !event.sales_paused && !isDraft && !event.interest_list_enabled && (
        <div className="cp-mobile-buy">
          <div style={{ minWidth: 0 }}>
            <p className="sm mu">Tickets</p>
            <p className="b" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{priceStr}</p>
          </div>
          {isSoldOut && !waitlistEnabled ? (
            <span className="bt s" style={{ opacity: 0.55 }}>Sold out</span>
          ) : (
            <Link href={checkoutHref} className="bt s" onClick={() => trackEvent("get_tickets_click", { eventId: event.id })}>
              {isFreeEvent ? "Get free ticket" : "Get tickets"}
            </Link>
          )}
        </div>
      )}

      {isShareOpen && !isDraft && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Share event" onClick={() => setIsShareOpen(false)}>
          <div className="sh1 wd" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setIsShareOpen(false)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Share {event.title}</h2>
            <p className="mu sm mt8">Send the link, or share the flyer on your story.</p>
            <div className="col g8 mt16">
              <button type="button" className="bt w2 s fw" onClick={async () => {
                const url = shareUrl("copy");
                try { await navigator.clipboard.writeText(url); } catch {}
                trackEvent("share_click", { eventId: event.id, metadata: { channel: "copy" } });
                setIsShareOpen(false);
                toast.success("Link copied!");
              }}>Copy link</button>
              {typeof navigator !== "undefined" && "share" in navigator && (
                <button type="button" className="bt w2 s fw" onClick={async () => {
                  const url = shareUrl("native");
                  trackEvent("share_click", { eventId: event.id, metadata: { channel: "native" } });
                  try { await (navigator as any).share({ title: event.title, text: shareText(url), url }); setIsShareOpen(false); } catch {}
                }}>Share via phone</button>
              )}
              <div className="g2 st">
                <a className="bt w2 s fw" href={`https://wa.me/?text=${encodeURIComponent(shareText(shareUrl("whatsapp")))}`} onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "whatsapp" } })} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                <a className="bt w2 s fw" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText(shareUrl("x")))}`} onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "x" } })} target="_blank" rel="noopener noreferrer">X</a>
                <a className="bt w2 s fw" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl("facebook"))}`} onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "facebook" } })} target="_blank" rel="noopener noreferrer">Facebook</a>
                <a className="bt w2 s fw" href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl("telegram"))}&text=${encodeURIComponent(event.title)}`} onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "telegram" } })} target="_blank" rel="noopener noreferrer">Telegram</a>
                <a className="bt w2 s fw" href={`mailto:?subject=${encodeURIComponent(event.title)}&body=${encodeURIComponent(shareText(shareUrl("email")))}`} onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "email" } })}>Email</a>
                <button type="button" className="bt w2 s fw" onClick={() => shareFlyerToApps("instagram")}>Instagram story</button>
                <button type="button" className="bt w2 s fw" onClick={() => shareFlyerToApps("tiktok")}>TikTok story</button>
              </div>
              <div className="row wrap mt8">
                <Link href={`/organizer/events/${event.id}/qr-flyer`} className="bt tn s" onClick={() => setIsShareOpen(false)}>Place QR on flyer</Link>
                <button type="button" className="bt tn s" onClick={() => { trackEvent("share_click", { eventId: event.id, metadata: { channel: "qr" } }); downloadQRCode(); }}>Download QR code</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {accessModalOpen && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Private access" onClick={() => setAccessModalOpen(false)}>
          <div className="sh1" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setAccessModalOpen(false)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Private access</h2>
            <p className="mu sm mt8">Enter the access code from your invitation, or open the private link you were sent.</p>
            {(accessError || inviteError) && <p className="sm mt12" style={{ color: "var(--no)" }}>{accessError || inviteError}</p>}
            {inviteInfo && <p className="sm mt12">Invitation for <b>{inviteInfo.name}</b> ({inviteInfo.email}) · {inviteInfo.remaining} of {inviteInfo.allowance} tickets left</p>}
            {accessGranted && <p className="sm mt12" style={{ color: "var(--ok)" }}>Private access unlocked{accessLabel ? `: ${accessLabel}` : ""}.</p>}
            <form onSubmit={submitAccessCode} className="mt16">
              <label className="f">
                <span>Access code</span>
                <input className="in uppercase" type="text" value={accessInput} onChange={(e) => setAccessInput(e.target.value)} placeholder="Private access code" />
              </label>
              <button type="submit" className="bt mt16 fw" disabled={accessChecking}>{accessChecking ? "Checking…" : "Unlock tickets"}</button>
            </form>
          </div>
        </div>
      )}

      {interestOpen && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Join the interest list" onClick={() => setInterestOpen(false)}>
          <div className="sh1" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setInterestOpen(false)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Join the interest list</h2>
            <p className="mu sm mt8">Be first to know when tickets for {event.title} open.</p>
            {interestDone ? (
              <div className="c mt24">
                <p className="b">You are on the list!</p>
                <p className="mu sm mt8">We will email you as soon as tickets open.</p>
                <button type="button" className="bt mt16" onClick={() => setInterestOpen(false)}>Done</button>
              </div>
            ) : (
              <form onSubmit={submitInterest} className="col g12 mt16">
                {interestFields.includes("name") && (
                  <label className="f">
                    <span>Full name</span>
                    <input required className="in" type="text" value={interestForm.name} onChange={(e) => setInterestForm({ ...interestForm, name: e.target.value })} />
                  </label>
                )}
                <label className="f">
                  <span>Email address</span>
                  <input required className="in" type="email" value={interestForm.email} onChange={(e) => setInterestForm({ ...interestForm, email: e.target.value })} />
                </label>
                {interestFields.includes("phone") && (
                  <label className="f">
                    <span>Phone number</span>
                    <input required className="in" type="tel" value={interestForm.phone} onChange={(e) => setInterestForm({ ...interestForm, phone: e.target.value })} />
                  </label>
                )}
                {interestFields.includes("city") && (
                  <label className="f">
                    <span>City</span>
                    <input required className="in" type="text" value={interestForm.city} onChange={(e) => setInterestForm({ ...interestForm, city: e.target.value })} />
                  </label>
                )}
                {interestQuestions.map((q) => (
                  <label key={q} className="f">
                    <span>{q}</span>
                    <input className="in" type="text" value={interestForm.answers[q] || ""} onChange={(e) => setInterestForm({ ...interestForm, answers: { ...interestForm.answers, [q]: e.target.value } })} />
                  </label>
                ))}
                {interestError && <p className="sm" style={{ color: "var(--no)" }}>{interestError}</p>}
                <button type="submit" className="bt fw" disabled={interestSubmitting}>{interestSubmitting ? "Joining…" : "Join the list"}</button>
              </form>
            )}
          </div>
        </div>
      )}

      {isMessageModalOpen && (
        <div className="ov" role="dialog" aria-modal="true" aria-label="Message organiser" onClick={() => setIsMessageModalOpen(false)}>
          <div className="sh1" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setIsMessageModalOpen(false)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <h2>Message organiser</h2>
            <label className="f mt16">
              <span>Your message</span>
              <textarea className="in" placeholder="Type your message here..." value={messageText} onChange={(e) => setMessageText(e.target.value)} />
            </label>
            <button type="button" className="bt mt16 fw" onClick={handleSendMessage} disabled={isSendingMessage || !messageText.trim()}>
              {isSendingMessage ? "Sending…" : "Send message"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
