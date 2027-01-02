"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePaystack } from "@/hooks/usePaystack";
import { ComingSoonClient } from "@/app/coming-soon/ComingSoonClient";
import { koboToNaira, votingApi, statusLabel, uploadVotingImage } from "@/lib/voting";

export function AcceptClient({ token }: { token: string }) {
  const { initialize, isVerifying } = usePaystack();
  const [configLoading, setConfigLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [flyerUrl, setFlyerUrl] = useState("");
  const [flyerUploading, setFlyerUploading] = useState(false);

  useEffect(() => {
    (async () => {
      const res = await votingApi("/voting/config/", { cache: "no-store" });
      setEnabled(Boolean(res.ok && res.data?.enabled));
      setConfigLoading(false);
    })();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await votingApi(`/voting/submissions/${encodeURIComponent(token)}/`);
    if (!res.ok) setError(res.data?.detail || "This nomination link is no longer available.");
    else setData(res.data);
    setLoading(false);
  }, [token]);

  useEffect(() => { if (enabled) load(); }, [enabled, load]);

  useEffect(() => {
    if (!enabled) return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("reference") || params.get("trxref");
    if (!ref) return;
    (async () => {
      const res = await votingApi(`/payments/verify/?reference=${encodeURIComponent(ref)}`);
      if (res.ok && res.data?.status === "SUCCESS") {
        setMessage(res.data?.refund_due
          ? (res.data.detail || "This contest was cancelled before your payment was confirmed. Your payment is recorded as refund due and CirclePass will follow up.")
          : "Payment confirmed. Your nomination is updated.");
      } else if (res.ok && res.data?.status === "FAILED") {
        setActionError(res.data?.detail || "That payment did not complete, so nothing was charged to your entry.");
      } else if (res.ok) {
        setMessage("We are still waiting for payment confirmation. Refresh in a moment.");
      }
      params.delete("reference");
      params.delete("trxref");
      const qs = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : ""));
      await load();
    })();
  }, [enabled, load]);

  const pay = (payment: any, fallbackSubmission?: any) => {
    if (payment?.access_code) {
      initialize({
        accessCode: payment.access_code,
        reference: payment.reference,
        onSuccess: async (verify: any) => {
          if (verify?.status === "SUCCESS") {
            setMessage("Payment confirmed. Your entry is now active.");
          } else {
            setMessage("We are still confirming your payment. Refresh in a moment.");
          }
          await load();
        },
        onClose: () => setMessage("Payment window closed. If you paid, refresh in a moment to see the update."),
        onError: (err: any) => setActionError(err?.message || "We could not verify that payment."),
      });
    } else if (payment?.authorization_url) {
      window.location.href = payment.authorization_url;
    } else {
      setActionError("Payment could not be started. Ask the organiser to resend your nomination link.");
    }
  };

  const act = async (action: "accept" | "decline") => {
    setBusy(true);
    setActionError("");
    setMessage("");
    try {
      const res = await votingApi(`/voting/submissions/${encodeURIComponent(token)}/`, {
        method: "POST",
        body: JSON.stringify(action === "accept" && flyerUrl ? { action, flyer_url: flyerUrl } : { action }),
      });
      if (!res.ok) {
        setActionError(res.data?.detail || "Could not update this nomination.");
        return;
      }
      const d = res.data || {};
      setMessage(d.message || "");
      if (d.payment_required && d.payment) {
        pay(d.payment, d);
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  const uploadFlyer = async (file?: File | null) => {
    if (!file) return;
    setFlyerUploading(true);
    setActionError("");
    try {
      const url = await uploadVotingImage(file);
      setFlyerUrl(url);
    } catch (e: any) {
      setActionError(e?.message || "Could not upload that flyer.");
    } finally {
      setFlyerUploading(false);
    }
  };

  if (configLoading) return <main className="v7"><div className="v7-empty">Loading…</div></main>;
  if (!enabled) return <ComingSoonClient />;
  if (loading) return <main className="v7"><div className="v7-empty">Loading nomination…</div></main>;
  if (error || !data) {
    return (
      <main className="v7 narrow">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Link not available</h2>
          <p className="v7-mu">{error || "This nomination link is no longer available."}</p>
          <Link className="bt v7-mt" href="/voting">Browse voting</Link>
        </div>
      </main>
    );
  }

  const sub = data.submission;
  const contest = data.contest;
  const status = sub.status;
  const payment = sub.payment_access_code || sub.payment_authorization_url ? {
    reference: sub.payment_reference,
    access_code: sub.payment_access_code,
    authorization_url: sub.payment_authorization_url,
  } : null;

  return (
    <main className="v7 narrow pgin">
      <Link href={`/voting/${contest.slug}`} className="back">← View {contest.title}</Link>
      <div className="v7-card v7-mt sm" style={{ padding: "clamp(22px,4vw,40px)" }}>
        <span className="v7-eyebrow">Nomination invite</span>
        <h1 style={{ fontSize: "clamp(28px,4vw,42px)", letterSpacing: "-.04em", lineHeight: 1.06, margin: "8px 0 10px" }}>
          {status === "INVITED" ? `You were nominated for ${contest.title}` : status === "ACTIVE" ? "You are in!" : status === "PENDING_REVIEW" ? "Nomination accepted" : status === "AWAITING_PAYMENT" ? "Finish your nomination" : status === "REJECTED" ? "Nomination declined" : status === "WITHDRAWN" ? "You left this contest" : "Nomination update"}
        </h1>
        <p className="v7-mu">
          {status === "INVITED" && "Someone entered you for this contest on CirclePass. Nothing appears publicly until you accept. Accepting adds your entry for the organiser to review."}
          {status === "AWAITING_PAYMENT" && `There is an entry fee of ${koboToNaira(sub.total_kobo)} to finish this nomination.`}
          {status === "PENDING_REVIEW" && "Your nomination has been accepted and is now waiting for the organiser to review it. You will get an email when it goes live."}
          {status === "ACTIVE" && "Your entry is active. Check your email for your private nominee page, voting link and flyer."}
          {status === "REJECTED" && "This nomination was declined or not accepted by the organiser."}
        </p>

        <div className="v7-stat-grid v7-mt">
          <div className="v7-stat"><b style={{ fontSize: 17 }}>{sub.name}</b><span>Nominee</span></div>
          <div className="v7-stat"><b style={{ fontSize: 17 }}>{statusLabel(status)}</b><span>Status</span></div>
          <div className="v7-stat"><b style={{ fontSize: 17 }}>{sub.category_ids?.length || 0}</b><span>Categories</span></div>
        </div>

        {message && <div className="v7-ok v7-mt" role="status">{message}</div>}
        {actionError && <div className="v7-err v7-mt" role="alert">{actionError}</div>}

        {status === "INVITED" && (
          <div className="v7-card tin v7-mt" style={{ background: "var(--t1)", border: 0 }}>
            <strong>Add your own flyer (optional)</strong>
            <p className="v7-small v7-mu" style={{ margin: "4px 0 10px" }}>Already have a designer’s flyer? Upload it now and it becomes the first flyer on your nominee page. JPG, PNG or WebP, any shape.</p>
            <div className="v7-row">
              <input
                id="accept-flyer-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                style={{ display: "none" }}
                onChange={(e) => { uploadFlyer(e.target.files?.[0]); e.target.value = ""; }}
              />
              <button type="button" className="bt w2" disabled={flyerUploading} onClick={() => document.getElementById("accept-flyer-input")?.click()}>
                {flyerUploading ? "Uploading…" : flyerUrl ? "Replace flyer" : "Upload own flyer"}
              </button>
              {flyerUrl && <button type="button" className="lk v7-small" onClick={() => setFlyerUrl("")}>Remove</button>}
            </div>
            {flyerUrl && <img src={flyerUrl} alt="Your flyer preview" style={{ width: 130, borderRadius: 14, marginTop: 10, aspectRatio: "4/5", objectFit: "cover" }} />}
          </div>
        )}

        <div className="v7-row v7-mt" style={{ gap: 10 }}>
          {status === "INVITED" && (
            <>
              <button type="button" className="bt" disabled={busy || isVerifying} onClick={() => act("accept")}>
                {busy || isVerifying ? "Working…" : "Accept nomination"}
              </button>
              <button type="button" className="bt w2" disabled={busy || isVerifying} onClick={() => act("decline")}>
                Decline
              </button>
            </>
          )}
          {status === "AWAITING_PAYMENT" && (
            <>
              {payment && <button type="button" className="bt" disabled={busy || isVerifying} onClick={() => pay(payment)}>Pay {koboToNaira(sub.total_kobo)}</button>}
              <Link className="bt w2" href={`/voting/${contest.slug}`}>View contest</Link>
            </>
          )}
          {(status === "ACTIVE" || status === "PENDING_REVIEW") && (
            <>
              <Link className="bt" href={`/voting/${contest.slug}`}>Open contest page</Link>
              {sub.flyer_url && <a className="bt w2" href={sub.flyer_url} target="_blank" rel="noreferrer">View your flyer</a>}
            </>
          )}
          {(status === "REJECTED" || status === "WITHDRAWN") && (
            <Link className="bt w2" href={`/voting/${contest.slug}`}>View contest</Link>
          )}
        </div>
      </div>
    </main>
  );
}
