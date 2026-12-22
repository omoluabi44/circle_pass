"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import { CalendarDays, CheckCircle2, XCircle, Users } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import {
  getPromoterInvitation,
  respondPromoterInvitation,
  formatNaira,
} from "@/lib/api/promoters";

export default function PromoterInvitePage() {
  const params = useParams();
  const token = params?.token as string;
  const router = useRouter();
  const { data: session, status } = useSession();
  const [invitation, setInvitation] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  useEffect(() => {
    if (!token) return;
    getPromoterInvitation(token)
      .then((data) => setInvitation(data))
      .catch((err) => setError(err.message || "Invitation not found"))
      .finally(() => setLoading(false));
  }, [token]);

  const respond = async (action: "accept" | "decline") => {
    if (!session?.accessToken) return;
    setBusy(true);
    try {
      await respondPromoterInvitation(session.accessToken as string, token, action);
      if (action === "accept") {
        toast.success("Invitation accepted");
        setDone("ACCEPTED");
        setTimeout(() => router.push("/dashboard/promoter"), 800);
      } else {
        setDone("DECLINED");
        toast.success("Invitation declined");
      }
    } catch (err: any) {
      toast.error(err.message || "Could not respond to invitation");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Loading invitation...</div>;
  }
  if (error || !invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center">
          <h1 className="text-xl font-bold mb-2">Invitation unavailable</h1>
          <p className="text-sm text-muted-foreground">{error || "This invitation could not be found."}</p>
          <Link href="/" className="inline-block mt-5 text-primary font-semibold">Back to CirclePass</Link>
        </div>
      </div>
    );
  }

  const terms = invitation.terms || {};
  const userEmail = String(session?.user?.email || "").trim().toLowerCase();
  const invitedEmail = String(invitation.email || "").trim().toLowerCase();
  const loggedIn = !!session?.user;
  const emailMatches = loggedIn && userEmail === invitedEmail;
  const alreadyAnswered = done || invitation.status !== "PENDING";
  const finalStatus = done || invitation.status;

  return (
    <div className="min-h-screen bg-secondary/30 py-10 px-4">
      <div className="max-w-2xl mx-auto bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
        {invitation.event_cover_image && (
          <div className="h-44 w-full bg-secondary overflow-hidden">
            <img
              src={invitation.event_cover_image}
              alt={invitation.event_title}
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="p-6 sm:p-8 space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary">
              <Users className="w-4 h-4" /> Promoter invitation
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold mt-2">{invitation.event_title}</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {invitation.organizer_name} invited {invitation.name} ({invitation.email}) to promote this event on CirclePass.
            </p>
            {invitation.event_start_time && (
              <p className="text-sm text-muted-foreground mt-2 flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" />
                {new Date(invitation.event_start_time).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border bg-secondary/30 p-4 space-y-2">
            <h2 className="font-bold text-sm">Commission terms</h2>
            {terms.terms_text ? (
              <p className="text-sm text-muted-foreground whitespace-pre-line">{terms.terms_text}</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {terms.default_type === "FIXED"
                  ? `Earn ${formatNaira(terms.default_value)} per eligible ticket sold through your link.`
                  : `Earn ${terms.default_value ?? 0}% per eligible ticket sold through your link.`}
              </p>
            )}
            <div className="text-xs text-muted-foreground space-y-1 pt-2">
              {terms.campaign_end && (
                <p>Campaign ends {new Date(terms.campaign_end).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}</p>
              )}
              {terms.max_budget_kobo ? (
                <p>Maximum commission budget: {formatNaira(terms.max_budget_kobo)}</p>
              ) : null}
              <p>Commission is calculated on the ticket price after discounts, excluding fees and taxes. Unpaid, refunded, cancelled or self-referred purchases do not earn commission.</p>
            </div>
          </div>

          {alreadyAnswered ? (
            <div className="rounded-xl border border-border p-5 text-center space-y-2">
              {finalStatus === "ACCEPTED" ? (
                <>
                  <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto" />
                  <p className="font-bold">Invitation accepted</p>
                  <Link href="/dashboard/promoter" className="inline-block text-primary font-semibold text-sm">
                    Open Promoter Hub
                  </Link>
                </>
              ) : (
                <>
                  <XCircle className="w-10 h-10 text-muted-foreground mx-auto" />
                  <p className="font-bold">This invitation is {String(finalStatus).toLowerCase()}</p>
                </>
              )}
            </div>
          ) : !loggedIn ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Sign in to your normal CirclePass account or create an attendee account using{" "}
                <strong>{invitation.email}</strong> to accept this invitation.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <Link
                  href={`/login?callbackUrl=${encodeURIComponent(`/promoter-invite/${token}`)}`}
                  className="flex-1 text-center bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary/90"
                >
                  Sign in
                </Link>
                <Link
                  href={`/register?callbackUrl=${encodeURIComponent(`/promoter-invite/${token}`)}&email=${encodeURIComponent(invitation.email)}`}
                  className="flex-1 text-center border border-border px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-secondary"
                >
                  Create account
                </Link>
              </div>
            </div>
          ) : !emailMatches ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-900 p-4 text-sm space-y-2">
              <p>
                You are signed in as <strong>{session?.user?.email}</strong>. This invitation was sent to{" "}
                <strong>{invitation.email}</strong>. Sign in with the invited email to accept.
              </p>
              <Link href={`/login?callbackUrl=${encodeURIComponent(`/promoter-invite/${token}`)}`} className="font-semibold underline">
                Switch account
              </Link>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => respond("accept")}
                disabled={busy}
                className="flex-1 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary/90 disabled:opacity-60"
              >
                Accept and view terms
              </button>
              <button
                onClick={() => respond("decline")}
                disabled={busy}
                className="flex-1 border border-border px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-secondary disabled:opacity-60"
              >
                Decline
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
