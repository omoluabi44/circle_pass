"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function PromoterHubLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const base = "/dashboard/promoter";
  const tabs = [
    { name: "Overview", href: base },
    { name: "My Events", href: `${base}/events` },
    { name: "My Links", href: `${base}/links` },
    { name: "Sales & Commissions", href: `${base}/sales` },
    { name: "Payouts", href: `${base}/payouts` },
  ];
  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Promoter Hub</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage your promoter partnerships, links, commissions and payouts.
        </p>
      </header>
      <nav className="flex flex-wrap gap-2 border-b border-border pb-2">
        {tabs.map((tab) => {
          const active = tab.href === base ? pathname === base : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.name}
              href={tab.href}
              className={`px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              {tab.name}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
