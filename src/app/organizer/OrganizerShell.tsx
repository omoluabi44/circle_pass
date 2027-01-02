"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, CalendarDays, Wallet, ScanLine, Users, Inbox,
  BarChart3, Settings, LifeBuoy, Menu, X, LogOut, Megaphone, Plus, UserCircle, Vote, Repeat, Sparkles,
} from "lucide-react";
import { signOut, useSession } from "@/context/AuthContext";
import { RoleSwitcher } from "@/components/ui/RoleSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Logo } from "@/components/ui/Logo";
import OrganizerOnboardingGate from "./OrganizerOnboardingGate";
import { API_URL } from "@/lib/api/config";
import { aiApi } from "@/lib/ai";

export default function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { data: session } = useSession();
  const [hasStaffAccess, setHasStaffAccess] = useState(false);
  const [scannerOnly, setScannerOnly] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const token = (session as any)?.accessToken as string | undefined;
    if (!token) { setAiReady(false); return; }
    let cancelled = false;
    aiApi("/ai/config/", {}, token).then((res) => {
      if (cancelled) return;
      setAiReady(Boolean(res.ok && res.data?.ready && res.data?.can_organiser));
    });
    return () => { cancelled = true; };
  }, [session?.accessToken]);

  useEffect(() => {
    if (session) {
      const token = (session as any)?.accessToken;
      fetch(`${API_URL}/user/team-roles/`, { headers: { Authorization: `Bearer ${token}` } })
        .then((res) => res.json())
        .then((data) => {
          const accountRole = String((session as any)?.user?.role || "").toUpperCase();
          const isOrganiserAccount = accountRole === "ORGANIZER" || accountRole === "ADMIN";
          if (Array.isArray(data) && data.length > 0) {
            setHasStaffAccess(true);
            const onlyScanner = data.every((r: any) => String(r.role || "").toUpperCase() === "SCANNER");
            const shouldLimitToScanner = onlyScanner && !isOrganiserAccount;
            setScannerOnly(shouldLimitToScanner);
            if (shouldLimitToScanner && !pathname.startsWith("/organizer/passcontrol")) {
              router.replace("/organizer/passcontrol");
            }
          } else {
            setHasStaffAccess(false);
            setScannerOnly(false);
          }
        })
        .catch(() => {});
    }
  }, [session?.accessToken, pathname, router]);

  const mainNav = scannerOnly
    ? [{ name: "PassControl", href: "/organizer/passcontrol", icon: ScanLine }]
    : [
        { name: "Home", href: "/organizer", icon: LayoutDashboard },
        { name: "Events", href: "/organizer/events", icon: CalendarDays },
        { name: "Voting", href: "/organizer/voting", icon: Vote },
        { name: "Communities", href: "/organizer/communities", icon: Repeat },
        { name: "Marketing", href: "/organizer/marketing", icon: Megaphone },
        { name: "Wallet", href: "/organizer/wallet", icon: Wallet },
        ...(aiReady ? [{ name: "Circle AI", href: "/organizer/ai", icon: Sparkles }] : []),
      ];
  const toolNav = scannerOnly
    ? []
    : [
        { name: "PassControl", href: "/organizer/passcontrol", icon: ScanLine },
        { name: "Event Insights", href: "/organizer/analytics", icon: BarChart3 },
        { name: "Audience", href: "/organizer/audience", icon: UserCircle },
        { name: "Team", href: "/organizer/team", icon: Users },
        { name: "Inbox", href: "/organizer/inbox", icon: Inbox },
      ];
  const bottomNav = scannerOnly
    ? []
    : [
        ...(hasStaffAccess ? [{ name: "Staff Access", href: "/dashboard/staff", icon: ScanLine }] : []),
        { name: "Account", href: "/organizer/account", icon: Settings },
        { name: "Support", href: "/organizer/support", icon: LifeBuoy },
      ];

  const isOn = (href: string) => pathname === href || (href !== "/organizer" && pathname.startsWith(href));

  const sideLink = (item: any) => {
    const Icon = item.icon;
    const active = isOn(item.href);
    return (
      <Link key={item.name} href={item.href} className={active ? "on" : ""} aria-current={active ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}>
        <span className="si6"><Icon className="h-[19px] w-[19px]" /></span>
        {item.name}
      </Link>
    );
  };

  return (
    <div className="cp-public">
      <div className="dash">
        <aside className="side s6" aria-label="Organiser navigation">
          <Link href="/" className="s6l" aria-label="CirclePass home">
            <Logo className="inline-flex min-h-11 items-center gap-2" />
          </Link>
          {!scannerOnly && (
            <Link href="/organizer/events/create" className="bt s">
              <Plus className="h-[18px] w-[18px]" aria-hidden="true" /> Create
            </Link>
          )}
          <nav aria-label="Dashboard">
            {mainNav.map(sideLink)}
          </nav>
          {toolNav.length > 0 && <p className="s6h">Tools</p>}
          {toolNav.length > 0 && <nav aria-label="Tools">{toolNav.map(sideLink)}</nav>}
          <div className="gr" style={{ flex: 1 }} />
          {bottomNav.length > 0 && <nav aria-label="Account">{bottomNav.map(sideLink)}</nav>}
          <div style={{ paddingTop: 8 }}><RoleSwitcher /></div>
          <div className="row sb" style={{ padding: "8px 4px" }}>
            <ThemeToggle />
            <button
              type="button"
              className="row"
              style={{ gap: 8, minHeight: 44, color: "var(--no)", fontWeight: 600, fontSize: 14 }}
              onClick={() => signOut({ callbackUrl: "/login" })}
            >
              <LogOut className="h-[18px] w-[18px]" /> Log out
            </button>
          </div>
        </aside>

        <div className="cp-org-mobile-top">
          <Link href="/" aria-label="CirclePass home"><Logo className="inline-flex min-h-11 items-center gap-2" /></Link>
          <div className="row" style={{ gap: 4 }}>
            <ThemeToggle />
            <button type="button" className="ib o" aria-label="Open organiser menu" onClick={() => setMobileMenuOpen(true)}>
              <Menu className="i" />
            </button>
          </div>
        </div>

        <main className="dm pgin">
          {children}
        </main>

        {!scannerOnly && (
          <nav className="btm b6" aria-label="Organiser phone navigation">
            <Link href="/organizer" className={isOn("/organizer") ? "on" : ""}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.500A1.500 1.500 0 0 1 4 19z" /></svg>
              Home
            </Link>
            <Link href="/organizer/events" className={isOn("/organizer/events") ? "on" : ""}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 3v4M16 3v4" /></svg>
              Events
            </Link>
            <Link href="/organizer/wallet" className={isOn("/organizer/wallet") ? "on" : ""}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10.500h18M16 15.500h1.500" /></svg>
              Wallet
            </Link>
            <Link href="/organizer/passcontrol" className={isOn("/organizer/passcontrol") ? "on" : ""}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M4 12h16" /></svg>
              PassControl
            </Link>
            <button type="button" onClick={() => setMobileMenuOpen(true)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 16h16" /></svg>
              More
            </button>
          </nav>
        )}

        {mobileMenuOpen && (
          <div className="cp-org-drawer" role="dialog" aria-modal="true" aria-label="Organiser menu">
            <div className="cp-org-drawer-card">
              <div className="row sb" style={{ marginBottom: 12 }}>
                <Logo className="inline-flex min-h-11 items-center gap-2" />
                <button type="button" className="ib o" aria-label="Close organiser menu" onClick={() => setMobileMenuOpen(false)}>
                  <X className="i" />
                </button>
              </div>
              {!scannerOnly && (
                <Link href="/organizer/events/create" className="bt fw" style={{ marginBottom: 12 }} onClick={() => setMobileMenuOpen(false)}>
                  <Plus className="h-[18px] w-[18px]" /> Create event
                </Link>
              )}
              <div className="cp-org-drawer-links">
                {[...mainNav, ...toolNav, ...bottomNav].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link key={item.name} href={item.href} className={isOn(item.href) ? "on" : ""} onClick={() => setMobileMenuOpen(false)}>
                      <Icon className="h-[19px] w-[19px]" /> {item.name}
                    </Link>
                  );
                })}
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

      <OrganizerOnboardingGate />
    </div>
  );
}
