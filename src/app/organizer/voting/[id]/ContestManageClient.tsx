"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { VotingFlyer, FLYER_DESIGNS } from "@/components/voting/VotingFlyer";
import { API_URL } from "@/lib/api/config";
import {
  votingApi, uploadAuthImage, koboToNaira, formatVotingDate, statusLabel,
  MODE_LABELS, initials, errorMessage,
} from "@/lib/voting";

type Tab = "overview" | "nominees" | "flyers" | "settings";

const FLYER_COLORS = FLYER_DESIGNS;

function toLocalInput(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function nairaToKobo(value: string): number {
  return Math.max(0, Math.round((parseFloat(value || "0") || 0) * 100));
}

export function ContestManageClient({ id }: { id: string }) {
  const { data: session, status } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");

  // Nominee forms
  const [catName, setCatName] = useState("");
  const [newNom, setNewNom] = useState({ category_id: "", name: "", vote_code: "", bio: "", contact_email: "", photo_url: "" });
  const [nomUploading, setNomUploading] = useState(false);
  const [editingNom, setEditingNom] = useState<any>(null);
  const [editUploading, setEditUploading] = useState(false);
  const [editFlyerUploading, setEditFlyerUploading] = useState(false);

  // Flyers
  const [flyerTab, setFlyerTab] = useState<"designs" | "own">("designs");
  const [flyerDesign, setFlyerDesign] = useState("spotlight");
  const [flyerWords, setFlyerWords] = useState("Vote for");
  const [flyerBusy, setFlyerBusy] = useState("");
  const [bulkKind, setBulkKind] = useState<"flyers" | "photos">("flyers");
  const [bulkResult, setBulkResult] = useState<any>(null);

  // Settings
  const [form, setForm] = useState<any>(null);
  const [packages, setPackages] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await votingApi(`/organizer/voting/contests/${id}/`, {}, token);
    if (!res.ok) {
      setError(res.data?.detail || "Contest not found.");
      setData(null);
    } else {
      setData(res.data);
      setForm({
        title: res.data.title || "",
        contest_type: res.data.contest_type || "Awards",
        description: res.data.description || "",
        rules: res.data.rules || "",
        question: res.data.question || "",
        fee_bearer: res.data.fee_bearer || "BUYER",
        results_visibility: res.data.results_visibility || "LIVE",
        max_categories_per_entry: String(res.data.max_categories_per_entry || 1),
        allow_self_nominate: Boolean(res.data.allow_self_nominate),
        allow_other_nominate: Boolean(res.data.allow_other_nominate),
        nomination_fee: String(Number(res.data.nomination_fee_kobo || 0) / 100),
        voting_ends_at: toLocalInput(res.data.voting_ends_at),
        nominations_close_at: toLocalInput(res.data.nominations_close_at),
        voting_starts_at: toLocalInput(res.data.voting_starts_at),
      });
      setPackages((res.data.packages || []).map((p: any) => ({
        name: p.name, votes: String(p.votes), price: String(Number(p.price_kobo || 0) / 100), is_active: p.is_active !== false,
      })));
      setNewNom((prev) => ({ ...prev, category_id: prev.category_id || String(res.data.categories?.[0]?.id || "") }));
    }
    setLoading(false);
  }, [id, token]);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated" || !token) {
      router.replace(`/login?callbackUrl=/organizer/voting/${id}`);
      return;
    }
    load();
  }, [status, token, router, id, load]);

  const flash = (msg: string, kind: "ok" | "err" = "ok") => {
    if (kind === "ok") { setNotice(msg); setActionError(""); }
    else { setActionError(msg); setNotice(""); }
  };

  const applyContest = (json: any) => {
    if (json?.contest) setData(json.contest);
    else if (json?.id) setData(json);
  };

  const doAction = async (path: string, method: string, body: any, busyKey: string, okMessage: string, onOk?: (json: any) => void) => {
    setBusy(busyKey);
    setNotice("");
    setActionError("");
    try {
      const res = await votingApi(path, { method, body: body !== undefined ? JSON.stringify(body) : undefined }, token);
      if (!res.ok) {
        flash(res.data?.detail || errorMessage(res.data, "That action could not be completed."), "err");
        return null;
      }
      applyContest(res.data);
      if (okMessage) flash(okMessage);
      onOk?.(res.data);
      return res.data;
    } finally {
      setBusy("");
    }
  };

  const runContestAction = async (action: string) => {
    if (action === "cancel") {
      if (!window.confirm("Cancel this contest? Public voting stops and the page shows it as cancelled.")) return;
      const first = await votingApi(`/organizer/voting/contests/${id}/action/`, { method: "POST", body: JSON.stringify({ action: "cancel" }) }, token);
      if (first.status === 400 && first.data?.requires_confirm) {
        const amount = koboToNaira(first.data.refund_total_kobo);
        const ok = window.confirm(`${first.data.message || ""}\n\nCancelling records ${amount} as refund due for CirclePass to handle. It does not automatically reverse voter payments from here. Continue?`);
        if (!ok) return;
        await doAction(`/organizer/voting/contests/${id}/action/`, "POST", { action: "cancel", confirm: true }, "action", "Contest cancelled. Refund due is recorded for CirclePass review.");
      } else if (first.ok) {
        applyContest(first.data); flash("Contest cancelled.");
      } else {
        flash(first.data?.detail || "Could not cancel the contest.", "err");
      }
      return;
    }
    if (action === "end_voting" && !window.confirm("End voting now? Voters will no longer be able to vote.")) return;
    if (action === "open_voting" && !window.confirm("Open voting now? Nominees currently active will be votable.")) return;
    const labels: Record<string, string> = {
      open_voting: "Voting is now open.",
      end_voting: "Voting ended. You can publish results when ready.",
      publish_results: "Results published and shared with nominees and voters.",
    };
    await doAction(`/organizer/voting/contests/${id}/action/`, "POST", { action }, "action", labels[action] || "Updated.");
  };

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(data.public_url); flash("Public link copied."); }
    catch { window.prompt("Copy this public link", data.public_url); }
  };

  const copyNomineeLink = async (nom: any) => {
    const url = `${typeof window !== "undefined" ? window.location.origin : ""}/voting/private/${nom.private_token}`;
    try { await navigator.clipboard.writeText(url); flash(`Private nominee link for ${nom.name} copied.`); }
    catch { window.prompt(`Private nominee link for ${nom.name}`, url); }
  };

  const downloadCsv = async () => {
    if (!token) return;
    setExportBusy(true);
    try {
      const res = await fetch(`${API_URL}/organizer/voting/contests/${id}/results.csv`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        flash(json?.detail || "Could not export the results.", "err");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `results-${data.slug || id}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportBusy(false);
    }
  };

  // --- Nominees handlers ---
  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const res = await doAction(`/organizer/voting/contests/${id}/categories/`, "POST", { name: catName.trim() }, "category", "Category added.");
    if (res) setCatName("");
  };

  const deleteCategory = async (cat: any) => {
    if (!window.confirm(`Remove category "${cat.name}"?`)) return;
    await doAction(`/organizer/voting/categories/${cat.id}/`, "DELETE", undefined, `cat-${cat.id}`, "Category removed.");
  };

  const addNominee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNom.name.trim()) { flash("Enter the nominee name.", "err"); return; }
    const res = await doAction(
      `/organizer/voting/contests/${id}/nominees/`, "POST",
      {
        category_id: Number(newNom.category_id) || undefined,
        name: newNom.name.trim(),
        vote_code: newNom.vote_code.trim(),
        bio: newNom.bio.trim(),
        contact_email: newNom.contact_email.trim(),
        photo_url: newNom.photo_url,
      },
      "nominee", "Nominee added.",
    );
    if (res) setNewNom((prev) => ({ category_id: prev.category_id, name: "", vote_code: "", bio: "", contact_email: "", photo_url: "" }));
  };

  const uploadNomineePhoto = async (file: File | undefined, target: "new" | "edit") => {
    if (!file || !token) return;
    if (target === "new") setNomUploading(true); else setEditUploading(true);
    try {
      const url = await uploadAuthImage(file, token);
      if (target === "new") setNewNom((p) => ({ ...p, photo_url: url }));
      else setEditingNom((p: any) => ({ ...p, photo_url: url }));
    } catch (e: any) {
      flash(e?.message || "Could not upload that photo.", "err");
    } finally {
      if (target === "new") setNomUploading(false); else setEditUploading(false);
    }
  };

  const patchNominee = async (nom: any, payload: any, okMessage: string) => {
    await doAction(`/organizer/voting/nominees/${nom.id}/`, "PATCH", payload, `nom-${nom.id}`, okMessage);
  };

  const deleteNominee = async (nom: any) => {
    if (!window.confirm(`Remove ${nom.name}? Nominees with votes are withdrawn instead of deleted.`)) return;
    await doAction(`/organizer/voting/nominees/${nom.id}/`, "DELETE", undefined, `nom-${nom.id}`, "Nominee removed.");
  };

  const uploadEditFlyer = async (file?: File) => {
    if (!file || !token) return;
    setEditFlyerUploading(true);
    try {
      const url = await uploadAuthImage(file, token);
      setEditingNom((p: any) => ({ ...p, flyer_url: url }));
      flash("Flyer uploaded. Save the nominee to apply it.");
    } catch (e: any) {
      flash(e?.message || "Could not upload that flyer.", "err");
    } finally {
      setEditFlyerUploading(false);
    }
  };

  const saveEditNominee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNom) return;
    const res = await doAction(`/organizer/voting/nominees/${editingNom.id}/`, "PATCH", {
      name: editingNom.name,
      bio: editingNom.bio,
      photo_url: editingNom.photo_url,
      flyer_url: editingNom.flyer_url,
      contact_email: editingNom.contact_email,
      vote_code: editingNom.vote_code,
      status: editingNom.status,
    }, `nom-${editingNom.id}`, "Nominee updated.");
    if (res) setEditingNom(null);
  };

  const submissionAction = async (sub: any, action: "accept" | "reject") => {
    if (action === "reject" && !window.confirm(`Decline ${sub.name}?`)) return;
    await doAction(`/organizer/voting/submissions/${sub.id}/`, "POST", { action }, `sub-${sub.id}`, action === "accept" ? `${sub.name} is now active.` : `${sub.name} was declined.`);
  };

  // --- Flyers handlers ---
  const uploadContestImage = async (kind: "banner" | "flyer", file?: File) => {
    if (!file || !token) return;
    setFlyerBusy(kind);
    try {
      const url = await uploadAuthImage(file, token);
      await doAction(`/organizer/voting/contests/${id}/`, "PATCH", kind === "banner" ? { banner_url: url } : { flyer_url: url }, "contest-image", kind === "banner" ? "Contest banner updated." : "Contest flyer updated.");
    } catch (e: any) {
      flash(e?.message || "Could not upload that image.", "err");
    } finally {
      setFlyerBusy("");
    }
  };

  const bulkUpload = async (files: FileList | null) => {
    if (!files || !files.length || !token) return;
    setFlyerBusy("bulk");
    setBulkResult(null);
    try {
      const uploaded: { filename: string; url: string }[] = [];
      for (const file of Array.from(files)) {
        const url = await uploadAuthImage(file, token);
        uploaded.push({ filename: file.name, url });
      }
      const res = await votingApi(`/organizer/voting/contests/${id}/bulk-upload/`, {
        method: "POST", body: JSON.stringify({ kind: bulkKind, files: uploaded }),
      }, token);
      if (!res.ok) { flash(res.data?.detail || "Bulk upload failed.", "err"); return; }
      applyContest(res.data);
      setBulkResult({ matched: res.data.matched, unmatched: res.data.unmatched || [] });
      flash(`Matched ${res.data.matched} file${res.data.matched === 1 ? "" : "s"} to nominees.`);
    } catch (e: any) {
      flash(e?.message || "Bulk upload failed.", "err");
    } finally {
      setFlyerBusy("");
    }
  };

  const saveAllFlyers = () => {
    const active = allNominees.filter((n: any) => n.status === "ACTIVE");
    if (!active.length) { flash("Add active nominees first.", "err"); return; }
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-v7-flyer-download]"));
    buttons.forEach((btn, idx) => {
      setTimeout(() => btn.click(), idx * 650);
    });
    flash(`Downloading ${buttons.length || active.length} flyer${(buttons.length || active.length) === 1 ? "" : "s"}. Allow multiple downloads if your browser asks.`);
  };

  // --- Settings handlers ---
  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setNotice(""); setActionError("");
    try {
      const payload: any = {
        title: form.title,
        contest_type: form.contest_type,
        description: form.description,
        rules: form.rules,
        question: form.question,
        fee_bearer: form.fee_bearer,
        results_visibility: form.results_visibility,
        max_categories_per_entry: Math.max(1, parseInt(form.max_categories_per_entry || "1", 10) || 1),
        allow_self_nominate: form.allow_self_nominate,
        allow_other_nominate: form.allow_other_nominate,
        nomination_fee_kobo: nairaToKobo(form.nomination_fee),
        voting_ends_at: toIso(form.voting_ends_at),
        nominations_close_at: toIso(form.nominations_close_at),
        voting_starts_at: toIso(form.voting_starts_at),
      };
      const res = await votingApi(`/organizer/voting/contests/${id}/`, { method: "PATCH", body: JSON.stringify(payload) }, token);
      if (!res.ok) { flash(res.data?.detail || "Could not save settings.", "err"); return; }
      setData(res.data);
      flash("Settings saved.");
    } finally {
      setSaving(false);
    }
  };

  const savePackages = async () => {
    setSaving(true);
    setNotice(""); setActionError("");
    try {
      const cleaned = packages
        .filter((p) => p.votes !== "" && p.price !== "")
        .map((p) => ({ name: p.name || `${p.votes} votes`, votes: Number(p.votes), price_kobo: nairaToKobo(p.price), is_active: p.is_active !== false }));
      const res = await votingApi(`/organizer/voting/contests/${id}/packages/`, { method: "POST", body: JSON.stringify({ packages: cleaned }) }, token);
      if (!res.ok) { flash(res.data?.detail || "Could not save vote packages.", "err"); return; }
      setData(res.data);
      setPackages((res.data.packages || []).map((p: any) => ({ name: p.name, votes: String(p.votes), price: String(Number(p.price_kobo || 0) / 100), is_active: p.is_active !== false })));
      flash("Vote packages saved. Price per vote now follows your cheapest package per vote.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="v7"><div className="v7-empty">Loading contest…</div></div>;
  if (error || !data) {
    return (
      <div className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Contest not found</h2>
          <p className="v7-mu">{error || "This contest is not available in your account."}</p>
          <Link className="bt v7-mt" href="/organizer/voting">Back to voting</Link>
        </div>
      </div>
    );
  }

  const isPoll = data.mode === "POLL";
  const nominal = isPoll ? "Options" : "Nominees";
  const allNominees = (data.categories || []).flatMap((c: any) => c.nominees || []);
  const pendingSubs = (data.submissions || []).filter((s: any) => s.status === "PENDING_REVIEW" || s.status === "INVITED" || s.status === "AWAITING_PAYMENT");
  const canOpenVoting = data.mode === "NOMINATIONS_THEN_VOTING" && data.status === "NOMINATIONS";
  const isNomMode = data.mode === "NOMINATIONS_THEN_VOTING" || data.mode === "NOMINATIONS_ONLY";
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const selectedColor = FLYER_COLORS.find((c) => c.id === flyerDesign)?.color || "#5046e5";

  return (
    <div className="v7" style={{ padding: 0 }}>
      <Link href="/organizer/voting" className="back">← All contests</Link>

      <div className="v7-between v7-mt sm" style={{ alignItems: "flex-start" }}>
        <div>
          <div className="v7-row" style={{ gap: 6 }}>
            <span className={`v7-tag ${data.status === "VOTING" ? "ok" : data.status === "CANCELLED" || data.status === "SUSPENDED" ? "no" : ""}`}>{statusLabel(data.status)}</span>
            <span className="v7-tag">{MODE_LABELS[data.mode] || data.mode}</span>
            {data.mode !== "POLL" && <span className="v7-tag">{data.is_free ? "Free votes" : `${koboToNaira(data.vote_price_kobo)} per vote`}</span>}
          </div>
          <h1 style={{ fontSize: "clamp(28px,4vw,42px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "8px 0 4px" }}>{data.title}</h1>
          <p className="v7-small v7-mu">
            {data.voting_ends_at ? `Voting ends ${formatVotingDate(data.voting_ends_at)}` : data.nominations_close_at ? `Nominations close ${formatVotingDate(data.nominations_close_at)}` : "No closing date set"}
            {data.voting_ends_at ? "" : ""}
          </p>
        </div>
        <div className="v7-actions">
          {canOpenVoting && <button type="button" className="bt" disabled={busy === "action"} onClick={() => runContestAction("open_voting")}>Open voting now</button>}
          {data.status === "VOTING" && <button type="button" className="bt" disabled={busy === "action"} onClick={() => runContestAction("end_voting")}>End voting now</button>}
          {data.status === "ENDED" && <button type="button" className="bt" disabled={busy === "action"} onClick={() => runContestAction("publish_results")}>Publish results</button>}
          {data.status !== "CANCELLED" && <button type="button" className="bt w2" onClick={copyLink}>Copy public link</button>}
          <button type="button" className="bt w2" disabled={exportBusy} onClick={downloadCsv}>{exportBusy ? "Exporting?" : "Export CSV"}</button>
        </div>
      </div>

      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      <div className="v7-tabs v7-mt">
        {(["overview", "nominees", "flyers", "settings"] as Tab[]).map((t) => (
          <button key={t} type="button" className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "overview" ? "Overview" : t === "nominees" ? "Nominees" : t === "flyers" ? "Flyers" : "Settings"}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <section className="v7-col" style={{ gap: 18 }}>
          {data.status === "CANCELLED" && <div className="v7-err">This contest is cancelled. {Number(data.refund_due_kobo || 0) > 0 ? `${koboToNaira(data.refund_due_kobo)} is recorded as refund due for CirclePass to handle.` : "No paid votes were recorded."}</div>}
          {data.status === "ENDED" && <div className="v7-card" style={{ background: "var(--t1)", border: "1px solid var(--in)" }}><strong>Voting has ended.</strong> Publish results when you are ready so nominees and voters can see the final standings.</div>}

          <div className="v7-stat-grid">
            <div className="v7-stat"><b>{Number(data.stats?.votes || 0).toLocaleString()}</b><span>Total votes</span></div>
            <div className="v7-stat"><b>{Number(data.stats?.voters || 0).toLocaleString()}</b><span>Voters</span></div>
            <div className="v7-stat"><b>{Number(data.stats?.nominees || 0).toLocaleString()}</b><span>{nominal} active</span></div>
            <div className="v7-stat"><b>{Number(data.stats?.entries || 0).toLocaleString()}</b><span>Entries</span></div>
            <div className="v7-stat"><b>{koboToNaira(data.stats?.earned_kobo || 0)}</b><span>Earned (in wallet)</span></div>
            <div className="v7-stat"><b>{Number(data.stats?.categories || 0).toLocaleString()}</b><span>Categories</span></div>
          </div>

          <div className="v7-card">
            <div className="v7-between">
              <h2 style={{ fontSize: 22 }}>Contest progress</h2>
              <span className="v7-small v7-mu">{data.mode === "POLL" ? "Free poll · one free vote per person" : data.is_free ? "Free voting" : `${koboToNaira(data.vote_price_kobo)} per vote · 7% fee ${data.fee_bearer === "BUYER" ? "paid by voter" : "paid by organiser"}`}</span>
            </div>
            <div className="v7-row v7-mt sm" style={{ gap: 8 }}>
              {isNomMode && <span className={`v7-tag ${data.status === "NOMINATIONS" ? "ok" : ""}`}>1. Nominations</span>}
              {data.mode !== "NOMINATIONS_ONLY" && <span className={`v7-tag ${data.status === "VOTING" ? "ok" : ""}`}>{isNomMode ? "2." : "1."} Voting</span>}
              {data.mode !== "NOMINATIONS_ONLY" && <span className={`v7-tag ${data.status === "ENDED" ? "ok" : ""}`}>{isNomMode ? "3." : "2."} Ended</span>}
              {data.mode !== "NOMINATIONS_ONLY" && <span className={`v7-tag ${data.status === "PUBLISHED" ? "ok" : ""}`}>{isNomMode ? "4." : "3."} Results published</span>}
            </div>
            <p className="v7-small v7-mu v7-mt sm">
              Results are {data.results_visibility === "LIVE" ? "visible live while voting is open" : data.results_visibility === "AFTER_END" ? "visible when voting ends" : "shown only when you publish them"}. Votes and positions stay hidden from public pages and nominee pages until then.
            </p>
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 22, marginBottom: 10 }}>Entries &amp; nominations</h2>
            {pendingSubs.length > 0 && (
              <>
                <span className="v7-eyebrow">Waiting for you</span>
                <div className="v7-col v7-mt sm" style={{ gap: 10, marginBottom: 16 }}>
                  {pendingSubs.map((s: any) => (
                    <div key={s.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 16, padding: 12 }}>
                      <div className="v7-row">
                        <div className="v7-avatar">{s.photo_url ? <img src={s.photo_url} alt="" /> : initials(s.name)}</div>
                        <div>
                          <strong>{s.name}</strong>
                          <p className="v7-small v7-mu">{s.mode === "OTHER" ? "Nominated by someone else" : "Self nomination"} · {statusLabel(s.status)} · {s.is_paid ? `Paid ${koboToNaira(s.total_kobo)}` : "Free entry"}</p>
                        </div>
                      </div>
                      <div className="v7-actions">
                        {s.status === "PENDING_REVIEW" && (
                          <>
                            <button type="button" className="bt" style={{ minHeight: 40, padding: "0 14px" }} disabled={busy === `sub-${s.id}`} onClick={() => submissionAction(s, "accept")}>Accept</button>
                            <button type="button" className="bt w2" style={{ minHeight: 40, padding: "0 14px" }} disabled={busy === `sub-${s.id}`} onClick={() => submissionAction(s, "reject")}>Decline</button>
                          </>
                        )}
                        {s.status === "INVITED" && (
                          <>
                            <span className="v7-small v7-mu">We emailed the nominee to accept. Nothing is public yet.</span>
                            <button type="button" className="bt w2" style={{ minHeight: 40, padding: "0 14px" }} disabled={busy === `sub-${s.id}`} onClick={() => submissionAction(s, "reject")}>Decline</button>
                          </>
                        )}
                        {s.status === "AWAITING_PAYMENT" && (
                          <span className="v7-small v7-mu">Waiting for the entry payment to be confirmed.</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {(data.submissions || []).length === 0 ? (
              <p className="v7-mu v7-small">No nominations or entries yet. {isNomMode ? "Share your contest link so people can enter." : ""}</p>
            ) : (
              <div className="v7-table-wrap">
                <table className="v7-table">
                  <thead><tr><th>Name</th><th>Mode</th><th>Status</th><th>Paid</th><th>Received</th><th></th></tr></thead>
                  <tbody>
                    {(data.submissions || []).map((s: any) => (
                      <tr key={s.id}>
                        <td><strong>{s.name}</strong><div className="v7-small v7-mu">{s.email}</div></td>
                        <td>{s.mode === "OTHER" ? "Someone else" : "Myself"}</td>
                        <td><span className="v7-tag">{statusLabel(s.status)}</span></td>
                        <td>{s.is_paid ? koboToNaira(s.total_kobo) : "Free"}</td>
                        <td className="v7-small">{formatVotingDate(s.created_at)}</td>
                        <td>
                          {s.status === "PENDING_REVIEW" && (
                            <div className="v7-actions">
                              <button type="button" className="bt" style={{ minHeight: 36, padding: "0 12px", fontSize: 13 }} disabled={busy === `sub-${s.id}`} onClick={() => submissionAction(s, "accept")}>Accept</button>
                              <button type="button" className="bt w2" style={{ minHeight: 36, padding: "0 12px", fontSize: 13 }} disabled={busy === `sub-${s.id}`} onClick={() => submissionAction(s, "reject")}>Decline</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="v7-col" style={{ gap: 18 }}>
            {(data.categories || []).map((cat: any) => {
              const nominees = [...(cat.nominees || [])].sort((a, b) => b.votes_count - a.votes_count);
              return (
                <div key={cat.id} className="v7-card">
                  <div className="v7-between" style={{ marginBottom: 10 }}>
                    <h2 style={{ fontSize: 22 }}>{cat.name}</h2>
                    <span className="v7-small v7-mu">{nominees.length} {isPoll ? "options" : "nominees"}</span>
                  </div>
                  {nominees.length === 0 ? <p className="v7-mu v7-small">Nothing here yet.</p> : (
                    <div className="v7-col" style={{ gap: 12 }}>
                      {nominees.map((n: any, idx: number) => (
                        <div key={n.id}>
                          <div className="v7-between" style={{ gap: 8 }}>
                            <div className="v7-row" style={{ gap: 8 }}>
                              <span className="v7-tag">{idx + 1}</span>
                              <strong>{n.name}</strong>
                              {n.status !== "ACTIVE" && <span className="v7-tag no">{statusLabel(n.status)}</span>}
                              {data.status === "ENDED" || data.status === "PUBLISHED" ? (idx === 0 ? <span className="v7-tag ok">Winner</span> : idx < 3 ? <span className="v7-tag">Top {idx + 1}</span> : null) : null}
                            </div>
                            <span className="v7-small" style={{ fontWeight: 650 }}>{Number(n.votes_count || 0).toLocaleString()} votes · {Number(n.percentage || 0)}%</span>
                          </div>
                          <div className="v7-bar" style={{ marginTop: 6 }}><i style={{ width: `${Math.max(2, Math.min(100, Number(n.percentage || 0)))}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === "nominees" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="v7-card">
            <h2 style={{ fontSize: 21, marginBottom: 10 }}>Add a category</h2>
            <form className="v7-row" onSubmit={addCategory}>
              <input className="in" style={{ flex: 1, minWidth: 220 }} value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category name" />
              <button type="submit" className="bt" disabled={busy === "category" || !catName.trim()}>Add category</button>
            </form>
          </div>

          <div className="v7-card">
            <h2 style={{ fontSize: 21, marginBottom: 10 }}>Add {isPoll ? "an option" : "a nominee"}</h2>
            <form className="v7-col" onSubmit={addNominee}>
              <div className="v7-grid two" style={{ gap: 12 }}>
                <label className="v7-label">
                  Category
                  <select className="in" value={newNom.category_id} onChange={(e) => setNewNom({ ...newNom, category_id: e.target.value })}>
                    {(data.categories || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="v7-label">
                  Name
                  <input className="in" value={newNom.name} onChange={(e) => setNewNom({ ...newNom, name: e.target.value })} placeholder={isPoll ? "Option name" : "Nominee full name"} />
                </label>
                <label className="v7-label">
                  Vote code (optional, auto-generated)
                  <input className="in" value={newNom.vote_code} onChange={(e) => setNewNom({ ...newNom, vote_code: e.target.value.toUpperCase() })} placeholder="e.g. ADA123" />
                </label>
                <label className="v7-label">
                  Email (optional, for nominee private link)
                  <input className="in" type="email" value={newNom.contact_email} onChange={(e) => setNewNom({ ...newNom, contact_email: e.target.value })} placeholder="nominee@email.com" />
                </label>
              </div>
              <label className="v7-label">
                Bio (optional)
                <textarea className="in" value={newNom.bio} onChange={(e) => setNewNom({ ...newNom, bio: e.target.value })} placeholder="Short bio shown on the nominee card." />
              </label>
              <div className="v7-row">
                <div className="v7-avatar">{newNom.photo_url ? <img src={newNom.photo_url} alt="" /> : "+"}</div>
                <input
                  id="new-nominee-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ display: "none" }}
                  onChange={(e) => { uploadNomineePhoto(e.target.files?.[0], "new"); e.target.value = ""; }}
                />
                <button type="button" className="bt w2" disabled={nomUploading} onClick={() => document.getElementById("new-nominee-photo")?.click()}>{nomUploading ? "Uploading…" : newNom.photo_url ? "Change photo" : "Upload photo"}</button>
                <button type="submit" className="bt" disabled={busy === "nominee" || nomUploading}>Add {isPoll ? "option" : "nominee"}</button>
              </div>
            </form>
          </div>

          {(data.categories || []).map((cat: any) => (
            <div key={cat.id} className="v7-card">
              <div className="v7-between" style={{ marginBottom: 10 }}>
                <div>
                  <h2 style={{ fontSize: 22 }}>{cat.name}</h2>
                  <p className="v7-small v7-mu">{(cat.nominees || []).length} {isPoll ? "options" : "nominees"}</p>
                </div>
                <button type="button" className="bt w2 v7-danger" style={{ minHeight: 40, padding: "0 14px" }} disabled={busy === `cat-${cat.id}`} onClick={() => deleteCategory(cat)}>Remove category</button>
              </div>
              {(cat.nominees || []).length === 0 ? <p className="v7-mu v7-small">No {isPoll ? "options" : "nominees"} in this category yet.</p> : (
                <div className="v7-col" style={{ gap: 8 }}>
                  {(cat.nominees || []).map((n: any) => (
                    <div key={n.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 16, padding: 12 }}>
                      <div className="v7-row">
                        <div className="v7-avatar">{n.photo_url ? <img src={n.photo_url} alt="" /> : initials(n.name)}</div>
                        <div>
                          <strong>{n.name}</strong>
                          <p className="v7-small v7-mu">Code {n.vote_code} · {Number(n.votes_count || 0).toLocaleString()} votes · {statusLabel(n.status)}</p>
                        </div>
                      </div>
                      <div className="v7-actions">
                        {n.status === "ACTIVE" ? (
                          <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `nom-${n.id}`} onClick={() => patchNominee(n, { status: "HIDDEN" }, "Nominee hidden.")}>Hide</button>
                        ) : n.status === "HIDDEN" ? (
                          <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `nom-${n.id}`} onClick={() => patchNominee(n, { status: "ACTIVE" }, "Nominee active.")}>Activate</button>
                        ) : null}
                        {n.private_token && (
                          <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => copyNomineeLink(n)}>Copy private link</button>
                        )}
                        <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => setEditingNom({ ...n })}>Edit</button>
                        <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `nom-${n.id}`} onClick={() => deleteNominee(n)}>Remove</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {tab === "flyers" && (
        <section className="v7-col" style={{ gap: 18 }}>
          <div className="fs21" style={{ marginBottom: 0 }}>
            <div className="sg">
              <button type="button" className={flyerTab === "designs" ? "on" : ""} onClick={() => setFlyerTab("designs")}>Our designs</button>
              <button type="button" className={flyerTab === "own" ? "on" : ""} onClick={() => setFlyerTab("own")}>Your own flyers</button>
            </div>
          </div>

          {flyerTab === "designs" ? (
            <div className="v7-card">
              <div className="v7-between">
                <div>
                  <h2 style={{ fontSize: 22 }}>Pick a design</h2>
                  <p className="v7-small v7-mu">Every nominee gets a ready flyer with their photo, vote code and QR. Pick a design and the words, then download one or save all.</p>
                </div>
                <button type="button" className="bt" onClick={saveAllFlyers}>Save all flyers</button>
              </div>
              <label className="v7-label v7-mt sm" style={{ maxWidth: 340 }}>
                Words on the flyer
                <input className="in" value={flyerWords} onChange={(e) => setFlyerWords(e.target.value)} placeholder="Vote for" maxLength={40} />
              </label>
              <div className="v7-row v7-mt sm">
                {FLYER_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFlyerDesign(c.id)}
                    style={{
                      border: 0, borderRadius: 99, padding: "8px 14px", display: "inline-flex", alignItems: "center", gap: 8,
                      fontWeight: 650, color: flyerDesign === c.id ? "#100e24" : "var(--ink)",
                      background: flyerDesign === c.id ? "var(--t1)" : "transparent",
                      boxShadow: flyerDesign === c.id ? "0 0 0 2px var(--in)" : "inset 0 0 0 1.5px var(--ln)",
                    }}
                  >
                    <span style={{ width: 14, height: 14, borderRadius: "50%", background: c.color, display: "inline-block" }} />
                    {c.label}
                  </button>
                ))}
              </div>
              {allNominees.filter((n: any) => n.status === "ACTIVE").length === 0 ? (
                <div className="v7-empty v7-mt">Add active nominees first, then their flyers appear here.</div>
              ) : (
                <div className="v7-grid v7-mt">
                  {allNominees.filter((n: any) => n.status === "ACTIVE").map((n: any) => (
                    <div key={n.id} className="v7-card tight">
                      <VotingFlyer
                        contestTitle={data.title}
                        categoryName={n.category_name}
                        name={n.name}
                        photoUrl={n.photo_url}
                        voteCode={n.vote_code}
                        voteUrl={`${origin}/voting/${data.slug}?nominee=${n.id}`}
                        template={flyerDesign}
                        color={selectedColor}
                        headline={flyerWords.trim() || "Vote for"}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="v7-col" style={{ gap: 18 }}>
              <div className="v7-card">
                <h2 style={{ fontSize: 22, marginBottom: 6 }}>Contest images</h2>
                <p className="v7-small v7-mu">Upload a banner for the contest page and a flyer for the contest itself.</p>
                <div className="v7-grid two v7-mt sm">
                  <div className="v7-col">
                    <span className="v7-label">Contest banner {data.banner_url ? "· added" : ""}</span>
                    <input
                      type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={flyerBusy !== ""}
                      onChange={(e) => { uploadContestImage("banner", e.target.files?.[0]); e.target.value = ""; }}
                    />
                    {flyerBusy === "banner" && <span className="v7-small v7-mu">Uploading banner…</span>}
                    {data.banner_url && <img src={data.banner_url} alt="Contest banner" style={{ width: "100%", borderRadius: 16, aspectRatio: "16/7", objectFit: "cover" }} />}
                  </div>
                  <div className="v7-col">
                    <span className="v7-label">Contest flyer {data.flyer_url ? "· added" : ""}</span>
                    <input
                      type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={flyerBusy !== ""}
                      onChange={(e) => { uploadContestImage("flyer", e.target.files?.[0]); e.target.value = ""; }}
                    />
                    {flyerBusy === "flyer" && <span className="v7-small v7-mu">Uploading flyer…</span>}
                    {data.flyer_url && <img src={data.flyer_url} alt="Contest flyer" style={{ width: 180, borderRadius: 16, aspectRatio: "4/5", objectFit: "cover" }} />}
                  </div>
                </div>
              </div>

              <div className="v7-card">
                <h2 style={{ fontSize: 22, marginBottom: 6 }}>Bulk upload nominee pictures</h2>
                <p className="v7-small v7-mu">
                  Upload many image files at once. CirclePass matches each file to a nominee by filename: include the nominee’s name, slug or vote code in the file name (for example <strong>ada-okoro.jpg</strong> or <strong>ADA123.png</strong>).
                </p>
                <div className="v7-row v7-mt sm">
                  <select className="in" style={{ maxWidth: 220 }} value={bulkKind} onChange={(e) => setBulkKind(e.target.value as "flyers" | "photos")} aria-label="Upload kind">
                    <option value="flyers">Own flyers</option>
                    <option value="photos">Nominee photos</option>
                  </select>
                  <label className="bt" style={{ cursor: "pointer", opacity: flyerBusy ? 0.6 : 1 }}>
                    {flyerBusy === "bulk" ? "Uploading…" : "Choose files"}
                    <input
                      type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif"
                      style={{ display: "none" }} disabled={flyerBusy !== ""}
                      onChange={(e) => { bulkUpload(e.target.files); e.target.value = ""; }}
                    />
                  </label>
                </div>
                {bulkResult && (
                  <div className="v7-mt sm">
                    <div className="v7-ok">Matched {bulkResult.matched} file{bulkResult.matched === 1 ? "" : "s"}.</div>
                    {bulkResult.unmatched?.length > 0 && (
                      <div className="v7-err v7-mt sm">
                        Could not match: {bulkResult.unmatched.join(", ")}. Rename the file to include the nominee’s name or vote code and upload again.
                      </div>
                    )}
                  </div>
                )}
                {allNominees.length > 0 && (
                  <div className="v7-table-wrap v7-mt">
                    <table className="v7-table">
                      <thead><tr><th>Nominee</th><th>Category</th><th>Vote code</th><th>Own flyer</th></tr></thead>
                      <tbody>
                        {allNominees.map((n: any) => (
                          <tr key={n.id}>
                            <td>{n.name}</td>
                            <td>{n.category_name}</td>
                            <td>{n.vote_code}</td>
                            <td>{n.flyer_url ? <a className="lk" href={n.flyer_url} target="_blank" rel="noreferrer">View flyer</a> : <span className="v7-mu">Using our design</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === "settings" && form && (
        <section className="v7-col" style={{ gap: 18 }}>
          <form className="v7-card" onSubmit={saveSettings}>
            <h2 style={{ fontSize: 22, marginBottom: 12 }}>Contest settings</h2>
            <div className="v7-col">
              <div className="v7-grid two" style={{ gap: 12 }}>
                <label className="v7-label">Title<input className="in" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
                <label className="v7-label">
                  Type
                  <select className="in" value={form.contest_type} onChange={(e) => setForm({ ...form, contest_type: e.target.value })}>
                    <option value="Awards">Awards</option><option value="Pageant">Pageant</option><option value="Competition">Competition</option><option value="Poll">Poll</option><option value="Community">Community</option>
                  </select>
                </label>
              </div>
              {isPoll && <label className="v7-label">Poll question<input className="in" value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} /></label>}
              <label className="v7-label">Description<textarea className="in" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
              {!isPoll && <label className="v7-label">Rules (optional)<textarea className="in" value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} /></label>}
              <div className="v7-grid two" style={{ gap: 12 }}>
                {isNomMode && <label className="v7-label">Nominations close<input className="in" type="datetime-local" value={form.nominations_close_at} onChange={(e) => setForm({ ...form, nominations_close_at: e.target.value })} /></label>}
                {data.mode === "NOMINATIONS_THEN_VOTING" && <label className="v7-label">Voting starts<input className="in" type="datetime-local" value={form.voting_starts_at} onChange={(e) => setForm({ ...form, voting_starts_at: e.target.value })} /></label>}
                {data.mode !== "NOMINATIONS_ONLY" && <label className="v7-label">Voting ends<input className="in" type="datetime-local" value={form.voting_ends_at} onChange={(e) => setForm({ ...form, voting_ends_at: e.target.value })} /></label>}
                {!isPoll && (
                  <label className="v7-label">
                    Results visibility
                    <select className="in" value={form.results_visibility} onChange={(e) => setForm({ ...form, results_visibility: e.target.value })}>
                      <option value="LIVE">Show live votes &amp; positions</option>
                      <option value="AFTER_END">Show when voting ends</option>
                      <option value="WHEN_I_PUBLISH">Show when I publish results</option>
                    </select>
                  </label>
                )}
                {data.mode !== "POLL" && data.mode !== "NOMINATIONS_ONLY" && (
                  <label className="v7-label">
                    Who pays the 7% voting fee?
                    <select className="in" value={form.fee_bearer} onChange={(e) => setForm({ ...form, fee_bearer: e.target.value })}>
                      <option value="BUYER">Voter pays (added at checkout)</option>
                      <option value="ORGANIZER">I pay (deducted from my earnings)</option>
                    </select>
                  </label>
                )}
                {isNomMode && (
                  <>
                    <label className="v7-label">Nomination fee per category (₦)<input className="in" type="number" min={0} step="50" value={form.nomination_fee} onChange={(e) => setForm({ ...form, nomination_fee: e.target.value })} /><span className="v7-small v7-mu">CirclePass keeps 5% of paid nomination fees.</span></label>
                    <label className="v7-label">Max categories per entry<input className="in" type="number" min={1} max={20} value={form.max_categories_per_entry} onChange={(e) => setForm({ ...form, max_categories_per_entry: e.target.value })} /></label>
                  </>
                )}
              </div>
              {isNomMode && (
                <div className="v7-row">
                  <label className="v7-row" style={{ gap: 6 }}><input type="checkbox" checked={form.allow_self_nominate} onChange={(e) => setForm({ ...form, allow_self_nominate: e.target.checked })} /> Allow self nominations</label>
                  <label className="v7-row" style={{ gap: 6 }}><input type="checkbox" checked={form.allow_other_nominate} onChange={(e) => setForm({ ...form, allow_other_nominate: e.target.checked })} /> Allow nominating someone else</label>
                </div>
              )}
            </div>
            <div className="v7-row v7-mt" style={{ justifyContent: "flex-end" }}>
              <button type="submit" className="bt" disabled={saving}>{saving ? "Saving…" : "Save settings"}</button>
            </div>
          </form>

          {!isPoll && data.mode !== "NOMINATIONS_ONLY" && (
            <div className="v7-card">
              <h2 style={{ fontSize: 22, marginBottom: 6 }}>Vote packages</h2>
              <p className="v7-small v7-mu">
                {data.is_free && Number(data.vote_price_kobo || 0) === 0
                  ? "This contest is free to vote. You can leave the free vote package as it is."
                  : "Voters pick one of these packages. The price per vote follows the cheapest package per vote, and the 7% fee is handled from there."}
              </p>
              <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                {packages.map((p, idx) => (
                  <div key={idx} className="v7-row" style={{ alignItems: "flex-end" }}>
                    <label className="v7-label" style={{ flex: 1, minWidth: 140 }}>Name<input className="in" value={p.name} onChange={(e) => setPackages((prev) => prev.map((row, i) => i === idx ? { ...row, name: e.target.value } : row))} /></label>
                    <label className="v7-label" style={{ width: 110 }}>Votes<input className="in" type="number" min={1} value={p.votes} onChange={(e) => setPackages((prev) => prev.map((row, i) => i === idx ? { ...row, votes: e.target.value } : row))} /></label>
                    <label className="v7-label" style={{ width: 130 }}>Price (₦)<input className="in" type="number" min={0} step="50" value={p.price} onChange={(e) => setPackages((prev) => prev.map((row, i) => i === idx ? { ...row, price: e.target.value } : row))} /></label>
                    <label className="v7-row v7-small" style={{ gap: 6, minHeight: 54 }}><input type="checkbox" checked={p.is_active !== false} onChange={(e) => setPackages((prev) => prev.map((row, i) => i === idx ? { ...row, is_active: e.target.checked } : row))} /> Active</label>
                    <button type="button" className="bt w2 v7-danger" style={{ minHeight: 44, padding: "0 12px", marginBottom: 5 }} onClick={() => setPackages((prev) => prev.filter((_, i) => i !== idx))}>Remove</button>
                  </div>
                ))}
              </div>
              <div className="v7-actions v7-mt sm">
                <button type="button" className="bt w2" onClick={() => setPackages((prev) => [...prev, { name: "", votes: "1", price: "100", is_active: true }])}>Add package</button>
                <button type="button" className="bt" disabled={saving} onClick={savePackages}>{saving ? "Saving…" : "Save packages"}</button>
              </div>
            </div>
          )}

          <div className="v7-card" style={{ borderColor: "var(--no)" }}>
            <h2 style={{ fontSize: 20, marginBottom: 6 }}>Cancel contest</h2>
            <p className="v7-small v7-mu">Cancelling closes voting and marks the contest as cancelled. Any money paid by voters is recorded as refund due for CirclePass to review. It does not automatically reverse Paystack payments from this page.</p>
            <button type="button" className="bt w2 v7-danger v7-mt sm" disabled={busy === "action" || data.status === "CANCELLED"} onClick={() => runContestAction("cancel")}>
              {data.status === "CANCELLED" ? "Contest cancelled" : "Cancel contest"}
            </button>
          </div>
        </section>
      )}

      {editingNom && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label={`Edit ${editingNom.name}`} onClick={() => busy !== `nom-${editingNom.id}` && setEditingNom(null)}>
          <div className="v7-modal" onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 10 }}>
              <h3>Edit nominee</h3>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setEditingNom(null)}>✕</button>
            </div>
            <form className="v7-col" onSubmit={saveEditNominee}>
              <div className="v7-row">
                <div className="v7-avatar" style={{ width: 64, height: 64 }}>{editingNom.photo_url ? <img src={editingNom.photo_url} alt="" /> : initials(editingNom.name)}</div>
                <input id="edit-nominee-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }} onChange={(e) => { uploadNomineePhoto(e.target.files?.[0], "edit"); e.target.value = ""; }} />
                <button type="button" className="bt w2" disabled={editUploading} onClick={() => document.getElementById("edit-nominee-photo")?.click()}>{editUploading ? "Uploading…" : "Change photo"}</button>
                {editingNom.photo_url && <button type="button" className="lk v7-small" onClick={() => setEditingNom({ ...editingNom, photo_url: "" })}>Remove photo</button>}
              </div>
              <label className="v7-label">Name<input className="in" value={editingNom.name} onChange={(e) => setEditingNom({ ...editingNom, name: e.target.value })} /></label>
              <div className="v7-grid two" style={{ gap: 12 }}>
                <label className="v7-label">Vote code<input className="in" value={editingNom.vote_code} onChange={(e) => setEditingNom({ ...editingNom, vote_code: e.target.value.toUpperCase() })} /></label>
                <label className="v7-label">
                  Status
                  <select className="in" value={editingNom.status} onChange={(e) => setEditingNom({ ...editingNom, status: e.target.value })}>
                    <option value="ACTIVE">Active</option><option value="HIDDEN">Hidden</option><option value="WITHDRAWN">Withdrawn</option><option value="DISQUALIFIED">Disqualified</option>
                  </select>
                </label>
              </div>
              <label className="v7-label">Contact email<input className="in" type="email" value={editingNom.contact_email || ""} onChange={(e) => setEditingNom({ ...editingNom, contact_email: e.target.value })} /></label>
              <label className="v7-label">Bio<textarea className="in" value={editingNom.bio || ""} onChange={(e) => setEditingNom({ ...editingNom, bio: e.target.value })} /></label>
              <div className="v7-label">
                Own flyer (optional)
                <div className="v7-row">
                  <input
                    id="edit-nominee-flyer"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    style={{ display: "none" }}
                    onChange={(e) => { uploadEditFlyer(e.target.files?.[0]); e.target.value = ""; }}
                  />
                  <button type="button" className="bt w2" disabled={editFlyerUploading} onClick={() => document.getElementById("edit-nominee-flyer")?.click()}>
                    {editFlyerUploading ? "Uploading…" : editingNom.flyer_url ? "Replace own flyer" : "Upload own flyer"}
                  </button>
                  {editingNom.flyer_url && (
                    <>
                      <a className="lk v7-small" href={editingNom.flyer_url} target="_blank" rel="noreferrer">View</a>
                      <button type="button" className="lk v7-small" onClick={() => setEditingNom({ ...editingNom, flyer_url: "" })}>Remove</button>
                    </>
                  )}
                </div>
                <input className="in" value={editingNom.flyer_url || ""} onChange={(e) => setEditingNom({ ...editingNom, flyer_url: e.target.value })} placeholder="Or paste an image URL" />
              </div>
              <div className="v7-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="bt w2" onClick={() => setEditingNom(null)}>Cancel</button>
                <button type="submit" className="bt" disabled={busy === `nom-${editingNom.id}` || editUploading}>{busy === `nom-${editingNom.id}` ? "Saving…" : "Save nominee"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
