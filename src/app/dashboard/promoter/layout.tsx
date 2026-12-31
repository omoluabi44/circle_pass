"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function PromoterHubLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const base = "/dashboard/promoter";
  const tabs = [
    { name: "Overview", href: base },
    { name: "My events", href: `${base}/events` },
    { name: "My links", href: `${base}/links` },
    { name: "Sales & commissions", href: `${base}/sales` },
    { name: "Payouts", href: `${base}/payouts` },
  ];
  return (
    <>
      <div>
        <h1>Promoter Hub</h1>
        <p className="mu mt4">Manage your promoter partnerships, links, commissions and payouts.</p>
      </div>
      <div className="tabs" style={{ marginTop: 18 }}>
        {tabs.map((tab) => {
          const active = tab.href === base ? pathname === base : pathname.startsWith(tab.href);
          return <Link key={tab.name} href={tab.href} className={active ? "on" : ""}>{tab.name}</Link>;
        })}
      </div>
      <div style={{ marginTop: 24 }}>{children}</div>
    </>
  );
}
