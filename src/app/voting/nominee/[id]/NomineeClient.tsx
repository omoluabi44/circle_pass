"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ComingSoonClient } from "@/app/coming-soon/ComingSoonClient";
import { VotingFlyer } from "@/components/voting/VotingFlyer";
import { initials, votingApi } from "@/lib/voting";

export function NomineeClient({ id }: { id: string }) {
  const [configLoading, setConfigLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [origin, setOrigin] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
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
      const res = await votingApi(`/voting/nominees/${encodeURIComponent(id)}/`);
      if (!res.ok) setError(res.data?.detail || "This nominee page could not be found.");
      else setData(res.data);
      setLoading(false);
    })();
  }, [enabled, id]);

  if (configLoading) return <main className="v7"><div className="v7-empty">Loading…</div></main>;
  if (!enabled) return <ComingSoonClient />;
  if (loading) return <main className="v7"><div className="v7-empty">Loading nominee…</div></main>;
  if (error || !data) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Nominee not found</h2>
          <p className="v7-mu">{error || "This nominee page is not available."}</p>
          <Link className="bt v7-mt" href="/voting">Browse voting</Link>
        </div>
      </main>
    );
  }

  const nominee = data.nominee;
  const contest = data.contest;
  const votingOpen = Boolean(data.voting_open);
  const showVotes = Boolean(data.show_votes || data.show_results);
  const voteLink = `${origin}/voting/${contest.slug}?nominee=${nominee.id}`;
  const shareText = `${nominee.name} needs your vote in ${contest.title}! Vote here: ${voteLink}`;
  const copy = async (text: string, msg: string) => {
    try { await navigator.clipboard.writeText(text); setNotice(msg); } catch { setNotice("Could not copy. Copy the link from the address bar."); }
  };

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <Link href={`/voting/${contest.slug}`} className="back">← {contest.title}</Link>
      <div className="v7-split v7-mt sm">
        <section className="v7-card">
          <div className="v7-row" style={{ alignItems: "flex-start", gap: 18 }}>
            <div className="v7-avatar" style={{ width: 92, height: 92, fontSize: 30 }}>
              {nominee.photo_url ? <img src={nominee.photo_url} alt={nominee.name} /> : initials(nominee.name)}
            </div>
            <div style={{ flex: 1, minWidth: 200 }}>
              <span className="v7-eyebrow">{nominee.category_name}</span>
              <h1 style={{ fontSize: "clamp(28px,4vw,42px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "6px 0 8px" }}>{nominee.name}</h1>
              <div className="v7-row" style={{ gap: 8 }}>
                <span className="v7-tag">Vote code {nominee.vote_code}</span>
                {showVotes && nominee.position && <span className="v7-tag ok">Position #{nominee.position}</span>}
              </div>
              {nominee.bio && <p className="v7-mu" style={{ marginTop: 12 }}>{nominee.bio}</p>}
            </div>
          </div>

          {showVotes && (
            <div className="v7-stat-grid v7-mt">
              <div className="v7-stat"><b>{Number(nominee.votes_count || 0).toLocaleString()}</b><span>Votes</span></div>
              <div className="v7-stat"><b>{Number(nominee.percentage || 0)}%</b><span>Category share</span></div>
              <div className="v7-stat"><b>#{nominee.position || "—"}</b><span>Current position</span></div>
            </div>
          )}
          {!showVotes && (
            <div className="v7-card tin v7-mt" style={{ background: "var(--t1)", border: 0 }}>
              <p className="v7-small v7-mu">Votes and positions are hidden for this contest. Every vote still counts.</p>
            </div>
          )}

          {notice && <div className="v7-ok v7-mt" role="status">{notice}</div>}

          <div className="v7-actions v7-mt">
            {votingOpen ? (
              <Link className="bt" href={`/voting/${contest.slug}?nominee=${nominee.id}`}>Vote for {nominee.name.split(" ")[0]}</Link>
            ) : (
              <Link className="bt w2" href={`/voting/${contest.slug}`}>{contest.status === "ENDED" || contest.status === "PUBLISHED" ? "See final results" : "Open contest"}</Link>
            )}
            <button type="button" className="bt w2" onClick={() => copy(voteLink, "Voting link copied.")}>Copy voting link</button>
            <a className="bt tn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>Share on WhatsApp</a>
          </div>
        </section>

        <aside className="v7-card tight">
          <span className="v7-eyebrow">{nominee.flyer_url ? "Campaign flyer from the nominee" : "Campaign flyer"}</span>
          {nominee.flyer_url ? (
            <>
              <a href={nominee.flyer_url} target="_blank" rel="noreferrer" className="v7-mt sm" style={{ display: "block", borderRadius: 18, overflow: "hidden", border: "1px solid var(--ln)" }}>
                <img src={nominee.flyer_url} alt={`${nominee.name} campaign flyer`} style={{ width: "100%", height: "auto" }} />
              </a>
              <p className="v7-small v7-mu v7-mt sm">Open the flyer to save it, then share it on WhatsApp and social media.</p>
              <details className="v7-mt sm">
                <summary className="lk v7-small" style={{ cursor: "pointer" }}>Use CirclePass flyer instead</summary>
                <div className="v7-mt sm">
                  <VotingFlyer
                    contestTitle={contest.title}
                    categoryName={nominee.category_name}
                    name={nominee.name}
                    photoUrl={nominee.photo_url}
                    voteCode={nominee.vote_code}
                    voteUrl={voteLink}
                  />
                </div>
              </details>
            </>
          ) : (
            <>
              <div className="v7-mt sm">
                <VotingFlyer
                  contestTitle={contest.title}
                  categoryName={nominee.category_name}
                  name={nominee.name}
                  photoUrl={nominee.photo_url}
                  voteCode={nominee.vote_code}
                  voteUrl={voteLink}
                />
              </div>
              <p className="v7-small v7-mu v7-mt sm">Share this flyer on WhatsApp and social media so supporters can scan the QR or use the vote code.</p>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
