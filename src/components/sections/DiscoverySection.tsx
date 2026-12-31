"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { MapPin, Calendar, Bookmark, LayoutGrid, CalendarDays } from "lucide-react";
import { EventImage } from "@/components/ui/EventImage";
import { NIGERIAN_STATES } from "@/app/events/EventSearchBar";
import { useSession } from "@/context/AuthContext";
import { toggleSaveEvent } from "@/lib/api/engagement";
import { toast } from "react-hot-toast";

interface DiscoverySectionProps {
  limit?: number;
  searchParams?: Record<string, string>;
}

const CATEGORIES = [
  "ALL",
  "MUSIC",
  "COMEDY",
  "SPORTS",
  "FESTIVALS",
  "NIGHTLIFE",
  "TECH",
  "CONFERENCE",
  "SEMINAR"
];

function formatPrice(ticketTypes: any[] | undefined): string {
  if (!ticketTypes || ticketTypes.length === 0) return "Free";
  const prices: number[] = ticketTypes.map((t: any) => Number(t.price) || 0);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  if (maxPrice === 0) return "Free";
  if (minPrice === 0) return "Free and paid tickets";
  return `From ₦${(minPrice / 100).toLocaleString()}`;
}

export function DiscoverySection({ limit, searchParams }: DiscoverySectionProps) {
  const catParam = searchParams?.category?.toUpperCase();
  const qParam = (searchParams?.q || "").trim();
  const locationParam = (searchParams?.location || "any").toLowerCase();
  const dateParam = (searchParams?.date || "any").toLowerCase();
  const tabParam = (searchParams?.tab || "").toLowerCase();
  const tagParam = (searchParams?.tag || "").trim();

  const [activeTab, setActiveTab] = useState<"upcoming" | "past">(tabParam === "past" ? "past" : "upcoming");
  const [activeCategory, setActiveCategory] = useState<string>(
    catParam && CATEGORIES.includes(catParam) ? catParam : "ALL"
  );
  const [events, setEvents] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savedIds, setSavedIds] = useState<Record<number, boolean>>({});
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [calMonth, setCalMonth] = useState<string>(() => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit" }).formatToParts(new Date());
    const get = (t: string) => parts.find(p => p.type === t)?.value || "";
    return `${get("year")}-${get("month")}`;
  });
  const [calendarDate, setCalendarDate] = useState<string>(() => {
    const d = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
    const get = (t: string) => parts.find(p => p.type === t)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  });
  const { data: session } = useSession();
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const { API_URL } = await import("@/lib/api/config");
        const res = await fetch(`${API_URL}/saved-events/`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.results || []);
        if (cancelled) return;
        const map: Record<number, boolean> = {};
        list.forEach((row: any) => {
          const evId = row?.event?.id ?? row?.event;
          if (evId) map[Number(evId)] = true;
        });
        setSavedIds(map);
      } catch {
        // ignore
      }
    })();
    return () => { cancelled = true; };
  }, [session]);

  const handleToggleSave = async (e: React.MouseEvent, eventId: number) => {
    e.preventDefault();
    e.stopPropagation();
    const token = (session as any)?.accessToken;
    if (!token) {
      window.location.href = "/login?callbackUrl=/events";
      return;
    }
    try {
      const res: any = await toggleSaveEvent(eventId, token);
      const nowSaved = res?.saved !== undefined ? Boolean(res.saved) : !savedIds[eventId];
      setSavedIds(prev => ({ ...prev, [eventId]: nowSaved }));
      toast.success(nowSaved ? "Event saved." : "Event removed from saved.");
    } catch (err: any) {
      toast.error(err?.message || "Could not save this event.");
    }
  };

  useEffect(() => {
    if (tabParam === "past" || tabParam === "upcoming") {
      setActiveTab(tabParam as "upcoming" | "past");
    }
  }, [tabParam]);

  useEffect(() => {
    if (catParam && CATEGORIES.includes(catParam)) {
      setActiveCategory(catParam);
    }
  }, [catParam]);

  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      try {
        const { getPublicEvents } = await import('@/lib/api/events');
        const eventsData = await getPublicEvents();
        const eventsList = Array.isArray(eventsData) ? eventsData : (eventsData.results || []);

        const mapped = eventsList.map((e: any) => {
          const startDate = new Date(e.start_time);
          // Always display event times in Nigeria time (Africa/Lagos).
          const dateStr = startDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
          const time = startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' }).replace(/\s+/g, ' ');

          const isPast = new Date() > new Date(e.end_time);

          let imageUrl = e.cover_image || '';
          if (typeof imageUrl === 'string' && imageUrl) {
            if (imageUrl.startsWith('http://localhost:')) {
              imageUrl = imageUrl.replace('http://localhost:', 'http://127.0.0.1:');
            } else if (imageUrl.startsWith('/media/')) {
              const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://127.0.0.1:8000';
              imageUrl = `${baseUrl}${imageUrl}`;
            } else if (!imageUrl.startsWith('http') && !imageUrl.startsWith('/')) {
              const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://127.0.0.1:8000';
              imageUrl = `${baseUrl}/media/${imageUrl}`;
            }
          }

          const catName = e.category?.name || e.category_name || (typeof e.category === 'string' ? e.category : 'UNRATED');

          return {
            id: e.id,
            slug: e.slug || e.id?.toString() || '',
            title: e.title,
            startTime: startDate.getTime(),
            endTime: new Date(e.end_time).getTime(),
            startDateLagos: new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(startDate),
            date: `${dateStr}, ${time}`,
            location: e.venue?.name || e.venue?.location || e.location_name || e.city || (e.is_online ? 'Online' : 'Venue to be announced'),
            venueName: e.venue?.name || '',
            venueLocation: e.venue?.location || '',
            city: e.city || '',
            state: (e.state || e.venue?.state || '').toLowerCase(),
            organizerName: e.organizer_name || '',
            price: formatPrice(e.ticket_types),
            image: imageUrl,
            category: catName.toUpperCase(),
            tags: Array.isArray(e.tags) ? e.tags : [],
            almostSoldOut: (() => {
              const tiers = e.ticket_types || [];
              const cap = tiers.reduce((s: number, t: any) => s + (t.quantity || 0), 0);
              const sold = tiers.reduce((s: number, t: any) => s + (t.quantity_sold || 0), 0);
              return cap > 0 && sold > 0 && sold < cap && sold / cap >= 0.8;
            })(),
            status: isPast ? 'past' : 'upcoming',
            isLive: !isPast && new Date(e.start_time) <= new Date(),
          };
        });

        setEvents(mapped);
      } catch (err) {
        console.error('Failed to fetch data:', err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, []);

  // Bring results into view when the visitor submits a search or changes filters.
  useEffect(() => {
    if ((qParam || locationParam !== "any" || dateParam !== "any") && !isLoading) {
      const timer = setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [qParam, locationParam, dateParam, isLoading]);

  const matchesDate = (e: any) => {
    if (!dateParam || dateParam === 'any') return true;
    const now = new Date();
    const start = new Date(e.startTime);
    if (dateParam === 'today') {
      return start.toDateString() === now.toDateString();
    }
    if (dateParam === 'this_weekend') {
      const day = now.getDay();
      const daysToFriday = (5 - day + 7) % 7;
      const friday = new Date(now);
      friday.setDate(now.getDate() + daysToFriday);
      friday.setHours(0, 0, 0, 0);
      const sunday = new Date(friday);
      sunday.setDate(friday.getDate() + 2);
      sunday.setHours(23, 59, 59, 999);
      return start >= friday && start <= sunday;
    }
    if (dateParam === 'this_month') {
      return start.getMonth() === now.getMonth() && start.getFullYear() === now.getFullYear();
    }
    return true;
  };

  // Soonest first for Upcoming, most recent first for Past.
  const filteredEvents = events
    .filter(e => {
      if (e.status !== activeTab) return false;
      if (activeCategory !== "ALL" && e.category !== activeCategory) return false;
      if (locationParam && locationParam !== "any") {
        const haystack = `${e.venueName} ${e.venueLocation} ${e.location} ${e.city} ${e.state}`.toLowerCase();
        const stateStr = (e.state || "").toLowerCase();
        const matchesState =
          stateStr === locationParam ||
          (locationParam === "fct abuja" && /(fct|abuja)/.test(`${stateStr} ${haystack}`)) ||
          (locationParam === "lagos" && /lagos/.test(haystack)) ||
          haystack.includes(locationParam);
        if (!matchesState) return false;
      }
      if (!matchesDate(e)) return false;
      if (qParam) {
        const q = qParam.toLowerCase();
        const haystack = `${e.title} ${e.venueName} ${e.venueLocation} ${e.location} ${e.city} ${e.organizerName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (activeTab === "past") return b.startTime - a.startTime;
      // Events happening right now stay at the top of Upcoming.
      if (Boolean(a.isLive) !== Boolean(b.isLive)) return a.isLive ? -1 : 1;
      return a.startTime - b.startTime;
    })
    .slice(0, limit || undefined);

  const activeCategoryLabel =
    activeCategory === "ALL" ? "" : activeCategory.charAt(0) + activeCategory.slice(1).toLowerCase();

  const clearSearchHref = (() => {
    const params = new URLSearchParams();
    if (activeTab === "past") params.set("tab", "past");
    if (activeCategory !== "ALL") params.set("category", activeCategory.toLowerCase());
    const qs = params.toString();
    return qs ? `/events?${qs}` : "/events";
  })();

  const calYear = Number(calMonth.slice(0, 4));
  const calMonthIdx = Number(calMonth.slice(5, 7)) - 1;
  const calDaysInMonth = new Date(Date.UTC(calYear, calMonthIdx + 1, 0)).getUTCDate();
  const calStartPad = new Date(Date.UTC(calYear, calMonthIdx, 1)).getUTCDay();
  const calMonthLabel = new Date(Date.UTC(calYear, calMonthIdx, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const calEventCounts: Record<string, number> = {};
  filteredEvents.forEach((ev) => {
    if (ev.startDateLagos) calEventCounts[ev.startDateLagos] = (calEventCounts[ev.startDateLagos] || 0) + 1;
  });
  const todayLagos = (() => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const get = (t: string) => parts.find(p => p.type === t)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  })();
  const shiftCalMonth = (delta: number) => {
    const d = new Date(Date.UTC(calYear, calMonthIdx + delta, 1));
    setCalMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  };

  return (    <section className="py-24 px-4 bg-muted/30" id="discover">
      <div className="container mx-auto max-w-5xl flex flex-col items-center" ref={resultsRef}>

        {/* Header */}
        <div className="text-center mb-8">
          <h2 className="text-4xl md:text-5xl font-extrabold text-foreground mb-4 tracking-tight">Discover.</h2>
          <p className="text-muted-foreground font-medium">Find events and experiences near you.</p>
        </div>

        {/* Location Filter */}
        <div className="mb-8 flex flex-col items-center w-full max-w-4xl">
          <span className="text-xs text-muted-foreground mb-2 font-medium">Find an event in:</span>
          <div className="flex items-center gap-2 bg-card border border-border/80 rounded-xl px-4 py-2 text-sm font-semibold shadow-sm text-foreground">
            <MapPin className="w-4 h-4 text-muted-foreground" />
            <select
              aria-label="Filter events by state"
              value={locationParam === "any" ? "any" : locationParam}
              onChange={(e) => {
                const params = new URLSearchParams(window.location.search);
                if (e.target.value === "any") params.delete("location");
                else params.set("location", e.target.value);
                const qs = params.toString();
                window.location.href = qs ? `/events?${qs}` : "/events";
              }}
              className="bg-transparent border-none outline-none cursor-pointer text-foreground font-semibold"
            >
              <option value="any">All of Nigeria</option>
              {NIGERIAN_STATES.map((state) => (
                <option key={state} value={state.toLowerCase()}>{state}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex justify-center border-b border-border/60 mb-8 w-full max-w-4xl">
          <div className="flex gap-10">
            <button
              onClick={() => setActiveTab("upcoming")}
              className={`pb-4 text-sm font-bold transition-colors relative ${activeTab === "upcoming" ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              Upcoming
              {activeTab === "upcoming" && (
                <div className="absolute bottom-[-1px] left-0 w-full h-[3px] bg-primary rounded-t-full"></div>
              )}
            </button>
            <button
              onClick={() => setActiveTab("past")}
              className={`pb-4 text-sm font-bold transition-colors relative ${activeTab === "past" ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              Past
              {activeTab === "past" && (
                <div className="absolute bottom-[-1px] left-0 w-full h-[3px] bg-primary rounded-t-full"></div>
              )}
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap justify-center gap-2 md:gap-3 mb-12 max-w-4xl w-full">
          {CATEGORIES.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-5 py-2 rounded-full text-xs font-bold transition-all border ${
                activeCategory === cat
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-card text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
              }`}
            >
              {cat === "ALL" ? "All" : cat.charAt(0) + cat.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        {/* View toggle: list or calendar */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-6 w-full max-w-4xl">
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold border transition ${viewMode === "list" ? "bg-primary text-primary-foreground border-primary" : "bg-card text-muted-foreground border-border hover:text-foreground"}`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> List
          </button>
          <button
            type="button"
            onClick={() => setViewMode("calendar")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold border transition ${viewMode === "calendar" ? "bg-primary text-primary-foreground border-primary" : "bg-card text-muted-foreground border-border hover:text-foreground"}`}
          >
            <CalendarDays className="w-3.5 h-3.5" /> Calendar
          </button>
        </div>

        {viewMode === "calendar" && (
          <div className="w-full max-w-4xl mb-6 bg-card border border-border rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <button
                type="button"
                onClick={() => shiftCalMonth(-1)}
                aria-label="Previous month"
                className="px-3 py-1.5 rounded-lg border border-border text-sm font-bold text-foreground hover:bg-secondary"
              >
                &larr;
              </button>
              <div className="text-center">
                <p className="text-base sm:text-lg font-bold text-foreground">{calMonthLabel}</p>
                <p className="text-[11px] text-muted-foreground">Tap a date to see that day&apos;s events</p>
              </div>
              <button
                type="button"
                onClick={() => shiftCalMonth(1)}
                aria-label="Next month"
                className="px-3 py-1.5 rounded-lg border border-border text-sm font-bold text-foreground hover:bg-secondary"
              >
                &rarr;
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="py-1">{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: calStartPad }).map((_, i) => <div key={`pad-${i}`} className="aspect-square" />)}
              {Array.from({ length: calDaysInMonth }).map((_, idx) => {
                const day = idx + 1;
                const dateKey = `${calMonth}-${String(day).padStart(2, "0")}`;
                const count = calEventCounts[dateKey] || 0;
                const selected = calendarDate === dateKey;
                const isToday = todayLagos === dateKey;
                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => setCalendarDate(dateKey)}
                    className={`aspect-square rounded-xl border p-1 flex flex-col items-center justify-center text-xs sm:text-sm font-bold transition relative ${
                      selected
                        ? "bg-primary text-primary-foreground border-primary"
                        : count > 0
                          ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
                          : "bg-background text-foreground border-border hover:bg-secondary"
                    } ${isToday && !selected ? "ring-2 ring-primary/40" : ""}`}
                  >
                    <span>{day}</span>
                    {count > 0 && (
                      <span className={`text-[9px] font-bold leading-none mt-0.5 ${selected ? "text-primary-foreground" : "text-primary"}`}>
                        {count} {count === 1 ? "event" : "events"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              {filteredEvents.filter(ev => ev.startDateLagos === calendarDate).length} event(s) on {calendarDate}
            </p>
          </div>
        )}

        {/* Events Grid */}
        <div className="w-full max-w-4xl mb-12">
          {isLoading ? (
            <div className="text-center py-10 text-muted-foreground">Loading...</div>
          ) : filteredEvents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full">
              {(viewMode === "calendar" ? filteredEvents.filter(ev => ev.startDateLagos === calendarDate) : filteredEvents).map(event => (
                <Link
                  href={`/e/${event.slug}`}
                  key={event.id}
                  className={`bg-card border border-border/60 rounded-[1.25rem] p-4 flex gap-4 transition-all hover:shadow-lg hover:border-border cursor-pointer group ${activeTab === "past" ? "opacity-75 hover:opacity-100 grayscale-[0.2]" : ""}`}
                >
                  {/* Content */}
                  <div className="flex-1 flex flex-col justify-between py-1 min-w-0">
                    <div>
                      {activeTab === "past" && (
                        <div className="bg-muted-foreground text-white text-[9px] font-bold px-2 py-0.5 rounded-md mb-2.5 inline-block tracking-wider">
                          ENDED
                        </div>
                      )}
                      {event.isLive && activeTab !== "past" && (
                        <div className="bg-success text-white text-[9px] font-bold px-2 py-0.5 rounded-md mb-2.5 inline-flex items-center gap-1 tracking-wider">
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                          HAPPENING NOW
                        </div>
                      )}
                      {event.almostSoldOut && activeTab !== "past" && (
                        <span className="almost-sold-out-pill mb-2">Almost sold out</span>
                      )}
                      <h3 className="font-bold text-[15px] md:text-base text-foreground mb-3 leading-tight line-clamp-2 group-hover:text-primary transition-colors">
                        {event.title}
                      </h3>
                      <div className="flex items-center gap-2 text-[11px] md:text-xs text-muted-foreground mb-2">
                        <Calendar className="w-3.5 h-3.5 shrink-0 text-muted-foreground/70" />
                        <span className="truncate">{event.date}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] md:text-xs text-muted-foreground">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-muted-foreground/70" />
                        <span className="truncate">{event.location}</span>
                      </div>
                    </div>
                    <div className="mt-5 font-extrabold text-foreground text-sm">
                      {event.price}
                    </div>
                  </div>

                  {/* Image */}
                  <div className="w-[100px] h-[100px] md:w-[130px] md:h-[130px] shrink-0 bg-muted rounded-xl overflow-hidden relative shadow-sm">
                    <EventImage
                      src={event.image}
                      alt={event.title}
                      sizes="(max-width: 768px) 100px, 130px"
                    />
                    <button
                      type="button"
                      onClick={(e) => handleToggleSave(e, event.id)}
                      aria-label={savedIds[event.id] ? "Unsave event" : "Save event"}
                      title={savedIds[event.id] ? "Unsave Event" : "Save Event"}
                      className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-black/45 text-white hover:bg-black/65 transition z-10"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${savedIds[event.id] ? "fill-white" : ""}`} />
                    </button>
                  </div>
                </Link>
              ))}
            </div>
          ) : viewMode === "calendar" && filteredEvents.length > 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <p className="text-lg font-semibold text-foreground mb-2">No events on this day</p>
              <p className="text-sm">Pick another date above to see events happening that day.</p>
            </div>
          ) : qParam ? (
            <div className="text-center py-20 text-muted-foreground">
              <p className="text-lg font-semibold text-foreground mb-4">
                No events match &ldquo;{qParam}&rdquo;
              </p>
              <Link
                href={clearSearchHref}
                className="inline-flex items-center justify-center px-6 py-3 bg-primary text-primary-foreground font-bold rounded-xl hover:bg-primary/90 transition-colors"
              >
                Clear Search
              </Link>
            </div>
          ) : activeCategory !== "ALL" ? (
            <div className="text-center py-20 text-muted-foreground">
              <p className="text-lg font-semibold text-foreground mb-4">
                No {activeCategoryLabel} events yet. Be the first to create one.
              </p>
              <Link
                href="/organizer/events/create"
                className="inline-flex items-center justify-center px-6 py-3 bg-primary text-primary-foreground font-bold rounded-xl hover:bg-primary/90 transition-colors"
              >
                Create Event
              </Link>
            </div>
          ) : (
            <div className="text-center py-20 text-muted-foreground">
              No events found.
            </div>
          )}
        </div>

        {/* CTA Button */}
        {limit && (
          <Link
            href="/events"
            className="inline-flex items-center justify-center px-10 py-4 bg-primary text-primary-foreground border border-primary font-bold rounded-xl hover:bg-[#4A3BB0] hover:text-primary-foreground transition-colors shadow-md text-lg"
          >
            See all events
          </Link>
        )}
      </div>
    </section>
  );
}
