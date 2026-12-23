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
    return (
      <div className="flex items-center gap-2.5 p-3.5 sm:p-4 rounded-xl bg-muted border border-border text-muted-foreground">
        <span className="font-bold text-xs sm:text-sm">This event has ended</span>
      </div>
    );
  }

  if (timeLeft.isPast) {
    return (
      <div className="flex items-center gap-2.5 p-3.5 sm:p-4 rounded-xl bg-primary/10 border border-primary/20 text-primary">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary"></span>
        </span>
        <span className="font-bold text-xs sm:text-sm">Event has started or is Live!</span>
      </div>
    );
  }

  return (
    <div className="bg-secondary/40 border border-border/60 rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-primary" /> Starts in
        </span>

      </div>
      <div className="grid grid-cols-4 gap-2 sm:gap-3 text-center">
        <div className="bg-primary border border-primary/20 rounded-xl p-2.5 sm:p-3 shadow-sm transition-transform">
          <div className="text-xl sm:text-3xl font-black text-white tracking-tight">
            {String(timeLeft.days).padStart(2, '0')}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-white/80 uppercase tracking-wider mt-0.5">
            Days
          </div>
        </div>
        <div className="bg-primary border border-primary/20 rounded-xl p-2.5 sm:p-3 shadow-sm transition-transform">
          <div className="text-xl sm:text-3xl font-black text-white tracking-tight">
            {String(timeLeft.hours).padStart(2, '0')}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-white/80 uppercase tracking-wider mt-0.5">
            Hours
          </div>
        </div>
        <div className="bg-primary border border-primary/20 rounded-xl p-2.5 sm:p-3 shadow-sm transition-transform">
          <div className="text-xl sm:text-3xl font-black text-white tracking-tight">
            {String(timeLeft.minutes).padStart(2, '0')}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-white/80 uppercase tracking-wider mt-0.5">
            Minutes
          </div>
        </div>
        <div className="bg-primary border border-primary/20 rounded-xl p-2.5 sm:p-3 shadow-sm transition-transform">
          <div className="text-xl sm:text-3xl font-black text-white tracking-tight">
            {String(timeLeft.seconds).padStart(2, '0')}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-white/80 uppercase tracking-wider mt-0.5">
            Seconds
          </div>
        </div>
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

  return (
    <div className="min-h-screen bg-background">
      <div style={{ display: 'none' }}>
        <QRCodeCanvas 
          id="event-qr-code" 
          value={`${shareUrl('qr')}`}
          size={512} 
          level={"H"}
          includeMargin={true}
        />
      </div>
      {/* Hero Banner (Placeholder Image) */}
      <div className="relative w-full h-[70vh] lg:h-screen bg-muted overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent z-10" />
        {event.cover_image ? (
          <EventImage
            src={(() => {
              const img = event.cover_image;
              if (img.startsWith('http')) return img;
              // Django ImageField without request context returns "event_covers/..." instead of "/media/event_covers/..."
              const mediaPath = img.startsWith('/media/') ? img : (img.startsWith('/') ? `/media${img}` : `/media/${img}`);
              return `${getMediaBaseUrl()}${mediaPath}`;
            })()}
            alt={event.title}
            sizes="(max-width: 1024px) 100vw, 1200px"
            preload
            className="object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-muted text-muted-foreground text-sm font-medium">
            No flyer uploaded
          </div>
        )}
        <div className="absolute top-6 left-6 z-20">
          <button onClick={() => router.back()} className="flex items-center gap-2 px-4 py-2 bg-white/20 backdrop-blur-md rounded-full text-white hover:bg-white/30 transition text-sm font-medium">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-24 relative z-20 pb-32 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-8">
            <div className="bg-background rounded-2xl p-6 sm:p-8 shadow-sm border border-border">
              <div className="flex items-center justify-between mb-4">
                <span className="px-3 py-1 bg-primary/10 text-primary text-xs font-semibold rounded-full uppercase tracking-wider">
                  {event.category?.name || "Event"}
                </span>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={handleSaveEvent}
                    className="p-2 text-muted-foreground hover:bg-secondary hover:text-primary rounded-full transition"
                    title={isSaved ? "Unsave Event" : "Save Event"}
                  >
                    <Bookmark className={`w-5 h-5 ${isSaved ? "fill-primary text-primary" : ""}`} />
                  </button>
                  <AddToCalendarButton event={event} />
                  <div className="relative">
                    <button
                      onClick={() => {
                        if (isDraft) {
                          toast.error("Publish this event to share it");
                          return;
                        }
                        setIsShareOpen(!isShareOpen);
                      }}
                      disabled={isDraft}
                      className="p-2 text-muted-foreground hover:bg-secondary rounded-full transition disabled:opacity-40 disabled:cursor-not-allowed"
                      title={isDraft ? "Publish this event to share it" : "Share Event"}
                    >
                      <Share2 className="w-5 h-5" />
                    </button>
                    {isShareOpen && !isDraft && (
                      <div className="absolute right-0 mt-2 w-64 bg-background border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                        <button
                          onClick={async () => {
                            const url = shareUrl("copy");
                            try { await navigator.clipboard.writeText(url); } catch {}
                            trackEvent("share_click", { eventId: event.id, metadata: { channel: "copy" } });
                            setIsShareOpen(false);
                            toast.success("Link copied!");
                          }}
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <LinkIcon className="w-4 h-4 text-muted-foreground" /> Copy link
                        </button>
                        {typeof navigator !== "undefined" && "share" in navigator && (
                          <button
                            onClick={async () => {
                              const url = shareUrl("other");
                              trackEvent("share_click", { eventId: event.id, metadata: { channel: "native" } });
                              try {
                                await (navigator as any).share({
                                  title: event.title,
                                  text: shareText(url),
                                  url,
                                });
                                setIsShareOpen(false);
                              } catch {}
                            }}
                            className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                          >
                            <Share2 className="w-4 h-4 text-muted-foreground" /> Share via phone
                          </button>
                        )}
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(shareText(shareUrl("whatsapp")))}`}
                          onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "whatsapp" } })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <MessageCircle className="w-4 h-4 text-green-500" /> WhatsApp
                        </a>
                        <a
                          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText(shareUrl("x")))}`}
                          onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "x" } })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <span className="w-4 h-4 text-foreground font-black text-center leading-none">X</span> X
                        </a>
                        <a
                          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl("facebook"))}`}
                          onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "facebook" } })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <span className="w-4 h-4 text-blue-600 font-black text-center leading-none">f</span> Facebook
                        </a>
                        <a
                          href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl("telegram"))}&text=${encodeURIComponent(event.title)}`}
                          onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "telegram" } })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <span className="w-4 h-4 text-sky-500 font-black text-center leading-none">t</span> Telegram
                        </a>
                        <a
                          href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl("linkedin"))}`}
                          onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "linkedin" } })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <span className="w-4 h-4 text-blue-700 font-black text-center leading-none">in</span> LinkedIn
                        </a>
                        <a
                          href={`mailto:?subject=${encodeURIComponent(event.title)}&body=${encodeURIComponent(shareText(shareUrl("email")))}`}
                          onClick={() => trackEvent("share_click", { eventId: event.id, metadata: { channel: "email" } })}
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <LinkIcon className="w-4 h-4 text-muted-foreground" /> Email
                        </a>
                        <button
                          onClick={() => shareFlyerToApps("instagram")}
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <InstagramIcon className="w-4 h-4 text-pink-500" /> Instagram
                        </button>
                        <button
                          onClick={() => shareFlyerToApps("tiktok")}
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <Music2 className="w-4 h-4 text-foreground" /> TikTok
                        </button>
                        <div className="h-px bg-border my-1" />
                        <Link
                          href={`/organizer/events/${event.id}/qr-flyer`}
                          onClick={() => setIsShareOpen(false)}
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors"
                        >
                          <ImageIcon className="w-4 h-4 text-muted-foreground" /> Place QR code on flyer
                        </Link>
                        <button
                          onClick={() => {
                            trackEvent("share_click", { eventId: event.id, metadata: { channel: "qr" } });
                            downloadQRCode();
                          }}
                          className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors text-primary"
                        >
                          <QrCode className="w-4 h-4" /> Download QR code
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold text-foreground mb-4 leading-tight">
                {event.title}
              </h1>
              {Array.isArray(event.tags) && event.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-6">
                  {event.tags.map((tag: string) => (
                    <span key={tag} className="px-3 py-1 rounded-full bg-secondary text-foreground text-xs font-semibold border border-border">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-border">
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-secondary rounded-xl text-primary">
                    <Calendar className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">{dateStr}</h3>
                    <p className="text-sm text-muted-foreground">{timeStr}</p>
                  </div>
                </div>
                
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-secondary rounded-xl text-primary">
                    <MapPin className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">
                      {event.is_online ? (event.meeting_platform ? `Online event · ${event.meeting_platform}` : "Online event") : (event.location_name || "Physical Venue")}
                    </h3>
                    <p className="text-sm text-muted-foreground line-clamp-1 mb-1">
                      {event.is_online ? "Joining link is sent to ticket holders" : event.venue?.name || "Venue to be announced"}
                    </p>
                    {!event.is_online && event.venue?.name && !/tba|to be announced/i.test(event.venue.name) && (
                      <a
                        href={event.venue?.latitude && event.venue?.longitude
                          ? `https://www.google.com/maps/search/?api=1&query=${event.venue.latitude},${event.venue.longitude}`
                          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${event.venue.name} ${event.venue.location || ''}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        View on Google Maps
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {event.description && event.description.trim() && (
              <div className="bg-background rounded-2xl p-6 sm:p-8 shadow-sm border border-border">
                <h2 className="text-xl font-bold text-foreground mb-4">About This Event</h2>
                <div className="prose prose-sm sm:prose-base text-muted-foreground max-w-none whitespace-pre-wrap">
                  {event.description}
                </div>
              </div>
            )}

            {Array.isArray((event as any).lineup_members) && (event as any).lineup_members.length > 0 && (
              <EventLineup members={(event as any).lineup_members} />
            )}

            {/* Event Guidelines: Lineup, Age Restriction, Dress Code */}
            {(() => {
              const isValidValue = (val: any) => {
                if (!val) return false;
                const trimmed = String(val).trim().toLowerCase();
                return trimmed !== "" && trimmed !== "none" && trimmed !== "n/a" && trimmed !== "no";
              };

              const hasLineup = isValidValue(event.lineup);
              const hasAgeRestriction = isValidValue(event.age_restriction);
              const hasDressCode = isValidValue(event.dress_code);
              const hasCountdown = Boolean(event.start_time);

              if (!hasLineup && !hasAgeRestriction && !hasDressCode && !hasCountdown) return null;

              return (
                <div className="bg-background rounded-2xl p-6 sm:p-8 shadow-sm border border-border space-y-6">
                  <div>
                    <h2 className="text-xl font-bold text-foreground">
                      {hasLineup && !hasAgeRestriction && !hasDressCode
                        ? "Event Lineup"
                        : hasLineup
                        ? "Lineup & Event Details"
                        : (!hasLineup && !hasAgeRestriction && !hasDressCode)
                        ? "Event Countdown"
                        : "Event Guidelines & Details"}
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {hasLineup
                        ? "Performers, guidelines and attendee information"
                        : (!hasLineup && !hasAgeRestriction && !hasDressCode)
                        ? "Time remaining until the event begins"
                        : "Performers, guidelines and attendee information"}
                    </p>
                  </div>

                  {/* Event Countdown Timer (Days, Hours, Minutes, Seconds) */}
                  {hasCountdown && (
                    <EventCountdown targetDate={event.start_time} endDate={event.end_time} />
                  )}

                  {/* Lineup / Artists */}
                  {hasLineup && (
                    <div className="space-y-2.5">
                      <h3 className="font-semibold text-foreground text-sm flex items-center gap-2">
                        <Mic2 className="w-4 h-4 text-primary" /> Lineup / Artists
                      </h3>
                      <div className="bg-secondary/40 rounded-xl p-4 sm:p-5 border border-border/60">
                        <p className="whitespace-pre-wrap text-foreground font-medium text-sm sm:text-base leading-relaxed">
                          {event.lineup}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Guidelines Grid: Age Restriction & Dress Code */}
                  {(hasAgeRestriction || hasDressCode) && (
                    <div className="space-y-3 pt-2">
                      {hasLineup && (
                        <h3 className="font-semibold text-foreground text-sm flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-primary" /> Guidelines & Policies
                        </h3>
                      )}
                      <div className={`grid gap-3.5 ${hasAgeRestriction && hasDressCode ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                        {hasAgeRestriction && (
                          <div className="p-3.5 rounded-xl bg-secondary/40 border border-border/60 flex items-start gap-3">
                            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0 mt-0.5">
                              <ShieldAlert className="w-4 h-4" />
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Age Restriction</p>
                              <p className="font-bold text-foreground text-sm mt-0.5">{event.age_restriction}</p>
                            </div>
                          </div>
                        )}

                        {hasDressCode && (
                          <div className="p-3.5 rounded-xl bg-secondary/40 border border-border/60 flex items-start gap-3">
                            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0 mt-0.5">
                              <Shirt className="w-4 h-4" />
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Dress Code</p>
                              <p className="font-bold text-foreground text-sm mt-0.5">{event.dress_code}</p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

          </div>

          {/* Sticky Sidebar */}
          <div className="lg:col-span-1">
            <div className="sticky top-24">
              
              {/* Graphical Ticket Card */}
              <div className="bg-primary rounded-3xl p-1 relative overflow-hidden shadow-2xl transform transition-transform hover:-translate-y-2 hover:shadow-primary/30 mb-6">
                {/* Pop-out ticket cutouts */}
                <div className="absolute top-1/2 -left-4 w-8 h-8 bg-background rounded-full -translate-y-1/2 z-10" />
                <div className="absolute top-1/2 -right-4 w-8 h-8 bg-background rounded-full -translate-y-1/2 z-10" />
                
                <div className="bg-card h-full w-full rounded-[1.35rem] border border-border/50 relative overflow-hidden">
                  <div className="p-8 border-b-2 border-dashed border-border/60">
                    {(() => {
                      const now = new Date();
                      const formatSaleDate = (d: Date) => {
                        const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
                        const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
                        return `${day}, ${time}`;
                      };

                      const tiers = event.ticket_types || [];
                      const isTierSoldOutFn = (t: any) => {
                        const saleEnd = t.sale_end ? new Date(t.sale_end) : null;
                        const isSaleEnded = Boolean(saleEnd && now > saleEnd);
                        return Boolean(
                          t.is_sold_out ||
                            isSaleEnded ||
                            (t.quantity > 0 && (t.quantity_sold ?? 0) >= t.quantity)
                        );
                      };

                      const totalCapacity = tiers.reduce((acc: number, t: any) => acc + (t.quantity || 0), 0) || 0;
                      const totalSold = tiers.reduce((acc: number, t: any) => acc + (t.quantity_sold || 0), 0) || 0;
                      const isSoldOut = Boolean(
                        tiers.length > 0 &&
                          ((totalCapacity > 0 && totalSold >= totalCapacity) ||
                            tiers.every((t: any) => isTierSoldOutFn(t)))
                      );

                      const availableTiers = tiers.filter((t: any) => !isTierSoldOutFn(t));
                      const activeTiers = availableTiers.filter(
                        (t: any) => !t.sale_start || now >= new Date(t.sale_start)
                      );
                      const upcomingTiers = availableTiers.filter(
                        (t: any) => t.sale_start && now < new Date(t.sale_start)
                      );
                      const allNotStarted =
                        !isSoldOut && availableTiers.length > 0 && activeTiers.length === 0 && upcomingTiers.length > 0;

                      // Determine headline sale window label under priceStr
                      let headlineSaleText: string | null = null;
                      if (!isSoldOut) {
                        if (allNotStarted) {
                          const earliestStart = upcomingTiers
                            .map((t: any) => new Date(t.sale_start))
                            .sort((a: Date, b: Date) => a.getTime() - b.getTime())[0];
                          if (earliestStart) {
                            headlineSaleText = `Opens ${formatSaleDate(earliestStart)}`;
                          }
                        } else if (activeTiers.length > 0) {
                          const activeWithEnd = activeTiers
                            .filter((t: any) => t.sale_end && now <= new Date(t.sale_end))
                            .map((t: any) => new Date(t.sale_end))
                            .sort((a: Date, b: Date) => a.getTime() - b.getTime());
                          if (activeWithEnd.length > 0) {
                            headlineSaleText = `Closes ${formatSaleDate(activeWithEnd[0])}`;
                          }
                        }
                      }

                      const waitlistEnabled = Boolean(event.waitlist_enabled);
                      const isPast = now > new Date(event.end_time);

                      return (
                        <>
                          <div className="text-center mb-4">
                            <p className="text-sm font-bold text-primary uppercase tracking-widest mb-1">{isEventEnded ? "Event Ended" : "Tickets"}</p>
                            <p className="text-4xl font-black text-foreground">{priceStr}</p>
                            {headlineSaleText && (
                              <p className="text-xs font-semibold text-muted-foreground mt-1.5">
                                {headlineSaleText}
                              </p>
                            )}
                          </div>

                          {event.interest_list_enabled && !isPast ? (
                            <button
                              type="button"
                              onClick={() => { setInterestOpen(true); setInterestDone(false); setInterestError(""); }}
                              className="w-full py-4 bg-primary text-primary-foreground rounded-xl font-bold text-lg hover:bg-primary/90 transition shadow-[0_4px_14px_0_rgba(99,102,241,0.39)] flex items-center justify-center gap-2 relative overflow-hidden group"
                            >
                              <Ticket className="w-5 h-5 relative z-10" />
                              <span className="relative z-10">Join the interest list</span>
                            </button>
                          ) : event.sales_paused ? (
                            <button 
                              disabled
                              className="w-full py-4 bg-muted text-muted-foreground rounded-xl font-bold text-lg cursor-not-allowed flex items-center justify-center gap-2"
                            >
                              <span className="relative z-10">Sales Paused</span>
                            </button>
                          ) : isSoldOut && !isPast && waitlistEnabled ? (
                            <Link 
                              href={checkoutHref}
                              className="w-full py-4 bg-orange-500 text-white rounded-xl font-bold text-lg hover:bg-orange-600 transition shadow-[0_4px_14px_0_rgba(249,115,22,0.39)] flex items-center justify-center gap-2 relative overflow-hidden group"
                            >
                              <Ticket className="w-5 h-5 relative z-10" />
                              <span className="relative z-10">Join the sold out list</span>
                            </Link>
                          ) : isPast ? (
                            <button 
                              disabled
                              className="w-full py-4 bg-muted text-muted-foreground rounded-xl font-bold text-lg cursor-not-allowed flex items-center justify-center gap-2"
                            >
                              <span className="relative z-10">This event has ended</span>
                            </button>
                          ) : isSoldOut ? (
                            <button 
                              disabled
                              className="w-full py-4 bg-muted text-muted-foreground rounded-xl font-bold text-lg cursor-not-allowed flex items-center justify-center gap-2"
                            >
                              <span className="relative z-10">Sold Out</span>
                            </button>
                          ) : allNotStarted ? (
                            <button 
                              disabled
                              className="w-full py-4 bg-muted text-muted-foreground rounded-xl font-bold text-lg cursor-not-allowed flex items-center justify-center gap-2"
                            >
                              <span className="relative z-10">Sales Yet to Start</span>
                            </button>
                          ) : (
                            <Link 
                              href={checkoutHref}
                              onClick={() => trackEvent("get_tickets_click", { eventId: event.id })}
                              className="w-full py-4 bg-primary text-primary-foreground rounded-xl font-bold text-lg hover:bg-primary/90 transition shadow-[0_4px_14px_0_rgba(99,102,241,0.39)] flex items-center justify-center gap-2 relative overflow-hidden group"
                            >
                              <div className="absolute inset-0 w-full h-full bg-white/20 scale-x-0 group-hover:scale-x-100 origin-left transition-transform duration-300" />
                              <Ticket className="w-5 h-5 relative z-10" />
                              <span className="relative z-10">Get Tickets</span>
                            </Link>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  
                  <div className="p-6 bg-secondary/30">
                    <h3 className="font-bold text-foreground text-sm uppercase tracking-wider mb-3 flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-primary" />
                      Available Tiers
                    </h3>
                    <div className="space-y-4">
                      {(() => {
                        const now = new Date();
                        const formatSaleDate = (d: Date) => {
                          const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
                          const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
                          return `${day}, ${time}`;
                        };
                        const originalTiers = event.ticket_types || [];
                        const tierSoldOutOnly = (t: any) => {
                          const end = t.sale_end ? new Date(t.sale_end) : null;
                          return Boolean(
                            t.is_sold_out ||
                              (end && now > end) ||
                              (t.quantity > 0 && (t.quantity_sold ?? 0) >= t.quantity)
                          );
                        };
                        const waitingForPrevious = (ticket: any) => {
                          if (!ticket.sale_start_on_previous_sellout) return false;
                          const oi = originalTiers.findIndex((t: any) => t.id === ticket.id);
                          if (oi <= 0) return false;
                          const prev = originalTiers[oi - 1];
                          return !tierSoldOutOnly(prev);
                        };
                        const tierIsSoldOut = (ticket: any) => {
                          if (waitingForPrevious(ticket)) return false;
                          return tierSoldOutOnly(ticket);
                        };
                        // Tiers still on sale first (in their normal order), sold-out tiers last.
                        const canSeeTier = (t: any) => {
                          if (!t.is_private) return true;
                          if (!accessGranted) return false;
                          return accessAllowedIds === null || accessAllowedIds.includes(t.id);
                        };
                        const orderedTiers = [...(event.ticket_types || [])].sort((a: any, b: any) => {
                          const aSold = tierIsSoldOut(a) ? 1 : 0;
                          const bSold = tierIsSoldOut(b) ? 1 : 0;
                          return aSold - bSold;
                        });
                        const visibleTiers = orderedTiers.filter(canSeeTier);
                        const hiddenPrivateCount = orderedTiers.length - visibleTiers.length;
                        return (
                          <div className="space-y-4">
                            {visibleTiers.map((ticket: any) => {
                          const saleStart = ticket.sale_start ? new Date(ticket.sale_start) : null;
                          const saleEnd = ticket.sale_end ? new Date(ticket.sale_end) : null;
                          const waitingPrev = waitingForPrevious(ticket);
                          const isNotStarted = Boolean((saleStart && now < saleStart) || waitingPrev);
                          const isTierSoldOut = tierIsSoldOut(ticket);
                          const almostSoldOut = Boolean(
                            !isTierSoldOut &&
                            ticket.quantity > 0 &&
                            (ticket.quantity_sold ?? 0) < ticket.quantity &&
                            (ticket.quantity_sold ?? 0) / ticket.quantity >= 0.8
                          );

                          return (
                            <div key={ticket.id} className={`flex flex-col gap-1 pb-3 border-b border-border/50 last:border-0 last:pb-0 ${isTierSoldOut ? "opacity-50" : ""}`}>
                              <div className="flex items-center justify-between text-sm">
                                <div className="flex items-center gap-2">
                                  <span className={`font-bold ${isTierSoldOut ? "text-muted-foreground line-through" : "text-foreground"}`}>{cleanTierLabel(ticket)}</span>
                                  {isTierSoldOut && (
                                    <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-destructive/10 text-destructive rounded-full">
                                      Sold out
                                    </span>
                                  )}
                                  {almostSoldOut && (
                                    <span className="almost-sold-out-pill">Almost sold out</span>
                                  )}
                                </div>
                                <span className={`font-bold ${isTierSoldOut ? "text-muted-foreground line-through" : "text-primary"}`}>
                                  {ticket.price === 0 ? "Free" : `₦${(ticket.price / 100).toLocaleString()}`}
                                </span>
                              </div>
                              {!isTierSoldOut && waitingPrev && (
                                <span className="tier-pill self-start mt-1">Coming soon</span>
                              )}
                              {!isTierSoldOut && !waitingPrev && isNotStarted && saleStart && (
                                <span className="tier-pill self-start mt-1">
                                  Opens {formatSaleDate(saleStart)}
                                </span>
                              )}
                              {!isTierSoldOut && !isNotStarted && saleEnd && (
                                <span className="tier-pill self-start mt-1">
                                  Closes {formatSaleDate(saleEnd)}
                                </span>
                              )}
                              {ticket.description && (
                                <p className="text-xs text-muted-foreground line-clamp-2">{ticket.description}</p>
                              )}
                              {ticket.is_private && (
                                <span className="inline-flex items-center gap-1 self-start text-[10px] font-bold text-primary">
                                  <ShieldCheck className="w-3 h-3" /> Private access
                                </span>
                              )}
                            </div>
                          );
                        })}
                            {hiddenPrivateCount > 0 && (
                              <div className="rounded-xl border border-dashed border-primary/30 bg-primary/5 p-3 text-center space-y-2">
                                <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                                  <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                                  {hiddenPrivateCount === 1
                                    ? "1 private ticket category is locked"
                                    : `${hiddenPrivateCount} private ticket categories are locked`}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => { setAccessModalOpen(true); setAccessError(""); }}
                                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90"
                                >
                                  Enter access code
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              {!event.is_online && event.venue && !/^\s*(tba|to be announced)?\s*$/i.test(String(event.venue?.name || "")) && !/tba|to be announced/i.test(String(event.venue?.name || "")) && (
                <div className="bg-background rounded-2xl border border-border overflow-hidden">
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground">Venue Location</p>
                      <p className="text-sm text-muted-foreground truncate">
                        {[event.venue?.name, event.venue?.location].filter(Boolean).join(", ")}
                      </p>
                    </div>
                    <a
                      href={event.venue?.latitude && event.venue?.longitude
                        ? `https://www.google.com/maps/dir/?api=1&destination=${event.venue.latitude},${event.venue.longitude}`
                        : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([event.venue?.name, event.venue?.location].filter(Boolean).join(" "))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold px-4 py-2 rounded-lg bg-primary text-primary-foreground shrink-0"
                    >
                      <MapPin className="w-4 h-4" /> Get directions
                    </a>
                  </div>
                  <iframe
                    title="Event venue map"
                    src={`https://www.google.com/maps?q=${encodeURIComponent(event.venue?.latitude && event.venue?.longitude ? `${event.venue.latitude},${event.venue.longitude}` : [event.venue?.name, event.venue?.location].filter(Boolean).join(" "))}&output=embed`}
                    width="100%"
                    height="200"
                    style={{ border: 0 }}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              )}

              {event?.id && (
                <EventGallery eventId={Number(event.id)} eventTitle={event.title} eventSlug={event.slug || slug} />
              )}

              <div className="p-5 bg-secondary/50 rounded-2xl border border-border/50 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <Link href={`/organizers/${event.organizer || event.organizer_id}`} className="flex items-center gap-4 min-w-0 group cursor-pointer">
                    <div className="w-12 h-12 bg-muted rounded-full overflow-hidden shrink-0 relative group-hover:ring-2 ring-primary transition-all">
                      {event.organizer_logo ? (
                        <EventImage src={event.organizer_logo} alt={event.organizer_name} sizes="48px" className="object-cover" fallbackText="" />
                      ) : (
                        <span className="flex items-center justify-center w-full h-full bg-primary/15 text-primary font-bold text-sm">
                          {String(event.organizer_name || "CP").trim().split(/\s+/).slice(0, 2).map((w: string) => w.charAt(0).toUpperCase()).join("")}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground mb-0.5">Hosted by</p>
                      <p className="font-bold text-foreground line-clamp-1 group-hover:text-primary transition-colors">{event.organizer_name}</p>
                      {Array.isArray(event.co_hosts) && event.co_hosts.length > 0 && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                          with {event.co_hosts.join(', ')}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                        {followerCount} follower{followerCount !== 1 ? 's' : ''}
                      </p>
                    </div>
                  </Link>
                  <div className="flex flex-col gap-2 shrink-0">
                    <button
                      onClick={handleFollowOrganizer}
                      className={`w-full px-4 py-1.5 rounded-lg text-xs font-bold transition ${isFollowing ? 'bg-secondary-foreground/10 text-foreground' : 'bg-foreground text-background hover:bg-foreground/90'}`}
                    >
                      {isFollowing ? "Following" : "Follow"}
                    </button>
                    <Link href={`/organizers/${event.organizer || event.organizer_id}`} className="w-full text-center px-4 py-1.5 rounded-lg text-xs font-bold border border-border hover:bg-muted transition text-foreground">
                      View Profile
                    </Link>
                  </div>
                </div>

                <div className="pt-3 border-t border-border/50 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-2">
                    {event.organizer_instagram && (
                      <a href={event.organizer_instagram.startsWith('http') ? event.organizer_instagram : `https://instagram.com/${event.organizer_instagram}`} target="_blank" rel="noopener noreferrer" className="p-1.5 text-muted-foreground hover:text-pink-500 hover:bg-secondary rounded-full transition">
                        <InstagramIcon className="w-4 h-4" />
                      </a>
                    )}
                    {event.organizer_website && (
                      <a href={event.organizer_website.startsWith('http') ? event.organizer_website : `https://${event.organizer_website}`} target="_blank" rel="noopener noreferrer" className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-full transition">
                        <LinkIcon className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                  <button 
                    onClick={() => {
                      if (!session?.accessToken) {
                        toast.error("Please login to message the organiser.");
                        router.push("/login");
                        return;
                      }
                      setIsMessageModalOpen(true);
                    }}
                    className="text-xs font-semibold text-primary hover:underline flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> Message directly
                  </button>
                </div>
              </div>

              {event.whatsapp_group_link && (
                <a 
                  href={event.whatsapp_group_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 p-4 bg-[#25D366]/10 border border-[#25D366]/20 rounded-2xl flex items-center justify-between group hover:bg-[#25D366]/20 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-foreground">Join Event WhatsApp Group</p>
                      <p className="text-xs text-muted-foreground">Connect with other attendees</p>
                    </div>
                  </div>
                </a>
              )}
            </div>
          </div>

        </div>

        {/* You may also like section */}
        <div className="pt-12 mt-12 border-t border-border">
          <h2 className="text-2xl font-bold text-foreground mb-6">You may also like</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {recommendedEvents.length > 0 ? (
              recommendedEvents.map((recEvent) => {
                const recImage = recEvent.cover_image 
                  ? (recEvent.cover_image.startsWith('http') 
                      ? recEvent.cover_image 
                      : `${getMediaBaseUrl()}${recEvent.cover_image.startsWith('/media/') ? '' : '/media/'}${recEvent.cover_image}`)
                  : null;

                return (
                  <Link key={recEvent.id} href={`/e/${recEvent.slug}`} className="group bg-card border border-border rounded-2xl overflow-hidden hover:shadow-lg transition-all">
                    <div className="h-40 bg-muted relative flex items-center justify-center overflow-hidden">
                      <EventImage
                        src={recImage}
                        alt={recEvent.title}
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    </div>
                    <div className="p-4">
                      <h3 className="font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1">{recEvent.title}</h3>
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-1">{recEvent.venue?.name || (recEvent.is_online ? "Online Event" : "TBA")}</p>
                    </div>
                  </Link>
                );
              })
            ) : (
              <p className="text-muted-foreground col-span-full">No other events right now.</p>
            )}
          </div>
        </div>

      </div>

      {/* Sticky mobile purchase bar */}
      {!isEventEnded && !event.sales_paused && !isDraft && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-background/95 backdrop-blur border-t border-border px-4 py-3 flex items-center justify-between gap-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Tickets</p>
            <p className="text-base font-extrabold text-foreground truncate">{priceStr}</p>
          </div>
          {event.interest_list_enabled ? (
            <button
              type="button"
              onClick={() => { setInterestOpen(true); setInterestDone(false); setInterestError(""); }}
              className="shrink-0 px-6 py-3 bg-primary text-primary-foreground rounded-xl font-bold text-sm hover:bg-primary/90 transition shadow-md"
            >
              Join interest list
            </button>
          ) : (
            <Link
              href={checkoutHref}
              className="shrink-0 px-6 py-3 bg-primary text-primary-foreground rounded-xl font-bold text-sm hover:bg-primary/90 transition shadow-md"
            >
              Get Tickets
            </Link>
          )}
        </div>
      )}

      {/* Private access modal (Part 4 item 51) */}
      {accessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-background rounded-2xl p-6 w-full max-w-md shadow-xl border border-border">
            <div className="flex items-start justify-between gap-4 mb-3">
              <div>
                <h3 className="text-xl font-bold text-foreground flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-primary" /> Private access
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Enter the access code from your invitation, or open the private link you were sent.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccessModalOpen(false)}
                className="text-muted-foreground hover:text-foreground p-1"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            {(accessError || inviteError) && (
              <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2 mb-3">
                {accessError || inviteError}
              </p>
            )}
            {inviteInfo && (
              <p className="text-sm text-foreground bg-secondary border border-border rounded-lg px-3 py-2 mb-3">
                Invitation for <strong>{inviteInfo.name}</strong> ({inviteInfo.email}) · {inviteInfo.remaining} of {inviteInfo.allowance} tickets left
              </p>
            )}
            {accessGranted && (
              <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-3">
                Private access unlocked{accessLabel ? `: ${accessLabel}` : ""}.
              </p>
            )}
            <form onSubmit={submitAccessCode} className="space-y-3">
              <input
                type="text"
                value={accessInput}
                onChange={(e) => setAccessInput(e.target.value)}
                placeholder="Private access code"
                className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/20 uppercase"
              />
              <button
                type="submit"
                disabled={accessChecking}
                className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {accessChecking ? "Checking..." : "Unlock tickets"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Interest list modal (Part 4 item 47) */}
      {interestOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-background rounded-2xl p-6 w-full max-w-md shadow-xl border border-border max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="text-xl font-bold text-foreground">Join the interest list</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Be first to know when tickets for {event.title} open.
                </p>
              </div>
              <button type="button" onClick={() => setInterestOpen(false)} className="text-muted-foreground hover:text-foreground p-1" aria-label="Close">
                ✕
              </button>
            </div>
            {interestDone ? (
              <div className="text-center py-6 space-y-3">
                <p className="text-3xl">🎉</p>
                <p className="font-bold text-foreground">You're on the list!</p>
                <p className="text-sm text-muted-foreground">We'll email you as soon as tickets open.</p>
                <button type="button" onClick={() => setInterestOpen(false)} className="mt-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-xl font-bold text-sm">
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitInterest} className="space-y-3">
                {interestFields.includes("name") && (
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Full name</label>
                    <input required type="text" value={interestForm.name}
                      onChange={(e) => setInterestForm({ ...interestForm, name: e.target.value })}
                      className="w-full border border-border rounded-lg p-2.5 bg-background text-foreground outline-none" />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Email address</label>
                  <input required type="email" value={interestForm.email}
                    onChange={(e) => setInterestForm({ ...interestForm, email: e.target.value })}
                    className="w-full border border-border rounded-lg p-2.5 bg-background text-foreground outline-none" />
                </div>
                {interestFields.includes("phone") && (
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">Phone number</label>
                    <input required type="tel" value={interestForm.phone}
                      onChange={(e) => setInterestForm({ ...interestForm, phone: e.target.value })}
                      className="w-full border border-border rounded-lg p-2.5 bg-background text-foreground outline-none" />
                  </div>
                )}
                {interestFields.includes("city") && (
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">City</label>
                    <input required type="text" value={interestForm.city}
                      onChange={(e) => setInterestForm({ ...interestForm, city: e.target.value })}
                      className="w-full border border-border rounded-lg p-2.5 bg-background text-foreground outline-none" />
                  </div>
                )}
                {interestQuestions.map((q) => (
                  <div key={q}>
                    <label className="block text-sm font-medium text-foreground mb-1">{q}</label>
                    <input type="text" value={interestForm.answers[q] || ""}
                      onChange={(e) => setInterestForm({ ...interestForm, answers: { ...interestForm.answers, [q]: e.target.value } })}
                      className="w-full border border-border rounded-lg p-2.5 bg-background text-foreground outline-none" />
                  </div>
                ))}
                {interestError && <p className="text-sm text-red-600">{interestError}</p>}
                <button type="submit" disabled={interestSubmitting}
                  className="w-full py-3 bg-primary text-primary-foreground rounded-xl font-bold hover:bg-primary/90 transition disabled:opacity-60">
                  {interestSubmitting ? "Joining..." : "Join the list"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Message Organizer Modal */}
      {isMessageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-background rounded-2xl p-6 w-full max-w-md shadow-xl border border-border">
            <h3 className="text-xl font-bold mb-4 flex items-center gap-2 text-foreground">
              <MessageCircle className="w-5 h-5 text-primary" /> Message Organiser
            </h3>
            <textarea
              className="w-full bg-secondary text-foreground p-3 rounded-xl border border-border focus:border-primary focus:ring-1 focus:ring-primary outline-none transition min-h-[120px] mb-4 resize-none"
              placeholder="Type your message here..."
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
            />
            <div className="flex justify-end gap-3">
              <button 
                onClick={() => setIsMessageModalOpen(false)}
                className="px-4 py-2 text-sm font-medium hover:bg-secondary text-foreground rounded-lg transition"
              >
                Cancel
              </button>
              <button 
                onClick={handleSendMessage}
                disabled={isSendingMessage || !messageText.trim()}
                className="px-4 py-2 bg-primary text-primary-foreground text-sm font-bold rounded-lg hover:bg-primary/90 transition disabled:opacity-50"
              >
                {isSendingMessage ? "Sending..." : "Send Message"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


