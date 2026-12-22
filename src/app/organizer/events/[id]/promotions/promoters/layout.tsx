"use client";

import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export default function PromotersLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useParams();
  const id = params?.id as string;
  const base = `/organizer/events/${id}/promotions/promoters`;

  const tabs = [
    { name: "Overview", href: base },
    { name: "Invitations & Promoters", href: `${base}/invitations` },
    { name: "Commission Settings", href: `${base}/settings` },
    { name: "Sales & Commissions", href: `${base}/sales` },
    { name: "Payouts & Transactions", href: `${base}/payouts` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/organizer/events/${id}/promotions`}
          className="p-2 hover:bg-secondary rounded-lg text-muted-foreground transition-colors"
          title="Back to Promotions"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Promoters</h1>
          <p className="text-sm text-muted-foreground">
            Invitation-only promoter partnerships, commissions and payouts.
          </p>
        </div>
      </div>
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
