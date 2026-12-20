import type { Metadata } from "next";
import { getEventBySlug } from "@/lib/api/events";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://thecirclepass.com").replace(/\/$/, "");
const NG_TZ = "Africa/Lagos";

export async function buildEventMetadata(slug: string): Promise<Metadata> {
  try {
    const event = await getEventBySlug(slug);
    if (!event) {
      return {
        title: { absolute: "CirclePass" },
        description: "Your Pass to the Next Experience.",
        robots: { index: false, follow: false },
      };
    }

    const title = (event.title || "CirclePass Event").replace(/\s+/g, " ").trim();

    // Essentials first: date · time · venue · price.
    const start = event.start_time ? new Date(event.start_time) : null;
    const dateText = start
      ? start.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: NG_TZ })
      : "";
    const timeText = start
      ? start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: NG_TZ }).replace(/\s/g, "")
      : "";
    const venueName = event.is_online
      ? "Online"
      : (event.venue?.name || event.location_name || "Venue TBA");
    const tiers: any[] = event.ticket_types || [];
    const prices = tiers.map((t) => Number(t.price) || 0);
    const maxPrice = prices.length ? Math.max(...prices) : 0;
    const minPrice = prices.length ? Math.min(...prices) : 0;
    let priceText = "Free";
    if (maxPrice > 0) {
      priceText = minPrice === 0
        ? "Free and paid tickets"
        : `From ₦${(minPrice / 100).toLocaleString()}`;
    }
    const essentials = [dateText, timeText, venueName, priceText].filter(Boolean).join(" · ");

    let descText = (event.description || "").replace(/<[^>]*>?/gm, "").replace(/\s+/g, " ").trim();
    if (descText.length > 140) descText = descText.substring(0, 137) + "...";
    const description = essentials + (descText ? `: ${descText}` : "");

    let imageUrl = event.cover_image || event.image;
    if (imageUrl) {
      if (!imageUrl.startsWith("http")) {
        const apiBase = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'https://api.thecirclepass.com';
        if (imageUrl.startsWith('/media/')) {
          imageUrl = `${apiBase}${imageUrl}`;
        } else if (!imageUrl.startsWith('/')) {
          imageUrl = `${apiBase}/media/${imageUrl}`;
        } else {
          imageUrl = `${apiBase}/media${imageUrl}`;
        }
      }
    } else {
      imageUrl = `${SITE_URL}/preview.jpeg`;
    }

    const shortSlug = event.slug || slug;
    const canonicalUrl = `${SITE_URL}/e/${shortSlug}`;
    // 1200x630 JPEG social preview card (under 300 KB) generated from the flyer.
    const ogImage = `${SITE_URL}/api/og?slug=${encodeURIComponent(shortSlug)}&title=${encodeURIComponent(title)}&meta=${encodeURIComponent(essentials)}&img=${encodeURIComponent(imageUrl)}`;

    return {
      title: { absolute: `${title} | CirclePass` },
      description,
      alternates: { canonical: canonicalUrl },
      openGraph: {
        title,
        description,
        url: canonicalUrl,
        siteName: "CirclePass",
        images: [
          {
            url: ogImage,
            secureUrl: ogImage,
            type: "image/jpeg",
            width: 1200,
            height: 630,
            alt: title,
          },
        ],
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [ogImage],
      },
    };
  } catch (error) {
    return {
      title: "CirclePass Event",
      description: "Get your digital pass & show up for experiences that matter.",
    };
  }
}
