"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { WHATSAPP_URL } from "@/lib/constants";

const HIDDEN_PREFIXES = [
  "/checkout",
  "/dashboard",
  "/organizer",
  "/admin",
  "/staff",
  "/t/",
  "/login",
  "/register",
];

export function WhatsAppWidget() {
  const pathname = usePathname() || "/";

  // Keep event pages, checkout and dashboards clear. Chat links live in the
  // footer, Contact Us and the profile menu instead.
  const hidden =
    HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    /^\/events\/[^/]+/.test(pathname) ||
    /^\/e\/[^/]+/.test(pathname) ||
    /^\/organisers\/[^/]+/.test(pathname);

  if (hidden) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40">
      <Link
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center w-11 h-11 bg-[#25D366] text-white rounded-full shadow-lg hover:bg-[#1EBE5A] transition-colors duration-200"
        aria-label="Chat with us on WhatsApp, Monday to Saturday, 9am to 9pm"
        title="Chat with us on WhatsApp (Mon to Sat, 9am to 9pm)"
      >
        <MessageCircle className="w-5 h-5" />
      </Link>
    </div>
  );
}
