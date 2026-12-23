"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { EventGallery } from "@/components/events/EventGallery";
import { API_URL } from "@/lib/api/config";

export default function PublicEventGalleryPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = String(params?.slug || "");
  const access = searchParams.get("access") || "";
  const invite = searchParams.get("invite") || "";
  const [event, setEvent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const q = new URLSearchParams({ public: "true", slug });
        if (access) q.set("private_code", access);
        if (invite) q.set("invite_token", invite);
        const res = await fetch(`${API_URL}/events/?${q.toString()}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        const found = Array.isArray(data) ? data[0] : (data.results ? data.results[0] : data);
        if (cancelled) return;
        if (!res.ok || !found || !found.id) {
          setError("This event gallery could not be found.");
        } else {
          setEvent(found);
        }
      } catch {
        if (!cancelled) setError("Could not load this gallery. Check your connection and try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [slug, access, invite]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-5">
      <Link
        href={`/e/${slug}${access ? `?access=${encodeURIComponent(access)}` : ""}`}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="w-4 h-4" /> Back to event
      </Link>

      {loading ? (
        <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>
      ) : error || !event ? (
        <div className="rounded-2xl border border-border bg-background p-8 text-center space-y-2">
          <h1 className="text-xl font-bold text-foreground">Gallery unavailable</h1>
          <p className="text-sm text-muted-foreground">{error || "This event gallery could not be found."}</p>
        </div>
      ) : (
        <>
          <header className="space-y-1">
            <p className="text-xs font-bold tracking-widest uppercase text-primary">Event Gallery</p>
            <h1 className="text-2xl md:text-3xl font-bold text-foreground">{event.title}</h1>
            <p className="text-sm text-muted-foreground">
              View photos and short videos from the event. Anyone with this link can see the full gallery.
            </p>
          </header>
          <EventGallery
            eventId={Number(event.id)}
            eventTitle={event.title}
            eventSlug={event.slug || slug}
          />
        </>
      )}
    </div>
  );
}
