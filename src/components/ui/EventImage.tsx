"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Tiny inline SVG used as a blurred placeholder while flyers load.
 * Next.js optimises and serves remote flyers as resized WebP, so this only
 * needs to bridge the gap before the optimised image arrives.
 */
export const IMAGE_BLUR_DATA_URL =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgMzAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBvZmZzZXQ9IjAlIiBzdG9wLWNvbG9yPSIjZTVlN2ViIi8+PHN0b3Agb2Zmc2V0PSI0NSUiIHN0b3AtY29sb3I9IiNmM2Y0ZjYiLz48c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiNkMWQ1ZGIiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cmVjdCB3aWR0aD0iNDAwIiBoZWlnaHQ9IjMwMCIgZmlsbD0idXJsKCNnKSIvPjwvc3ZnPg==";

function isOptimizable(src: string): boolean {
  if (!src) return false;
  if (src.startsWith("/") || src.startsWith("data:")) return true;
  try {
    const url = new URL(src);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return true;
    if (url.hostname.endsWith(".amazonaws.com")) return true;
    if (url.hostname === "images.unsplash.com") return true;
    return false;
  } catch {
    return false;
  }
}

interface EventImageProps {
  src?: string | null;
  alt: string;
  /** Responsive sizes hint so the browser picks the right resized image. */
  sizes?: string;
  className?: string;
  /** Preload above-the-fold images (event hero banner). */
  preload?: boolean;
  fallbackText?: string;
}

/**
 * Shared event flyer image: served as resized WebP through Next.js Image with
 * a blurred placeholder, a host allow-list guard, and a graceful text fallback
 * if the flyer is missing or fails to load.
 */
export function EventImage({
  src,
  alt,
  sizes = "400px",
  className = "object-cover",
  preload = false,
  fallbackText = "No flyer uploaded",
}: EventImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const fadeClass = `transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"}`;
  // Legacy flyers were stored in the retired S3 bucket and no longer load.
  // Show the simple indigo flyer straight away instead of a broken request.
  const isRetiredBucket = typeof src === "string" && src.includes("circlepass-files-223784796667");

  if (!src || failed || isRetiredBucket) {
    const label = fallbackText && fallbackText !== "No flyer uploaded" ? fallbackText : alt;
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#5046E5] via-[#6366f1] to-[#4338ca] px-3 text-center">
        <span className="line-clamp-3 text-balance text-xs font-semibold leading-snug text-white/95 sm:text-sm">
          {label}
        </span>
      </div>
    );
  }

  if (!isOptimizable(src)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        loading={preload ? "eager" : "lazy"}
        decoding="async"
        className={`absolute inset-0 h-full w-full ${className} ${fadeClass}`}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      preload={preload}
      loading={preload ? "eager" : "lazy"}
      placeholder="blur"
      blurDataURL={IMAGE_BLUR_DATA_URL}
      className={`${className} ${fadeClass}`}
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
    />
  );
}
