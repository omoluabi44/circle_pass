"use client";

import { useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";

const CHANNELS: Array<{ src: string; label: string }> = [
  { src: "whatsapp", label: "WhatsApp" },
  { src: "instagram_bio", label: "Instagram bio" },
  { src: "instagram_story", label: "Instagram story" },
  { src: "tiktok", label: "TikTok" },
  { src: "x", label: "X" },
  { src: "facebook", label: "Facebook" },
  { src: "email", label: "Email" },
  { src: "other", label: "Other" },
];

export function ShareLinksPanel({ slug }: { slug: string }) {
  const [copied, setCopied] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://thecirclepass.com";
  const base = `${origin.replace(/\/$/, "")}/e/${slug || ""}`;

  const copy = async (src: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(src);
      setTimeout(() => setCopied((cur) => (cur === src ? null : cur)), 1800);
    } catch {
      // Clipboard blocked - the link stays selectable in the input.
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-border bg-background p-5">
      <div className="flex items-start gap-3 mb-4">
        <div className="p-2 rounded-lg bg-primary/10 text-primary">
          <Link2 className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-foreground">Share links</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Ready-made tagged links for each channel. Every sale and visit from these links is attributed to the right source.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {CHANNELS.map(({ src, label }) => {
          const url = `${base}?src=${src}`;
          return (
            <div
              key={src}
              className="flex items-center gap-2 rounded-xl border border-border bg-secondary/30 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
                <p className="text-xs text-foreground truncate" title={url}>{url}</p>
              </div>
              <button
                type="button"
                onClick={() => copy(src, url)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-bold text-foreground hover:bg-secondary transition-colors shrink-0"
                aria-label={`Copy ${label} link`}
              >
                {copied === src ? (
                  <><Check className="w-3.5 h-3.5 text-success" /> Copied</>
                ) : (
                  <><Copy className="w-3.5 h-3.5" /> Copy</>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
