"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ComingSoonClient } from "@/app/coming-soon/ComingSoonClient";
import { VotingFlyer, FLYER_DESIGNS } from "@/components/voting/VotingFlyer";
import { formatVotingDate, initials, votingApi, uploadVotingImage } from "@/lib/voting";

export function PrivateNomineeClient({ token }: { token: string }) {
  const [configLoading, setConfigLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [origin, setOrigin] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [flyerUploading, setFlyerUploading] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    (async () => {
      const res = await votingApi("/voting/config/", { cache: "no-store" });
      setEnabled(Boolean(res.ok && res.data?.enabled));
      setConfigLoading(false);
    })();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await votingApi(`/voting/private/${encodeURIComponent(token)}/`);
    if (!res.ok) setError(res.data?.detail || "This nominee page is not available.");
    else setData(res.data);
    setLoading(false);
  }, [token]);

  useEffect(() => { if (enabled) load(); }, [enabled, load]);

  const act = async (payload: any, okMessage: string) => {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = await votingApi(`/voting/private/${encodeURIComponent(token)}/`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setActionError(res.data?.detail || "Could not update your page.");
        return false;
      }
      if (res.data?.nominee) setData((prev: any) => ({ ...prev, ...res.data }));
      setNotice(res.data?.detail || okMessage);
      return true;
    } finally {
      setBusy(false);
    }
  };

  const changePhoto = async (file?: File | null) => {
    if (!file) return;
    setUploading(true);
    setActionError("");
    setNotice("");
    try {
      const url = await uploadVotingImage(file);
      await act({ action: "change_photo", photo_url: url }, "Photo updated.");
    } catch (e: any) {
      setActionError(e?.message || "Could not upload that photo.");
    } finally {
      setUploading(false);
    }
  };

  const changeFlyer = async (file?: File | null) => {
    if (!file) return;
    setFlyerUploading(true);
    setActionError("");
    setNotice("");
    try {
      const url = await uploadVotingImage(file);
      await act({ action: "change_flyer", flyer_url: url }, "Your own flyer was updated.");
    } catch (e: any) {
      setActionError(e?.message || "Could not upload that flyer.");
    } finally {
      setFlyerUploading(false);
    }
  };

  const withdraw = async () => {
    if (!window.confirm("Leave this contest? Your nominee page will be removed from voting and this cannot be undone.")) return;
    await act({ action: "withdraw" }, "You have left the contest.");
  };

  if (configLoading) return <main className="v7"><div className="v7-empty">Loading…</div></main>;
  if (!enabled) return <ComingSoonClient />;
  if (loading) return <main className="v7"><div className="v7-empty">Loading your nominee page…</div></main>;
  if (error || !data) {
    return (
      <main className="v7 narrow">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Page not available</h2>
          <p className="v7-mu">{error || "This private nominee link is not available."}</p>
          <Link className="bt v7-mt" href="/voting">Browse voting</Link>
        </div>
      </main>
    );
  }

  const nominee = data.nominee;
  const contest = data.contest;
  const showVotes = Boolean(data.show_votes);
  const votingOpen = Boolean(data.voting_open);
  const active = nominee.status === "ACTIVE";
  const voteLink = `${origin}/voting/${contest.slug}?nominee=${nominee.id}`;
  const shareText = `Vote for me in ${contest.title}! ${voteLink}`;

  const copy = async (text: string, msg: string) => {
    try { await navigator.clipboard.writeText(text); setNotice(msg); } catch { setActionError("Could not copy the link. Copy it from the address bar."); }
  };

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <div className="v7-between">
        <Link href={`/voting/${contest.slug}`} className="back">← {contest.title}</Link>
        <span className="v7-tag">Private nominee page · keep this link to yourself</span>
      </div>

      <div className="v7-mt sm">
        <span className="v7-eyebrow">Your nominee page</span>
        <h1 style={{ fontSize: "clamp(30px,4.6vw,48px)", letterSpacing: "-.04em", lineHeight: 1.04, margin: "6px 0 12px" }}>{nominee.name}</h1>
        <div className="v7-row">
          <span className="v7-tag ok">{nominee.category.name}</span>
          <span className="v7-tag">Vote code {nominee.vote_code}</span>
          <span className={`v7-tag ${active ? "ok" : "no"}`}>{active ? (votingOpen ? "In the contest" : "Contest closed") : nominee.status === "WITHDRAWN" ? "You left the contest" : nominee.status}</span>
        </div>
      </div>

      {notice && <div className="v7-ok v7-mt" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt" role="alert">{actionError}</div>}

      {nominee.status === "WITHDRAWN" && (
        <div className="v7-err v7-mt">This entry has been withdrawn. You can close this page.</div>
      )}

      <div className="v7-stat-grid v7-mt">
        <div className="v7-stat">
          <b>{showVotes ? Number(nominee.votes_count || 0).toLocaleString() : "Hidden"}</b>
          <span>Votes so far</span>
        </div>
        <div className="v7-stat">
          <b>{showVotes && nominee.position ? `#${nominee.position}` : "Hidden"}</b>
          <span>Your position</span>
        </div>
        <div className="v7-stat">
          <b>{nominee.vote_code}</b>
          <span>Vote code</span>
        </div>
        <div className="v7-stat">
          <b style={{ fontSize: 17 }}>{contest.voting_ends_at ? formatVotingDate(contest.voting_ends_at) : "Not set"}</b>
          <span>Voting closes</span>
        </div>
      </div>
      {!showVotes && (
        <p className="v7-small v7-mu v7-mt sm">The organiser chose to hide votes and positions for this contest. They stay hidden here until results are visible.</p>
      )}

      <div className="v7-split v7-mt">
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <h2 style={{ fontSize: 23, marginBottom: 8 }}>Share your voting link</h2>
            <p className="v7-small v7-mu">Every vote comes from your link. Copy it or open WhatsApp to ask friends and family to vote.</p>
            <div className="v7-label v7-mt sm">
              Your public voting link
              <input className="in" readOnly value={voteLink} onFocus={(e) => e.currentTarget.select()} />
            </div>
            <div className="v7-actions v7-mt sm">
              <button type="button" className="bt" onClick={() => copy(voteLink, "Voting link copied.")}>Copy voting link</button>
              <a className="bt w2" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>Share on WhatsApp</a>
              <Link className="bt w2" href={`/voting/nominee/${nominee.id}`}>Open public page</Link>
            </div>
            {contest.nominee_whatsapp_url && (
              <a className="bt tn v7-mt sm" target="_blank" rel="noreferrer" href={contest.nominee_whatsapp_url}>Join the contestants WhatsApp group</a>
            )}
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 23, marginBottom: 8 }}>Your own flyer</h2>
            <p className="v7-small v7-mu">Already have a designer’s flyer? Upload it and it becomes the first flyer on your public nominee page. JPG, PNG or WebP, any shape.</p>
            <div className="v7-row v7-mt sm">
              <input
                id="nominee-flyer-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                style={{ display: "none" }}
                onChange={(e) => { changeFlyer(e.target.files?.[0]); e.target.value = ""; }}
              />
              <button
                type="button"
                className="bt w2"
                disabled={!nominee.can_change_flyer || busy || flyerUploading}
                onClick={() => document.getElementById("nominee-flyer-input")?.click()}
              >
                {flyerUploading ? "Uploading…" : nominee.flyer_url ? "Replace own flyer" : "Upload own flyer"}
              </button>
              {nominee.flyer_url && (
                <a className="lk v7-small" href={nominee.flyer_url} target="_blank" rel="noreferrer">View current flyer</a>
              )}
            </div>
            {!nominee.can_change_flyer && <p className="v7-small v7-mu" style={{ marginTop: 6 }}>Flyers can only be changed while voting is open.</p>}
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 23, marginBottom: 8 }}>Your photo</h2>
            <p className="v7-small v7-mu">Your photo shows on your nominee page and flyers. You can change it while voting is open.</p>
            <div className="v7-row v7-mt sm">
              <div className="v7-avatar" style={{ width: 72, height: 72, fontSize: 22 }}>
                {nominee.photo_url ? <img src={nominee.photo_url} alt={nominee.name} /> : initials(nominee.name)}
              </div>
              <div>
                <input
                  id="nominee-photo-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ display: "none" }}
                  onChange={(e) => { changePhoto(e.target.files?.[0]); e.target.value = ""; }}
                />
                <button
                  type="button"
                  className="bt w2"
                  disabled={!nominee.can_change_photo || busy || uploading}
                  onClick={() => document.getElementById("nominee-photo-input")?.click()}
                >
                  {uploading ? "Uploading…" : "Change photo"}
                </button>
                {!nominee.can_change_photo && <p className="v7-small v7-mu" style={{ marginTop: 6 }}>Photos can only be changed while voting is open.</p>}
              </div>
            </div>
          </div>
        </section>

        <aside className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card tight">
            <span className="v7-eyebrow">Your flyer</span>
            <div className="v7-mt sm">
              <VotingFlyer
                contestTitle={contest.title}
                categoryName={nominee.category.name}
                name={nominee.name}
                photoUrl={nominee.photo_url}
                voteCode={nominee.vote_code}
                voteUrl={voteLink}
              />
            </div>
            <p className="v7-small v7-mu v7-mt sm">Download this flyer and post it. It updates with your new photo automatically.</p>
            <a className="bt w2 v7-mt sm" href="#flyers" style={{ width: "100%" }}>Get all six designs</a>
            {nominee.flyer_url && (
              <a className="bt tn v7-mt sm" href={nominee.flyer_url} target="_blank" rel="noreferrer" style={{ width: "100%" }}>Open my own uploaded flyer</a>
            )}
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 20, marginBottom: 6 }}>Leave this contest</h2>
            <p className="v7-small v7-mu">You can withdraw while voting is still open. Your page and flyer stop showing publicly.</p>
            <button
              type="button"
              className="bt w2 v7-danger v7-mt sm"
              disabled={!nominee.can_withdraw || busy}
              onClick={withdraw}
            >
              {busy ? "Working…" : "Leave contest"}
            </button>
          </div>
        </aside>
      </div>

      <section id="flyers" className="v7-card v7-mt" style={{ marginTop: 28 }}>
        <span className="v7-eyebrow">Get flyers</span>
        <h2 style={{ fontSize: 26, margin: "4px 0 6px" }}>Six designs, ready to share</h2>
        <p className="v7-small v7-mu">Each design uses your photo, vote code, QR and voting link. They update automatically when you change your photo.</p>
        <div className="v7-grid v7-mt" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
          {FLYER_DESIGNS.map((d) => (
            <div key={d.id}>
              <VotingFlyer
                contestTitle={contest.title}
                categoryName={nominee.category.name}
                name={nominee.name}
                photoUrl={nominee.photo_url}
                voteCode={nominee.vote_code}
                voteUrl={voteLink}
                template={d.id}
                color={d.color}
                downloadLabel={`Download ${d.label}`}
              />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
