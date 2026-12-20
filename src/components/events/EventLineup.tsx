"use client";

import { useEffect, useMemo, useState } from "react";
import { X as CloseIcon, MessageCircle, Globe, Users } from "lucide-react";
import { InstagramIcon } from "@/components/ui/InstagramIcon";

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

export type LineupMember = {
  id?: number;
  section_name?: string;
  role?: string;
  name: string;
  bio?: string;
  photo?: string;
  x_url?: string;
  instagram_url?: string;
  linkedin_url?: string;
  facebook_url?: string;
  whatsapp_url?: string;
  website_url?: string;
  sort_order?: number;
};

const SOCIALS: { key: keyof LineupMember; label: string; icon: any }[] = [
  { key: "x_url", label: "X", icon: XIcon },
  { key: "instagram_url", label: "Instagram", icon: InstagramIcon },
  { key: "linkedin_url", label: "LinkedIn", icon: LinkedInIcon },
  { key: "facebook_url", label: "Facebook", icon: FacebookIcon },
  { key: "whatsapp_url", label: "WhatsApp", icon: MessageCircle },
  { key: "website_url", label: "Website", icon: Globe },
];

function initials(name: string) {
  return (name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";
}

function normaliseUrl(url?: string) {
  const v = (url || "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  return `https://${v}`;
}

export function EventLineup({ members }: { members?: LineupMember[] }) {
  const [active, setActive] = useState<LineupMember | null>(null);
  const [showAll, setShowAll] = useState<string | null>(null);

  const groups = useMemo(() => {
    const list = Array.isArray(members) ? members.filter((m) => m && (m.name || "").trim()) : [];
    const order: string[] = [];
    const map: Record<string, LineupMember[]> = {};
    list.forEach((m) => {
      const section = (m.section_name || "Lineup").trim() || "Lineup";
      if (!map[section]) {
        map[section] = [];
        order.push(section);
      }
      map[section].push(m);
    });
    order.forEach((section) => {
      map[section] = map[section]
        .map((m, idx) => ({ m, idx }))
        .sort((a, b) => {
          const ah = /headliner/i.test(a.m.role || "") ? 0 : 1;
          const bh = /headliner/i.test(b.m.role || "") ? 0 : 1;
          if (ah !== bh) return ah - bh;
          return a.idx - b.idx;
        })
        .map((x) => x.m);
    });
    return order.map((section) => ({ section, people: map[section] }));
  }, [members]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActive(null);
        setShowAll(null);
      }
    };
    if (active || showAll) {
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }
  }, [active, showAll]);

  if (groups.length === 0) return null;

  return (
    <section className="bg-background rounded-2xl p-6 sm:p-8 shadow-sm border border-border space-y-6">
      <div className="flex items-center gap-2">
        <Users className="w-5 h-5 text-primary" />
        <h2 className="text-xl font-bold text-foreground">Lineup &amp; Speakers</h2>
      </div>

      {groups.map(({ section, people }) => {
        const preview = people.slice(0, 6);
        const extra = people.length - preview.length;
        return (
          <div key={section} className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{section}</h3>
            <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1 snap-x">
              {preview.map((person, i) => (
                <button
                  key={`${person.name}-${i}`}
                  type="button"
                  onClick={() => setActive(person)}
                  className="snap-start shrink-0 w-24 sm:w-28 text-center group focus:outline-none"
                >
                  {person.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={person.photo}
                      alt={person.name}
                      className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover aspect-square mx-auto ring-2 ring-border group-hover:ring-primary transition"
                    />
                  ) : (
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-primary/10 text-primary font-bold text-lg flex items-center justify-center mx-auto ring-2 ring-border group-hover:ring-primary transition">
                      {initials(person.name)}
                    </div>
                  )}
                  <p className="mt-2 text-xs sm:text-sm font-bold text-foreground leading-tight line-clamp-2">{person.name}</p>
                  {person.role && (
                    <p className="text-[11px] text-muted-foreground leading-tight line-clamp-2 mt-0.5">{person.role}</p>
                  )}
                </button>
              ))}
              {extra > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAll(section)}
                  className="snap-start shrink-0 w-24 sm:w-28 flex flex-col items-center justify-start focus:outline-none"
                >
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-secondary border border-border flex items-center justify-center text-xs font-bold text-foreground mx-auto">
                    +{extra}
                  </div>
                  <span className="mt-2 text-xs font-bold text-primary">See all</span>
                </button>
              )}
            </div>
            {people.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAll(section)}
                className="text-xs font-bold text-primary hover:underline"
              >
                See all {people.length}
              </button>
            )}
          </div>
        );
      })}

      {active && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setActive(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-card border border-border rounded-2xl max-w-sm w-full p-6 text-center relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setActive(null)}
              aria-label="Close"
              className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-secondary text-muted-foreground"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
            {active.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={active.photo}
                alt={active.name}
                className="w-24 h-24 rounded-full object-cover aspect-square mx-auto"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-primary/10 text-primary font-bold text-2xl flex items-center justify-center mx-auto">
                {initials(active.name)}
              </div>
            )}
            <h3 className="mt-3 text-lg font-bold text-foreground">{active.name}</h3>
            {active.role && <p className="text-sm text-primary font-medium">{active.role}</p>}
            {active.bio && (
              <p className="text-sm text-muted-foreground mt-3 whitespace-pre-wrap">{active.bio}</p>
            )}
            <div className="flex items-center justify-center gap-2 mt-4 flex-wrap">
              {SOCIALS.map(({ key, label, icon: Icon }) => {
                const href = normaliseUrl(active[key] as string | undefined);
                if (!href) return null;
                return (
                  <a
                    key={key}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    title={label}
                    className="w-9 h-9 rounded-full bg-secondary hover:bg-primary hover:text-primary-foreground flex items-center justify-center text-foreground transition"
                  >
                    <Icon className="w-4 h-4" />
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {showAll && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setShowAll(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-card border border-border rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-foreground">{showAll}</h3>
              <button
                type="button"
                onClick={() => setShowAll(null)}
                aria-label="Close"
                className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {(groups.find((g) => g.section === showAll)?.people || []).map((person, i) => (
                <button
                  key={`${person.name}-${i}`}
                  type="button"
                  onClick={() => {
                    setShowAll(null);
                    setActive(person);
                  }}
                  className="text-center p-2 rounded-xl hover:bg-secondary transition"
                >
                  {person.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={person.photo}
                      alt={person.name}
                      className="w-20 h-20 rounded-full object-cover aspect-square mx-auto"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-primary/10 text-primary font-bold text-lg flex items-center justify-center mx-auto">
                      {initials(person.name)}
                    </div>
                  )}
                  <p className="mt-2 text-sm font-bold text-foreground leading-tight">{person.name}</p>
                  {person.role && <p className="text-xs text-muted-foreground mt-0.5">{person.role}</p>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
