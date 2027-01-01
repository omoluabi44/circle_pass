"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import {
  votingApi, koboToNaira, formatVotingDate, statusLabel, MODE_LABELS,
  initials, errorMessage,
} from "@/lib/voting";

const FILTERS = [
  { id: "all", label: "All contests" },
  { id: "voting", label: "Voting open" },
  { id: "nominations", label: "Nominations open" },
  { id: "suspended", label: "Suspended" },
  { id: "ended", label: "Ended / published" },
];

export default function AdminVotingPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [votingEnabled, setVotingEnabled] = useState<boolean | null>(null);
  const [settingsError, setSettingsError] = useState("");
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchNotice, setSwitchNotice] = useState("");

  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjust, setAdjust] = useState({ nominee_id: "", votes_delta: "", reason: "" });
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  const loadList = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ filter });
    if (query) params.set("q", query);
    const res = await votingApi(`/admin/voting/contests/?${params.toString()}`, {}, token);
    if (!res.ok) {
      setError(res.data?.detail || "Could not load voting contests.");
      setItems([]);
    } else {
      setItems(Array.isArray(res.data?.results) ? res.data.results : []);
    }
    setLoading(false);
  }, [token, filter, query]);

  useEffect(() => { loadList(); }, [loadList, reloadKey]);

  const loadSettings = useCallback(async () => {
    if (!token) return;
    setSettingsError("");
    const res = await votingApi("/admin/voting/settings/", {}, token);
    if (!res.ok) {
      setSettingsError(res.data?.detail || "Could not load the voting switch.");
      return;
    }
    setVotingEnabled(Boolean(res.data?.voting_enabled));
  }, [token]);

  useEffect(() => { loadSettings(); }, [loadSettings]);

  const toggleSwitch = async () => {
    if (votingEnabled === null) return;
    const next = !votingEnabled;
    const okay = window.confirm(
      next
        ? "Switch Voting on? Public voting pages, nominations and links go live immediately for all organisers."
        : "Switch Voting off? Public voting pages and nominations will show the coming-soon holding page until you switch it back on.",
    );
    if (!okay) return;
    setSwitchBusy(true);
    setSettingsError("");
    setSwitchNotice("");
    try {
      const res = await votingApi("/admin/voting/settings/", {
        method: "PATCH",
        body: JSON.stringify({ voting_enabled: next }),
      }, token);
      if (!res.ok) {
        setSettingsError(res.data?.detail || "Could not change the voting switch.");
        return;
      }
      setVotingEnabled(Boolean(res.data?.voting_enabled));
      setSwitchNotice(`Voting is now switched ${res.data?.voting_enabled ? "on" : "off"}.`);
    } finally {
      setSwitchBusy(false);
    }
  };

  const loadDetail = useCallback(async (id: number) => {
    if (!token) return;
    setDetailLoading(true);
    setDetailError("");
    const res = await votingApi(`/admin/voting/contests/${id}/`, {}, token);
    if (!res.ok) {
      setDetailError(res.data?.detail || "Could not load this contest.");
      setDetail(null);
    } else {
      setDetail(res.data);
    }
    setDetailLoading(false);
  }, [token]);

  const openDetail = (id: number) => {
    setDetailId(id);
    setDetail(null);
    setActionError("");
    setActionNotice("");
    setSuspendReason("");
    setAdjustOpen(false);
    setAdjust({ nominee_id: "", votes_delta: "", reason: "" });
    loadDetail(id);
  };

  useEffect(() => {
    if (detailId) loadDetail(detailId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailId]);

  const applyDetail = (json: any) => {
    if (json?.contest) setDetail(json.contest);
    else if (json?.id) setDetail(json);
  };

  const runAction = async (action: string, extra: Record<string, any> = {}, okMessage = "Updated.") => {
    if (!detailId) return;
    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const res = await votingApi(`/admin/voting/contests/${detailId}/action/`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      }, token);
      if (!res.ok) {
        setActionError(res.data?.detail || "That action could not be completed.");
        return;
      }
      applyDetail(res.data);
      setActionNotice(okMessage);
      setReloadKey((k) => k + 1);
    } finally {
      setActionBusy(false);
    }
  };

  const endVoting = async () => {
    if (!window.confirm("End voting now? Voters will no longer be able to vote in this contest.")) return;
    await runAction("end_voting", {}, "Voting ended. Results can be published next.");
  };

  const publishResults = async () => {
    if (!window.confirm("Publish results? Final standings will be visible to the public and emails sent to nominees and voters.")) return;
    await runAction("publish_results", {}, "Results published.");
  };

  const resume = async () => {
    await runAction("resume", {}, "Contest resumed.");
  };

  const suspend = async () => {
    if (!suspendReason.trim()) {
      setActionError("Give a reason for suspending this contest.");
      return;
    }
    await runAction("suspend", { reason: suspendReason.trim() }, "Contest suspended.");
    setSuspendReason("");
  };

  const cancelContest = async () => {
    if (!detailId) return;
    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const first = await votingApi(`/admin/voting/contests/${detailId}/action/`, {
        method: "POST",
        body: JSON.stringify({ action: "cancel" }),
      }, token);
      if (!first.ok) {
        setActionError(first.data?.detail || "Could not cancel this contest.");
        return;
      }
      if (first.data?.requires_confirm) {
        const msg = `Cancelling closes this contest. ${Number(first.data.paid_votes || 0).toLocaleString()} paid vote transaction(s) from ${Number(first.data.paid_voters || 0).toLocaleString()} voter(s), totalling ${koboToNaira(first.data.refund_total_kobo)}.\n\nThis records the amount as refund due for the team. It does not automatically reverse Paystack payments. Continue?`;
        if (!window.confirm(msg)) return;
        const reason = window.prompt("Reason for cancelling (optional)", "Contest cancelled") || "Contest cancelled";
        const res = await votingApi(`/admin/voting/contests/${detailId}/action/`, {
          method: "POST",
          body: JSON.stringify({ action: "cancel", confirm: true, reason }),
        }, token);
        if (!res.ok) {
          setActionError(res.data?.detail || "Could not cancel this contest.");
          return;
        }
        applyDetail(res.data);
      } else {
        applyDetail(first.data);
      }
      setActionNotice("Contest cancelled. Refund due is recorded for CirclePass review.");
      setReloadKey((k) => k + 1);
    } finally {
      setActionBusy(false);
    }
  };

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjust.nominee_id) { setActionError("Choose a nominee."); return; }
    const delta = parseInt(adjust.votes_delta, 10);
    if (!delta) { setActionError("Enter a non-zero number of votes."); return; }
    if (!adjust.reason.trim()) { setActionError("Give a reason for changing these votes."); return; }
    await runAction("adjust_votes", {
      nominee_id: Number(adjust.nominee_id),
      votes_delta: delta,
      reason: adjust.reason.trim(),
    }, `Votes adjusted by ${delta > 0 ? "+" : ""}${delta}.`);
    setAdjustOpen(false);
    setAdjust({ nominee_id: "", votes_delta: "", reason: "" });
  };

  const exportCsv = async () => {
    if (!detailId || !token) return;
    setExportBusy(true);
    setActionError("");
    try {
      const res = await fetch(`${API_URL}/admin/voting/contests/${detailId}/export/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data?.detail || "Could not export the results.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `voting-results-${detail?.slug || detailId}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportBusy(false);
    }
  };

  const allNominees = (detail?.categories || []).flatMap((c: any) =>
    (c.nominees || []).map((n: any) => ({ ...n, category_name: c.name })),
  );

  return (
    <div>
      <header className="v7-between" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">Voting &amp; nominations</span>
          <h1 style={{ fontSize: "clamp(28px,4vw,40px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Voting</h1>
          <p className="v7-mu">Review contests, suspend or end voting, publish results, adjust votes with a reason, and switch public voting on or off.</p>
        </div>
        <Link className="bt w2" href="/voting" target="_blank" rel="noreferrer">Open public voting</Link>
      </header>

      <section className="v7-card v7-mt">
        <div className="v7-between">
          <div style={{ maxWidth: 640 }}>
            <h2 style={{ fontSize: 22, marginBottom: 4 }}>Public voting switch</h2>
            <p className="v7-small v7-mu">
              {votingEnabled === null
                ? "Loading the current setting…"
                : votingEnabled
                ? "Voting is ON. Public pages, nominations, voting and the /voting directory are live."
                : "Voting is OFF. Public voting shows the coming-soon holding page and accepts no votes or nominations."}
            </p>
          </div>
          <button
            type="button"
            className={`bt ${votingEnabled ? "w2 v7-danger" : ""}`}
            disabled={votingEnabled === null || switchBusy}
            onClick={toggleSwitch}
          >
            {switchBusy ? "Saving…" : votingEnabled ? "Switch voting off" : "Switch voting on"}
          </button>
        </div>
        {settingsError && <div className="v7-err v7-mt sm" role="alert">{settingsError}</div>}
        {switchNotice && <div className="v7-ok v7-mt sm" role="status">{switchNotice}</div>}
        <p className="v7-small v7-mu v7-mt sm">Only Super admins can change this switch. Content admins can still review and manage contests.</p>
      </section>

      <section className="v7-mt" style={{ marginTop: 22 }}>
        <div className="v7-tabs">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className={filter === f.id ? "on" : ""} onClick={() => setFilter(f.id)}>{f.label}</button>
          ))}
        </div>
        <div className="v7-search" style={{ marginTop: 0 }}>
          <input
            className="in"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search contest, organiser or slug"
            aria-label="Search voting contests"
          />
          {q && <button type="button" className="bt w2" onClick={() => setQ("")}>Clear</button>}
          <button type="button" className="bt w2" onClick={() => setReloadKey((k) => k + 1)}>Refresh</button>
        </div>

        {error && (
          <div className="v7-err" role="alert">
            {error}{" "}
            <button type="button" className="lk" onClick={() => setReloadKey((k) => k + 1)}>Try again</button>
          </div>
        )}

        {loading ? (
          <div className="v7-empty">Loading contests…</div>
        ) : items.length === 0 ? (
          <div className="v7-empty">
            <h3 style={{ fontSize: 22, marginBottom: 6 }}>No contests found</h3>
            <p className="v7-small v7-mu">
              {query || filter !== "all"
                ? "Try a different search or filter."
                : "When organisers create voting contests, they will appear here for review."}
            </p>
          </div>
        ) : (
          <div className="v7-table-wrap">
            <table className="v7-table" style={{ minWidth: 880 }}>
              <thead>
                <tr>
                  <th>Contest</th>
                  <th>Organiser</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Votes</th>
                  <th>Nominees</th>
                  <th>Entries</th>
                  <th>Ends</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.title}</strong>
                      <div className="v7-small v7-mu">{c.contest_type} · {c.slug}</div>
                    </td>
                    <td className="v7-small">{c.organizer_name || "—"}</td>
                    <td className="v7-small">{MODE_LABELS[c.mode] || c.mode}</td>
                    <td>
                      <span className={`v7-tag ${c.status === "VOTING" ? "ok" : c.status === "SUSPENDED" || c.status === "CANCELLED" ? "no" : ""}`}>
                        {statusLabel(c.status)}
                      </span>
                    </td>
                    <td>{Number(c.votes || 0).toLocaleString()}</td>
                    <td>{Number(c.nominees_count || 0).toLocaleString()}</td>
                    <td>{Number(c.entries_count || 0).toLocaleString()}</td>
                    <td className="v7-small">{c.voting_ends_at ? formatVotingDate(c.voting_ends_at) : "—"}</td>
                    <td>
                      <div className="v7-actions">
                        <button type="button" className="bt" style={{ minHeight: 38, padding: "0 14px", fontSize: 13 }} onClick={() => openDetail(c.id)}>Review</button>
                        <a className="lk v7-small" href={c.public_url} target="_blank" rel="noreferrer">Public page</a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {detailId !== null && (
        <div
          className="v7-modal-bg"
          role="dialog"
          aria-modal="true"
          aria-label="Contest review"
          onClick={() => !actionBusy && setDetailId(null)}
        >
          <div className="v7-modal" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 10 }}>
              <div>
                <span className="v7-eyebrow">Contest review</span>
                <h3 style={{ marginTop: 4 }}>{detail?.title || (detailLoading ? "Loading…" : "Contest")}</h3>
              </div>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setDetailId(null)} disabled={actionBusy}>✕</button>
            </div>

            {detailLoading && !detail && <div className="v7-empty">Loading contest…</div>}
            {detailError && (
              <div className="v7-err" role="alert">
                {detailError}{" "}
                <button type="button" className="lk" onClick={() => detailId && loadDetail(detailId)}>Try again</button>
              </div>
            )}
            {actionError && <div className="v7-err" role="alert" style={{ marginBottom: 10 }}>{actionError}</div>}
            {actionNotice && <div className="v7-ok" role="status" style={{ marginBottom: 10 }}>{actionNotice}</div>}

            {detail && (
              <>
                <div className="v7-row" style={{ gap: 6 }}>
                  <span className={`v7-tag ${detail.status === "VOTING" ? "ok" : detail.status === "SUSPENDED" || detail.status === "CANCELLED" ? "no" : ""}`}>{statusLabel(detail.status)}</span>
                  <span className="v7-tag">{MODE_LABELS[detail.mode] || detail.mode}</span>
                  <span className="v7-tag">{detail.is_free ? "Free votes" : `${koboToNaira(detail.vote_price_kobo)} per vote`}</span>
                  {detail.organizer && <span className="v7-tag">{detail.organizer.name}{detail.organizer.email ? ` · ${detail.organizer.email}` : ""}</span>}
                </div>

                {detail.status === "SUSPENDED" && (
                  <div className="v7-err v7-mt sm">Suspended: {detail.suspended_reason || "No reason recorded."}</div>
                )}
                {detail.status === "CANCELLED" && (
                  <div className="v7-err v7-mt sm">
                    Cancelled {detail.cancelled_at ? formatVotingDate(detail.cancelled_at) : ""}.
                    {Number(detail.refund_due_kobo || 0) > 0 ? ` Refund due recorded: ${koboToNaira(detail.refund_due_kobo)}.` : " No paid votes were recorded."}
                  </div>
                )}

                <div className="v7-stat-grid v7-mt sm">
                  <div className="v7-stat"><b>{Number(detail.stats?.votes || 0).toLocaleString()}</b><span>Total votes</span></div>
                  <div className="v7-stat"><b>{Number(detail.stats?.voters || 0).toLocaleString()}</b><span>Voters</span></div>
                  <div className="v7-stat"><b>{Number(detail.stats?.nominees || 0).toLocaleString()}</b><span>Active nominees</span></div>
                  <div className="v7-stat"><b>{Number(detail.stats?.entries || 0).toLocaleString()}</b><span>Entries</span></div>
                  <div className="v7-stat"><b>{koboToNaira(detail.stats?.earned_kobo || 0)}</b><span>Organiser earnings</span></div>
                  <div className="v7-stat"><b>{Number(detail.stats?.paid_voters || 0).toLocaleString()}</b><span>Paid voters</span></div>
                </div>

                <div className="v7-card tin v7-mt sm" style={{ background: "var(--t1)", border: 0 }}>
                  <p className="v7-small v7-mu">
                    Created {formatVotingDate(detail.created_at)}{detail.voting_ends_at ? ` · Voting ends ${formatVotingDate(detail.voting_ends_at)}` : ""}
                    {detail.nominations_close_at ? ` · Nominations close ${formatVotingDate(detail.nominations_close_at)}` : ""}
                    {detail.published_at ? ` · Published ${formatVotingDate(detail.published_at)}` : ""}
                  </p>
                  {detail.description && <p className="v7-small v7-mu v7-mt sm">{detail.description}</p>}
                </div>

                <div className="v7-actions v7-mt">
                  {detail.status === "VOTING" && (
                    <button type="button" className="bt" disabled={actionBusy} onClick={endVoting}>End voting</button>
                  )}
                  {detail.status === "ENDED" && (
                    <button type="button" className="bt" disabled={actionBusy} onClick={publishResults}>Publish results</button>
                  )}
                  {detail.status === "SUSPENDED" && (
                    <button type="button" className="bt" disabled={actionBusy} onClick={resume}>Resume contest</button>
                  )}
                  <button type="button" className="bt w2" disabled={actionBusy || exportBusy} onClick={exportCsv}>
                    {exportBusy ? "Exporting…" : "Export results CSV"}
                  </button>
                  <button type="button" className="bt w2" disabled={actionBusy} onClick={() => setAdjustOpen((v) => !v)}>
                    Adjust votes
                  </button>
                  <a className="bt w2" href={detail.public_url} target="_blank" rel="noreferrer">Open public page</a>
                </div>

                {adjustOpen && (
                  <form className="v7-card v7-mt sm" onSubmit={submitAdjust} style={{ borderColor: "var(--in)" }}>
                    <h4 style={{ fontSize: 18, marginBottom: 8 }}>Adjust a nominee’s votes</h4>
                    <p className="v7-small v7-mu" style={{ marginBottom: 10 }}>Use a negative number to remove votes. A reason is required and the change is written to the audit log.</p>
                    <div className="v7-grid two" style={{ gap: 12 }}>
                      <label className="v7-label">
                        Nominee
                        <select className="in" value={adjust.nominee_id} onChange={(e) => setAdjust({ ...adjust, nominee_id: e.target.value })}>
                          <option value="">Choose a nominee</option>
                          {allNominees.map((n: any) => (
                            <option key={n.id} value={n.id}>{n.name} — {n.category_name} ({Number(n.votes_count || 0).toLocaleString()} votes)</option>
                          ))}
                        </select>
                      </label>
                      <label className="v7-label">
                        Change in votes
                        <input className="in" type="number" value={adjust.votes_delta} onChange={(e) => setAdjust({ ...adjust, votes_delta: e.target.value })} placeholder="e.g. 10 or -5" />
                      </label>
                    </div>
                    <label className="v7-label v7-mt sm">
                      Reason
                      <input className="in" value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} placeholder="Why are these votes being changed?" />
                    </label>
                    <div className="v7-row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
                      <button type="button" className="bt w2" onClick={() => setAdjustOpen(false)} disabled={actionBusy}>Cancel</button>
                      <button type="submit" className="bt" disabled={actionBusy}>{actionBusy ? "Saving…" : "Apply adjustment"}</button>
                    </div>
                  </form>
                )}

                {detail.status !== "SUSPENDED" && detail.status !== "CANCELLED" && detail.status !== "PUBLISHED" && (
                  <div className="v7-card v7-mt sm" style={{ borderColor: "var(--ln)" }}>
                    <h4 style={{ fontSize: 17, marginBottom: 6 }}>Suspend contest</h4>
                    <p className="v7-small v7-mu" style={{ marginBottom: 8 }}>Suspending pauses public voting and shows your reason on the contest page until you resume or cancel it.</p>
                    <div className="v7-row">
                      <input
                        className="in"
                        style={{ flex: 1, minWidth: 220 }}
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                        placeholder="Reason for suspending"
                        aria-label="Reason for suspending"
                      />
                      <button type="button" className="bt w2" disabled={actionBusy || !suspendReason.trim()} onClick={suspend}>Suspend</button>
                    </div>
                  </div>
                )}

                <div className="v7-mt" style={{ marginTop: 20 }}>
                  {(detail.categories || []).map((cat: any) => (
                    <div key={cat.id} className="v7-mt sm">
                      <h4 style={{ fontSize: 18, marginBottom: 6 }}>{cat.name} <span className="v7-small v7-mu">· {(cat.nominees || []).length} nominee{(cat.nominees || []).length === 1 ? "" : "s"}</span></h4>
                      {(cat.nominees || []).length === 0 ? (
                        <p className="v7-small v7-mu">No nominees in this category.</p>
                      ) : (
                        <div className="v7-col" style={{ gap: 8 }}>
                          {(cat.nominees || []).map((n: any, idx: number) => (
                            <div key={n.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: "10px 12px" }}>
                              <div className="v7-row" style={{ gap: 8 }}>
                                <div className="v7-avatar" style={{ width: 36, height: 36, fontSize: 12 }}>
                                  {n.photo_url ? <img src={n.photo_url} alt="" /> : initials(n.name)}
                                </div>
                                <div>
                                  <strong>{n.name}</strong>
                                  <div className="v7-small v7-mu">#{idx + 1} · Code {n.vote_code} · {statusLabel(n.status)}</div>
                                </div>
                              </div>
                              <span className="v7-small" style={{ fontWeight: 650 }}>{Number(n.votes_count || 0).toLocaleString()} votes · {Number(n.percentage || 0)}%</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {(detail.submissions || []).length > 0 && (
                  <div className="v7-mt" style={{ marginTop: 20 }}>
                    <h4 style={{ fontSize: 18, marginBottom: 6 }}>Entries &amp; nominations</h4>
                    <div className="v7-table-wrap">
                      <table className="v7-table">
                        <thead><tr><th>Name</th><th>Mode</th><th>Status</th><th>Paid</th><th>Received</th></tr></thead>
                        <tbody>
                          {detail.submissions.map((s: any) => (
                            <tr key={s.id}>
                              <td><strong>{s.name}</strong><div className="v7-small v7-mu">{s.email}</div></td>
                              <td>{s.mode === "OTHER" ? "Someone else" : "Myself"}</td>
                              <td><span className="v7-tag">{statusLabel(s.status)}</span></td>
                              <td>{s.is_paid ? koboToNaira(s.total_kobo) : "Free"}</td>
                              <td className="v7-small">{formatVotingDate(s.created_at)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {detail.status !== "CANCELLED" && (
                  <div className="v7-card v7-mt" style={{ borderColor: "var(--no)", marginTop: 20 }}>
                    <h4 style={{ fontSize: 17, marginBottom: 6 }}>Cancel contest</h4>
                    <p className="v7-small v7-mu" style={{ marginBottom: 10 }}>
                      Cancelling closes voting and marks the contest as cancelled. Any money paid by voters is recorded as refund due for CirclePass to review. It does not automatically reverse Paystack payments.
                    </p>
                    <button type="button" className="bt w2 v7-danger" disabled={actionBusy} onClick={cancelContest}>
                      {actionBusy ? "Working…" : "Cancel contest"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
