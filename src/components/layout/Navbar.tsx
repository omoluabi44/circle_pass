"use client";

import { AddToHomeScreen } from "@/components/ui/AddToHomeScreen";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';
import {
  Menu, X, Plus, Ticket, LogOut, LayoutDashboard, Settings, MessageCircle,
  ChevronDown,
} from 'lucide-react';
import { useSession, signOut } from "@/context/AuthContext";
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { WHATSAPP_URL } from '@/lib/constants';

export function ProfileIcon({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="18" cy="18" r="16.5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="18" cy="14" r="5" fill="currentColor" />
      <path
        d="M8.5 29.5c1.2-4.4 4.9-7 9.5-7s8.3 2.6 9.5 7"
        fill="currentColor"
      />
    </svg>
  );
}

function initialsFor(name?: string | null, email?: string | null) {
  const source = (name || email || '').trim();
  if (!source) return '';
  if (source.includes('@')) return source.charAt(0).toUpperCase();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

export function Navbar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileVotingOpen, setIsMobileVotingOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const { data: session, status } = useSession();
  const user: any = session?.user;
  const isAuthed = status === 'authenticated';

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setIsAccountOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsAccountOpen(false);
        setIsMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const navLinks = [
    { href: '/', label: 'Home' },
    { href: '/events', label: 'Events' },
    { href: '/#voting', label: 'E-Voting' },
    { href: '/pricing', label: 'Pricing' },
    { href: '/about', label: 'About Us' },
  ];

  const role = user?.role || 'ATTENDEE';
  const dashboardHref = role === 'ADMIN' ? '/admin' : role === 'ORGANIZER' ? '/organizer' : '/dashboard';
  const settingsHref = role === 'ADMIN' ? '/admin/settings' : role === 'ORGANIZER' ? '/organizer/account' : '/dashboard/profile';
  const createEventHref = isAuthed && (role === 'ORGANIZER' || role === 'ADMIN')
    ? '/organizer/events/create'
    : '/register?callbackUrl=/organizer/events/create';
  const avatarSrc = typeof user?.avatar === 'string' && user.avatar ? user.avatar : '';
  const initials = initialsFor(user?.name || user?.username, user?.email);

  const dropdownItems = [
    { href: dashboardHref, label: 'Dashboard', icon: LayoutDashboard },
    { href: '/dashboard/tickets', label: 'My Tickets', icon: Ticket },
    { href: settingsHref, label: 'Settings', icon: Settings },
    { href: WHATSAPP_URL, label: 'Chat with us on WhatsApp', icon: MessageCircle, external: true },
  ];

  return (
    <header className="fixed top-0 z-50 w-full px-3 pt-3">
      <div className="mx-auto flex items-center justify-between px-5 py-3 max-w-7xl rounded-2xl bg-background/95 backdrop-blur-xl border border-border/70 shadow-sm relative">

        {/* Logo */}
        <div className="flex items-center">
          <Logo />
        </div>

        {/* Desktop Links (Centered) */}
        <nav className="hidden md:flex gap-1 absolute left-1/2 -translate-x-1/2">
          {navLinks.map((link) => (
            link.label === 'E-Voting' ? (
              <div key={link.label} className="relative group">
                <button className="text-sm font-medium px-4 py-2 rounded-lg hover:bg-muted/80 transition-colors text-foreground hover:text-primary flex items-center gap-1">
                  {link.label}
                  <ChevronDown className="w-4 h-4" />
                </button>
                <div className="absolute top-full left-0 mt-2 w-52 bg-background border border-border rounded-xl shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-all">
                  <Link href="/coming-soon" className="block px-4 py-3 text-sm text-foreground hover:bg-secondary hover:text-primary rounded-t-xl transition-colors border-b border-border">
                    Voting Campaigns
                  </Link>
                  <Link href="/coming-soon" className="block px-4 py-3 text-sm text-foreground hover:bg-secondary hover:text-primary rounded-b-xl transition-colors">
                    Nominations
                  </Link>
                </div>
              </div>
            ) : (
              <Link
                key={link.label}
                href={link.href}
                className="text-sm font-medium px-4 py-2 rounded-lg hover:bg-muted/80 transition-colors text-foreground hover:text-primary"
              >
                {link.label}
              </Link>
            )
          ))}
        </nav>

        {/* Right controls */}
        <div className="flex items-center gap-1 sm:gap-2">

          <AddToHomeScreen />
          <ThemeToggle />

          {/* Account / profile icon */}
          <div className="relative" ref={accountRef}>
            <button
              type="button"
              onClick={() => setIsAccountOpen((open) => !open)}
              aria-label="Account"
              aria-haspopup="menu"
              aria-expanded={isAccountOpen}
              className="account-profile-btn w-9 h-9 rounded-full flex items-center justify-center text-[#5B4BC4] dark:text-[#C8BEF0] transition-colors duration-200 hover:bg-[#EEEBFB] dark:hover:bg-[#C8BEF0]/15 focus-visible:bg-[#EEEBFB] dark:focus-visible:bg-[#C8BEF0]/15 focus-visible:outline-none overflow-hidden"
            >
              {isAuthed ? (
                avatarSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarSrc} alt="" className="w-8 h-8 rounded-full object-cover" />
                ) : (
                  <span className="w-9 h-9 rounded-full border border-current flex items-center justify-center text-[11px] font-bold leading-none">
                    {initials || <ProfileIcon size={22} />}
                  </span>
                )
              ) : (
                <ProfileIcon size={36} />
              )}
            </button>

            {isAccountOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-60 bg-background border border-border rounded-xl shadow-xl overflow-hidden z-50"
              >
                {isAuthed ? (
                  <>
                    <div className="px-4 py-3 border-b border-border">
                      <p className="text-sm font-bold text-foreground truncate">{user?.name || user?.username || 'Account'}</p>
                      <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                    </div>
                    {dropdownItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.label}
                          href={item.href}
                          role="menuitem"
                          target={item.external ? '_blank' : undefined}
                          rel={item.external ? 'noopener noreferrer' : undefined}
                          onClick={() => setIsAccountOpen(false)}
                          className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-foreground hover:bg-secondary hover:text-primary transition-colors"
                        >
                          <Icon className="w-4 h-4" />
                          {item.label}
                        </Link>
                      );
                    })}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsAccountOpen(false);
                        signOut({ callbackUrl: '/login' });
                      }}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors border-t border-border"
                    >
                      <LogOut className="w-4 h-4" />
                      Log Out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      role="menuitem"
                      onClick={() => setIsAccountOpen(false)}
                      className="block px-4 py-3 text-sm font-semibold text-foreground hover:bg-secondary hover:text-primary transition-colors border-b border-border"
                    >
                      Login
                    </Link>
                    <Link
                      href="/register"
                      role="menuitem"
                      onClick={() => setIsAccountOpen(false)}
                      className="block px-4 py-3 text-sm font-semibold text-foreground hover:bg-secondary hover:text-primary transition-colors"
                    >
                      Sign Up
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>

          <Link
            href={createEventHref}
            className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium bg-primary text-primary-foreground px-5 py-2.5 rounded-full hover:bg-primary/90 transition-all shadow-md hover:shadow-lg"
          >
            <Plus className="w-4 h-4" />
            Create Event
          </Link>

          {/* Mobile Menu Button */}
          <button
            type="button"
            className="md:hidden p-2 text-muted-foreground hover:bg-muted rounded-lg transition-colors ml-1"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label="Toggle menu"
          >
            {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {isMobileMenuOpen && (
        <div className="md:hidden mx-3 mt-2 p-4 rounded-2xl bg-background shadow-lg border border-border max-h-[80vh] overflow-y-auto">
          <nav className="flex flex-col space-y-2">
            {navLinks.map((link) => (
              link.label === 'E-Voting' ? (
                <div key={link.label} className="flex flex-col border-b border-border">
                  <button
                    type="button"
                    onClick={() => setIsMobileVotingOpen(!isMobileVotingOpen)}
                    className="flex items-center justify-between w-full text-base font-medium px-2 py-4 text-foreground hover:text-primary transition-colors"
                  >
                    <span>{link.label}</span>
                    <ChevronDown className={`w-4 h-4 text-primary transition-transform duration-200 ${isMobileVotingOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isMobileVotingOpen && (
                    <div className="flex flex-col bg-secondary/20 rounded-xl mb-3 overflow-hidden">
                      <Link
                        href="/coming-soon"
                        className="text-sm font-medium px-6 py-3.5 border-b border-border/40 text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors"
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        Voting Campaigns
                      </Link>
                      <Link
                        href="/coming-soon"
                        className="text-sm font-medium px-6 py-3.5 text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors"
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        Nominations
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  key={link.label}
                  href={link.href}
                  className="text-base font-medium px-2 py-4 border-b border-border text-foreground hover:text-primary transition-colors block"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  {link.label}
                </Link>
              )
            ))}
            <div className="h-px bg-muted my-2" />

            <Link
              href={createEventHref}
              className="flex items-center justify-center gap-2 w-full text-base font-bold px-4 py-3 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <Plus className="w-5 h-5" />
              Create Event
            </Link>

            {isAuthed ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between p-3 rounded-xl bg-secondary/60 border border-border">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
                      {avatarSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatarSrc} alt="" className="w-9 h-9 object-cover" />
                      ) : (
                        initials || 'A'
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{user?.name || user?.username || 'Account'}</p>
                      <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                    </div>
                  </div>
                </div>
                {dropdownItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      target={item.external ? '_blank' : undefined}
                      rel={item.external ? 'noopener noreferrer' : undefined}
                      className="flex items-center gap-2 w-full text-sm font-semibold px-4 py-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-foreground transition-colors"
                      onClick={() => setIsMobileMenuOpen(false)}
                    >
                      <Icon className="w-4 h-4 text-primary" />
                      {item.label}
                    </Link>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    signOut({ callbackUrl: '/login' });
                  }}
                  className="flex items-center justify-center gap-2 w-full text-sm font-bold px-4 py-2.5 rounded-xl text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Log Out
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  href="/login"
                  className="text-center text-sm font-semibold px-4 py-3 rounded-xl border border-border hover:bg-secondary text-foreground transition-colors"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  className="text-center text-sm font-semibold px-4 py-3 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  Sign Up
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
