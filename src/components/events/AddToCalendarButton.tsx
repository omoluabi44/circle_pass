"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, ChevronDown, Download, ExternalLink } from "lucide-react";

type CalEvent = {
  title: string;
  description?: string;
  start_time?: string;
  end_time?: string;
  is_online?: boolean;
  location_name?: string;
  venue?: { name?: string; location?: string; address?: string } | string | null;
  slug?: string;
};

function compactDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function buildDetails(event: CalEvent): { start: Date; end: Date; location: string; details: string; url: string } | null {
  if (!event.start_time) return null;
  const start = new Date(event.start_time);
  if (isNaN(start.getTime())) return null;
  let end = event.end_time ? new Date(event.end_time) : new Date(start.getTime() + 2 * 60 * 60 * 1000);
  if (isNaN(end.getTime()) || end <= start) end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const venueName = typeof event.venue === "string" ? event.venue : event.venue?.name || event.location_name || "";
  const venueAddr = typeof event.venue === "string" ? "" : (event.venue as any)?.location || (event.venue as any)?.address || "";
  const location = event.is_online ? "Online event" : [venueName, venueAddr].filter(Boolean).join(", ");
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://thecirclepass.com").replace(/\/$/, "");
  const url = event.slug ? `${site}/e/${event.slug}` : site;
  const plain = (event.description || "").replace(/<[^>]*>?/gm, "").replace(/\s+/g, " ").trim();
  const details = [plain.slice(0, 900), url ? `Event link: ${url}` : ""].filter(Boolean).join("\n\n");
  return { start, end, location, details, url };
}

function icsContent(event: CalEvent, data: NonNullable<ReturnType<typeof buildDetails>>): string {
  const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CirclePass//Event//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:circlepass-${event.slug || compactDate(data.start)}@thecirclepass.com`,
    `DTSTAMP:${compactDate(new Date())}`,
    `DTSTART:${compactDate(data.start)}`,
    `DTEND:${compactDate(data.end)}`,
    `SUMMARY:${esc(event.title)}`,
    `LOCATION:${esc(data.location)}`,
    `DESCRIPTION:${esc(data.details)}`,
    `URL:${data.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export function AddToCalendarButton({ event }: { event: CalEvent }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const data = buildDetails(event);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  if (!data) return null;

  const startUtc = compactDate(data.start);
  const endUtc = compactDate(data.end);
  const googleUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(event.title)}&dates=${startUtc}/${endUtc}&details=${encodeURIComponent(data.details)}&location=${encodeURIComponent(data.location)}`;
  const outlookUrl = `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(event.title)}&startdt=${encodeURIComponent(data.start.toISOString())}&enddt=${encodeURIComponent(data.end.toISOString())}&body=${encodeURIComponent(data.details)}&location=${encodeURIComponent(data.location)}`;

  const download = () => {
    const blob = new Blob([icsContent(event, data)], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `${(event.slug || "event").replace(/[^a-z0-9-]/gi, "")}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
    setOpen(false);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="p-2 text-muted-foreground hover:bg-secondary hover:text-primary rounded-full transition inline-flex items-center gap-1"
        title="Add to Calendar"
        aria-label="Add to Calendar"
        aria-expanded={open}
      >
        <CalendarPlus className="w-5 h-5" />
        <ChevronDown className="w-3 h-3 hidden sm:block" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-52 bg-background border border-border rounded-xl shadow-lg z-50 overflow-hidden">
          <a href={googleUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors">
            <ExternalLink className="w-4 h-4 text-muted-foreground" /> Google Calendar
          </a>
          <a href={outlookUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors">
            <ExternalLink className="w-4 h-4 text-muted-foreground" /> Outlook
          </a>
          <button type="button" onClick={download} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary text-sm font-medium transition-colors text-left">
            <Download className="w-4 h-4 text-muted-foreground" /> Apple Calendar (.ics)
          </button>
        </div>
      )}
    </div>
  );
}
