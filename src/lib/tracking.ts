import Cookies from "js-cookie";
import { API_URL } from "@/lib/api/config";

const VISITOR_KEY = "cp_visitor_id";
const VISITOR_COOKIE = "cp_vid";
const ATTR_KEY = "cp_attribution";
const SESSION_KEY = "cp_session_id";
const SESSION_STARTED_KEY = "cp_session_started";
const ATTR_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const VISITOR_MAX_AGE_S = 365 * 24 * 60 * 60;

type Touch = { src: string; c: string; at: number };
type Attribution = { first: Touch | null; last: Touch | null };

function safeGet(storage: "local" | "session", key: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window[storage === "local" ? "localStorage" : "sessionStorage"].getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: "local" | "session", key: string, value: string) {
  try {
    if (typeof window === "undefined") return;
    window[storage === "local" ? "localStorage" : "sessionStorage"].setItem(key, value);
  } catch {
    // storage unavailable (private mode / blocked cookies)
  }
}

function randomId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Anonymous first-party visitor ID, 12 months. */
export function getVisitorId(): string {
  if (typeof window === "undefined") return "";
  let id = safeGet("local", VISITOR_KEY) || "";
  const cookieId = Cookies.get(VISITOR_COOKIE) || "";
  if (!id && cookieId) id = cookieId;
  if (!id) id = randomId();
  safeSet("local", VISITOR_KEY, id);
  if (cookieId !== id) {
    try {
      Cookies.set(VISITOR_COOKIE, id, {
        expires: new Date(Date.now() + VISITOR_MAX_AGE_S * 1000),
        sameSite: "lax",
        path: "/",
      });
    } catch {}
  }
  return id;
}

export function getSessionId(): string {
  if (typeof window === "undefined") return "";
  let id = safeGet("session", SESSION_KEY) || "";
  if (!id) {
    id = randomId();
    safeSet("session", SESSION_KEY, id);
  }
  return id;
}

function detectDeviceType(): "phone" | "tablet" | "desktop" {
  if (typeof navigator === "undefined") return "desktop";
  const ua = (navigator.userAgent || "").toLowerCase();
  if (/ipad|tablet|playbook|silk|android(?!.*mobile)/.test(ua)) return "tablet";
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/.test(ua)) return "phone";
  return "desktop";
}

function readAttribution(): Attribution {
  const raw = safeGet("local", ATTR_KEY);
  if (!raw) return { first: null, last: null };
  try {
    const parsed = JSON.parse(raw);
    return {
      first: parsed?.first && typeof parsed.first.src === "string" ? parsed.first : null,
      last: parsed?.last && typeof parsed.last.src === "string" ? parsed.last : null,
    };
  } catch {
    return { first: null, last: null };
  }
}

function writeAttribution(attr: Attribution) {
  safeSet("local", ATTR_KEY, JSON.stringify(attr));
}

function referrerToken(): string {
  if (typeof document === "undefined" || !document.referrer) return "direct";
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    if (!host || host === window.location.hostname.toLowerCase()) return "direct";
    if (host.includes("whatsapp")) return "whatsapp";
    if (host.includes("instagram")) return "instagram";
    if (host.includes("tiktok")) return "tiktok";
    if (host.includes("twitter.com") || host.includes("x.com") || host.includes("t.co")) return "x";
    if (host.includes("facebook") || host.includes("fb.me")) return "facebook";
    if (host.includes("google.") || host.includes("bing.") || host.includes("duckduckgo.")) return "google";
    if (host.includes("mail.google") || host.includes("outlook.") || host.includes("yahoo.")) return "email";
    return "other";
  } catch {
    return "other";
  }
}

/**
 * Capture ?src=...&c=... (or the referrer on a new session) and keep the
 * first and last-touch attribution in first-party storage.
 */
export function captureSourceFromUrl(): Attribution {
  if (typeof window === "undefined") return { first: null, last: null };
  const attr = readAttribution();
  const now = Date.now();
  const params = new URLSearchParams(window.location.search);
  const src = (params.get("src") || "").trim().toLowerCase().slice(0, 50);
  const campaign = (params.get("c") || "").trim().slice(0, 100);

  if (src) {
    const touch: Touch = { src, c: campaign, at: now };
    if (!attr.first) attr.first = touch;
    attr.last = touch;
    writeAttribution(attr);
  } else {
    const newSession = !safeGet("session", SESSION_STARTED_KEY);
    if (!newSession) return attr;
    safeSet("session", SESSION_STARTED_KEY, "1");
    const hasRecentTagged = Boolean(
      attr.last && attr.last.src && attr.last.src !== "direct" && now - attr.last.at < ATTR_WINDOW_MS,
    );
    if (!hasRecentTagged) {
      const touch: Touch = { src: referrerToken(), c: "", at: now };
      if (!attr.first) attr.first = touch;
      attr.last = touch;
      writeAttribution(attr);
    }
  }
  return attr;
}

function effectiveTouch(attr: Attribution): Touch {
  const now = Date.now();
  if (attr.last && now - attr.last.at < ATTR_WINDOW_MS) return attr.last;
  return { src: "direct", c: "", at: now };
}

/** Attribution snapshot sent with checkout and order creation. */
export function getTrackingAttribution() {
  const attr = typeof window === "undefined" ? { first: null, last: null } : readAttribution();
  const last = effectiveTouch(attr);
  const first = attr.first || last;
  return {
    visitor_id: getVisitorId(),
    session_id: getSessionId(),
    first_source: first.src || "direct",
    last_source: last.src || "direct",
    campaign: last.c || "",
  };
}

type TrackOptions = {
  eventId?: number | string | null;
  orderId?: number | string | null;
  metadata?: Record<string, any>;
};

/** Fire a tracking event. Never throws and never blocks the page. */
export function trackEvent(name: string, options: TrackOptions = {}) {
  if (typeof window === "undefined") return;
  try {
    const attr = readAttribution();
    const current = effectiveTouch(attr);
    const token =
      Cookies.get("access_token") ||
      safeGet("local", "accessToken") ||
      "";
    const payload = {
      name,
      event_id: options.eventId ?? undefined,
      order_id: options.orderId ?? undefined,
      visitor_id: getVisitorId(),
      session_id: getSessionId(),
      device_type: detectDeviceType(),
      source: current.src || "direct",
      campaign: current.c || "",
      path: `${window.location.pathname}${window.location.search}`.slice(0, 500),
      referrer: document.referrer || "",
      metadata: options.metadata || {},
    };
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    fetch(`${API_URL}/tracking/events/`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // tracking must never break the interface
  }
}

/** Link this browser's anonymous visitor ID to the signed-in account. */
export function identifyVisitor(token?: string | null) {
  if (typeof window === "undefined") return;
  const accessToken = token || Cookies.get("access_token") || safeGet("local", "accessToken");
  if (!accessToken) return;
  const visitorId = getVisitorId();
  if (!visitorId) return;
  fetch(`${API_URL}/tracking/identify/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ visitor_id: visitorId }),
    keepalive: true,
  }).catch(() => {});
}

/** Build a tagged canonical event link. */
export function taggedEventUrl(slug: string, src: string, origin?: string): string {
  const base = (origin || (typeof window !== "undefined" ? window.location.origin : "https://thecirclepass.com")).replace(/\/$/, "");
  const cleanSlug = slug || "";
  return `${base}/e/${cleanSlug}?src=${encodeURIComponent(src)}`;
}
