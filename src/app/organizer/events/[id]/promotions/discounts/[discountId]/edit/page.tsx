"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { getEventById, getEventDiscounts } from "@/lib/api/events";
import DiscountForm from "../../../_components/DiscountForm";

export default function EditDiscountPage() {
  const params = useParams();
  const id = params?.id as string;
  const discountId = params?.discountId as string;
  const { data: session, status } = useSession();

  const [discount, setDiscount] = useState<any | null>(null);
  const [ticketClasses, setTicketClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "loading" || !session?.accessToken || !id) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      getEventDiscounts(session.accessToken as string, id),
      getEventById(session.accessToken as string, id).catch(() => null),
    ])
      .then(([rows, eventData]) => {
        if (cancelled) return;
        const match = (Array.isArray(rows) ? rows : []).find(
          (d: any) => String(d.id) === String(discountId),
        );
        setDiscount(match || null);
        setNotFound(!match);
        setTicketClasses(eventData?.ticket_types || []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setError(err.message || "Failed to load this discount");
        setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, discountId, session?.accessToken, status]);

  const backHref = `/organizer/events/${id}/promotions/discounts`;

  return (
    <div>
      <div className="row sb wrap" style={{ marginBottom: 20 }}>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <Link
            href={`${backHref}/${discountId}`}
            className="ib o"
            title="Back to discount details"
            aria-label="Back to discount details"
          >
            <ArrowLeft className="h-[20px] w-[20px]" />
          </Link>
          <div>
            <h1>Edit discount code</h1>
            <p className="mu mt4">
              Update this code. Changes apply to new checkouts only.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <p className="mu">Loading discount...</p>
      ) : notFound || !discount ? (
        <div className="col g12">
          <div className="bx mu" style={{ textAlign: "center", padding: "40px 20px" }}>
            {error || "This discount code no longer exists for this event."}
          </div>
          <Link href={backHref} className="row g8 sm mu">
            <ArrowLeft className="h-4 w-4" /> Back to discount codes
          </Link>
        </div>
      ) : (
        <DiscountForm
          key={discount.id}
          token={session?.accessToken as string}
          eventId={id}
          ticketClasses={ticketClasses}
          discount={discount}
        />
      )}
    </div>
  );
}
