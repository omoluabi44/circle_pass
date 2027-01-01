"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, Copy, ExternalLink, Trash2, UserPlus,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { deleteEventReferral, getEventReferral } from "@/lib/api/events";
import AttendeeList from "../../_components/AttendeeList";
import { copyToClipboard } from "../../_lib/attendees";

export default function ReferralDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const referralId = params?.referralId as string;
  const { data: session, status } = useSession();

  const [referral, setReferral] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === "loading" || !session?.accessToken || !id || !referralId) return;
    getEventReferral(session.accessToken as string, id, referralId)
      .then(setReferral)
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [id, referralId, session?.accessToken, status]);

  const remove = async () => {
    if (!referral) return;
    if (!confirm("Delete this referral code? Past orders keep their attribution.")) return;
    setBusy(true);
    try {
      await deleteEventReferral(session?.accessToken as string, id, referral.id);
      toast.success("Referral deleted");
      router.push(`/organizer/events/${id}/promotions/referrals`);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete referral");
      setBusy(false);
    }
  };

  if (loading) {
    return <p className="mu">Loading referral...</p>;
  }

  if (notFound || !referral) {
    return (
      <div className="col g12">
        <Link
          href={`/organizer/events/${id}/promotions/referrals`}
          className="row g8 sm mu"
        >
          <ArrowLeft className="h-4 w-4" /> Back to referrals
        </Link>
        <div className="bx mu" style={{ textAlign: "center", padding: "40px 20px" }}>
          This referral no longer exists for this event.
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="row sb wrap" style={{ marginBottom: 20 }}>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <Link
            href={`/organizer/events/${id}/promotions/referrals`}
            className="ib o"
            title="Back to referrals"
            aria-label="Back to referrals"
          >
            <ArrowLeft className="h-[20px] w-[20px]" />
          </Link>
          <div>
            <h1>Referral details</h1>
            <p className="mu mt4">
              Tracking only - no discounts, commissions or payouts.
            </p>
          </div>
        </div>
      </div>

      <section className="bx">
        <div className="row g12">
          <div className="ib">
            <UserPlus className="h-5 w-5" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 className="truncate" style={{ fontSize: 22 }}>{referral.name}</h2>
            <p className="mu sm" style={{ fontFamily: "monospace" }}>{referral.code}</p>
          </div>
        </div>

        <div className="mt16">
          <p className="lbl">Referral link</p>
          <div className="row g8">
            <input
              readOnly
              value={referral.referral_link}
              className="ip"
              style={{ fontSize: 12 }}
            />
            <button
              type="button"
              onClick={() => copyToClipboard(referral.referral_link, "Referral link copied")}
              className="ib o"
              title="Copy referral link"
              aria-label="Copy referral link"
            >
              <Copy className="h-4 w-4" />
            </button>
            <a
              href={referral.referral_link}
              target="_blank"
              rel="noopener noreferrer"
              className="ib o"
              title="Open referral link"
              aria-label="Open referral link"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>

        <div className="g2 mt16" style={{ maxWidth: 360 }}>
          <div className="bx" style={{ background: "var(--bg2)" }}>
            <p className="mu sm">Successful sales</p>
            <p className="num" style={{ fontSize: 28, fontWeight: 650, letterSpacing: "-.03em" }}>
              {referral.sales_count ?? 0}
            </p>
          </div>
          <div className="bx" style={{ background: "var(--bg2)" }}>
            <p className="mu sm">Tickets sold</p>
            <p className="num" style={{ fontSize: 28, fontWeight: 650, letterSpacing: "-.03em" }}>
              {referral.ticket_count ?? 0}
            </p>
          </div>
        </div>

        <div className="mt24" style={{ paddingTop: 20, borderTop: "1px solid var(--line)" }}>
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="bt w2 s"
            style={{ color: "var(--no)", borderColor: "var(--no)" }}
          >
            <Trash2 className="h-4 w-4" />
            Delete referral
          </button>
        </div>
      </section>

      <AttendeeList
        token={session?.accessToken as string}
        eventId={id}
        code={referral.code}
        heading={referral.name}
      />
    </div>
  );
}
