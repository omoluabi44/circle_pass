import type { NextRequest } from "next/server";
import sharp from "sharp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 300 * 1024;

async function fetchFlyer(url: string): Promise<Buffer | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const type = res.headers.get("content-type") || "";
    if (type && !type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 20 * 1024 * 1024) return null;
    return buf;
  } catch {
    return null;
  }
}

async function encodeUnderLimit(input: Buffer): Promise<Buffer> {
  let best: Buffer | null = null;
  for (const quality of [72, 60, 50, 40, 30]) {
    const out = await sharp(input, { failOn: "none" })
      .rotate()
      .resize(1200, 630, { fit: "cover", position: "centre" })
      .flatten({ background: "#111827" })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    best = out;
    if (out.length <= MAX_BYTES) break;
  }
  return best as Buffer;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const img = searchParams.get("img") || "";

  let output: Buffer | null = null;

  if (img) {
    const flyer = await fetchFlyer(img);
    if (flyer) {
      try {
        output = await encodeUnderLimit(flyer);
      } catch {
        output = null;
      }
    }
  }

  if (!output) {
    // Fall back to the CirclePass preview card so the link always previews.
    try {
      const res = await fetch(new URL("/preview.jpeg", request.url));
      if (res.ok) {
        const fallback = Buffer.from(await res.arrayBuffer());
        output = await encodeUnderLimit(fallback);
      }
    } catch {
      // handled below
    }
  }

  if (!output) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#5046E5"/><stop offset="100%" stop-color="#1e1b4b"/>
      </linearGradient></defs>
      <rect width="1200" height="630" fill="url(#g)"/>
      <circle cx="1040" cy="120" r="220" fill="rgba(255,255,255,0.08)"/>
      <circle cx="140" cy="560" r="180" fill="rgba(255,255,255,0.06)"/>
    </svg>`;
    output = await sharp(Buffer.from(svg)).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  }

  return new Response(new Uint8Array(output), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(output.length),
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
