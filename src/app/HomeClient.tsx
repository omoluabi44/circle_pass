"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { getPublicEvents, getCategories } from "@/lib/api/events";
import { toggleSaveEvent } from "@/lib/api/engagement";
import { API_URL } from "@/lib/api/config";
import { EventImage } from "@/components/ui/EventImage";
import toast from "react-hot-toast";

type HomeEvent = {
  id: number;
  slug: string;
  title: string;
  dateLabel: string;
  venue: string;
  priceLabel: string;
  image: string;
  pageViews: number;
  isLive: boolean;
  soldOut: boolean;
  almostSoldOut: boolean;
};

const CATEGORY_IMAGES: Record<string, string> = {
  music: "/media/c-music.jpg",
  comedy: "/media/c-comedy.jpg",
  sports: "/media/c-sports.jpg",
  festivals: "/media/c-festivals.jpg",
  nightlife: "/media/c-nightlife.jpg",
  tech: "/media/c-tech.jpg",
  conference: "/media/c-community.jpg",
  seminar: "/media/c-arts.jpg",
};

const PLACARDS = [
  { href: "/features", bg: "#5046e5", fg: "#fff", icon: "calendar", title: "Any kind of event", text: "Parties, concerts, conferences & awards" },
  { href: "/pricing", bg: "#e6e4ff", fg: "#100e24", icon: "wallet", title: "Get paid instantly", text: "Withdraw any time" },
  { href: "/events", bg: "#5046e5", fg: "#fff", icon: "ticket", title: "Find your next event", text: "Every event, by date" },
  { href: "/coming-soon", bg: "#100e24", fg: "#fff", icon: "vote", title: "Vote for your favourite", text: "Awards, contests & polls" },
  { href: "/features#f-community", bg: "#e6e4ff", fg: "#100e24", icon: "heart", title: "Going alone? Meet people first", text: "With Circle Match" },
  { href: "/how-it-works", bg: "#5046e5", fg: "#fff", icon: "phone", title: "Your ticket, on your phone", text: "Open it. Scan. Walk in" },
  { href: "/features#f-community", bg: "#e6e4ff", fg: "#100e24", icon: "image", title: "Relive every moment", text: "Photos from everybody" },
  { href: "/organizer/events/create", bg: "#100e24", fg: "#fff", icon: "plus", title: "Sell tickets in minutes", text: "Free to start" },
];

const KINDS = [
  {
    id: "parties",
    label: "Parties",
    title: "Fill the room",
    text: "Club nights, birthdays, day parties & comedy.",
    points: ["Tables, VIP & group tickets", "Promoters who earn on each sale", "A page that matches your flyer", "Photos from everybody after"],
    cta: "Create a party",
    href: "/organizer/events/create",
  },
  {
    id: "concerts",
    label: "Concerts",
    title: "Sell out the show",
    text: "Concerts, festivals & live shows.",
    points: ["A pre-sale list before tickets open", "Early bird, Regular & VIP", "A waitlist for when it sells out", "Fast scanning, even without internet"],
    cta: "Create a concert",
    href: "/organizer/events/create",
  },
  {
    id: "conferences",
    label: "Conferences",
    title: "Run every room",
    text: "Summits, seminars, classes & tech events.",
    points: ["Programme, speakers & workshops", "Live questions on the big screen", "Name badges & certificates", "People meet by what they do"],
    cta: "Create a conference",
    href: "/organizer/events/create",
  },
  {
    id: "community",
    label: "Community",
    title: "Keep them coming back",
    text: "Run clubs, meetups, sports & faith events.",
    points: ["Same link for every date", "See who really shows up", "Rewards for regular attendees", "Photos from everybody after"],
    cta: "Create an event",
    href: "/organizer/events/create",
  },
  {
    id: "awards",
    label: "Awards",
    title: "Let the audience vote",
    text: "Awards, pageants & contests, with a page for every nominee.",
    points: ["Free or paid voting", "A page & link for every nominee", "Live results on the big screen", "Withdraw while voting is open"],
    cta: "Voting is coming",
    href: "/coming-soon",
  },
];

const WHY = [
  {
    title: "Your Own Organiser Page",
    text: "Your name, logo & domain, with all your events in one place.",
    cta: "Get your page",
    href: "/organizer",
    previewTitle: "Your organiser page",
    previewText: "Your name, logo & all your events in one place.",
    previewLines: ["Your own page & link", "Followers get new event emails", "Works on any phone"],
  },
  {
    title: "Voting That Pays",
    text: "Run awards, pageants & polls. Withdraw while voting is still open.",
    cta: "Create a vote",
    href: "/coming-soon",
    previewTitle: "Voting is coming",
    previewText: "Awards, pageants & polls with a page for every nominee.",
    previewLines: ["Paid or free voting", "Nominee pages & flyers", "Withdraw while voting is on"],
  },
  {
    title: "Get Paid Instantly",
    text: "Your ticket money is ready after each sale. No 24-hour wait.",
    cta: "See pricing",
    href: "/pricing",
    previewTitle: "Your money is ready",
    previewText: "Ticket money is available after each sale.",
    previewLines: ["Withdraw whenever you want", "No monthly fee", "5% only on paid tickets"],
  },
  {
    title: "A Door That Never Stops",
    text: "Scan any ticket, badge or invitation without internet, or let people check themselves in.",
    cta: "See how it works",
    href: "/how-it-works",
    previewTitle: "PassControl",
    previewText: "Checked in. No internet needed.",
    previewLines: ["Scan with any phone", "One ticket cannot enter twice", "Syncs when back online"],
  },
  {
    title: "Know What Sells",
    text: "See what is working while there is still time, and get a full report after.",
    cta: "Create an event",
    href: "/organizer/events/create",
    previewTitle: "Event Insights",
    previewText: "Visits, sales, sources and check-ins in one place.",
    previewLines: ["See where buyers came from", "Best time to post", "Download attendees & orders"],
  },
];

const FAQS = [
  { q: "What is CirclePass?", a: "An event technology platform for every kind of event: parties, concerts, conferences & awards. Find events, get tickets & vote. Organisers create, sell, run & grow in one place." },
  { q: "How do I get my ticket?", a: "It comes to your email as soon as you pay. Free tickets are issued straight away. You can also open it any time under My tickets or Find my ticket." },
  { q: "How much does CirclePass charge?", a: "Free events are free. Paid tickets carry 5% and paid votes & nominations 7%, with payment processing included. The organiser chooses who pays." },
  { q: "How do I vote?", a: "Voting, nominations and paid votes are coming in the next release. Leave your email on the Voting is coming page and we will tell you when it opens." },
  { q: "Does my event need approval?", a: "No. Events are screened automatically for safety, but you can publish your event and share it straight away." },
];

const ICONS: Record<string, React.ReactNode> = {
  calendar: <><rect x="34" y="60" width="120" height="120" rx="22" /><path d="M34 92h120M66 44v32M122 44v32" /></>,
  wallet: <><rect x="34" y="66" width="132" height="104" rx="22" /><path d="M34 98h132M126 138h22" /></>,
  ticket: <><path d="M30 80h140v34a18 18 0 0 0 0 36v34H30v-34a18 18 0 0 0 0-36z" /><path d="M118 80v104" /></>,
  vote: <><path d="M34 150v34a14 14 0 0 0 14 14h104a14 14 0 0 0 14-14v-34M64 116l26 26 50-58" /><path d="M34 150h132" /></>,
  heart: <><path d="M100 184s-68-38-68-88a36 36 0 0 1 68-16 36 36 0 0 1 68 16c0 50-68 88-68 88z" /></>,
  phone: <><rect x="56" y="36" width="88" height="168" rx="22" /><path d="M86 190h28M78 108l18 18 32-36" /></>,
  image: <><rect x="30" y="54" width="140" height="112" rx="22" /><circle cx="74" cy="92" r="12" /><path d="M36 150l42-34 34 26 26-18 40 32" /></>,
  plus: <><path d="M100 52v116M42 110h116" /></>,
};

function processImageUrl(raw?: string | null) {
  if (!raw) return "";
  if (raw.includes("circlepass-files-223784796667")) return "";
  let imageUrl = raw;
  if (imageUrl.startsWith("http://localhost:")) imageUrl = imageUrl.replace("http://localhost:", "http://127.0.0.1:");
  else if (imageUrl.startsWith("/")) return imageUrl;
  else if (!imageUrl.startsWith("http")) {
    const base = process.env.NEXT_PUBLIC_API_URL?.replace("/api", "") || "https://api.thecirclepass.com";
    imageUrl = `${base}/media/${imageUrl}`;
  }
  return imageUrl;
}

function mapEvent(e: any): HomeEvent {
  const start = new Date(e.start_time);
  const end = new Date(e.end_time || e.start_time);
  const tiers = Array.isArray(e.ticket_types) ? e.ticket_types : [];
  const prices = tiers.map((t: any) => Number(t.price) || 0);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 0;
  const capacity = tiers.reduce((sum: number, t: any) => sum + (Number(t.quantity) || 0), 0);
  const sold = tiers.reduce((sum: number, t: any) => sum + (Number(t.quantity_sold) || 0), 0);
  const now = Date.now();
  return {
    id: Number(e.id),
    slug: e.slug || String(e.id),
    title: e.title || "Untitled event",
    dateLabel: `${start.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "Africa/Lagos" })}, ${start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" }).replace(/\s+/g, " ")}`,
    venue: e.venue?.name || e.venue_name || e.location_name || e.city || (e.is_online ? "Online" : "Venue to be announced"),
    priceLabel: !prices.length || maxPrice === 0 ? "Free" : `From ₦${(minPrice / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`,
    image: processImageUrl(e.cover_image),
    pageViews: Number(e.page_views) || 0,
    isLive: start.getTime() <= now && end.getTime() > now,
    soldOut: capacity > 0 && sold >= capacity,
    almostSoldOut: capacity > 0 && sold > 0 && sold < capacity && sold / capacity >= 0.8,
  };
}

export function HomeClient() {
  const router = useRouter();
  const { data: session } = useSession();
  const [categories, setCategories] = useState<Array<{ name: string; slug: string }>>([]);
  const [trending, setTrending] = useState<HomeEvent[]>([]);
  const [allEvents, setAllEvents] = useState<Array<HomeEvent & { rawId: number }>>([]);
  const [galleryItems, setGalleryItems] = useState<Array<{ url: string; slug: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<number, boolean>>({});

  const [kind, setKind] = useState(KINDS[0].id);
  const [kindPaused, setKindPaused] = useState(false);
  const kindTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [whyIndex, setWhyIndex] = useState(0);
  const [whyPaused, setWhyPaused] = useState(false);
  const whyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartX = useRef<number | null>(null);

  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const [trendingData, allData, cats] = await Promise.all([
          getPublicEvents({ ordering: "trending", public: "true" }),
          getPublicEvents(),
          getCategories().catch(() => []),
        ]);
        if (cancelled) return;
        const now = Date.now();
        const trendingList = (Array.isArray(trendingData) ? trendingData : (trendingData.results || []))
          .filter((e: any) => new Date(e.end_time || e.start_time).getTime() > now)
          .map(mapEvent)
          .sort((a: HomeEvent, b: HomeEvent) => b.pageViews - a.pageViews || b.id - a.id);
        const allList = (Array.isArray(allData) ? allData : (allData.results || []))
          .filter((e: any) => new Date(e.end_time || e.start_time).getTime() > now)
          .map((e: any) => ({ ...mapEvent(e), rawId: Number(e.id) }));
        setTrending(trendingList.slice(0, 8));
        setAllEvents(allList);
        const catList = (Array.isArray(cats) ? cats : (cats.results || []))
          .map((c: any) => ({ name: c.name, slug: c.slug || String(c.name).toLowerCase() }))
          .filter((c: { name: string; slug: string }) => c.name && c.slug);
        setCategories(catList);

        // Load real gallery photos from a handful of public events, if any.
        const gallerySources = allList.slice(0, 6);
        const galleryResults = await Promise.allSettled(
          gallerySources.map(async (event: HomeEvent & { rawId: number }) => {
            const res = await fetch(`${API_URL}/events/${event.rawId}/gallery/`, { cache: "no-store" });
            if (!res.ok) return [];
            const data = await res.json();
            const items = Array.isArray(data.items) ? data.items : [];
            return items
              .filter((item: any) => item && (item.thumbnail_url || item.media_url))
              .slice(0, 2)
              .map((item: any) => ({ url: processImageUrl(item.thumbnail_url || item.media_url), slug: event.slug, title: event.title }));
          })
        );
        if (cancelled) return;
        const photos: Array<{ url: string; slug: string; title: string }> = [];
        galleryResults.forEach((result) => {
          if (result.status === "fulfilled" && Array.isArray(result.value)) photos.push(...result.value);
        });
        setGalleryItems(photos.filter((item) => item.url).slice(0, 6));
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (!token) { setSavedIds({}); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/saved-events/`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.results || []);
        const map: Record<number, boolean> = {};
        list.forEach((row: any) => {
          const id = row?.event?.id ?? row?.event;
          if (id) map[Number(id)] = true;
        });
        if (!cancelled) setSavedIds(map);
      } catch {
        // ignore
      }
    })();
    return () => { cancelled = true; };
  }, [session]);

  // "One platform" auto-rotating tabs.
  useEffect(() => {
    if (kindPaused) return;
    const timer = setInterval(() => {
      setKind((current) => {
        const idx = KINDS.findIndex((item) => item.id === current);
        return KINDS[(idx + 1) % KINDS.length].id;
      });
    }, 2600);
    return () => clearInterval(timer);
  }, [kindPaused]);

  const pickKind = (id: string) => {
    setKind(id);
    setKindPaused(true);
    if (kindTimeoutRef.current) clearTimeout(kindTimeoutRef.current);
    kindTimeoutRef.current = setTimeout(() => setKindPaused(false), 9000);
  };

  // "Why CirclePass" auto-rotating carousel.
  useEffect(() => {
    if (whyPaused) return;
    const timer = setInterval(() => {
      setWhyIndex((current) => (current + 1) % WHY.length);
    }, 2600);
    return () => clearInterval(timer);
  }, [whyPaused]);

  const pickWhy = (index: number) => {
    setWhyIndex((index + WHY.length) % WHY.length);
    setWhyPaused(true);
    if (whyTimeoutRef.current) clearTimeout(whyTimeoutRef.current);
    whyTimeoutRef.current = setTimeout(() => setWhyPaused(false), 9000);
  };

  useEffect(() => () => {
    if (kindTimeoutRef.current) clearTimeout(kindTimeoutRef.current);
    if (whyTimeoutRef.current) clearTimeout(whyTimeoutRef.current);
  }, []);

  const activeKind = KINDS.find((item) => item.id === kind) || KINDS[0];
  const activeWhy = WHY[whyIndex];

  const handleToggleSave = async (event: React.MouseEvent, eventId: number) => {
    event.preventDefault();
    event.stopPropagation();
    const token = (session as any)?.accessToken;
    if (!token) {
      router.push(`/login?callbackUrl=${encodeURIComponent("/")}`);
      return;
    }
    try {
      const res: any = await toggleSaveEvent(eventId, token);
      const nowSaved = res?.saved !== undefined ? Boolean(res.saved) : !savedIds[eventId];
      setSavedIds((prev) => ({ ...prev, [eventId]: nowSaved }));
      toast.success(nowSaved ? "Event saved." : "Event removed from saved.");
    } catch (err: any) {
      toast.error(err?.message || "Could not save this event.");
    }
  };

  const trendingCount = trending.length;

  return (
    <>
      <section className="hero">
        <div className="w">
          <h1><span>Your Pass to the</span><span>Next Experience</span></h1>
          <p className="lead">
            Parties, concerts, conferences &amp; awards.<br />Find yours, or run your own.
          </p>
          <div className="row wrap" style={{ justifyContent: "center" }}>
            <Link className="bt lg" href="/events">Find events</Link>
            <Link className="bt w2 lg" href="/organizer/events/create">Create an event</Link>
          </div>
        </div>
        <div className="whl w20">
          <div className="sp">
            {[...PLACARDS, PLACARDS[0]].map((card, index) => (
              <Link
                key={`${card.title}-${index}`}
                href={card.href}
                style={{ transform: `rotate(${-108 + index * 9}deg)` }}
                aria-label={`${card.title}. ${card.text}`}
              >
                <div className="fl" style={{ background: card.bg, color: card.fg }}>
                  <i className="sl20" style={{ background: "rgba(255,255,255,.45)" }} />
                  <span className="lg20" style={{ color: card.fg }}>
                    <span className="row" style={{ gap: 5 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={card.fg === "#fff" ? "/logo-white.svg" : "/logo-indigo.svg"} alt="" style={{ width: 20, height: 20 }} />
                      <span className="lw" style={{ color: card.fg }}>CirclePass</span>
                    </span>
                  </span>
                  <div style={{ position: "absolute", inset: 0, padding: "24% 10% 8%", display: "flex", flexDirection: "column", justifyContent: "space-between", alignItems: "center", textAlign: "center" }}>
                    <svg viewBox="0 0 200 200" style={{ width: "78%", maxWidth: 190, flex: "none", fill: "none", stroke: card.fg, strokeWidth: 10, strokeLinecap: "round", strokeLinejoin: "round", opacity: 0.92 }} aria-hidden="true">
                      {ICONS[card.icon]}
                    </svg>
                    <div>
                      <b style={{ display: "block", fontSize: "clamp(15px,1.5vw,20px)", lineHeight: 1.15, letterSpacing: "-.025em" }}>{card.title}</b>
                      <span style={{ display: "block", fontSize: 12.5, opacity: 0.78, marginTop: 4, lineHeight: 1.3 }}>{card.text}</span>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {categories.length > 0 && (
        <section className="w sec" style={{ paddingBottom: 0 }}>
          <div className="hd" style={{ marginBottom: 26 }}>
            <h2>What sparks your interest?</h2>
          </div>
          <div className="c5">
            {categories.map((category) => (
              <Link
                key={category.slug}
                href={`/events?category=${encodeURIComponent(category.slug)}`}
                style={{ position: "relative", aspectRatio: "16 / 9.6", borderRadius: 24, overflow: "hidden", background: "#100e24", display: "block", textAlign: "left", color: "#fff" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={CATEGORY_IMAGES[category.slug] || "/media/c-community.jpg"} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                <span style={{ position: "absolute", left: 16, bottom: 14, zIndex: 1, fontWeight: 600, fontSize: 17, textShadow: "0 2px 12px rgba(16,14,36,.65)" }}>{category.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!loading && !loadError && trending.length > 0 && (
        <section className="sec w">
          <div className="hd" style={{ marginBottom: 26 }}>
            <h2>Trending events</h2>
          </div>
          {trending.length === 1 ? (
            <>
              <Link href={`/e/${trending[0].slug}`} className="one17">
                <div className="fl">
                  <EventImage src={trending[0].image} alt={`${trending[0].title} flyer`} fallbackText={trending[0].title} sizes="(max-width: 640px) 100vw, 300px" />
                </div>
                <div>
                  <h3>{trending[0].title}</h3>
                  <p className="mu mt8">{trending[0].dateLabel}<br />{trending[0].venue}</p>
                  <p className="b mt8">{trending[0].soldOut ? "Sold out" : trending[0].priceLabel}</p>
                  <span className="bt mt16">{trending[0].soldOut ? "View event" : "Get tickets"}</span>
                </div>
              </Link>
              <p className="c mt32">
                <Link className="lk" href="/events">
                  See all events
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </Link>
              </p>
            </>
          ) : (
            <>
              <div className={trending.length === 2 ? "two17" : `fewg n${Math.min(trendingCount, 4)}`}>
                {trending.map((event) => (
                  <div className="ev e5" key={event.id}>
                    <button
                      type="button"
                      className={`hrt ${savedIds[event.id] ? "on" : ""}`}
                      aria-label={savedIds[event.id] ? `Remove ${event.title} from saved` : `Save ${event.title}`}
                      aria-pressed={!!savedIds[event.id]}
                      onClick={(clickEvent) => handleToggleSave(clickEvent, event.id)}
                    >
                      <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S4 15 4 9a4.300 4.300 0 0 1 8-2 4.300 4.300 0 0 1 8 2c0 6-8 11-8 11z" /></svg>
                    </button>
                    <Link href={`/e/${event.slug}`}>
                      <div className="fl">
                        <EventImage src={event.image} alt={`${event.title} flyer`} fallbackText={event.title} sizes="(max-width: 640px) 45vw, 300px" />
                        {event.isLive && <span className="etg">Happening now</span>}
                        {event.almostSoldOut && !event.isLive && !event.soldOut && <span className="etg">Almost sold out</span>}
                      </div>
                      <h4>{event.title}</h4>
                      <p className="mu">{event.dateLabel}</p>
                      <p className="mu">{event.venue}</p>
                      <p className="pr">{event.soldOut ? "Sold out" : event.priceLabel}</p>
                    </Link>
                  </div>
                ))}
              </div>
              <p className="c mt32">
                <Link className="lk" href="/events">
                  See all events
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </Link>
              </p>
            </>
          )}
        </section>
      )}

      {loadError && (
        <section className="w sec">
          <div className="bx tin c" style={{ padding: 40 }}>
            <h3>We could not load events right now.</h3>
            <p className="mu mt8">Check your connection and try again.</p>
            <button type="button" className="bt mt16" onClick={() => window.location.reload()}>Try again</button>
          </div>
        </section>
      )}

      <section className="w vs23">
        <div className="vid">
          <video muted loop playsInline autoPlay preload="metadata" poster="/media/hall.jpg" aria-label="Moments from CirclePass events">
            <source src="/media/hero-phone.mp4" media="(max-width:640px)" type="video/mp4" />
            <source src="/media/hero-computer.mp4" type="video/mp4" />
          </video>
        </div>
      </section>

      <section className="w sec k13" id="k13">
        <div className="hd">
          <h2 className="say s24">One platform. Every kind of event.</h2>
          <p className="lead">The page, the tools &amp; the words change to fit.</p>
        </div>
        <div className="scx kt13" role="tablist">
          {KINDS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={kind === item.id}
              className={`ch ${kind === item.id ? "on" : ""}`}
              onClick={() => pickKind(item.id)}
            >
              <i />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <div
          className="ks21"
          onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }}
          onTouchEnd={(event) => {
            if (touchStartX.current === null) return;
            const delta = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(delta) < 40) return;
            const idx = KINDS.findIndex((item) => item.id === kind);
            pickKind(KINDS[(idx + (delta < 0 ? 1 : -1) + KINDS.length) % KINDS.length].id);
          }}
        >
          <div className="kb13 kn21 on" role="tabpanel" aria-label={activeKind.label}>
            <div className="kx13">
              <h3>{activeKind.title}</h3>
              <p className="mu mt8">{activeKind.text}</p>
              <ul>
                {activeKind.points.map((point) => (
                  <li key={point}>
                    <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                    {point}
                  </li>
                ))}
              </ul>
              <Link className="bt" href={activeKind.href}>{activeKind.cta}</Link>
            </div>
            <div className="kv13">
              <div className="scr" style={{ maxWidth: 420 }}>
                <div className="row sb">
                  <span className="tag">CirclePass</span>
                  <span className="tag">{activeKind.label}</span>
                </div>
                <h3 className="mt16">{activeKind.title}</h3>
                <p className="mu sm mt8">{activeKind.text}</p>
                <div className="col g8 mt16">
                  {activeKind.points.slice(0, 3).map((point) => (
                    <div key={point} className="row sb" style={{ borderBottom: "1px solid var(--ln)", paddingBottom: 8 }}>
                      <span className="sm">{point}</span>
                      <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 18, height: 18, color: "var(--in)" }}><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="dial d8" id="dial8" tabIndex={-1}>
        <div className="dst">
          <div className="w din">
            <div className="dtx">
              <h2>Why CirclePass?</h2>
              <div className="dd8">
                {WHY.map((reason, index) => (
                  <button
                    key={reason.title}
                    type="button"
                    aria-label={reason.title}
                    className={whyIndex === index ? "on" : ""}
                    aria-pressed={whyIndex === index}
                    onClick={() => pickWhy(index)}
                  >
                    <b />
                  </button>
                ))}
              </div>
              <div className="dls">
                {WHY.map((reason, index) => (
                  <div key={reason.title} className={`dl ${whyIndex === index ? "on" : ""}`}>
                    <button type="button" aria-expanded={whyIndex === index} onClick={() => pickWhy(index)}>
                      <h3>{reason.title}</h3>
                    </button>
                    <div className="dbd">
                      <div>
                        <p className="lead mu">{reason.text}</p>
                        <Link className="bt mt16" href={reason.href}>{reason.cta}</Link>
                      </div>
                    </div>
                    <span className="dln"><b /></span>
                  </div>
                ))}
              </div>
            </div>

            <div
              className="dvw"
              onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }}
              onTouchEnd={(event) => {
                if (touchStartX.current === null) return;
                const delta = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
                touchStartX.current = null;
                if (Math.abs(delta) < 40) return;
                pickWhy(whyIndex + (delta < 0 ? 1 : -1));
              }}
            >
              <svg className="dring" viewBox="0 0 600 600" aria-hidden="true">
                <circle cx="300" cy="300" r="205" className="dc" />
                <g className="drt" style={{ transform: `rotate(${whyIndex * 72}deg)` }}>
                  <path className={`ds ${whyIndex === 0 ? "on" : ""}`} d="M528.973 156.922A270 270 0 0 1 528.973 443.078" />
                  <path className={`ds ${whyIndex === 1 ? "on" : ""}`} d="M506.832 473.553A270 270 0 0 1 234.681 561.98" />
                  <path className={`ds ${whyIndex === 2 ? "on" : ""}`} d="M198.856 550.34A270 270 0 0 1 30.658 318.834" />
                  <path className={`ds ${whyIndex === 3 ? "on" : ""}`} d="M30.658 281.166A270 270 0 0 1 198.856 49.66" />
                  <path className={`ds ${whyIndex === 4 ? "on" : ""}`} d="M234.681 38.02A270 270 0 0 1 506.832 126.447" />
                </g>
              </svg>
              <div className="dscs">
                {WHY.map((reason, index) => (
                  <div
                    key={reason.title}
                    className={`dsc ${whyIndex === index ? "on" : ""}`}
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest("a,button")) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      pickWhy(index + (event.clientX - rect.left > rect.width / 2 ? 1 : -1));
                    }}
                  >
                    <div className="scr">
                      <div className="row sb">
                        <span className="tag">CirclePass</span>
                        <span className="av" style={{ width: 44, height: 44, borderRadius: 14, background: "var(--in)", color: "#fff" }}>
                          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                        </span>
                      </div>
                      <h3 className="mt16">{reason.previewTitle}</h3>
                      <p className="mu sm mt8">{reason.previewText}</p>
                      <div className="col g8 mt16">
                        {reason.previewLines.map((line) => (
                          <div key={line} className="row" style={{ borderBottom: "1px solid var(--ln)", paddingBottom: 8 }}>
                            <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 18, height: 18, color: "var(--in)" }}><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                            <span className="sm">{line}</span>
                          </div>
                        ))}
                      </div>
                      <Link className="bt s mt24" href={reason.href}>{reason.cta}</Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="cirs">
          <div className="w two" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", alignItems: "center", gap: "clamp(24px,5vw,80px)" }}>
            <div className="cirt">
              <h2>Going alone?<br />Meet people first.</h2>
              <p className="lead mt16">Circle Match introduces you to people going to the same event. Chat before the day, then find each other at the venue.</p>
              <div className="mt24">
                <Link className="bt wh lg" href="/features#f-community">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8.6" cy="12" r="6.6" /><circle cx="15.4" cy="12" r="6.6" /><path d="M12 6.35a6.6 6.6 0 0 1 0 11.3 6.6 6.6 0 0 1 0-11.3z" fill="currentColor" stroke="none" /></svg>
                  See how it works
                </Link>
              </div>
            </div>
            <div className="rd20" aria-hidden="true">
              <i /><i /><i /><i className="swp" />
              <span className="me">Y</span>
              <span className="ot">?</span>
              <b>Meet at the venue</b>
            </div>
          </div>
        </div>
      </section>

      {galleryItems.length > 0 && (
        <section className="w">
          <div className="hd">
            <h2>Straight from our events</h2>
            <p className="lead">After the event, everybody adds their photos &amp; videos in one place.</p>
          </div>
          <div className="gal">
            {galleryItems.map((item, index) => (
              <div key={`${item.url}-${index}`}>
                <Link href={`/e/${item.slug}/gallery`} className="in3" aria-label={`Photos from ${item.title}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.url} alt={`Photo from ${item.title}`} loading="lazy" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="w sec">
        <div className="hd">
          <h2>Simple pricing. No surprises.</h2>
          <p className="lead">Payment processing is included. You choose who pays the fee.</p>
        </div>
        <div className="g3 fee">
          <div><p>5%</p><span>on tickets</span></div>
          <div><p>7%</p><span>on votes &amp; nominations</span></div>
          <div><p>Free</p><span>when it is free</span></div>
        </div>
        <p className="c mt24">
          <Link className="bt mt16" href="/pricing">See what you keep</Link>
        </p>
      </section>

      <section className="w" style={{ paddingBottom: "clamp(56px,7vw,110px)", maxWidth: 900 }}>
        <div className="hd">
          <h2>FAQs</h2>
        </div>
        <div className="ac">
          {FAQS.map((faq, index) => (
            <div key={faq.q} className={openFaq === index ? "on" : ""}>
              <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}>
                {faq.q}
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </button>
              {openFaq === index && <p>{faq.a}</p>}
            </div>
          ))}
        </div>
        <p className="c mt24">
          <Link className="lk" href="/help">
            See all FAQs
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        </p>
      </section>
    </>
  );
}
