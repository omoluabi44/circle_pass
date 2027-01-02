"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity, LayoutDashboard, Eye, CalendarDays, Users, MessageSquare,
  Mail, Image as ImageIcon, HeartHandshake, Ticket, Banknote, CreditCard,
  TrendingUp, FileText, ScanLine, BarChart3, Settings, ShieldCheck, Bell,
  Menu, X, LogOut, Search, Home, MoreHorizontal, RefreshCw, AlertCircle,
  ChevronRight, Vote, SlidersHorizontal, Heart, Award,
} from "lucide-react";
import { RoleSwitcher } from "@/components/ui/RoleSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Logo } from "@/components/ui/Logo";
import { signOut, useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

type NavItem = {
  name: string;
  href: string;
  icon: typeof Home;
  match?: string[];
  hint?: string;
};

type NavSection = { label?: string; items: NavItem[] };

const SECTIONS: NavSection[] = [
  {
    items: [
      { name: "Home", href: "/admin", icon: LayoutDashboard, hint: "What needs the team today" },
      { name: "Needs a look", href: "/admin/needs-a-look", icon: Eye, hint: "Badges, ambassadors and reported photos" },
    ],
  },
  {
    label: "What is on CirclePass",
    items: [
      { name: "Events", href: "/admin/events", icon: CalendarDays, hint: "Review, hide, transfer and edit events" },
      { name: "Voting", href: "/admin/voting", icon: Vote, hint: "Contests, nominations, votes and the voting switch" },
      { name: "Conferences", href: "/admin/conferences", icon: CalendarDays, hint: "Conference programmes, speakers, sponsors and the day" },
      { name: "Communities", href: "/admin/communities", icon: Users, hint: "Clubs and groups that meet again and again" },
      { name: "Circle Match", href: "/admin/match", icon: Heart, hint: "Safety reports, rules and events with Circle Match on" },
      { name: "Circle Score", href: "/admin/score", icon: Award, hint: "Loyalty points, levels and held points" },
      { name: "People", href: "/admin/users", icon: Users, match: ["/admin/users", "/admin/organizers", "/admin/verifications"], hint: "Accounts, roles and verification" },
      { name: "Messages", href: "/admin/support", icon: MessageSquare, hint: "Support tickets" },
      { name: "Newsletter", href: "/admin/newsletter", icon: Mail, hint: "Subscribers and campaigns" },
      { name: "Gallery reports", href: "/admin/gallery", icon: ImageIcon, hint: "Reported gallery uploads" },
      { name: "Ambassadors", href: "/admin/ambassadors", icon: HeartHandshake, hint: "Ambassador applications" },
    ],
  },
  {
    label: "Money",
    items: [
      { name: "Orders", href: "/admin/orders", icon: Ticket, hint: "Search orders and resend tickets" },
      { name: "Tickets", href: "/admin/tickets", icon: Ticket, hint: "Attendee tickets and ticket types" },
      { name: "Withdrawals", href: "/admin/payouts", icon: CreditCard, hint: "Payout monitor" },
      { name: "Transactions", href: "/admin/transactions", icon: Banknote, hint: "Orders and payment references" },
      { name: "Promoters", href: "/admin/promoters", icon: TrendingUp, hint: "Promoter programmes and payouts" },
      { name: "Reports", href: "/admin/reports", icon: FileText, hint: "Money reports and CSV export" },
    ],
  },
  {
    label: "Control",
    items: [
      { name: "Scanner", href: "/admin/passcontrol", icon: ScanLine, hint: "PassControl for any event" },
      { name: "Analytics", href: "/admin/analytics", icon: BarChart3, hint: "Visits, tickets and sales" },
      { name: "Activity log", href: "/admin/audit", icon: Activity, hint: "Every admin and organiser action" },
      { name: "What is switched on", href: "/admin/switched-on", icon: SlidersHorizontal, hint: "Turn new parts on or off for the live site" },
      { name: "Settings", href: "/admin/settings", icon: Settings, hint: "Fees, limits, contacts, categories and gateway" },
      { name: "Admin team", href: "/admin/admin-team", icon: ShieldCheck, hint: "Who can do what" },
    ],
  },
];

const ALL_ITEMS = SECTIONS.flatMap((section) => section.items);

function isActive(pathname: string, item: NavItem) {
  if (item.href === "/admin") return pathname === "/admin";
  if (item.match) return item.match.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"));
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [needsCount, setNeedsCount] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
    setSearchOpen(false);
    setSearchQuery("");
  }, [pathname]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`${API_URL}/admin/overview/`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || cancelled) return;
        const count =
          Number(data.pending_payouts_count || 0) +
          Number(data.failed_payouts_count || 0) +
          Number(data.pending_verifications_count || 0) +
          Number(data.pending_ambassadors_count || 0) +
          Number(data.reported_gallery_count || 0) +
          Number(data.open_support_tickets_count || 0);
        setNeedsCount(count);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      const timer = window.setTimeout(() => searchInputRef.current?.focus(), 30);
      return () => window.clearTimeout(timer);
    }
  }, [searchOpen]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ALL_ITEMS;
    return ALL_ITEMS.filter((item) =>
      `${item.name} ${item.hint || ""}`.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const goFirst = () => {
    if (!filteredItems.length) return;
    setSearchOpen(false);
    router.push(filteredItems[0].href);
  };

  const userEmail = session?.user?.email || "CirclePass team";
  const userName = (session as any)?.user?.name || "CirclePass team";

  const sideLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={active ? "on" : ""}
        aria-current={active ? "page" : undefined}
        onClick={() => setMobileMenuOpen(false)}
      >
        <span className="si6"><Icon className="h-[19px] w-[19px]" aria-hidden="true" /></span>
        {item.name}
      </Link>
    );
  };

  const bottomLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={active ? "on" : ""}
        aria-current={active ? "page" : undefined}
      >
        <Icon className="i" aria-hidden="true" />
        {item.name === "Needs a look" ? "Look" : item.name}
      </Link>
    );
  };

  return (
    <div className="cp-public adm-shell">
      <div className="dash">
        <aside className="side s6 sa14" aria-label="Admin navigation">
          <Link href="/" className="s6l" aria-label="CirclePass home">
            <Logo className="inline-flex min-h-11 items-center gap-2" />
          </Link>

          <nav aria-label="Admin sections">
            {SECTIONS.map((section, idx) => (
              <div key={section.label || `section-${idx}`}>
                {section.label && <p className="s6h">{section.label}</p>}
                {section.items.map(sideLink)}
              </div>
            ))}
          </nav>

          <div className="gr" style={{ flex: 1 }} />

          <div className="cp-dash-role"><RoleSwitcher /></div>
          <div className="row sb" style={{ padding: "8px 4px", gap: 8 }}>
            <div className="row" style={{ gap: 8, minWidth: 0 }}>
              <span className="av" style={{ width: 36, height: 36, fontSize: 13 }}>
                {userName.slice(0, 1).toUpperCase()}
              </span>
              <span style={{ minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 13, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 112 }}>{userName}</b>
                <small style={{ display: "block", fontSize: 11, color: "var(--mu)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 112 }}>{userEmail}</small>
              </span>
            </div>
            <ThemeToggle />
          </div>
          <button
            type="button"
            className="row"
            style={{ gap: 8, minHeight: 44, padding: "0 12px", color: "var(--no)", fontWeight: 600, fontSize: 14 }}
            onClick={() => signOut({ callbackUrl: "/login" })}
          >
            <LogOut className="h-[18px] w-[18px]" aria-hidden="true" /> Log out
          </button>
        </aside>

        <div className="cp-org-mobile-top">
          <Link href="/" aria-label="CirclePass home"><Logo className="inline-flex min-h-11 items-center gap-2" /></Link>
          <div className="row" style={{ gap: 4 }}>
            <ThemeToggle />
            <button type="button" className="ib o" aria-label="Open admin menu" onClick={() => setMobileMenuOpen(true)}>
              <Menu className="i" />
            </button>
          </div>
        </div>

        <main className="dm pgin adm-main">
          <div className="dt0 adm-top">
            <button type="button" className="fa" onClick={() => setSearchOpen(true)}>
              <Search className="i" aria-hidden="true" />
              <span className="gr">Find anything</span>
              <kbd className="hs">Ctrl K</kbd>
            </button>
            <span className="gr hs" />
            <Link href="/admin/needs-a-look" className="ib o adm-bell" aria-label={`Needs a look${needsCount ? ` (${needsCount})` : ""}`} title="Needs a look">
              <Bell className="i" aria-hidden="true" />
              {needsCount > 0 && <span className="adm-badge">{needsCount > 99 ? "99+" : needsCount}</span>}
            </Link>
            <span className="adm-theme"><ThemeToggle /></span>
            <Link href="/admin/settings" className="ib o" aria-label="Admin settings" title="Settings">
              <Settings className="i" aria-hidden="true" />
            </Link>
          </div>

          {children}
        </main>

        <nav className="btm b6" aria-label="Admin phone navigation">
          {bottomLink(ALL_ITEMS[0])}
          {bottomLink(ALL_ITEMS[1])}
          {bottomLink(ALL_ITEMS.find((i) => i.href === "/admin/orders")!)}
          {bottomLink(ALL_ITEMS.find((i) => i.href === "/admin/passcontrol")!)}
          <button type="button" onClick={() => setMobileMenuOpen(true)}>
            <MoreHorizontal className="i" aria-hidden="true" />
            More
          </button>
        </nav>

        {mobileMenuOpen && (
          <div className="cp-org-drawer" role="dialog" aria-modal="true" aria-label="Admin menu">
            <div className="cp-org-drawer-card">
              <div className="row sb" style={{ marginBottom: 12 }}>
                <Logo className="inline-flex min-h-11 items-center gap-2" />
                <button type="button" className="ib o" aria-label="Close admin menu" onClick={() => setMobileMenuOpen(false)}>
                  <X className="i" />
                </button>
              </div>
              <div className="cp-dash-role"><RoleSwitcher /></div>
              <div className="cp-org-drawer-links">
                {SECTIONS.map((section, idx) => (
                  <div key={section.label || `drawer-${idx}`}>
                    {section.label && <p className="s6h" style={{ padding: "12px 12px 4px" }}>{section.label}</p>}
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={isActive(pathname, item) ? "on" : ""}
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <Icon className="h-[19px] w-[19px]" /> {item.name}
                        </Link>
                      );
                    })}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); signOut({ callbackUrl: "/login" }); }}
                  style={{ color: "var(--no)" }}
                >
                  <LogOut className="h-[19px] w-[19px]" /> Log out
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {searchOpen && (
        <div className="adm-search" role="dialog" aria-modal="true" aria-label="Search admin pages" onClick={() => setSearchOpen(false)}>
          <div className="adm-search-box" onClick={(event) => event.stopPropagation()}>
            <div className="adm-search-input">
              <Search className="i" aria-hidden="true" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") goFirst();
                }}
                placeholder="Find an admin page — orders, people, settings…"
                aria-label="Search admin pages"
              />
              <button type="button" className="ib o" aria-label="Close search" onClick={() => setSearchOpen(false)}>
                <X className="i" />
              </button>
            </div>
            <div className="adm-search-results">
              {filteredItems.length === 0 ? (
                <p className="mu" style={{ padding: "18px 8px", fontSize: 14 }}>
                  No admin page matches “{searchQuery}”.
                </p>
              ) : (
                filteredItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="cp-search-row"
                      onClick={() => setSearchOpen(false)}
                    >
                      <span className="cp-search-icon"><Icon className="h-[19px] w-[19px]" /></span>
                      <span className="gr" style={{ minWidth: 0 }}>
                        <strong>{item.name}</strong>
                        <small>{item.hint}</small>
                      </span>
                      <ChevronRight className="i" style={{ width: 18, height: 18, color: "var(--mu)" }} />
                    </Link>
                  );
                })
              )}
            </div>
            <div className="adm-search-foot">
              <span><RefreshCw className="i" /> Enter opens the first page</span>
              <span><AlertCircle className="i" /> Esc closes</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
