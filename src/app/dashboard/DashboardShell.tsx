"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RoleSwitcher } from "@/components/ui/RoleSwitcher";
import { ScoreNavLink } from "@/components/score/ScoreNavLink";

export default function AttendeeDashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const tabs = [
    { label: "My Circle", href: "/dashboard" },
    { label: "Tickets", href: "/dashboard/tickets" },
    { label: "People", href: "/dashboard/people" },
    { label: "Profile", href: "/dashboard/profile" },
  ];
  const isOn = (href: string) => (
    href === "/dashboard"
      ? pathname === "/dashboard" || pathname === "/dashboard/saved" || pathname === "/dashboard/following" || pathname.startsWith("/dashboard/staff") || pathname.startsWith("/dashboard/promoter")
      : pathname.startsWith(href)
  );

  return (
    <div className="cp-public">
      <div className="w" style={{ paddingBlock: "24px 100px", maxWidth: 1080 }}>
        <div className="cp-dash-role"><RoleSwitcher /></div>
        <div className="tabs cp-dash-tabs" style={{ justifyContent: "safe center", marginBottom: 34 }}>
          {tabs.map((tab) => (
            <Link key={tab.href} href={tab.href} className={isOn(tab.href) ? "on" : ""}>{tab.label}</Link>
          ))}
          <ScoreNavLink />
        </div>
        {children}
      </div>

      <nav className="btm" aria-label="Your area">
        <Link href="/events" className={pathname.startsWith("/events") ? "on" : ""}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500" /></svg>
          Discover
        </Link>
        <Link href="/dashboard/tickets" className={isOn("/dashboard/tickets") ? "on" : ""}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v3.500a1.800 1.800 0 0 0 0 3.500V17H4v-3a1.800 1.800 0 0 0 0-3.500zM14 7v10" /></svg>
          Tickets
        </Link>
        <Link href="/dashboard" className={pathname === "/dashboard" ? "on" : ""}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="9" r="3.500" /><path d="M3 19c.6-3.500 3-5 6-5s5.400 1.500 6 5M15.500 5.800a3.500 3.500 0 0 1 0 6.400M17.500 14.500c2 .6 3.200 2 3.500 4.500" /></svg>
          My Circle
        </Link>
        <Link href="/dashboard/people" className={isOn("/dashboard/people") ? "on" : ""}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M2.500 19c.5-3 2.500-4.500 5.500-4.500S13 16 13.500 19M13 14.500c1.600-.500 3.300-.300 4.800.700 1.200.800 1.800 2 2.200 3.800" /></svg>
          People
        </Link>
        <Link href="/dashboard/profile" className={isOn("/dashboard/profile") ? "on" : ""}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.500" r="4" /><path d="M4.500 20c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500" /></svg>
          Profile
        </Link>
      </nav>
    </div>
  );
}
