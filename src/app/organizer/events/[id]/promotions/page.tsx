"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { getEventDiscounts, getEventReferrals } from "@/lib/api/events";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export default function PromotionsPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [discountCount, setDiscountCount] = useState<number | null>(null);
  const [referralCount, setReferralCount] = useState<number | null>(null);

  useEffect(() => {
    if (status === "loading" || !session?.accessToken || !id) return;
    const token = session.accessToken as string;
    getEventDiscounts(token, id)
      .then((data) => {
        const rows = Array.isArray(data) ? data : [];
        setDiscountCount(rows.filter((d: any) => (d.type || d.discount_type) !== "REFERRAL").length);
      })
      .catch(() => setDiscountCount(0));
    getEventReferrals(token, id)
      .then((data) => setReferralCount(Array.isArray(data) ? data.length : 0))
      .catch(() => setReferralCount(0));
  }, [id, session, status]);

  const base = `/organizer/events/${id}/promotions`;
  const cards = [
    {
      title: "Discounts",
      text: "Create discount codes to offer attendees reduced ticket prices.",
      badge: discountCount === null ? "Loading…" : `${plural(discountCount, "discount code")} created`,
      primary: { href: `${base}/discounts/create`, label: "Create discount code" },
      secondary: { href: `${base}/discounts`, label: "View all discount codes" },
    },
    {
      title: "Promoters",
      text: "Invite promoters, set commission terms per ticket category, track attributed sales and monitor payouts.",
      badge: "Invitation-only partnerships",
      primary: { href: `${base}/promoters`, label: "Manage promoters" },
      secondary: { href: `${base}/promoters/settings`, label: "Commission settings" },
    },
    {
      title: "Referrals",
      text: "Create referral codes to track who generates ticket sales for this event.",
      badge: referralCount === null ? "Loading…" : `${plural(referralCount, "referral code")} created`,
      primary: { href: `${base}/referrals/create`, label: "Create referral" },
      secondary: { href: `${base}/referrals`, label: "View all referrals" },
    },
  ];

  return (
    <>
      <div>
        <h1>Promotions</h1>
        <p className="mu mt4">Create and manage discount and referral codes, and run invitation-only promoter programmes.</p>
      </div>

      <div className="col g16 mt24">
        {cards.map((card) => (
          <div key={card.title} className="bx row sb wrap" style={{ gap: 20 }}>
            <div className="gr" style={{ minWidth: 240 }}>
              <div className="row wrap g8">
                <h2 style={{ fontSize: 24 }}>{card.title}</h2>
                <span className="tag">{card.badge}</span>
              </div>
              <p className="mu sm mt8" style={{ maxWidth: 520 }}>{card.text}</p>
            </div>
            <div className="row wrap">
              <Link className="bt s" href={card.primary.href}>{card.primary.label}</Link>
              <Link className="bt w2 s" href={card.secondary.href}>{card.secondary.label}</Link>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
