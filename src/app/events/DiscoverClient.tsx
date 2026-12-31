"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { getPublicEvents } from "@/lib/api/events";
import { toggleSaveEvent } from "@/lib/api/engagement";
import { EventImage } from "@/components/ui/EventImage";
import { NIGERIAN_STATES } from "./EventSearchBar";
import toast from "react-hot-toast";

type DiscoverEvent = {
  id: number;
  slug: string;
  title: string;
  startTime: number;
  endTime: number;
  dateLabel: string;
  dateKey: string;
  location: string;
  state: string;
  organizerName: string;
  image: string;
  category: string;
  categoryKey: string;
  minPrice: number;
  isFree: boolean;
  soldOut: boolean;
  almostSoldOut: boolean;
  isPast: boolean;
  isLive: boolean;
};

function processImageUrl(raw?: string | null) {
  if (!raw) return "";
  if (raw.includes("circlepass-files-223784796667")) return "";
  let imageUrl = raw;
  if (imageUrl.startsWith("http://localhost:")) {
    imageUrl = imageUrl.replace("http://localhost:", "http://127.0.0.1:");
  } else if (imageUrl.startsWith("/")) {
    return imageUrl;
  } else if (!imageUrl.startsWith("http")) {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace("/api", "") || "https://api.thecirclepass.com";
    imageUrl = `${baseUrl}/media/${imageUrl}`;
  }
  return imageUrl;
}

function lagosDateKey(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function addDaysKey(key: string, days: number) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function weekdayOfKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function naira(kobo: number) {
  const amount = kobo / 100;
  return `₦${amount.toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

const PRICE_OPTIONS = [
  { value: "any", label: "Any price" },
  { value: "free", label: "Free" },
  { value: "below-5000", label: "Below ₦5,000" },
  { value: "below-10000", label: "Below ₦10,000" },
  { value: "below-25000", label: "Below ₦25,000" },
  { value: "below-50000", label: "Below ₦50,000" },
  { value: "above-50000", label: "Above ₦50,000" },
];

const WHEN_OPTIONS = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "this_weekend", label: "This weekend" },
  { value: "this_week", label: "This week" },
  { value: "next_week", label: "Next week" },
  { value: "this_month", label: "This month" },
  { value: "next_month", label: "Next month" },
  { value: "pick", label: "Pick a date" },
  { value: "past", label: "Past events" },
];

export function DiscoverClient({ initialParams = {} }: { initialParams?: Record<string, string> }) {
  const router = useRouter();
  const { data: session } = useSession();
  const [events, setEvents] = useState<DiscoverEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<number, boolean>>({});

  const [query, setQuery] = useState(initialParams.q || "");
  const [category, setCategory] = useState((initialParams.category || "all").toLowerCase());
  const [stateFilter, setStateFilter] = useState((initialParams.location || "any").toLowerCase());
  const [when, setWhen] = useState(initialParams.tab === "past" ? "past" : (initialParams.date || "any"));
  const [pickDate, setPickDate] = useState(initialParams.pick || "");
  const [price, setPrice] = useState("any");
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [calMonth, setCalMonth] = useState(() => lagosDateKey(new Date()).slice(0, 7));
  const [calendarDate, setCalendarDate] = useState(() => lagosDateKey(new Date()));
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const data = await getPublicEvents();
        const list = Array.isArray(data) ? data : (data.results || []);
        const now = Date.now();
        const mapped: DiscoverEvent[] = list.map((e: any) => {
          const startDate = new Date(e.start_time);
          const endDate = new Date(e.end_time || e.start_time);
          const isPast = now > endDate.getTime();
          const tiers = Array.isArray(e.ticket_types) ? e.ticket_types : [];
          const prices = tiers.map((t: any) => Number(t.price) || 0);
          const minPrice = prices.length ? Math.min(...prices) : 0;
          const isFree = !prices.length || Math.max(...prices) === 0;
          const capacity = tiers.reduce((sum: number, t: any) => sum + (Number(t.quantity) || 0), 0);
          const sold = tiers.reduce((sum: number, t: any) => sum + (Number(t.quantity_sold) || 0), 0);
          const soldOut = capacity > 0 && sold >= capacity;
          const almostSoldOut = capacity > 0 && sold > 0 && sold < capacity && sold / capacity >= 0.8;
          const catRaw = e.category?.name || e.category_name || (typeof e.category === "string" ? e.category : "Other");
          const catLabel = String(catRaw).trim();
          const dateLabel = `${startDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Lagos" })}, ${startDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" }).replace(/\s+/g, " ")}`;
          return {
            id: Number(e.id),
            slug: e.slug || String(e.id),
            title: e.title || "Untitled event",
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            dateLabel,
            dateKey: lagosDateKey(startDate),
            location: e.venue?.name || e.venue_name || e.location_name || e.city || (e.is_online ? "Online" : "Venue to be announced"),
            state: String(e.state || e.venue?.state || "").toLowerCase(),
            organizerName: e.organizer_name || "",
            image: processImageUrl(e.cover_image),
            category: catLabel,
            categoryKey: catLabel.toLowerCase().replace(/\s+/g, "-"),
            minPrice,
            isFree,
            soldOut,
            almostSoldOut,
            isPast,
            isLive: !isPast && startDate.getTime() <= now,
          };
        });
        if (!cancelled) setEvents(mapped);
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
        const { API_URL } = await import("@/lib/api/config");
        const res = await fetch(`${API_URL}/saved-events/`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.results || []);
        const map: Record<number, boolean> = {};
        list.forEach((row: any) => {
          const evId = row?.event?.id ?? row?.event;
          if (evId) map[Number(evId)] = true;
        });
        if (!cancelled) setSavedIds(map);
      } catch {
        // ignore
      }
    })();
    return () => { cancelled = true; };
  }, [session]);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    events.forEach((event) => {
      if (event.category && !map.has(event.categoryKey)) map.set(event.categoryKey, event.category);
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [events]);

  const todayKey = lagosDateKey(new Date());

  const matchesWhen = (event: DiscoverEvent) => {
    if (when === "past") return event.isPast;
    if (event.isPast) return false;
    if (when === "any") return true;
    if (when === "pick") return pickDate ? event.dateKey === pickDate : true;
    if (when === "today") return event.dateKey === todayKey;
    if (when === "tomorrow") return event.dateKey === addDaysKey(todayKey, 1);
    if (when === "this_week") {
      const start = addDaysKey(todayKey, -weekdayOfKey(todayKey));
      const end = addDaysKey(start, 6);
      return event.dateKey >= start && event.dateKey <= end;
    }
    if (when === "next_week") {
      const start = addDaysKey(todayKey, 7 - weekdayOfKey(todayKey));
      const end = addDaysKey(start, 6);
      return event.dateKey >= start && event.dateKey <= end;
    }
    if (when === "this_weekend") {
      const day = weekdayOfKey(todayKey);
      const start = addDaysKey(todayKey, day <= 5 ? 5 - day : 0);
      const end = addDaysKey(start, 2);
      return event.dateKey >= start && event.dateKey <= end;
    }
    if (when === "this_month") return event.dateKey.slice(0, 7) === todayKey.slice(0, 7);
    if (when === "next_month") {
      const [y, m] = todayKey.split("-").map(Number);
      const next = new Date(Date.UTC(y, m, 1));
      return event.dateKey.slice(0, 7) === `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
    }
    return true;
  };

  const matchesPrice = (event: DiscoverEvent) => {
    if (price === "any") return true;
    const amount = event.minPrice / 100;
    if (price === "free") return event.isFree;
    if (price === "below-5000") return event.minPrice > 0 && amount < 5000;
    if (price === "below-10000") return event.minPrice > 0 && amount < 10000;
    if (price === "below-25000") return event.minPrice > 0 && amount < 25000;
    if (price === "below-50000") return event.minPrice > 0 && amount < 50000;
    if (price === "above-50000") return amount > 50000;
    return true;
  };

  const filteredEvents = useMemo(() => {
    return events
      .filter((event) => {
        if (when === "past" ? !event.isPast : event.isPast) return false;
        if (category !== "all" && event.categoryKey !== category) return false;
        if (stateFilter !== "any") {
          const hay = `${event.location} ${event.state}`.toLowerCase();
          const match = event.state === stateFilter || (stateFilter === "fct abuja" && /(fct|abuja)/.test(hay)) || hay.includes(stateFilter);
          if (!match) return false;
        }
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          if (!`${event.title} ${event.location} ${event.organizerName} ${event.category}`.toLowerCase().includes(q)) return false;
        }
        if (!matchesWhen(event)) return false;
        if (!matchesPrice(event)) return false;
        return true;
      })
      .sort((a, b) => (when === "past" ? b.startTime - a.startTime : a.startTime - b.startTime));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, category, stateFilter, query, when, pickDate, price]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (category !== "all") params.set("category", category);
    if (stateFilter !== "any") params.set("location", stateFilter);
    if (when === "past") params.set("tab", "past");
    else if (when !== "any") params.set("date", when);
    if (pickDate) params.set("pick", pickDate);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `/events?${qs}` : "/events");
  }, [query, category, stateFilter, when, pickDate]);

  const handleToggleSave = async (event: React.MouseEvent, eventId: number) => {
    event.preventDefault();
    event.stopPropagation();
    const token = (session as any)?.accessToken;
    if (!token) {
      router.push(`/login?callbackUrl=${encodeURIComponent("/events")}`);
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

  const calYear = Number(calMonth.slice(0, 4));
  const calMonthIdx = Number(calMonth.slice(5, 7)) - 1;
  const daysInMonth = new Date(Date.UTC(calYear, calMonthIdx + 1, 0)).getUTCDate();
  const startPad = new Date(Date.UTC(calYear, calMonthIdx, 1)).getUTCDay();
  const monthLabel = new Date(Date.UTC(calYear, calMonthIdx, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(calYear, calMonthIdx + delta, 1));
    setCalMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  };
  const dayEvents = filteredEvents.filter((event) => event.dateKey === calendarDate);
  const shownEvents = viewMode === "calendar" ? dayEvents : filteredEvents;

  return (
    <main tabIndex={-1} className="pgin">
      <div className="w" style={{ paddingBlock: "44px 100px" }}>
        <h1 className="c">Discover events</h1>

        <div className="cc6">
          <div className="scx">
            <button type="button" className={`ch ${category === "all" ? "on" : ""}`} onClick={() => setCategory("all")}>All</button>
            {categories.map(([key, label]) => (
              <button key={key} type="button" className={`ch ${category === key ? "on" : ""}`} onClick={() => setCategory(key)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="dbar">
          <label className="fnd">
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500" /></svg>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Event, organiser or contest"
              aria-label="Search"
            />
          </label>

          <div className="scx fl7">
            <select className="ch" aria-label="State" value={stateFilter} onChange={(event) => setStateFilter(event.target.value)}>
              <option value="any">All states</option>
              {NIGERIAN_STATES.map((name) => (
                <option key={name} value={name.toLowerCase()}>{name}</option>
              ))}
            </select>

            <select className="ch" aria-label="When" value={when} onChange={(event) => setWhen(event.target.value)}>
              {WHEN_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>

            {when === "pick" && (
              <input
                className="ch"
                type="date"
                aria-label="Pick a date"
                value={pickDate}
                onChange={(event) => {
                  setPickDate(event.target.value);
                  if (event.target.value) setCalendarDate(event.target.value);
                }}
              />
            )}

            <select className="ch" aria-label="Price" value={price} onChange={(event) => setPrice(event.target.value)}>
              {PRICE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>

            <button type="button" className={`ch ${viewMode === "calendar" ? "on" : ""}`} onClick={() => setViewMode(viewMode === "list" ? "calendar" : "list")}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 3v4M16 3v4" /></svg>
              <span>{viewMode === "calendar" ? "List" : "Calendar"}</span>
            </button>
          </div>
        </div>

        <div id="dres" ref={resultsRef}>
          {viewMode === "calendar" && (
            <div className="cl6">
              <div className="row sb wrap" style={{ marginBottom: 16 }}>
                <button type="button" className="ib o" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
                </button>
                <div className="c">
                  <h3>{monthLabel}</h3>
                  <p className="mu sm mt4">Tap a day to see its events</p>
                </div>
                <button type="button" className="ib o" aria-label="Next month" onClick={() => shiftMonth(1)}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </button>
              </div>
              <div className="cg6">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <b key={day}>{day}</b>)}
                {Array.from({ length: startPad }).map((_, index) => <div key={`pad-${index}`} className="d" />)}
                {Array.from({ length: daysInMonth }).map((_, index) => {
                  const day = index + 1;
                  const dateKey = `${calMonth}-${String(day).padStart(2, "0")}`;
                  const count = filteredEvents.filter((event) => event.dateKey === dateKey).length;
                  return (
                    <button
                      key={dateKey}
                      type="button"
                      className={calendarDate === dateKey ? "on" : ""}
                      onClick={() => setCalendarDate(dateKey)}
                      aria-label={`${day}: ${count} ${count === 1 ? "event" : "events"}`}
                    >
                      {day}
                      {count > 0 && <i />}
                    </button>
                  );
                })}
              </div>
              <p className="mu c sm mt16">
                {dayEvents.length} {dayEvents.length === 1 ? "event" : "events"} on {calendarDate}
              </p>
            </div>
          )}

          <p className="mu c" style={{ margin: "26px 0 20px" }}>
            {loading ? "Loading events…" : loadError ? "Could not load events." : `${filteredEvents.length} ${filteredEvents.length === 1 ? "event" : "events"}, by date`}
          </p>

          {loadError ? (
            <div className="bx tin c" style={{ padding: 44 }}>
              <h3>We could not load events right now.</h3>
              <p className="mu mt8">Check your connection and try again.</p>
              <button type="button" className="bt mt16" onClick={() => window.location.reload()}>Try again</button>
            </div>
          ) : loading ? (
            <p className="mu c" style={{ padding: 40 }}>Loading…</p>
          ) : shownEvents.length > 0 ? (
            <div className="dg6">
              {shownEvents.map((event) => (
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
                      <EventImage src={event.image} alt={`${event.title} flyer`} fallbackText={event.title} sizes="(max-width: 640px) 45vw, 230px" />
                      {event.isLive && <span className="etg">Happening now</span>}
                      {event.isPast && <span className="etg">Past event</span>}
                      {event.almostSoldOut && !event.isPast && <span className="etg">Almost sold out</span>}
                    </div>
                    <h4>{event.title}</h4>
                    <p className="mu">{event.dateLabel}</p>
                    <p className="mu">{event.location}</p>
                    <p className="pr">
                      {event.soldOut && !event.isPast ? "Sold out" : event.isFree ? "Free" : `From ${naira(event.minPrice)}`}
                    </p>
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="bx tin c" style={{ padding: 44 }}>
              <h3>{query.trim() ? `No events match “${query.trim()}”` : when === "past" ? "No past events yet." : category !== "all" ? "No events in this category yet." : "No events found yet."}</h3>
              <p className="mu mt8">Try another filter, or come back soon for new events.</p>
              <div className="row wrap mt16" style={{ justifyContent: "center" }}>
                <button type="button" className="bt s" onClick={() => { setQuery(""); setCategory("all"); setStateFilter("any"); setWhen("any"); setPickDate(""); setPrice("any"); }}>
                  Clear filters
                </button>
                <Link className="bt s w2" href="/organizer/events/create">Create an event</Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
