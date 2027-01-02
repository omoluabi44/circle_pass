"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Ticket, Users, BarChart, ScanLine, Megaphone, Percent,
  Settings, Edit, Clock, Image as ImageIcon, Lock, CalendarDays, Heart,
} from "lucide-react";

export default function EventManageNav({ eventId }: { eventId: string }) {
  const pathname = usePathname();
  const navItems = [
    { name: "Overview", href: `/organizer/events/${eventId}/overview`, icon: LayoutDashboard },
    { name: "Edit", href: `/organizer/events/${eventId}/edit`, icon: Edit },
    { name: "Tickets", href: `/organizer/events/${eventId}/tickets`, icon: Ticket },
    { name: "Programme", href: `/organizer/events/${eventId}/programme`, icon: CalendarDays },
    { name: "Circle Match", href: `/organizer/events/${eventId}/match`, icon: Heart },
    { name: "Sold out list", href: `/organizer/events/${eventId}/waitlist`, icon: Clock },
    { name: "Interest list", href: `/organizer/events/${eventId}/interest-list`, icon: Users },
    { name: "Attendees", href: `/organizer/events/${eventId}/attendees`, icon: Users },
    { name: "Team", href: `/organizer/events/${eventId}/team`, icon: Users },
    { name: "PassControl", href: `/organizer/events/${eventId}/passcontrol`, icon: ScanLine },
    { name: "Promotions", href: `/organizer/events/${eventId}/promotions`, icon: Percent },
    { name: "Private Access", href: `/organizer/events/${eventId}/private-access`, icon: Lock },
    { name: "Gallery", href: `/organizer/events/${eventId}/gallery`, icon: ImageIcon },
    { name: "Analytics", href: `/organizer/events/${eventId}/analytics`, icon: BarChart },
    { name: "Settings", href: `/organizer/events/${eventId}/settings`, icon: Settings },
  ];

  return (
    <div className="tabs" style={{ borderBottom: 0, paddingInline: "clamp(18px,3.4vw,52px)" }} aria-label="Event management tabs">
      {navItems.map((item) => {
        const isActive = pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link key={item.name} href={item.href} className={isActive ? "on" : ""}>
            <Icon className="h-4 w-4" style={{ marginRight: 6 }} />
            {item.name}
          </Link>
        );
      })}
    </div>
  );
}
