"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { getEventById } from "@/lib/api/events";
import DiscountForm from "../../_components/DiscountForm";

export default function CreateDiscountPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [ticketClasses, setTicketClasses] = useState<any[]>([]);
  const [eventStatus, setEventStatus] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === "loading" || !session?.accessToken || !id) return;
    getEventById(session.accessToken as string, id)
      .then((event) => {
        setTicketClasses(event?.ticket_types || []);
        setEventStatus(event?.status || "");
      })
      .catch(() => setTicketClasses([]))
      .finally(() => setLoading(false));
  }, [id, session?.accessToken, status]);

  const isLocked = ["COMPLETED", "CANCELLED", "ARCHIVED"].includes(eventStatus.toUpperCase());

  return (
    <div>
      <div className="row sb wrap" style={{ marginBottom: 20 }}>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <Link
            href={`/organizer/events/${id}/promotions/discounts`}
            className="ib o"
            title="Back to discount codes"
            aria-label="Back to discount codes"
          >
            <ArrowLeft className="h-[20px] w-[20px]" />
          </Link>
          <div>
            <h1>Create discount code</h1>
            <p className="mu mt4">
              Reduced ticket prices for this event only.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <p className="mu">Loading ticket classes...</p>
      ) : isLocked ? (
        <div className="bx mu">
          This event has ended. Promo codes are locked.
        </div>
      ) : (
        <DiscountForm
          token={session?.accessToken as string}
          eventId={id}
          ticketClasses={ticketClasses}
        />
      )}
    </div>
  );
}
