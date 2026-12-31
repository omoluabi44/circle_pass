import type { MetadataRoute } from "next";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://thecirclepass.com").replace(/\/$/, "");

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    "",
    "/events",
    "/pricing",
    "/about",
    "/how-it-works",
    "/features",
    "/help",
    "/terms",
    "/privacy",
  ].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(),
    changeFrequency: path === "" || path === "/events" ? "daily" : "monthly",
    priority: path === "" ? 1 : path === "/events" ? 0.9 : 0.6,
  }));

  let eventRoutes: MetadataRoute.Sitemap = [];
  try {
    const apiBase = (process.env.NEXT_PUBLIC_API_URL || "https://api.thecirclepass.com/api").replace(/\/$/, "");
    const res = await fetch(`${apiBase}/events/?public=true`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const events = Array.isArray(data) ? data : data.results || [];
      eventRoutes = events
        .filter((e: any) => e.slug && ["PUBLISHED", "LIVE", "COMPLETED"].includes(e.status))
        .map((e: any) => ({
          url: `${SITE_URL}/events/${e.slug}`,
          lastModified: e.updated_at ? new Date(e.updated_at) : new Date(),
          changeFrequency: "weekly" as const,
          priority: 0.8,
        }));
    }
  } catch {
    // Sitemap still serves static pages if the API is unreachable at request time.
  }

  return [...staticRoutes, ...eventRoutes];
}
