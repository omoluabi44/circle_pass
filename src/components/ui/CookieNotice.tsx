"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export function CookieNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem("circlepass_cookie_notice_ack")) {
        setVisible(true);
      }
    } catch {
      // localStorage unavailable; keep notice hidden rather than blocking the page.
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      localStorage.setItem("circlepass_cookie_notice_ack", "1");
    } catch {}
    setVisible(false);
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[60] bg-foreground text-background px-4 py-3 shadow-2xl">
      <div className="container mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
        <p className="text-background/90">
          We use cookies to keep you signed in and anonymous analytics to improve CirclePass. See our{" "}
          <Link href="/privacy" className="underline font-semibold">
            Privacy Policy
          </Link>
          .
        </p>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={dismiss}
            className="px-4 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
