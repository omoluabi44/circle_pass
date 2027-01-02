"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { usePaystack } from "@/hooks/usePaystack";
import { ComingSoonClient } from "@/app/coming-soon/ComingSoonClient";
import { koboToNaira, formatVotingDate, votingApi, uploadVotingImage, errorMessage } from "@/lib/voting";

export function NominateClient({ slug }: { slug: string }) {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const { initialize, isVerifying } = usePaystack();

  const [configLoading, setConfigLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState<any>(null);

  const [mode, setMode] = useState<"SELF" | "OTHER">("SELF");
  const [categoryIds, setCategoryIds] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [flyerUrl, setFlyerUrl] = useState("");
  const [uploading, setUploading] = useState<"photo" | "flyer" | "">("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    (async () => {
      const res = await votingApi("/voting/config/", { cache: "no-store" });
      setEnabled(Boolean(res.ok && res.data?.enabled));
      setConfigLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (!enabled) return;
    (async () => {
      setLoading(true);
      const res = await votingApi(`/voting/contests/${encodeURIComponent(slug)}/nominate/`);
      if (!res.ok) setError(res.data?.detail || "This contest could not be found.");
      else setInfo(res.data);
      setLoading(false);
    })();
  }, [enabled, slug]);

  useEffect(() => {
    const email = (session?.user as any)?.email || "";
    const fullName = (session?.user as any)?.name || "";
    if (email) setEmail((prev) => prev || email);
    if (fullName) setName((prev) => prev || fullName);
  }, [session]);

  const contest = info?.contest;
  const categories = info?.categories || [];
  const maxCats = Number(contest?.max_categories_per_entry || 1);
  const entryFee = Number(contest?.nomination_fee_kobo || 0);
  const canSelf = contest?.allow_self_nominate !== false;
  const canOther = contest?.allow_other_nominate !== false;

  const toggleCategory = (id: number) => {
    setCategoryIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= maxCats) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleFile = async (kind: "photo" | "flyer", file?: File | null) => {
    if (!file) return;
    setUploading(kind);
    setFormError("");
    try {
      const url = await uploadVotingImage(file);
      if (kind === "photo") setPhotoUrl(url);
      else setFlyerUrl(url);
    } catch (e: any) {
      setFormError(e?.message || "Could not upload that image.");
    } finally {
      setUploading("");
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (!categoryIds.length) {
      setFormError("Choose at least one category.");
      return;
    }
    if (name.trim().length < 2) {
      setFormError("Enter the nominee’s full name.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setFormError("Enter a valid email address.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        mode,
        category_ids: categoryIds,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
        photo_url: photoUrl,
        flyer_url: flyerUrl,
      };
      const res = await votingApi(
        `/voting/contests/${encodeURIComponent(slug)}/nominate/submit/`,
        { method: "POST", body: JSON.stringify(payload) },
        token,
      );
      if (!res.ok) {
        setFormError(res.data?.detail || errorMessage(res.data, "Could not send your nomination."));
        return;
      }
      if (!res.data?.payment_required) {
        setResult(res.data);
        return;
      }
      const payment = res.data.payment || {};
      setResult({ status: "AWAITING_PAYMENT", message: "Complete the entry payment to finish.", payment });
      initialize({
        accessCode: payment.access_code,
        reference: payment.reference,
        onSuccess: (verify: any) => {
          if (verify?.status === "SUCCESS") {
            if (verify?.refund_due) {
              setResult({
                status: "REFUND_DUE",
                message: verify.detail || "This contest was cancelled before your payment was confirmed. Your payment is recorded as refund due and CirclePass will follow up.",
                submission: verify.submission,
              });
              return;
            }
            const nextStatus = verify.submission?.status || "ACTIVE";
            setResult({
              status: nextStatus,
              message: nextStatus === "ACTIVE"
                ? "Payment confirmed. Your entry is live. Check your email for your nominee page, voting link and flyer."
                : nextStatus === "INVITED"
                ? "Payment confirmed. We emailed the nominee a private link to accept before the entry goes live."
                : "Payment confirmed. Your entry is now waiting for the organiser to review it.",
              submission: verify.submission,
            });
          } else {
            setResult({
              status: "PENDING",
              message: "We are still confirming your payment. You will get an email once it is confirmed.",
              submission: res.data.submission,
            });
          }
        },
        onClose: () => {
          setResult((prev: any) => prev ? { ...prev, message: "Payment window closed. If you paid, your entry updates once payment is confirmed." } : prev);
        },
        onError: (err: any) => {
          setFormError(err?.message || "We could not verify that payment. No entry is active unless payment is confirmed.");
        },
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (configLoading) return <main className="v7"><div className="v7-empty">Loading…</div></main>;
  if (!enabled) return <ComingSoonClient />;
  if (loading) return <main className="v7"><div className="v7-empty">Loading nomination form…</div></main>;
  if (error || !contest) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Contest not found</h2>
          <p className="v7-mu">{error || "This contest is not available."}</p>
          <Link className="bt v7-mt" href="/voting">Browse voting</Link>
        </div>
      </main>
    );
  }

  if (result) {
    const status = result.status;
    return (
      <main className="v7 narrow pgin">
        <Link href={`/voting/${slug}`} className="back">← Back to contest</Link>
        <div className="v7-card v7-mt sm" style={{ textAlign: "center", padding: "clamp(26px,4vw,48px)" }}>
          <span className={`v7-tag ${status === "REFUND_DUE" || status === "REJECTED" ? "no" : "ok"}`}>{status === "PENDING_REVIEW" ? "Waiting for organiser" : status === "INVITED" ? "Waiting for nominee" : status === "AWAITING_PAYMENT" ? "Awaiting payment" : status === "PENDING" ? "Confirming payment" : status === "REJECTED" ? "Declined" : status === "REFUND_DUE" ? "Contest cancelled" : "Entry received"}</span>
          <h1 style={{ fontSize: "clamp(28px,4vw,42px)", letterSpacing: "-.04em", margin: "14px 0 10px" }}>
            {status === "PENDING_REVIEW" ? "Nomination sent" : status === "INVITED" ? "Invite sent" : status === "AWAITING_PAYMENT" ? "Finish your entry" : status === "REFUND_DUE" ? "Payment recorded" : status === "REJECTED" ? "Nomination closed" : "You are in!"}
          </h1>
          <p className="v7-mu" style={{ maxWidth: 560, margin: "0 auto" }}>{result.message}</p>
          {result.payment?.authorization_url && status === "AWAITING_PAYMENT" && (
            <a className="bt v7-mt" href={result.payment.authorization_url}>Continue to payment</a>
          )}
          {status !== "AWAITING_PAYMENT" && (
            <div className="v7-row v7-mt" style={{ justifyContent: "center" }}>
              <Link className="bt" href={`/voting/${slug}`}>Open contest</Link>
              {result.submission?.private_token && status === "INVITED" && (
                <Link className="bt w2" href={`/voting/accept/${result.submission.private_token}`}>Open nominee link</Link>
              )}
            </div>
          )}
          {status === "PENDING" && (
            <p className="v7-small v7-mu v7-mt">You will receive an email with the next step as soon as the payment is confirmed.</p>
          )}
        </div>
      </main>
    );
  }

  if (!info?.nominations_open) {
    return (
      <main className="v7 narrow">
        <Link href={`/voting/${slug}`} className="back">← Back to contest</Link>
        <div className="v7-empty v7-mt sm">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Nominations are closed</h2>
          <p className="v7-mu">This contest is not taking nominations right now.</p>
          <Link className="bt v7-mt" href={`/voting/${slug}`}>View contest</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="v7 narrow pgin" tabIndex={-1}>
      <Link href={`/voting/${slug}`} className="back">← Back to {contest.title}</Link>
      <div className="v7-mt sm">
        <span className="v7-eyebrow">Nominations open</span>
        <h1 style={{ fontSize: "clamp(30px,4.6vw,46px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "6px 0 8px" }}>Nominate for {contest.title}</h1>
        <p className="v7-mu">
          {contest.nominations_close_at ? `Nominations close ${formatVotingDate(contest.nominations_close_at)}. ` : ""}
          {entryFee > 0 ? `Entry is ${koboToNaira(entryFee)} per category, and paid entries go in as soon as payment is confirmed.` : "Entry is free. The organiser reviews free entries before they go live."}
        </p>
      </div>

      <form className="v7-card v7-mt" onSubmit={submit} noValidate>
        {formError && <div className="v7-err" style={{ marginBottom: 14 }} role="alert">{formError}</div>}

        <div className="v7-label" style={{ marginBottom: 16 }}>
          Who are you nominating?
          <div className="v7-pick" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
            <button type="button" className={mode === "SELF" ? "on" : ""} disabled={!canSelf} onClick={() => setMode("SELF")}>
              <b>Myself</b>
              <span>I am entering myself for this contest.</span>
            </button>
            <button type="button" className={mode === "OTHER" ? "on" : ""} disabled={!canOther} onClick={() => setMode("OTHER")}>
              <b>Someone else</b>
              <span>We email them a private link to accept. Nothing shows until they accept.</span>
            </button>
          </div>
        </div>

        <div className="v7-label" style={{ marginBottom: 16 }}>
          {maxCats > 1 ? `Choose up to ${maxCats} categories` : "Choose a category"}
          <div className="v7-row" style={{ gap: 8 }}>
            {categories.map((c: any) => (
              <button
                key={c.id}
                type="button"
                className={`ch ${categoryIds.includes(c.id) ? "on" : ""}`}
                onClick={() => toggleCategory(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
          {entryFee > 0 && categoryIds.length > 1 && (
            <span className="v7-small v7-mu">{categoryIds.length} categories × {koboToNaira(entryFee)} = {koboToNaira(entryFee * categoryIds.length)}</span>
          )}
        </div>

        <div className="v7-col">
          <div className="v7-grid two" style={{ gap: 14 }}>
            <label className="v7-label">
              Full name
              <input className="in" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nominee’s full name" required />
            </label>
            <label className="v7-label">
              Email address
              <input className="in" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nominee@email.com" required />
            </label>
            <label className="v7-label">
              Phone / WhatsApp (optional)
              <input className="in" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="080..." />
            </label>
            <label className="v7-label">
              Photo (optional)
              <input
                className="in"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => handleFile("photo", e.target.files?.[0])}
                disabled={uploading !== ""}
                style={{ paddingTop: 12 }}
              />
            </label>
          </div>
          {uploading === "photo" && <p className="v7-small v7-mu">Uploading photo…</p>}
          {photoUrl && (
            <div className="v7-row">
              <div className="v7-avatar" style={{ width: 64, height: 64 }}><img src={photoUrl} alt="Nominee photo preview" /></div>
              <button type="button" className="lk v7-small" onClick={() => setPhotoUrl("")}>Remove photo</button>
            </div>
          )}
          <label className="v7-label">
            Short bio or reason (optional)
            <textarea className="in" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell voters a little about this nominee." />
          </label>
          <label className="v7-label">
            Your own flyer (optional)
            <input
              className="in"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => handleFile("flyer", e.target.files?.[0])}
              disabled={uploading !== ""}
              style={{ paddingTop: 12 }}
            />
            {uploading === "flyer" && <span className="v7-small v7-mu">Uploading flyer…</span>}
            {flyerUrl && <span className="v7-small v7-mu">Own flyer added. <button type="button" className="lk" onClick={() => setFlyerUrl("")}>Remove</button></span>}
          </label>
        </div>

        <div className="v7-divider" />
        {entryFee > 0 && (
          <div className="v7-stat-grid" style={{ marginBottom: 14 }}>
            <div className="v7-stat"><b style={{ fontSize: 18 }}>{categoryIds.length || 0}</b><span>Categories</span></div>
            <div className="v7-stat"><b style={{ fontSize: 18 }}>{koboToNaira(entryFee * Math.max(1, categoryIds.length || 1))}</b><span>Entry fee</span></div>
            <div className="v7-stat"><b style={{ fontSize: 18 }}>{mode === "SELF" ? "Instant" : "After nominee accepts"}</b><span>Goes live</span></div>
          </div>
        )}
        <button type="submit" className="bt" style={{ width: "100%" }} disabled={submitting || uploading !== "" || isVerifying}>
          {submitting || isVerifying ? "Working…" : entryFee > 0 ? `Continue to payment${categoryIds.length ? ` · ${koboToNaira(entryFee * categoryIds.length)}` : ""}` : mode === "SELF" ? "Submit nomination" : "Send invite to nominee"}
        </button>
        <p className="v7-small v7-mu v7-mt sm" style={{ textAlign: "center" }}>
          {mode === "OTHER" ? "The nominee receives a private email link to accept or decline before anything appears publicly." : entryFee > 0 ? "Paid entries are submitted to the organiser and go live as soon as payment is confirmed." : "Free entries wait for the organiser to review them before going live."}
        </p>
      </form>
    </main>
  );
}
