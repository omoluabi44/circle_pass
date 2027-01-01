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
    <div>
      <div className="row sb wrap" style={{ marginBottom: 20 }}>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <Link
            href={`/organizer/events/${id}/promotions`}
            className="ib o"
            title="Back to Promotions"
            aria-label="Back to Promotions"
          >
            <ArrowLeft className="h-[20px] w-[20px]" />
          </Link>
          <div>
            <h1>Promoters</h1>
            <p className="mu mt4">
              Invitation-only promoter partnerships, commissions and payouts.
            </p>
          </div>
        </div>
      </div>
      <div className="tabs" style={{ marginBottom: 20 }}>
        {tabs.map((tab) => {
          const active = tab.href === base ? pathname === base : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.name}
              href={tab.href}
              className={active ? "on" : ""}
              aria-current={active ? "page" : undefined}
            >
              {tab.name}
            </Link>
          );
        })}
      </div>
      {children}
    </div>
  );
}
