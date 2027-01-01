"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { authHeaders } from "@/lib/api/fetchWithAuth";
import { votingApi, uploadAuthImage, koboToNaira, formatVotingDate, MODE_LABELS, statusLabel } from "@/lib/voting";

const MODES = [
  { id: "VOTING", title: "Voting", text: "Voters pick from nominees you add. Free or paid votes." },
  { id: "NOMINATIONS_THEN_VOTING", title: "Nominations, then voting", text: "Collect entries first, review them, then open voting." },
  { id: "NOMINATIONS_ONLY", title: "Nominations only", text: "Collect entries without a voting stage." },
  { id: "POLL", title: "Free poll", text: "One simple question with free options. One free vote per person." },
];

type CreateForm = {
  mode: string;
  title: string;
  contest_type: string;
  description: string;
  question: string;
  vote_price: string;
  nomination_fee: string;
  fee_bearer: string;
  results_visibility: string;
  max_categories_per_entry: string;
  allow_self_nominate: boolean;
  allow_other_nominate: boolean;
  voting_ends_at: string;
  nominations_close_at: string;
  voting_starts_at: string;
};

const EMPTY_FORM: CreateForm = {
  mode: "VOTING",
  title: "",
  contest_type: "Awards",
  description: "",
  question: "",
  vote_price: "100",
  nomination_fee: "0",
  fee_bearer: "BUYER",
  results_visibility: "LIVE",
  max_categories_per_entry: "1",
  allow_self_nominate: true,
  allow_other_nominate: true,
  voting_ends_at: "",
  nominations_close_at: "",
  voting_starts_at: "",
};

function toIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export default function OrganizerVotingPage() {
  const { data: session, status } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<CreateForm>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [flyerUrl, setFlyerUrl] = useState("");
  const [flyerUploading, setFlyerUploading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated" || !token) {
      router.replace("/login?callbackUrl=/organizer/voting");
      return;
    }
    let on = true;
    setLoading(true);
    setError("");
    (async () => {
      const res = await votingApi("/organizer/voting/contests/", {}, token);
      if (!on) return;
      if (!res.ok) setError(res.data?.detail || "Could not load your voting contests.");
      else {
        setItems(Array.isArray(res.data?.results) ? res.data.results : []);
        setEnabled(Boolean(res.data?.enabled));
      }
      setLoading(false);
    })();
    return () => { on = false; };
  }, [status, token, router, reloadKey]);

  const setField = (key: keyof CreateForm, value: any) => setForm((prev) => ({ ...prev, [key]: value }));

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFlyerUrl("");
    setFormError("");
    setCreateOpen(true);
  };

  const uploadContestFlyer = async (file?: File) => {
    if (!file || !token) return;
    setFlyerUploading(true);
    setFormError("");
    try {
      const url = await uploadAuthImage(file, token);
      setFlyerUrl(url);
    } catch (e: any) {
      setFormError(e?.message || "Could not upload that flyer.");
    } finally {
      setFlyerUploading(false);
    }
  };

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (!form.title.trim()) {
      setFormError("Enter a contest title.");
      return;
    }
    if (form.mode === "POLL" && !form.question.trim()) {
      setFormError("Ask the poll question.");
      return;
    }
    setCreating(true);
    try {
      const payload: any = {
        mode: form.mode,
        title: form.title.trim(),
        contest_type: form.contest_type,
        description: form.description.trim(),
        question: form.question.trim(),
        fee_bearer: form.fee_bearer,
        results_visibility: form.results_visibility,
        max_categories_per_entry: Math.max(1, parseInt(form.max_categories_per_entry || "1", 10) || 1),
        allow_self_nominate: form.allow_self_nominate,
        allow_other_nominate: form.allow_other_nominate,
        vote_price_kobo: form.mode === "POLL" || form.mode === "NOMINATIONS_ONLY" ? 0 : Math.max(0, Math.round((parseFloat(form.vote_price || "0") || 0) * 100)),
        nomination_fee_kobo: Math.max(0, Math.round((parseFloat(form.nomination_fee || "0") || 0) * 100)),
        voting_ends_at: toIso(form.voting_ends_at),
        nominations_close_at: toIso(form.nominations_close_at),
        voting_starts_at: toIso(form.voting_starts_at),
        flyer_url: flyerUrl,
      };
      const res = await votingApi("/organizer/voting/contests/", { method: "POST", body: JSON.stringify(payload) }, token);
      if (!res.ok) {
        setFormError(res.data?.detail || "Could not create the contest.");
        return;
      }
      router.push(`/organizer/voting/${res.data.id}`);
    } finally {
      setCreating(false);
    }
  };

  const copyUrl = async (url: string) => {
    try { await navigator.clipboard.writeText(url); } catch { window.prompt("Copy this link", url); }
  };

  const isNomMode = form.mode === "NOMINATIONS_THEN_VOTING" || form.mode === "NOMINATIONS_ONLY";

  return (
    <div className="v7" style={{ padding: 0 }}>
      <div className="v7-between">
        <div>
          <span className="v7-eyebrow">Voting &amp; nominations</span>
          <h1 style={{ fontSize: "clamp(28px,4vw,40px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Your contests</h1>
          <p className="v7-mu">Create a vote, collect nominations, share flyers and publish results.</p>
        </div>
        <button type="button" className="bt" onClick={openCreate}>Create a vote</button>
      </div>

      {!enabled && (
        <div className="v7-card v7-mt" style={{ background: "var(--t1)", border: "1px dashed var(--in)" }}>
          <strong>Public voting is switched off by CirclePass.</strong>
          <p className="v7-small v7-mu" style={{ marginTop: 4 }}>You can set up contests now, but public pages and voting stay closed until an admin switches Voting on.</p>
        </div>
      )}

      {error && <div className="v7-err v7-mt" role="alert">{error} <button type="button" className="lk" onClick={() => setReloadKey((k) => k + 1)}>Try again</button></div>}

      {loading ? (
        <div className="v7-empty v7-mt">Loading your contests…</div>
      ) : items.length === 0 ? (
        <div className="v7-empty v7-mt" style={{ marginTop: 22 }}>
          <h2 style={{ fontSize: 24, marginBottom: 6 }}>No contests yet</h2>
          <p className="v7-mu">Create a voting contest, or collect nominations first and open voting after review.</p>
          <button type="button" className="bt v7-mt" onClick={openCreate}>Create a vote</button>
        </div>
      ) : (
        <div className="v7-grid v7-mt" style={{ marginTop: 22 }}>
          {items.map((c) => (
            <article key={c.id} className="v7-card tight" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Link href={`/organizer/voting/${c.id}`} className="v7-cover" style={{ aspectRatio: "16/8", textDecoration: "none", color: "#fff" }}>
                {c.banner_url && <img src={c.banner_url} alt="" />}
                <span>{c.title}</span>
              </Link>
              <div className="v7-row" style={{ gap: 6 }}>
                <span className={`v7-tag ${c.status === "VOTING" ? "ok" : c.status === "CANCELLED" || c.status === "SUSPENDED" ? "no" : ""}`}>{statusLabel(c.status)}</span>
                <span className="v7-tag">{MODE_LABELS[c.mode] || c.mode}</span>
              </div>
              <div className="v7-grid" style={{ gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
                <div className="v7-stat"><b style={{ fontSize: 20 }}>{Number(c.votes || 0).toLocaleString()}</b><span>Votes</span></div>
                <div className="v7-stat"><b style={{ fontSize: 20 }}>{c.nominees_count}</b><span>Nominees</span></div>
                <div className="v7-stat"><b style={{ fontSize: 20 }}>{c.entries_count}</b><span>Entries</span></div>
              </div>
              <p className="v7-small v7-mu">
                {c.voting_ends_at ? `Voting ends ${formatVotingDate(c.voting_ends_at)}` : c.nominations_close_at ? `Nominations close ${formatVotingDate(c.nominations_close_at)}` : `${c.categories_count} categories · ${koboToNaira(c.vote_price_kobo)} per vote`}
              </p>
              <div className="v7-actions" style={{ marginTop: "auto" }}>
                <Link className="bt" style={{ minHeight: 42, padding: "0 16px" }} href={`/organizer/voting/${c.id}`}>Manage</Link>
                {c.status !== "CANCELLED" && (
                  <button type="button" className="bt w2" style={{ minHeight: 42, padding: "0 16px" }} onClick={() => copyUrl(c.public_url)}>Copy public link</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {createOpen && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Create a vote" onClick={() => !creating && setCreateOpen(false)}>
          <div className="v7-modal" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start" }}>
              <div>
                <span className="v7-eyebrow">Create a vote</span>
                <h3 style={{ marginTop: 4 }}>What are you running?</h3>
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setCreateOpen(false)} disabled={creating}>✕</button>
            </div>

            <div className="v7-pick v7-mt sm" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))" }}>
              {MODES.map((m) => (
                <button key={m.id} type="button" className={form.mode === m.id ? "on" : ""} onClick={() => setField("mode", m.id)}>
                  <b>{m.title}</b>
                  <span>{m.text}</span>
                </button>
              ))}
            </div>

            <form onSubmit={submitCreate} className="v7-mt" noValidate>
              {formError && <div className="v7-err" style={{ marginBottom: 12 }} role="alert">{formError}</div>}
              <div className="v7-col">
                <div className="v7-grid two" style={{ gap: 12 }}>
                  <label className="v7-label">
                    {form.mode === "POLL" ? "Poll title" : "Contest title"}
                    <input className="in" value={form.title} onChange={(e) => setField("title", e.target.value)} placeholder={form.mode === "POLL" ? "e.g. Best afrobeats song of the year" : "e.g. Campus Awards 2027"} required />
                  </label>
                  <label className="v7-label">
                    Type
                    <select className="in" value={form.contest_type} onChange={(e) => setField("contest_type", e.target.value)}>
                      <option value="Awards">Awards</option>
                      <option value="Pageant">Pageant</option>
                      <option value="Competition">Competition</option>
                      <option value="Poll">Poll</option>
                      <option value="Community">Community</option>
                    </select>
                  </label>
                </div>
                {form.mode === "POLL" && (
                  <label className="v7-label">
                    Poll question
                    <input className="in" value={form.question} onChange={(e) => setField("question", e.target.value)} placeholder="What should we ask voters?" required />
                  </label>
                )}
                <label className="v7-label">
                  Description (optional)
                  <textarea className="in" value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Tell voters about this contest." />
                </label>
                <div className="v7-label">
                  Contest flyer (optional)
                  <span className="v7-small v7-mu">Shows at the top of the contest page and when people share the link. JPG, PNG or WebP, any shape.</span>
                  <div className="v7-row">
                    <input
                      id="create-contest-flyer"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      style={{ display: "none" }}
                      onChange={(e) => { uploadContestFlyer(e.target.files?.[0]); e.target.value = ""; }}
                    />
                    <button type="button" className="bt w2" disabled={flyerUploading} onClick={() => document.getElementById("create-contest-flyer")?.click()}>
                      {flyerUploading ? "Uploading?" : flyerUrl ? "Replace flyer" : "Add flyer"}
                    </button>
                    {flyerUrl && <button type="button" className="lk v7-small" onClick={() => setFlyerUrl("")}>Remove</button>}
                  </div>
                  {flyerUrl && <img src={flyerUrl} alt="Contest flyer preview" style={{ width: 110, borderRadius: 12, aspectRatio: "4/5", objectFit: "cover" }} />}
                </div>

                {form.mode !== "POLL" && form.mode !== "NOMINATIONS_ONLY" && (
                  <div className="v7-grid two" style={{ gap: 12 }}>
                    <label className="v7-label">
                      Price per vote (₦) — 0 for free
                      <input className="in" type="number" min={0} step="50" value={form.vote_price} onChange={(e) => setField("vote_price", e.target.value)} />
                    </label>
                    <label className="v7-label">
                      Who pays the 7% voting fee?
                      <select className="in" value={form.fee_bearer} onChange={(e) => setField("fee_bearer", e.target.value)}>
                        <option value="BUYER">Voter pays (added at checkout)</option>
                        <option value="ORGANIZER">I pay (deducted from my earnings)</option>
                      </select>
                    </label>
                  </div>
                )}

                {isNomMode && (
                  <div className="v7-grid two" style={{ gap: 12 }}>
                    <label className="v7-label">
                      Nomination fee per category (₦) — 0 for free
                      <input className="in" type="number" min={0} step="50" value={form.nomination_fee} onChange={(e) => setField("nomination_fee", e.target.value)} />
                      <span className="v7-small v7-mu">CirclePass keeps 5% of paid nomination fees. Free entries cost nothing.</span>
                    </label>
                    <label className="v7-label">
                      Max categories per entry
                      <input className="in" type="number" min={1} max={20} value={form.max_categories_per_entry} onChange={(e) => setField("max_categories_per_entry", e.target.value)} />
                    </label>
                  </div>
                )}

                <div className="v7-grid two" style={{ gap: 12 }}>
                  {isNomMode && (
                    <label className="v7-label">
                      Nominations close (optional)
                      <input className="in" type="datetime-local" value={form.nominations_close_at} onChange={(e) => setField("nominations_close_at", e.target.value)} />
                    </label>
                  )}
                  {form.mode === "NOMINATIONS_THEN_VOTING" && (
                    <label className="v7-label">
                      Voting starts (optional)
                      <input className="in" type="datetime-local" value={form.voting_starts_at} onChange={(e) => setField("voting_starts_at", e.target.value)} />
                    </label>
                  )}
                  {form.mode !== "NOMINATIONS_ONLY" && (
                    <label className="v7-label">
                      Voting ends (optional)
                      <input className="in" type="datetime-local" value={form.voting_ends_at} onChange={(e) => setField("voting_ends_at", e.target.value)} />
                    </label>
                  )}
                  {form.mode !== "POLL" && (
                    <label className="v7-label">
                      Results visibility
                      <select className="in" value={form.results_visibility} onChange={(e) => setField("results_visibility", e.target.value)}>
                        <option value="LIVE">Show live votes &amp; positions</option>
                        <option value="AFTER_END">Show votes &amp; positions when voting ends</option>
                        <option value="WHEN_I_PUBLISH">Show when I publish results</option>
                      </select>
                    </label>
                  )}
                </div>

                {isNomMode && (
                  <div className="v7-row">
                    <label className="v7-row" style={{ gap: 6, fontWeight: 500 }}>
                      <input type="checkbox" checked={form.allow_self_nominate} onChange={(e) => setField("allow_self_nominate", e.target.checked)} /> Allow people to nominate themselves
                    </label>
                    <label className="v7-row" style={{ gap: 6, fontWeight: 500 }}>
                      <input type="checkbox" checked={form.allow_other_nominate} onChange={(e) => setField("allow_other_nominate", e.target.checked)} /> Allow nominating someone else
                    </label>
                  </div>
                )}
              </div>

              <div className="v7-row" style={{ justifyContent: "flex-end", marginTop: 18 }}>
                <button type="button" className="bt w2" onClick={() => setCreateOpen(false)} disabled={creating}>Cancel</button>
                <button type="submit" className="bt" disabled={creating}>{creating ? "Creating…" : "Create contest"}</button>
              </div>
              <p className="v7-small v7-mu v7-mt sm">
                {form.mode === "POLL"
                  ? "Free polls go live at once. You can add options on the next screen."
                  : form.mode === "NOMINATIONS_ONLY"
                  ? "Nominations open at once with a General category. You can add more categories next."
                  : form.mode === "NOMINATIONS_THEN_VOTING"
                  ? "Nominations open at once. Open voting from the contest page when you are ready."
                  : "Voting opens at once with a General category and starter vote packages. You can edit them next."}
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
