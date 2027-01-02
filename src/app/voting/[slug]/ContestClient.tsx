"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { usePaystack } from "@/hooks/usePaystack";
import { ComingSoonClient } from "@/app/coming-soon/ComingSoonClient";
import {
  koboToNaira, formatVotingDate, initials, votingApi, errorMessage,
} from "@/lib/voting";

type Tab = "vote" | "details";

export function ContestClient({ slug }: { slug: string }) {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const { initialize, isVerifying } = usePaystack();

  const [configLoading, setConfigLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [contest, setContest] = useState<any>(null);
  const [tab, setTab] = useState<Tab>("vote");
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [nomineeQuery, setNomineeQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState<"ok" | "err">("ok");

  const [votingNominee, setVotingNominee] = useState<any>(null);
  const [packageId, setPackageId] = useState<number | "">("");
  const [customVotes, setCustomVotes] = useState("1");
  const [voterName, setVoterName] = useState("");
  const [voterEmail, setVoterEmail] = useState("");
  const [voteBusy, setVoteBusy] = useState(false);
  const [voteError, setVoteError] = useState("");
  const [clock, setClock] = useState(0);

  useEffect(() => {
    setClock(Date.now());
    if (!contest?.voting_ends_at) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [contest?.voting_ends_at]);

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
    const res = await votingApi(`/voting/contests/${encodeURIComponent(slug)}/`);
    if (!res.ok) {
      setError(res.data?.detail || "This contest could not be found.");
      setContest(null);
    } else {
      setContest(res.data);
      const cats = res.data?.categories || [];
      if (cats.length && !cats.some((c: any) => c.id === categoryId)) {
        // keep "all" unless already filtered
      }
    }
    setLoading(false);
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!enabled) return;
    load();
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled) return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("vote_ref") || params.get("reference");
    if (!ref) return;
    (async () => {
      const res = await votingApi(`/payments/verify/?reference=${encodeURIComponent(ref)}`);
      if (res.ok && res.data?.status === "SUCCESS") {
        if (res.data?.refund_due) {
          setNoticeKind("err");
          setNotice(res.data?.detail || "This contest was cancelled before your payment was confirmed. Your payment is recorded as refund due.");
        } else {
          setNoticeKind("ok");
          setNotice("Payment confirmed. Your vote has been counted.");
        }
        load();
      } else if (res.ok && res.data?.status === "FAILED") {
        setNoticeKind("err");
        setNotice("That payment did not complete, so no votes were added.");
      } else if (res.ok) {
        setNoticeKind("ok");
        setNotice("We are still waiting for payment confirmation. Refresh in a moment.");
      }
    })();
  }, [enabled, load]);

  useEffect(() => {
    if (!votingNominee) return;
    const email = (session?.user as any)?.email || "";
    setVoterEmail((prev) => prev || email);
    setVoterName((prev) => prev || (session?.user as any)?.name || "");
    const packages = contest?.packages || [];
    setPackageId(packages.length ? packages[0].id : "");
    setCustomVotes("1");
    setVoteError("");
  }, [votingNominee, contest, session]);

  useEffect(() => {
    if (!contest) return;
    const params = new URLSearchParams(window.location.search);
    const nomineeId = params.get("nominee");
    if (!nomineeId) return;
    for (const cat of contest.categories || []) {
      const found = (cat.nominees || []).find((n: any) => String(n.id) === String(nomineeId));
      if (found) {
        setVotingNominee(found);
        params.delete("nominee");
        const qs = params.toString();
        window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : ""));
        break;
      }
    }
  }, [contest]);

  const categories = contest?.categories || [];
  const nomineeSearch = nomineeQuery.trim().toLowerCase();
  const visibleCategories = useMemo(() => {
    const scoped = categoryId === "all" ? categories : categories.filter((c: any) => c.id === categoryId);
    if (!nomineeSearch) return scoped;
    return scoped
      .map((c: any) => ({
        ...c,
        nominees: (c.nominees || []).filter((n: any) =>
          String(n.name || "").toLowerCase().includes(nomineeSearch) ||
          String(n.vote_code || "").toLowerCase().includes(nomineeSearch)
        ),
      }))
      .filter((c: any) => (c.nominees || []).length > 0);
  }, [categories, categoryId, nomineeSearch]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href.split("?")[0]);
      setNoticeKind("ok");
      setNotice("Link copied. Share it with friends to get more votes.");
    } catch {
      setNoticeKind("err");
      setNotice("Could not copy the link. Copy it from the address bar.");
    }
  };

  const openVote = (nominee: any) => {
    setVotingNominee(nominee);
    setVoteError("");
    setNotice("");
  };

  const effectiveVotes = () => {
    const packages = contest?.packages || [];
    if (packages.length && packageId) {
      const p = packages.find((x: any) => x.id === packageId);
      return p ? { votes: p.votes, base: p.price_kobo, packageId: p.id } : null;
    }
    const n = Math.max(1, Math.min(10000, parseInt(customVotes || "1", 10) || 0));
    return { votes: n, base: n * Number(contest?.vote_price_kobo || 0), packageId: null };
  };

  const submitVote = async () => {
    if (!votingNominee || !contest) return;
    setVoteError("");
    const selection = effectiveVotes();
    if (!selection) {
      setVoteError("Choose a vote package.");
      return;
    }
    const email = (voterEmail || (session?.user as any)?.email || "").trim();
    const name = (voterName || (session?.user as any)?.name || "").trim();
    if (!email || !email.includes("@")) {
      setVoteError("Enter your email address so we can send your vote receipt.");
      return;
    }
    const isFree = selection.base === 0;
    setVoteBusy(true);
    try {
      const payload: any = {
        nominee_id: votingNominee.id,
        email,
        name,
      };
      if (selection.packageId) payload.package_id = selection.packageId;
      else payload.votes = selection.votes;
      const res = await votingApi(
        `/voting/contests/${encodeURIComponent(slug)}/vote/`,
        { method: "POST", body: JSON.stringify(payload) },
        token,
      );
      if (!res.ok) {
        setVoteError(res.data?.detail || "Could not place your vote. Try again.");
        return;
      }
      if (!res.data?.payment_required) {
        setNoticeKind("ok");
        setNotice(res.data?.message || `Your vote for ${votingNominee.name} counted.`);
        setVotingNominee(null);
        await load();
        return;
      }
      const payment = res.data.payment || {};
      setVotingNominee(null);
      setNoticeKind("ok");
      setNotice("Opening Paystack to finish your vote. Votes count only after payment is confirmed.");
      initialize({
        accessCode: payment.access_code,
        reference: payment.reference,
        onSuccess: async (result: any) => {
          if (result?.status === "SUCCESS") {
            if (result?.refund_due) {
              setNoticeKind("err");
              setNotice(result?.detail || "This contest was cancelled before your payment was confirmed. Your payment is recorded as refund due and CirclePass will follow up.");
            } else {
              setNoticeKind("ok");
              setNotice(`Payment confirmed. ${res.data?.transaction?.votes || ""} vote(s) added.`);
            }
          } else {
            setNoticeKind("ok");
            setNotice("We are still confirming your payment. Refresh in a moment.");
          }
          await load();
        },
        onClose: () => {
          setNoticeKind("ok");
          setNotice("Payment window closed. If you paid, the votes will appear once confirmed.");
        },
        onError: (err: any) => {
          setNoticeKind("err");
          setNotice(err?.message || "We could not verify that payment. No votes were added unless payment is confirmed.");
        },
      });
    } finally {
      setVoteBusy(false);
    }
  };

  if (configLoading) {
    return <main className="v7"><div className="v7-empty">Loading contest…</div></main>;
  }
  if (!enabled) return <ComingSoonClient />;
  if (loading) {
    return <main className="v7"><div className="v7-empty">Loading contest…</div></main>;
  }
  if (error || !contest) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Contest not found</h2>
          <p className="v7-mu">{error || "This contest may have been removed or is not public yet."}</p>
          <Link className="bt v7-mt" href="/voting">Browse voting</Link>
        </div>
      </main>
    );
  }

  const votingOpen = Boolean(contest.voting_open);
  const ended = Boolean(contest.ended);
  const showResults = Boolean(contest.show_results);
  const showVotes = Boolean(contest.show_votes);
  const isPoll = contest.mode === "POLL";
  const votePrice = Number(contest.vote_price_kobo || 0);
  const feeKobo = (base: number) => Math.floor((base * 7) / 100);
  const msLeft = contest.voting_ends_at && clock ? Math.max(0, new Date(contest.voting_ends_at).getTime() - clock) : 0;
  const totalSecs = Math.floor(msLeft / 1000);
  const cdDays = Math.floor(totalSecs / 86400);
  const cdHours = Math.floor((totalSecs % 86400) / 3600);
  const cdMinutes = Math.floor((totalSecs % 3600) / 60);
  const cdSeconds = totalSecs % 60;

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <Link href="/voting" className="back">← All contests</Link>

      <section className="v7-card v7-mt sm" style={{ padding: 0, overflow: "hidden" }}>
        <div className="v7-cover" style={{ borderRadius: 0, aspectRatio: "21/8", padding: 24 }}>
          {(contest.banner_url || contest.flyer_url) && <img src={contest.banner_url || contest.flyer_url} alt="" />}
          <span>{contest.title}</span>
        </div>
        <div style={{ padding: "clamp(18px,2.4vw,28px)" }}>
          <div className="v7-between" style={{ alignItems: "flex-start" }}>
            <div style={{ maxWidth: 720 }}>
              <div className="v7-row" style={{ gap: 6 }}>
                <span className={`v7-tag ${contest.status === "VOTING" ? "ok" : contest.status === "CANCELLED" || contest.status === "SUSPENDED" ? "no" : ""}`}>
                  {contest.status === "VOTING" ? "Voting open" : contest.status === "ENDED" ? "Voting ended" : contest.status === "PUBLISHED" ? "Results published" : contest.status === "NOMINATIONS" ? (contest.nominations_open ? "Nominations open" : "Nominations closed") : contest.status === "CANCELLED" ? "Cancelled" : contest.status === "SUSPENDED" ? "Suspended" : contest.status}
                </span>
                <span className="v7-tag">{contest.contest_type || "Awards"}</span>
                {contest.is_free || votePrice === 0 ? <span className="v7-tag ok">Free to vote</span> : <span className="v7-tag">{koboToNaira(votePrice)} per vote</span>}
              </div>
              <h1 style={{ fontSize: "clamp(30px,4.4vw,48px)", lineHeight: 1.05, letterSpacing: "-.04em", margin: "12px 0 8px" }}>{contest.title}</h1>
              <p className="v7-mu">
                by {contest.organizer_name || "CirclePass organiser"}
                {contest.organizer_slug ? <> · <Link className="lk" href={`/organizers/${contest.organizer_slug}`}>View organiser</Link></> : null}
              </p>
              {isPoll && contest.question && <p style={{ marginTop: 10, fontWeight: 600, fontSize: 17 }}>{contest.question}</p>}
              {contest.description && <p className="v7-mu" style={{ marginTop: 10 }}>{contest.description}</p>}
            </div>
            <div className="v7-row">
              <button type="button" className="bt w2" onClick={copyLink}>Copy link</button>
              <a
                className="bt tn"
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(`${contest.title} — vote here: ${typeof window !== "undefined" ? window.location.href.split("?")[0] : ""}`)}`}
              >
                Share on WhatsApp
              </a>
            </div>
          </div>

          {contest.voting_ends_at && votingOpen && (
            <div className="v7-stat-grid v7-mt">
              <div className="v7-stat"><b>{cdDays}</b><span>Days left</span></div>
              <div className="v7-stat"><b>{String(cdHours).padStart(2, "0")}</b><span>Hours</span></div>
              <div className="v7-stat"><b>{String(cdMinutes).padStart(2, "0")}</b><span>Minutes</span></div>
              <div className="v7-stat"><b>{String(cdSeconds).padStart(2, "0")}</b><span>Seconds</span></div>
            </div>
          )}
          <div className="v7-stat-grid v7-mt">
            {!(contest.voting_ends_at && votingOpen) && (
              <div className="v7-stat"><b>{Number(contest.voting_ends_at ? cdDays : 0)}</b><span>{contest.voting_ends_at ? (ended ? "Days ? voting ended" : "Days left") : "No closing date"}</span></div>
            )}
            <div className="v7-stat"><b>{Number(contest.nominees_count || 0).toLocaleString()}</b><span>{isPoll ? "Options" : "Nominees"}</span></div>
            <div className="v7-stat"><b>{Number(contest.categories_count || 0).toLocaleString()}</b><span>Categories</span></div>
            <div className="v7-stat"><b>{votePrice === 0 ? "Free" : koboToNaira(votePrice)}</b><span>For each vote</span></div>
            <div className="v7-stat"><b>{contest.total_votes != null ? Number(contest.total_votes).toLocaleString() : "Hidden"}</b><span>Total votes</span></div>
          </div>

          {contest.status === "CANCELLED" && (
            <div className="v7-err v7-mt">This contest was cancelled by the organiser or CirclePass. Votes are closed{Number(contest.cancelled_at) ? "" : ""}.</div>
          )}
          {contest.status === "SUSPENDED" && (
            <div className="v7-err v7-mt">This contest is suspended. {contest.suspended_reason || "Voting is paused while CirclePass reviews it."}</div>
          )}
          {notice && <div className={`${noticeKind === "ok" ? "v7-ok" : "v7-err"} v7-mt`} role="status">{notice}</div>}

          <div className="v7-row v7-mt" style={{ gap: 8 }}>
            {contest.nominations_open && (
              <Link className="bt" href={`/voting/${contest.slug}/nominate`}>Nominate someone</Link>
            )}
            {votingOpen && (
              <a className="bt" href="#nominees">{isPoll ? "Answer the poll" : "Vote now"}</a>
            )}
            {ended && showResults && (
              <span className="v7-tag ok">Winners and final standings below</span>
            )}
          </div>
        </div>
      </section>

      <div className="v7-tabs v7-mt" role="tablist" style={{ marginTop: 24 }}>
        <button type="button" className={tab === "vote" ? "on" : ""} onClick={() => setTab("vote")}>{isPoll ? "Poll" : "Vote"}</button>
        <button type="button" className={tab === "details" ? "on" : ""} onClick={() => setTab("details")}>Details</button>
      </div>

      {tab === "vote" ? (
        <section id="nominees">
          {!votingOpen && !ended && contest.status === "NOMINATIONS" && (
            contest.nominations_open ? (
              <div className="v7-card" style={{ marginBottom: 18 }}>
                <h3 style={{ fontSize: 22, marginBottom: 6 }}>Nominations are open</h3>
                <p className="v7-mu v7-small">
                  {contest.nominations_close_at ? `Nominations close ${formatVotingDate(contest.nominations_close_at)}. ` : ""}
                  {contest.mode === "NOMINATIONS_ONLY" ? "Enter yourself or somebody else to take part." : "Voting opens after nominations. Enter yourself or somebody else to take part."}
                </p>
                <Link className="bt v7-mt sm" href={`/voting/${contest.slug}/nominate`}>Nominate now</Link>
              </div>
            ) : (
              <div className="v7-card" style={{ marginBottom: 18 }}>
                <h3 style={{ fontSize: 22, marginBottom: 6 }}>Nominations are closed</h3>
                <p className="v7-mu v7-small">The organiser is reviewing entries{contest.mode === "NOMINATIONS_ONLY" ? "." : " and will open voting soon."}</p>
              </div>
            )
          )}

          {ended && showResults && categories.length > 0 && (
            <section className="v7-card" style={{ marginBottom: 20 }}>
              <span className="v7-eyebrow">Results</span>
              <h2 style={{ fontSize: 26, margin: "4px 0 14px" }}>Winners</h2>
              <div className="v7-grid">
                {categories.map((cat: any) => {
                  const winners = cat.nominees || [];
                  if (!winners.length) return null;
                  return (
                    <div key={cat.id} className="v7-card tight" style={{ background: "var(--t1)", border: 0 }}>
                      <span className="v7-eyebrow">{cat.name}</span>
                      <div className="v7-col v7-mt sm" style={{ gap: 8 }}>
                        {winners.slice(0, 3).map((n: any, idx: number) => (
                          <div key={n.id} className="v7-between" style={{ gap: 8 }}>
                            <div>
                              <span className="v7-tag" style={{ marginRight: 6 }}>{idx === 0 ? "Winner" : idx === 1 ? "2nd" : "3rd"}</span>
                              <strong>{n.name}</strong>
                            </div>
                            <span className="v7-small v7-mu">{Number(n.votes_count || 0).toLocaleString()} votes</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="v7-search" style={{ marginTop: 0, marginBottom: 14 }}>
            <input
              className="in"
              value={nomineeQuery}
              onChange={(e) => setNomineeQuery(e.target.value)}
              placeholder={isPoll ? "Search options by name or code" : "Search nominees by name or vote code"}
              aria-label={isPoll ? "Search options" : "Search nominees"}
            />
            {nomineeQuery && <button type="button" className="bt w2" onClick={() => setNomineeQuery("")}>Clear</button>}
          </div>

          {categories.length > 0 && (
            <div className="v7-row" style={{ gap: 8, marginBottom: 16, overflowX: "auto", paddingBottom: 4 }}>
              <button type="button" className={`ch ${categoryId === "all" ? "on" : ""}`} onClick={() => setCategoryId("all")}>All categories</button>
              {categories.map((c: any) => (
                <button key={c.id} type="button" className={`ch ${categoryId === c.id ? "on" : ""}`} onClick={() => setCategoryId(c.id)}>
                  {c.name} <span style={{ opacity: .7 }}>{c.nominees?.length || 0}</span>
                </button>
              ))}
            </div>
          )}

          {visibleCategories.every((c: any) => !c.nominees?.length) ? (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>
                {nomineeSearch ? "No match found" : `No ${isPoll ? "options" : "nominees"} yet`}
              </h3>
              <p className="v7-mu v7-small">
                {nomineeSearch
                  ? `No ${isPoll ? "option" : "nominee"} matches “${nomineeQuery.trim()}”. Check the spelling or try a vote code.`
                  : contest.nominations_open ? "Be the first to enter this contest." : "The organiser has not added nominees to this category yet."}
              </p>
              {nomineeSearch ? (
                <button type="button" className="bt w2 v7-mt" onClick={() => setNomineeQuery("")}>Clear search</button>
              ) : contest.nominations_open ? (
                <Link className="bt v7-mt" href={`/voting/${contest.slug}/nominate`}>Nominate now</Link>
              ) : null}
            </div>
          ) : (
            <div className="v7-col" style={{ gap: 26 }}>
              {visibleCategories.map((cat: any) => (
                <div key={cat.id}>
                  <div className="v7-between" style={{ marginBottom: 12 }}>
                    <div>
                      <h2 style={{ fontSize: 24 }}>{cat.name}</h2>
                      {cat.description && <p className="v7-mu v7-small">{cat.description}</p>}
                    </div>
                    {cat.total_votes != null && <span className="v7-small v7-mu">{Number(cat.total_votes).toLocaleString()} votes in this category</span>}
                  </div>
                  {cat.nominees?.length ? (
                    <div className="v7-grid">
                      {cat.nominees.map((n: any) => (
                        <article key={n.id} className="v7-nom">
                          <div className="v7-nom-img">
                            {n.photo_url ? <img src={n.photo_url} alt={n.name} /> : <span>{initials(n.name)}</span>}
                            {showResults && n.position && <span className="v7-rank">#{n.position}</span>}
                          </div>
                          <div className="v7-nom-body">
                            <div>
                              <h3 style={{ fontSize: 19, lineHeight: 1.15 }}>{n.name}</h3>
                              <p className="v7-small v7-mu" style={{ marginTop: 4 }}>Vote code <strong>{n.vote_code}</strong></p>
                            </div>
                            {n.bio && <p className="v7-small v7-mu" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{n.bio}</p>}
                            {showVotes && (
                              <div>
                                <div className="v7-between">
                                  <span className="v7-small" style={{ fontWeight: 650 }}>{Number(n.votes_count || 0).toLocaleString()} votes</span>
                                  <span className="v7-small v7-mu">{Number(n.percentage || 0)}%</span>
                                </div>
                                <div className="v7-bar" style={{ marginTop: 5 }}><i style={{ width: `${Math.max(2, Math.min(100, Number(n.percentage || 0)))}%` }} /></div>
                              </div>
                            )}
                            {!showVotes && !votingOpen && !ended && <p className="v7-small v7-mu">Votes and positions are hidden for this contest.</p>}
                            {ended && !showResults && <p className="v7-small v7-mu">Results have not been published yet.</p>}
                            <div className="v7-actions" style={{ marginTop: "auto", paddingTop: 4 }}>
                              {votingOpen ? (
                                <button type="button" className="bt" style={{ width: "100%", minHeight: 44 }} onClick={() => openVote(n)}>
                                  {votePrice === 0 ? "Vote free" : `Vote · ${koboToNaira(votePrice)}+`}
                                </button>
                              ) : (
                                <Link className="bt w2" style={{ width: "100%", minHeight: 44 }} href={`/voting/nominee/${n.id}`}>Open nominee page</Link>
                              )}
                              <Link className="lk v7-small" href={`/voting/nominee/${n.id}`}>Share nominee page</Link>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="v7-empty">No nominees in this category yet.</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="v7-split">
          <div className="v7-card">
            <h2 style={{ fontSize: 24, marginBottom: 10 }}>About this contest</h2>
            <p className="v7-mu">{contest.description || "No description was added for this contest."}</p>
            {contest.rules && (
              <>
                <div className="v7-divider" />
                <h3 style={{ fontSize: 19, marginBottom: 6 }}>Rules</h3>
                <p className="v7-mu" style={{ whiteSpace: "pre-wrap" }}>{contest.rules}</p>
              </>
            )}
            <div className="v7-divider" />
            <h3 style={{ fontSize: 19, marginBottom: 8 }}>Dates</h3>
            <div className="v7-col" style={{ gap: 6 }}>
              {contest.starts_at && <div className="v7-between v7-small"><span className="v7-mu">Contest opens</span><span>{formatVotingDate(contest.starts_at)}</span></div>}
              {contest.nominations_close_at && <div className="v7-between v7-small"><span className="v7-mu">Nominations close</span><span>{formatVotingDate(contest.nominations_close_at)}</span></div>}
              {contest.voting_starts_at && <div className="v7-between v7-small"><span className="v7-mu">Voting starts</span><span>{formatVotingDate(contest.voting_starts_at)}</span></div>}
              {contest.voting_ends_at && <div className="v7-between v7-small"><span className="v7-mu">Voting ends</span><span>{formatVotingDate(contest.voting_ends_at)}</span></div>}
              {contest.published_at && <div className="v7-between v7-small"><span className="v7-mu">Results published</span><span>{formatVotingDate(contest.published_at)}</span></div>}
            </div>
          </div>
          <div className="v7-card">
            <h2 style={{ fontSize: 21, marginBottom: 10 }}>Voting & fees</h2>
            <div className="v7-col" style={{ gap: 10 }}>
              <div className="v7-between v7-small"><span className="v7-mu">Mode</span><span>{contest.mode === "POLL" ? "Free poll" : contest.mode === "NOMINATIONS_THEN_VOTING" ? "Nominations, then voting" : contest.mode === "NOMINATIONS_ONLY" ? "Nominations only" : "Voting"}</span></div>
              <div className="v7-between v7-small"><span className="v7-mu">Price per vote</span><span>{votePrice === 0 ? "Free" : koboToNaira(votePrice)}</span></div>
              <div className="v7-between v7-small"><span className="v7-mu">Free votes</span><span>One per person, per category</span></div>
              <div className="v7-between v7-small"><span className="v7-mu">CirclePass voting fee</span><span>7% {contest.fee_bearer === "ORGANIZER" ? "(paid by organiser)" : "(added at checkout)"}</span></div>
              <div className="v7-between v7-small"><span className="v7-mu">Results</span><span>{contest.results_visibility === "LIVE" ? "Shown live" : contest.results_visibility === "AFTER_END" ? "Shown when voting ends" : "Shown when organiser publishes"}</span></div>
              {contest.nomination_fee_kobo > 0 && (
                <div className="v7-between v7-small"><span className="v7-mu">Entry fee per category</span><span>{koboToNaira(contest.nomination_fee_kobo)}</span></div>
              )}
              <p className="v7-small v7-mu" style={{ marginTop: 4 }}>Unless a contest is cancelled or you are charged twice, paid votes and free votes are final. Paid votes only count after payment is confirmed by Paystack and verified by CirclePass.</p>
            </div>
          </div>
        </section>
      )}

      {votingNominee && contest && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label={`Vote for ${votingNominee.name}`} onClick={() => !voteBusy && !isVerifying && setVotingNominee(null)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 12 }}>
              <div className="v7-row">
                <div className="v7-avatar" style={{ width: 54, height: 54 }}>
                  {votingNominee.photo_url ? <img src={votingNominee.photo_url} alt="" /> : initials(votingNominee.name)}
                </div>
                <div>
                  <span className="v7-eyebrow">Vote for</span>
                  <h3 style={{ margin: 0 }}>{votingNominee.name}</h3>
                  <p className="v7-small v7-mu">{votingNominee.category_name} · Code {votingNominee.vote_code}</p>
                </div>
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setVotingNominee(null)} disabled={voteBusy || isVerifying}>✕</button>
            </div>

            {voteError && <div className="v7-err" style={{ marginBottom: 12 }} role="alert">{voteError}</div>}

            {votePrice === 0 ? (
              <div className="v7-ok" style={{ marginBottom: 12 }}>
                Free to vote. Each person gets one free vote in this category, then share with friends for more.
              </div>
            ) : (
              <div className="v7-col" style={{ marginBottom: 12 }}>
                {(contest.packages || []).length > 0 ? (
                  <div className="v7-label">
                    Choose votes
                    <div className="v7-pick" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))" }}>
                      {contest.packages.map((p: any) => {
                        const total = contest.fee_bearer === "BUYER" ? p.price_kobo + feeKobo(p.price_kobo) : p.price_kobo;
                        return (
                          <button key={p.id} type="button" className={packageId === p.id ? "on" : ""} onClick={() => setPackageId(p.id)}>
                            <b>{p.name}</b>
                            <span>{p.votes.toLocaleString()} vote{p.votes === 1 ? "" : "s"} · {koboToNaira(total)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <label className="v7-label">
                    Number of votes
                    <input className="in" type="number" min={1} max={10000} value={customVotes} onChange={(e) => setCustomVotes(e.target.value)} />
                  </label>
                )}
                {(() => {
                  const s = effectiveVotes();
                  if (!s) return null;
                  const fee = feeKobo(s.base);
                  const total = contest.fee_bearer === "BUYER" ? s.base + fee : s.base;
                  return (
                    <div className="v7-stat-grid" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
                      <div className="v7-stat"><b style={{ fontSize: 18 }}>{s.votes.toLocaleString()}</b><span>Votes</span></div>
                      <div className="v7-stat"><b style={{ fontSize: 18 }}>{koboToNaira(s.base)}</b><span>Votes</span></div>
                      <div className="v7-stat"><b style={{ fontSize: 18 }}>{koboToNaira(total)}</b><span>Total {contest.fee_bearer === "BUYER" ? "(incl. 7% fee)" : "(fee paid by organiser)"}</span></div>
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="v7-col">
              {!session?.user && (
                <label className="v7-label">
                  Your name (optional)
                  <input className="in" value={voterName} onChange={(e) => setVoterName(e.target.value)} placeholder="Your name" />
                </label>
              )}
              <label className="v7-label">
                Email for your receipt
                <input className="in" type="email" value={voterEmail} onChange={(e) => setVoterEmail(e.target.value)} placeholder="you@email.com" />
              </label>
              <button type="button" className="bt" disabled={voteBusy || isVerifying} onClick={submitVote}>
                {voteBusy || isVerifying ? "Working…" : votePrice === 0 ? "Cast free vote" : "Continue to payment"}
              </button>
              <p className="v7-small v7-mu" style={{ textAlign: "center" }}>
                {votePrice === 0 ? "No card or bank details needed for a free vote." : "Secured by Paystack. Paid votes are added only after CirclePass confirms the payment."}
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
