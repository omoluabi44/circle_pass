"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calendar,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Sparkles,
  Ticket,
  User as UserIcon,
  Users,
  Vote,
} from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useSession, signOut } from "@/context/AuthContext";
import { WHATSAPP_URL } from "@/lib/constants";
import { ScoreNavLink } from "@/components/score/ScoreNavLink";

function initialsFor(name?: string | null, email?: string | null) {
  const source = (name || email || "").trim();
  if (!source) return "";
  if (source.includes("@")) return source.charAt(0).toUpperCase();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

type NavItem = {
  href: string;
  label: string;
  dropdown?: Array<{ href: string; label: string; sub: string; icon: React.ComponentType<{ className?: string }> }>;
};

type SearchEvent = {
  id: number;
  slug: string;
  title: string;
  dateLabel: string;
  venue: string;
  organizer: string;
  organizerId: number | null;
  startTime: number;
};

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchEvents, setSearchEvents] = useState<SearchEvent[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFetched, setSearchFetched] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchPanelRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const { data: session, status } = useSession();
  const user: any = session?.user;
  const isAuthed = status === "authenticated";
  const role = user?.role || "ATTENDEE";

  const dashboardHref = role === "ADMIN" ? "/admin" : role === "ORGANIZER" ? "/organizer" : "/dashboard";
  const settingsHref = role === "ADMIN" ? "/admin/settings" : role === "ORGANIZER" ? "/organizer/account" : "/dashboard/profile";
  const createEventHref =
    isAuthed && (role === "ORGANIZER" || role === "ADMIN")
      ? "/organizer/events/create"
      : "/register?callbackUrl=/organizer/events/create";

  const navItems: NavItem[] = [
    { href: "/events", label: "Discover" },
    {
      href: "/voting",
      label: "Voting",
      dropdown: [
        { href: "/voting", label: "Vote now", sub: "Awards, pageants & polls", icon: Vote },
        { href: "/voting", label: "Nominations", sub: "Enter yourself or somebody else", icon: Users },
        { href: "/organizer/voting", label: "Create a vote", sub: "For your own awards or poll", icon: Plus },
      ],
    },
    {
      href: "/organizer",
      label: "Organisers",
      dropdown: [
        { href: createEventHref, label: "Create event", sub: "Tickets, line-up & check-in", icon: Calendar },
        { href: "/features", label: "Features", sub: "For every kind of event", icon: Sparkles },
        { href: "/organizer", label: "Organiser page", sub: "Your name, logo & events", icon: LayoutDashboard },
        { href: "/help", label: "Help", sub: "Guides & support", icon: MessageCircle },
      ],
    },
    { href: "/pricing", label: "Pricing" },
  ];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setOpenMenu(null);
    setAccountOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if ((!searchOpen && !mobileOpen) || searchFetched || searchLoading) return;
    let cancelled = false;
    setSearchLoading(true);
    (async () => {
      try {
        const { getPublicEvents } = await import("@/lib/api/events");
        const data = await getPublicEvents({ public: "true" });
        if (cancelled) return;
        const list = Array.isArray(data) ? data : (data.results || []);
        const now = Date.now();
        const mapped: SearchEvent[] = list
          .filter((e: any) => new Date(e.end_time || e.start_time).getTime() > now)
          .map((e: any) => {
            const start = new Date(e.start_time);
            return {
              id: Number(e.id),
              slug: e.slug || String(e.id),
              title: e.title || "Untitled event",
              dateLabel: start.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }),
              venue: e.venue?.name || e.venue_name || e.location_name || (e.is_online ? "Online" : "Venue to be announced"),
              organizer: e.organizer_name || "",
              organizerId: e.organizer || e.organizer_id || null,
              startTime: start.getTime(),
            };
          })
          .sort((a: SearchEvent, b: SearchEvent) => a.startTime - b.startTime)
          .slice(0, 30);
        setSearchEvents(mapped);
        setSearchFetched(true);
      } catch {
        if (!cancelled) setSearchFetched(true);
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [searchOpen, mobileOpen, searchFetched, searchLoading]);

  useEffect(() => {
    if (!searchOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [searchOpen]);

  const searchTerm = query.trim().toLowerCase();
  const eventMatches = searchEvents
    .filter((item) => !searchTerm || `${item.title} ${item.venue} ${item.organizer}`.toLowerCase().includes(searchTerm))
    .slice(0, 6);
  const organizerMatches: Array<{ id: number; name: string }> = [];
  if (searchTerm) {
    const seen = new Set<number>();
    searchEvents.forEach((item) => {
      if (item.organizerId && item.organizer && item.organizer.toLowerCase().includes(searchTerm) && !seen.has(item.organizerId)) {
        seen.add(item.organizerId);
        organizerMatches.push({ id: item.organizerId, name: item.organizer });
      }
    });
  }
  const organizerMatchesSlice = organizerMatches.slice(0, 3);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      const target = event.target as Node;
      if (accountRef.current && !accountRef.current.contains(target)) setAccountOpen(false);
      if (searchPanelRef.current && searchPanelRef.current.contains(target)) return;
      if (headerRef.current && !headerRef.current.contains(target)) {
        setOpenMenu(null);
        setSearchOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountOpen(false);
        setMobileOpen(false);
        setOpenMenu(null);
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      router.push("/events");
    } else {
      router.push(`/events?q=${encodeURIComponent(q)}`);
    }
    setSearchOpen(false);
    setMobileOpen(false);
    setQuery("");
  };

  const avatarSrc = typeof user?.avatar === "string" && user.avatar ? user.avatar : "";
  const initials = initialsFor(user?.name || user?.username, user?.email);
  const isActive = (href: string) => href !== "/" && (pathname === href || pathname.startsWith(`${href}/`));

  const accountMenu = (
    <div className="cp-account-menu" role="menu">
      {isAuthed ? (
        <>
          <div className="cp-account-head">
            <strong>{user?.name || user?.username || "Account"}</strong>
            <span>{user?.email}</span>
          </div>
          <Link href={dashboardHref} role="menuitem" className="cp-account-item" onClick={() => setAccountOpen(false)}>
            <LayoutDashboard className="h-4 w-4" /> Dashboard
          </Link>
          <Link href="/dashboard/tickets" role="menuitem" className="cp-account-item" onClick={() => setAccountOpen(false)}>
            <Ticket className="h-4 w-4" /> My tickets
          </Link>
          <Link href="/dashboard/people" role="menuitem" className="cp-account-item" onClick={() => setAccountOpen(false)}>
            <Users className="h-4 w-4" /> People
          </Link>
          <ScoreNavLink className="cp-account-item" role="menuitem" onClick={() => setAccountOpen(false)} />
          <Link href={settingsHref} role="menuitem" className="cp-account-item" onClick={() => setAccountOpen(false)}>
            <Settings className="h-4 w-4" /> Settings
          </Link>
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" role="menuitem" className="cp-account-item">
            <MessageCircle className="h-4 w-4" /> Chat with us on WhatsApp
          </a>
          <div className="cp-account-sep" />
          <button
            type="button"
            role="menuitem"
            className="cp-account-item is-danger"
            onClick={() => {
              setAccountOpen(false);
              signOut({ callbackUrl: "/login" });
            }}
          >
            <LogOut className="h-4 w-4" /> Log out
          </button>
        </>
      ) : (
        <>
          <Link href="/login" role="menuitem" className="cp-account-item" onClick={() => setAccountOpen(false)}>
            <UserIcon className="h-4 w-4" /> Sign in
          </Link>
          <Link href="/register" role="menuitem" className="cp-account-item" onClick={() => setAccountOpen(false)}>
            <Plus className="h-4 w-4" /> Create account
          </Link>
          <div className="cp-account-sep" />
          <Link href="/find-ticket" role="menuitem" className="cp-account-item" onClick={() => setAccountOpen(false)}>
            <Ticket className="h-4 w-4" /> Find my ticket
          </Link>
        </>
      )}
    </div>
  );

  return (
    <>
      <header ref={headerRef} className={`cp-nav ${scrolled ? "is-scrolled" : ""}`}>
        <div className="cp-wrap cp-nav-inner">
          <Logo className="inline-flex min-h-11 items-center gap-2" />

          <nav className="cp-nav-links" aria-label="Main navigation">
            {navItems.map((item) =>
              item.dropdown ? (
                <div
                  key={item.label}
                  className={`cp-dd ${openMenu === item.label ? "is-open" : ""}`}
                >
                  <button
                    type="button"
                    aria-expanded={openMenu === item.label}
                    aria-haspopup="true"
                    onClick={() => setOpenMenu((current) => (current === item.label ? null : item.label))}
                  >
                    {item.label}
                    <ChevronDown className="cp-caret" aria-hidden="true" />
                  </button>
                  <div className="cp-dd-menu" role="menu">
                    {item.dropdown.map((entry) => {
                      const Icon = entry.icon;
                      return (
                        <Link
                          key={entry.label}
                          href={entry.href}
                          role="menuitem"
                          className="cp-dd-item"
                          onClick={() => setOpenMenu(null)}
                        >
                          <span className="cp-dd-icon">
                            <Icon className="h-5 w-5" />
                          </span>
                          <span>
                            <strong>{entry.label}</strong>
                            <small>{entry.sub}</small>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <Link key={item.label} href={item.href} className={isActive(item.href) ? "is-active" : ""}>
                  {item.label}
                </Link>
              )
            )}
          </nav>

          <div className="cp-nav-actions">
            <button
              type="button"
              className="cp-icon-btn cp-search-btn hidden md:inline-grid"
              aria-label="Search CirclePass"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen(true)}
            >
              <Search className="h-[21px] w-[21px]" aria-hidden="true" />
            </button>
            <ThemeToggle />

            <div className="cp-account" ref={accountRef}>
              <button
                type="button"
                onClick={() => setAccountOpen((open) => !open)}
                aria-label="Your account"
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                className="cp-account-btn"
              >
                {isAuthed ? (
                  avatarSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarSrc} alt="" />
                  ) : (
                    <span>{initials || <UserIcon className="h-5 w-5" />}</span>
                  )
                ) : (
                  <UserIcon className="h-5 w-5" />
                )}
              </button>
              {accountOpen && accountMenu}
            </div>

            <Link href={createEventHref} className="cp-btn cp-btn-sm cp-hide-mobile hidden lg:inline-flex">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create event
            </Link>

            <button
              type="button"
              className="cp-icon-btn cp-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              aria-expanded={mobileOpen}
            >
              <Menu className="h-[22px] w-[22px]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {searchOpen && (
        <>
          <div className="cp-search-backdrop" onClick={() => setSearchOpen(false)} />
          <div ref={searchPanelRef} className="cp-search-panel" role="dialog" aria-modal="true" aria-label="Search CirclePass">
            <div className="cp-search-head">
              <form onSubmit={submitSearch} className="cp-search-form">
                <Search className="h-5 w-5" aria-hidden="true" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Events, organisers..."
                  aria-label="Search events and organisers"
                />
              </form>
              <button type="button" className="cp-icon-btn" aria-label="Close search" onClick={() => setSearchOpen(false)}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <div className="cp-search-body">
              {searchLoading ? (
                <p className="cp-muted">Loading events…</p>
              ) : (
                <>
                  <p className="cp-search-label">{searchTerm ? "Events" : "Coming up"}</p>
                  {eventMatches.length > 0 ? (
                    eventMatches.map((item) => (
                      <Link key={item.id} href={`/e/${item.slug}`} className="cp-search-row" onClick={() => { setSearchOpen(false); setQuery(""); }}>
                        <span className="cp-search-icon"><Calendar className="h-4 w-4" /></span>
                        <span className="min-w-0">
                          <strong>{item.title}</strong>
                          <small>{item.dateLabel} · {item.venue}</small>
                        </span>
                      </Link>
                    ))
                  ) : (
                    <p className="cp-muted">{searchTerm ? `No events match “${query.trim()}”.` : "No upcoming events yet."}</p>
                  )}

                  {organizerMatchesSlice.length > 0 && (
                    <>
                      <p className="cp-search-label" style={{ marginTop: 18 }}>Organisers</p>
                      {organizerMatchesSlice.map((org) => (
                        <Link key={org.id} href={`/organizers/${org.id}`} className="cp-search-row" onClick={() => { setSearchOpen(false); setQuery(""); }}>
                          <span className="cp-search-icon"><Users className="h-4 w-4" /></span>
                          <span className="min-w-0">
                            <strong>{org.name}</strong>
                            <small>Organiser</small>
                          </span>
                        </Link>
                      ))}
                    </>
                  )}

                  <Link
                    href={searchTerm ? `/events?q=${encodeURIComponent(query.trim())}` : "/events"}
                    className="cp-btn cp-btn-secondary cp-btn-sm cp-btn-full"
                    style={{ marginTop: 16 }}
                    onClick={() => { setSearchOpen(false); setQuery(""); }}
                  >
                    {searchTerm ? "See all results" : "Browse all events"}
                  </Link>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {mobileOpen && (
        <div className="cp-mm" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="cp-mm-top">
            <Logo className="inline-flex min-h-11 items-center gap-2" />
            <button type="button" className="cp-icon-btn" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <form onSubmit={submitSearch} className="mb-4 flex items-center gap-2 rounded-full bg-[var(--cp-t1)] px-4">
            <Search className="h-4 w-4 text-[var(--cp-mu)]" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search events, organisers..."
              aria-label="Search events and organisers"
              className="h-12 flex-1 border-0 bg-transparent text-base text-[var(--cp-ink)] outline-none placeholder:text-[var(--cp-mu)]"
            />
          </form>

          {searchEvents.length > 0 && (
            <div className="cp-mm-suggest">
              <p className="cp-search-label">{query.trim() ? "Events" : "Coming up"}</p>
              {(query.trim() ? eventMatches : eventMatches.slice(0, 3)).map((item) => (
                <Link key={item.id} href={`/e/${item.slug}`} className="cp-search-row" onClick={() => { setMobileOpen(false); setQuery(""); }}>
                  <span className="cp-search-icon"><Calendar className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <strong>{item.title}</strong>
                    <small>{item.dateLabel} · {item.venue}</small>
                  </span>
                </Link>
              ))}
            </div>
          )}

          <nav aria-label="Phone navigation">
            <Link href="/events" className={`cp-mm-link ${isActive("/events") ? "is-active" : ""}`} onClick={() => setMobileOpen(false)}>
              Discover
            </Link>
            <Link href="/voting" className={`cp-mm-link ${isActive("/voting") ? "is-active" : ""}`} onClick={() => setMobileOpen(false)}>
              Voting <small>Vote &amp; nominate</small>
            </Link>
            <Link href="/organizer" className={`cp-mm-link ${isActive("/organizer") ? "is-active" : ""}`} onClick={() => setMobileOpen(false)}>
              Organisers
            </Link>
            <Link href="/pricing" className={`cp-mm-link ${isActive("/pricing") ? "is-active" : ""}`} onClick={() => setMobileOpen(false)}>
              Pricing
            </Link>
          </nav>

          <div className="cp-mm-foot">
            <Link href={createEventHref} className="cp-btn cp-btn-full" onClick={() => setMobileOpen(false)}>
              <Plus className="h-5 w-5" aria-hidden="true" /> Create event
            </Link>
            {isAuthed ? (
              <>
                <Link href={dashboardHref} className="cp-btn cp-btn-secondary cp-btn-full" onClick={() => setMobileOpen(false)}>
                  Dashboard
                </Link>
                <Link href="/dashboard/tickets" className="cp-btn cp-btn-secondary cp-btn-full" onClick={() => setMobileOpen(false)}>
                  My tickets
                </Link>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link href="/login" className="cp-btn cp-btn-secondary cp-btn-full" onClick={() => setMobileOpen(false)}>
                  Sign in
                </Link>
                <Link href="/register" className="cp-btn cp-btn-secondary cp-btn-full" onClick={() => setMobileOpen(false)}>
                  Create account
                </Link>
              </div>
            )}
            <div className="cp-mm-secondary">
              <Link href="/how-it-works" onClick={() => setMobileOpen(false)}>How it works</Link>
              <Link href="/find-ticket" onClick={() => setMobileOpen(false)}>Find my ticket</Link>
              <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">WhatsApp us</a>
              {isAuthed && (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--cp-no)]"
                  onClick={() => {
                    setMobileOpen(false);
                    signOut({ callbackUrl: "/login" });
                  }}
                >
                  Log out
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
