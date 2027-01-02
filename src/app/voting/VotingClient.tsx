"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ComingSoonClient } from "@/app/coming-soon/ComingSoonClient";
import { votingApi, formatVotingDate } from "@/lib/voting";

type Mode = "vote" | "nominate";

export function VotingClient() {
  const [configLoading, setConfigLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [tab, setTab] = useState<Mode>("vote");
  const [sort, setSort] = useState("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    let on = true;
    (async () => {
      const res = await votingApi("/voting/config/", { cache: "no-store" });
      if (!on) return;
      setEnabled(Boolean(res.ok && res.data?.enabled));
      setConfigLoading(false);
    })();
    return () => { on = false; };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!enabled) return;
    let on = true;
    setLoading(true);
    setError("");
    (async () => {
      const params = new URLSearchParams({ tab, sort });
      if (query) params.set("q", query);
      const res = await votingApi(`/voting/contests/?${params.toString()}`);
      if (!on) return;
      if (!res.ok) {
        setError(res.data?.detail || "Could not load contests right now.");
        setItems([]);
      } else {
        setItems(Array.isArray(res.data?.results) ? res.data.results : []);
      }
      setLoading(false);
    })();
    return () => { on = false; };
  }, [enabled, tab, sort, query]);

  if (configLoading) {
    return <main className="v7"><div className="v7-empty">Loading voting…</div></main>;
  }
  if (!enabled) return <ComingSoonClient />;

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <section className="v7-hero">
        <span className="v7-kicker">CirclePass Voting</span>
        <h1>Vote for your favourites</h1>
        <p>Awards, pageants, polls and nominations. Every vote counts once it is confirmed, and results stay right here on the contest page.</p>
        <div className="v7-hero-actions">
          <Link className="bt wh" href="/organizer/voting">Create a vote</Link>
          <a className="bt" style={{ background: "#ffffff1f", boxShadow: "inset 0 0 0 1.5px #ffffff55" }} href="#contests">Find a contest</a>
        </div>
      </section>

      <section id="contests" className="v7-mt" style={{ marginTop: 28 }}>
        <div className="v7-between">
          <div className="sg" role="tablist" aria-label="Vote or nominate">
            <button type="button" className={tab === "vote" ? "on" : ""} onClick={() => setTab("vote")}>Vote now</button>
            <button type="button" className={tab === "nominate" ? "on" : ""} onClick={() => setTab("nominate")}>Nominate</button>
          </div>
          <div className="v7-row">
            <select className="ch" aria-label="Sort contests" value={sort} onChange={(e) => setSort(e.target.value)} style={{ paddingRight: 34 }}>
              <option value="all">All contests</option>
              <option value="ending">Ending soon</option>
              <option value="most">Most votes</option>
              <option value="free">Free to vote</option>
            </select>
          </div>
        </div>

        <div className="v7-search">
          <input
            className="in"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search contest, nominee or vote code"
            aria-label="Search contests"
          />
          {q && <button type="button" className="bt w2" onClick={() => setQ("")}>Clear</button>}
        </div>

        {error && <div className="v7-err v7-mt" role="alert">{error}</div>}

        {loading ? (
          <div className="v7-empty">Loading contests…</div>
        ) : items.length === 0 ? (
          <div className="v7-empty">
            <h3 style={{ fontSize: 22, marginBottom: 6 }}>{tab === "nominate" ? "No contests taking nominations right now" : "No contests to show yet"}</h3>
            <p className="v7-mu v7-small">
              {tab === "nominate"
                ? "When an organiser opens nominations, their contest will appear here."
                : "When organisers publish voting contests, they will appear here."}
            </p>
            <Link className="bt v7-mt" href="/organizer/voting">Create a vote</Link>
          </div>
        ) : (
          <div className="v7-grid">
            {items.map((c) => (
              <article key={c.id} className="v7-card tight" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <Link href={`/voting/${c.slug}`} className="v7-cover" style={{ color: "#fff", textDecoration: "none" }}>
                  {c.banner_url && <img src={c.banner_url} alt="" />}
                  <span>{c.title}</span>
                </Link>
                <div className="v7-row" style={{ gap: 6 }}>
                  <span className={`v7-tag ${c.status === "VOTING" ? "ok" : c.status === "CANCELLED" || c.status === "SUSPENDED" ? "no" : ""}`}>
                    {c.status === "VOTING" ? "Voting open" : c.status === "ENDED" || c.status === "PUBLISHED" ? "Ended" : c.status === "NOMINATIONS" ? "Nominations open" : c.status.replaceAll("_", " ")}
                  </span>
                  <span className="v7-tag">{c.contest_type || "Awards"}</span>
                  {c.is_free && <span className="v7-tag ok">Free to vote</span>}
                </div>
                <div>
                  <h2 style={{ fontSize: 21 }}>{c.title}</h2>
                  <p className="v7-mu v7-small" style={{ marginTop: 4 }}>
                    {c.organizer_name || "CirclePass organiser"} · {c.nominees_count} {c.mode === "POLL" ? "options" : "nominees"} · {c.categories_count} categories
                  </p>
                </div>

                {c.matched_nominees?.length > 0 && (
                  <div className="v7-col" style={{ gap: 4 }}>
                    <span className="v7-small v7-mu">Matching nominees</span>
                    {c.matched_nominees.map((n: any) => (
                      <Link key={n.id} href={`/voting/nominee/${n.id}`} className="v7-between v7-small" style={{ border: "1px solid var(--ln)", borderRadius: 12, padding: "8px 10px" }}>
                        <span><strong>{n.name}</strong> · {n.category_name}</span>
                        <span className="v7-mu">Code {n.vote_code}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {c.top_nominees?.length > 0 && (
                  <div className="v7-col" style={{ gap: 8 }}>
                    {c.top_nominees.map((n: any, idx: number) => (
                      <div key={n.id}>
                        <div className="v7-between" style={{ gap: 8 }}>
                          <span className="v7-small" style={{ fontWeight: 600 }}>{idx + 1}. {n.name}</span>
                          {c.show_votes && (
                            <span className="v7-small v7-mu">{Number(n.votes_count || 0).toLocaleString()} votes</span>
                          )}
                        </div>
                        {c.show_votes && (
                          <div className="v7-bar" style={{ marginTop: 5 }}>
                            <i style={{ width: `${Math.max(2, Number(n.percentage || 0))}%` }} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="v7-between" style={{ marginTop: "auto", paddingTop: 4 }}>
                  <span className="v7-small v7-mu">
                    {c.voting_ends_at ? (c.days_left != null ? (c.days_left > 0 ? `${c.days_left} days left` : "Ends today") : formatVotingDate(c.voting_ends_at)) : c.nominations_close_at ? `Nominations close ${formatVotingDate(c.nominations_close_at)}` : ""}
                  </span>
                  <div className="v7-actions">
                    {c.nominations_open && <Link className="bt tn" style={{ minHeight: 40, padding: "0 16px" }} href={`/voting/${c.slug}/nominate`}>Nominate</Link>}
                    <Link className="bt" style={{ minHeight: 40, padding: "0 16px" }} href={`/voting/${c.slug}`}>
                      {c.status === "ENDED" || c.status === "PUBLISHED" ? "See results" : c.voting_open ? "Vote" : "View"}
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="v7-mt" style={{ marginTop: 42 }}>
        <div className="v7-card">
          <span className="v7-eyebrow">How to vote</span>
          <h2 style={{ fontSize: 26, margin: "6px 0 16px" }}>Three simple steps</h2>
          <div className="v7-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 16 }}>
            <div className="v7-step"><b>1</b><div><strong>Open a contest</strong><p className="v7-small v7-mu">Pick a category and choose your favourite nominee or option.</p></div></div>
            <div className="v7-step"><b>2</b><div><strong>Vote free or buy votes</strong><p className="v7-small v7-mu">One free vote per person in each category. Paid votes count after payment is confirmed.</p></div></div>
            <div className="v7-step"><b>3</b><div><strong>Share the link</strong><p className="v7-small v7-mu">Nominees share their page and flyer so supporters can vote too.</p></div></div>
          </div>
        </div>
      </section>

      <section className="v7-mt">
        <div className="v7-card" style={{ background: "linear-gradient(135deg,#5046e5,#2b2478)", color: "#fff", border: 0 }}>
          <div className="v7-between">
            <div style={{ maxWidth: 600 }}>
              <span className="v7-eyebrow" style={{ color: "#d9d6ff" }}>For organisers</span>
              <h2 style={{ fontSize: 26, margin: "6px 0 8px" }}>Run your own vote or award</h2>
              <p style={{ color: "#d9d6ff" }}>Free polls, paid voting, nominations, nominee pages and flyers. Payouts go to your CirclePass wallet after each confirmed vote, with a 7% voting fee.</p>
            </div>
            <Link className="bt wh" href="/organizer/voting">Create a vote</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
