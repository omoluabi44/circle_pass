"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface HorizontalCarouselProps {
  children: React.ReactNode;
  /** Extra classes for the scrollable track. */
  trackClassName?: string;
}

/**
 * Horizontally scrollable row with the paired arrow buttons used under the
 * category section. Cards snap into place and the arrows disable at the ends.
 */
export function HorizontalCarousel({ children, trackClassName = "" }: HorizontalCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true); // default true assuming content overflows

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    checkScroll();
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", checkScroll, { passive: true });
    window.addEventListener("resize", checkScroll);
    return () => {
      el.removeEventListener("scroll", checkScroll);
      window.removeEventListener("resize", checkScroll);
    };
  }, [checkScroll]);

  const scroll = (dir: "left" | "right") => {
    const el = scrollRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.75;
    el.scrollBy({ left: dir === "left" ? -amount : amount, behavior: "smooth" });
  };

  return (
    <div className="relative w-full">
      {/* Scrollable track */}
      <div
        ref={scrollRef}
        className={`flex gap-4 md:gap-6 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-4 custom-scrollbar hide-scrollbar ${trackClassName}`}
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {children}
      </div>

      {/* Navigation Buttons underneath */}
      <div className="flex items-center justify-center mt-6">
        <div className="flex bg-primary/10 p-1.5 rounded-[1.25rem] gap-1">
          <button
            onClick={() => scroll("left")}
            disabled={!canScrollLeft}
            className={`w-14 h-12 flex items-center justify-center rounded-xl transition-all ${canScrollLeft ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-md" : "bg-transparent text-primary/40"}`}
            aria-label="Scroll left"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            onClick={() => scroll("right")}
            disabled={!canScrollRight}
            className={`w-14 h-12 flex items-center justify-center rounded-xl transition-all ${canScrollRight ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-md" : "bg-transparent text-primary/40"}`}
            aria-label="Scroll right"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
}
