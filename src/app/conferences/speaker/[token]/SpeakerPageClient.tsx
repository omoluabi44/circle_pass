"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { koboToNaira } from "@/lib/voting";
import {
  conferenceApi, uploadConferenceAsset, formatConferenceDate,
  formatConferenceTime, errorMessage,
} from "@/lib/conference";

export function SpeakerPageClient({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ role: "", company: "", bio: "", photo_url: "", slides_url: "", slides_public: true });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<"" | "photo" | "slides">("");
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await conferenceApi(`/conference-speakers/${encodeURIComponent(token)}/`);
    if (!res.ok) {
      setError(errorMessage(res.data, "This speaker link is not available."));
      setData(null);
    } else {
      setData(res.data);
      const sp = res.data.speaker || {};
      setForm({
        role: sp.role || "", company: sp.company || "", bio: sp.bio || "",
        photo_url: sp.photo_url || "", slides_url: sp.slides_url || "",
        slides_public: sp.slides_public !== false,
      });
    }
    setLoading(false);
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const upload = async (kind: "photo" | "slides", file?: File | null) => {
    if (!file) return;
    setUploading(kind);
    setSaveError("");
    try {
      const url = await uploadConferenceAsset(file);
      if (kind === "photo") setForm((prev) => ({ ...prev, photo_url: url }));
      else setForm((prev) => ({ ...prev, slides_url: url }));
    } catch (e: any) {
      setSaveError(e?.message || "Could not upload that file.");
    } finally {
      setUploading("");
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaveError("");
    setNotice("");
    try {
      const res = await conferenceApi(`/conference-speakers/${encodeURIComponent(token)}/`, {
        method: "PATCH",
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        setSaveError(errorMessage(res.data, "Could not save your details."));
        return;
      }
      setData(res.data);
      setNotice("Saved. Your details show on the event page.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <main className="v7 narrow"><div className="v7-empty">Loading your speaker page…</div></main>;
  if (error || !data) {
    return (
      <main className="v7 narrow">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Speaker link not available</h2>
          <p className="v7-mu">{error || "This speaker link is no longer available."}</p>
          <Link className="bt v7-mt" href="/events">Browse events</Link>
        </div>
      </main>
    );
  }

  const speaker = data.speaker;
  const event = data.event;
  return (
    <main className="v7 narrow pgin" tabIndex={-1}>
      <Link href={`/e/${event.slug}`} className="back">← {event.title}</Link>
      <div className="v7-card v7-mt sm" style={{ padding: "clamp(22px,4vw,40px)" }}>
        <span className="v7-eyebrow">Speaker page</span>
        <h1 style={{ fontSize: "clamp(28px,4vw,42px)", letterSpacing: "-.04em", lineHeight: 1.06, margin: "6px 0 8px" }}>Hello {speaker.name}</h1>
        <p className="v7-mu">You are speaking at {event.title}. Fill this in, and it shows on the event page after you save.</p>

        {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
        {saveError && <div className="v7-err v7-mt sm" role="alert">{saveError}</div>}

        <form className="v7-col v7-mt" onSubmit={save} noValidate>
          <div className="v7-split">
            <div className="v7-col">
              <div className="v7-card tight" style={{ background: "var(--t1)", border: 0 }}>
                <span className="v7-eyebrow">Your photo</span>
                <div className="v7-row v7-mt sm">
                  <div className="v7-avatar" style={{ width: 82, height: 82, fontSize: 26 }}>
                    {form.photo_url ? <img src={form.photo_url} alt={speaker.name} /> : speaker.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <input id="speaker-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }} onChange={(e) => { upload("photo", e.target.files?.[0]); e.target.value = ""; }} />
                    <button type="button" className="bt w2" disabled={uploading !== ""} onClick={() => document.getElementById("speaker-photo")?.click()}>
                      {uploading === "photo" ? "Uploading…" : form.photo_url ? "Change photo" : "Add your photo"}
                    </button>
                    <p className="v7-small v7-mu" style={{ marginTop: 6 }}>Your face, on a plain background.</p>
                  </div>
                </div>
              </div>

              <label className="v7-label">What do you do?
                <input className="in" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="e.g. Design lead" />
              </label>
              <label className="v7-label">Company or organisation
                <input className="in" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="e.g. CirclePass" />
              </label>
              <label className="v7-label">Short bio
                <textarea className="in" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Tell attendees about you and your work." />
              </label>
            </div>

            <aside className="v7-col">
              <div className="v7-card tight">
                <span className="v7-eyebrow">Your sessions</span>
                {data.sessions?.length === 0 ? (
                  <p className="v7-small v7-mu v7-mt sm">The organiser has not added you to a session yet.</p>
                ) : (
                  <div className="v7-col v7-mt sm" style={{ gap: 10 }}>
                    {data.sessions.map((s: any) => (
                      <div key={s.id} style={{ borderBottom: "1px solid var(--ln)", paddingBottom: 10 }}>
                        <strong>{s.title}</strong>
                        <p className="v7-small v7-mu">{formatConferenceDate(s.start_time)} · {formatConferenceTime(s.start_time)}</p>
                        {s.room_name && <p className="v7-small v7-mu">{s.room_name}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="v7-card tight">
                <span className="v7-eyebrow">Your slides</span>
                <p className="v7-small v7-mu" style={{ marginTop: 4 }}>PDF or PowerPoint. You can change them any time.</p>
                <div className="v7-row v7-mt sm">
                  <input id="speaker-slides" type="file" accept="application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" style={{ display: "none" }} onChange={(e) => { upload("slides", e.target.files?.[0]); e.target.value = ""; }} />
                  <button type="button" className="bt w2" disabled={uploading !== ""} onClick={() => document.getElementById("speaker-slides")?.click()}>
                    {uploading === "slides" ? "Uploading…" : form.slides_url ? "Replace slides" : "Add slides"}
                  </button>
                  {form.slides_url && <a className="lk v7-small" href={form.slides_url} target="_blank" rel="noreferrer">Open files</a>}
                </div>
                <label className="v7-row" style={{ gap: 8, marginTop: 10, fontWeight: 500 }}>
                  <input type="checkbox" checked={form.slides_public} onChange={(e) => setForm({ ...form, slides_public: e.target.checked })} />
                  Let attendees open them after my session
                </label>
              </div>

              <button type="submit" className="bt" disabled={busy || uploading !== ""}>{busy ? "Saving…" : "Save"}</button>
              <p className="v7-small v7-mu">This link is yours. Please do not share it.</p>
            </aside>
          </div>
        </form>
      </div>
    </main>
  );
}
