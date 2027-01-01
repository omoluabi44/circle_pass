"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Copy, Link2, UserPlus } from "lucide-react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { createEventReferral, getEventById } from "@/lib/api/events";
import { copyToClipboard } from "../../_lib/attendees";

export default function CreateReferralPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const { data: session, status } = useSession();

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [slug, setSlug] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === "loading" || !session?.accessToken || !id) return;
    getEventById(session.accessToken as string, id)
      .then((event) => setSlug(event?.slug || ""))
      .catch(() => setSlug(""));
  }, [id, session?.accessToken, status]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://thecirclepass.com";
  const previewLink = slug
    ? `${origin}/events/${slug}?ref=${encodeURIComponent(code.trim().toUpperCase() || "YOURCODE")}`
    : "";

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error("Enter a referral name.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await createEventReferral(session?.accessToken as string, id, {
        name: name.trim(),
        code: code.trim(),
      });
      toast.success(`Referral ${created.code} created`);
      router.push(`/organizer/events/${id}/promotions/referrals/${created.id}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to create referral");
      setSubmitting(false);
    }
  };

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
            <h1>Create referral</h1>
            <p className="mu mt4">
              Referrals track who generated a sale. They never change the ticket price.
            </p>
          </div>
        </div>
      </div>

      <div className="bx" style={{ maxWidth: 520 }}>
        <div className="col g16">
          <div>
            <label className="lbl">Referral name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="ip"
              placeholder="e.g. Sarah"
            />
          </div>

          <div>
            <label className="lbl">Referral code</label>
            <div className="row g8">
              <UserPlus className="h-4 w-4 mu" />
              <input
                type="text"
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))
                }
                className="ip"
                style={{ fontFamily: "monospace", textTransform: "uppercase" }}
                placeholder="SARAH25"
              />
            </div>
            <p className="mu sm mt4">
              Letters, numbers, dashes and underscores. Leave empty and we will build one from the name.
            </p>
          </div>

          <div>
            <label className="lbl">Referral link</label>
            <div className="row g8">
              <Link2 className="h-4 w-4 mu" />
              <input
                readOnly
                value={previewLink || "Loading event link..."}
                className="ip"
                style={{ fontSize: 12 }}
              />
              <button
                type="button"
                onClick={() => copyToClipboard(previewLink, "Referral link copied")}
                disabled={!previewLink}
                className="ib o"
                title="Copy referral link"
                aria-label="Copy referral link"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <p className="mu sm mt4">
              Generated automatically once the referral code is created.
            </p>
          </div>
        </div>

        <div className="row g8 mt16" style={{ justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={() => router.push(`/organizer/events/${id}/promotions/referrals`)}
            disabled={submitting}
            className="bt w2 s"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={submitting}
            className="bt"
          >
            {submitting ? "Creating..." : "Create referral"}
          </button>
        </div>
      </div>
    </div>
  );
}
