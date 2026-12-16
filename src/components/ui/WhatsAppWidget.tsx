"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function WhatsAppWidget() {
  const pathname = usePathname();
  const whatsappUrl = "https://wa.me/2349135512889";

  // Keep checkout clear so the button never overlaps payment controls.
  if (pathname?.includes("/checkout")) return null;

  return (
    <div className="fixed bottom-5 right-4 md:right-6 z-50">
      <Link
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center w-11 h-11 bg-[#25D366] text-white rounded-full shadow-lg hover:scale-110 transition-transform duration-300"
        aria-label="Chat with us on WhatsApp — Mon to Sat, 9am to 9pm"
        title="Support — Mon to Sat, 9am to 9pm"
      >
        <MessageCircle className="w-5 h-5" />
      </Link>
    </div>
  );
}
