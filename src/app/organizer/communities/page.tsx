"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, uploadEventAsset, formatConferenceDate, errorMessage } from "@/lib/conference";

type Tab = "communities" | "series";

export default function OrganizerCommunitiesPage() {
  const { data: session, status } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const router = useRouter();

  const [tab, setTab] = useState<Tab>("communities");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [communities, setCommunities] = useState<any[]>([]);
  const [series, setSeries] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [enabled, setEnabled] = useState({ communities: false, recurring: false });

  const [createForm, setCreateForm] = useState({ name: "", description: "", city: "", venue_name: "", cover_image: "" });
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [editItem, setEditItem] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>(null);
  const [coverUploading, setCoverUploading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    const [cRes, sRes] = await Promise.all([
      conferenceApi("/organizer/communities/", {}, token),
      conferenceApi("/organizer/series/", {}, token),
    ]);
    if (!cRes.ok && !sRes.ok) {
      setError(errorMessage(cRes.data, "Could not load communities."));
    }
    if (cRes.ok) {
      setCommunities(Array.isArray(cRes.data?.results) ? cRes.data.results : []);
      setEvents(Array.isArray(cRes.data?.events) ? cRes.data.events : []);
      setEnabled((prev) => ({ ...prev, communities: Boolean(cRes.data?.enabled) }));
    }
    if (sRes.ok) {
      setSeries(Array.isArray(sRes.data?.results) ? sRes.data.results : []);
      if (!cRes.ok) setEvents(Array.isArray(sRes.data?.events) ? sRes.data.events : []);
      setEnabled((prev) => ({ ...prev, recurring: Boolean(sRes.data?.enabled) }));
    }
    if (sRes.ok && !cRes.ok) setError("");
    setLoading(false);
  }, [token]);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated" || !token) {
      router.replace("/login?callbackUrl=/organizer/communities");
      return;
    }
    load();
  }, [status, token, router, load]);

  const flash = (msg: string, kind: "ok" | "err" = "ok") => {
    if (kind === "ok") { setNotice(msg); setActionError(""); }
    else { setActionError(msg); setNotice(""); }
  };

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = createForm.name.trim();
    if (name.length < 2) { flash("Enter a name.", "err"); return; }
    setBusy("create");
    try {
      const path = tab === "communities" ? "/organizer/communities/" : "/organizer/series/";
      const payload = tab === "communities"
        ? { name, description: createForm.description.trim(), city: createForm.city.trim(), venue_name: createForm.venue_name.trim(), cover_image: createForm.cover_image }
        : { title: name, description: createForm.description.trim(), cover_image: createForm.cover_image };
      const res = await conferenceApi(path, { method: "POST", body: JSON.stringify(payload) }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not create this."), "err"); return; }
      if (tab === "communities") setCommunities((prev) => [res.data, ...prev]);
      else setSeries((prev) => [res.data, ...prev]);
      setCreateForm({ name: "", description: "", city: "", venue_name: "", cover_image: "" });
      flash(tab === "communities" ? "Community created." : "Recurring series created.");
    } finally { setBusy(""); }
  };

  const uploadCover = async (file?: File) => {
    if (!file || !token) return;
    setCoverUploading(true);
    try {
      const url = await uploadEventAsset(file, token);
      if (editItem) setEditForm((prev: any) => ({ ...prev, cover_image: url }));
      else setCreateForm((prev) => ({ ...prev, cover_image: url }));
    } catch (e: any) {
      flash(e?.message || "Could not upload that image.", "err");
    } finally { setCoverUploading(false); }
  };

  const openEdit = (item: any) => {
    setEditItem(item);
    setEditForm({
      name: item.name || item.title || "",
      description: item.description || "",
      city: item.city || "",
      state: item.state || "",
      venue_name: item.venue_name || "",
      cover_image: item.cover_image || "",
      status: item.status || "ACTIVE",
      event_ids: tab === "communities" ? (item.events || []).map((e: any) => e.id) : (item.items || []).map((e: any) => e.id),
    });
    setActionError("");
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem || !editForm) return;
    if ((editForm.name || "").trim().length < 2) { flash("Enter a name.", "err"); return; }
    setBusy("edit");
    try {
      const path = tab === "communities" ? `/organizer/communities/${editItem.id}/` : `/organizer/series/${editItem.id}/`;
      const payload: any = {
        description: editForm.description.trim(),
        cover_image: editForm.cover_image || "",
        event_ids: editForm.event_ids || [],
      };
      if (tab === "communities") {
        payload.name = editForm.name.trim();
        payload.city = editForm.city.trim();
        payload.state = editForm.state.trim();
        payload.venue_name = editForm.venue_name.trim();
        payload.status = editForm.status;
        const res = await conferenceApi(path, { method: "PATCH", body: JSON.stringify(payload) }, token);
        if (!res.ok) { flash(errorMessage(res.data, "Could not save this community."), "err"); return; }
        setCommunities((prev) => prev.map((c) => c.id === editItem.id ? res.data : c));
      } else {
        payload.title = editForm.name.trim();
        payload.status = editForm.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE";
        const res = await conferenceApi(path, { method: "PATCH", body: JSON.stringify(payload) }, token);
        if (!res.ok) { flash(errorMessage(res.data, "Could not save this series."), "err"); return; }
        setSeries((prev) => prev.map((s) => s.id === editItem.id ? res.data : s));
      }
      setEditItem(null);
      flash("Saved.");
    } finally { setBusy(""); }
  };

  const deleteItem = async (item: any) => {
    const label = item.name || item.title || "this item";
    if (!window.confirm(`Remove ${label}? The events stay on CirclePass; only this group link is removed.`)) return;
    setBusy(`del-${item.id}`);
    try {
      const path = tab === "communities" ? `/organizer/communities/${item.id}/` : `/organizer/series/${item.id}/`;
      const res = await conferenceApi(path, { method: "DELETE" }, token);
      if (!res.ok) { flash(errorMessage(res.data, "Could not remove it."), "err"); return; }
      if (tab === "communities") setCommunities((prev) => prev.filter((c) => c.id !== item.id));
      else setSeries((prev) => prev.filter((s) => s.id !== item.id));
      flash("Removed.");
    } finally { setBusy(""); }
  };

  const copyLink = async (url: string) => {
    try { await navigator.clipboard.writeText(url); flash("Public link copied."); }
    catch { window.prompt("Copy this public link", url); }
  };

  if (loading) return <div className="v7" style={{ padding: 0 }}><div className="v7-empty">Loading communities…</div></div>;

  const list = tab === "communities" ? communities : series;

  return (
    <div className="v7" style={{ padding: 0 }}>
      <div className="v7-between" style={{ alignItems: "flex-start" }}>
        <div>
          <span className="v7-eyebrow">Communities &amp; recurring events</span>
          <h1 style={{ fontSize: "clamp(26px,3.4vw,38px)", letterSpacing: "-.04em", lineHeight: 1.05, margin: "4px 0 6px" }}>Clubs &amp; series</h1>
          <p className="v7-small v7-mu">One link for every date. Create a community for clubs &amp; groups, or link repeated events into one recurring series.</p>
        </div>
      </div>

      {error && <div className="v7-err v7-mt sm" role="alert">{error} <button type="button" className="lk" onClick={load}>Try again</button></div>}
      {notice && <div className="v7-ok v7-mt sm" role="status">{notice}</div>}
      {actionError && <div className="v7-err v7-mt sm" role="alert">{actionError}</div>}

      <div className="v7-tabs v7-mt">
        <button type="button" className={tab === "communities" ? "on" : ""} onClick={() => { setTab("communities"); setEditItem(null); setCreateForm({ name: "", description: "", city: "", venue_name: "", cover_image: "" }); }}>Communities ({communities.length})</button>
        <button type="button" className={tab === "series" ? "on" : ""} onClick={() => { setTab("series"); setEditItem(null); setCreateForm({ name: "", description: "", city: "", venue_name: "", cover_image: "" }); }}>Recurring events ({series.length})</button>
      </div>

      {tab === "communities" && !enabled.communities && (
        <div className="v7-card v7-mt sm" style={{ borderStyle: "dashed", borderColor: "var(--in)" }}>
          <strong>Public community pages are switched off by CirclePass.</strong>
          <p className="v7-small v7-mu" style={{ marginTop: 4 }}>You can set up communities now, but public pages stay closed until an admin switches Communities on.</p>
        </div>
      )}
      {tab === "series" && !enabled.recurring && (
        <div className="v7-card v7-mt sm" style={{ borderStyle: "dashed", borderColor: "var(--in)" }}>
          <strong>Public recurring series pages are switched off by CirclePass.</strong>
          <p className="v7-small v7-mu" style={{ marginTop: 4 }}>You can build a series now, but the public one-link page stays closed until an admin switches Recurring events on.</p>
        </div>
      )}

      <div className="v7-split v7-mt">
        <section className="v7-col" style={{ gap: 14 }}>
          {list.length === 0 ? (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>{tab === "communities" ? "No communities yet" : "No recurring series yet"}</h3>
              <p className="v7-small v7-mu">{tab === "communities" ? "Create a club or group and link your meet-up events to it." : "Create a series and pick the dates (events) that belong to it."}</p>
            </div>
          ) : tab === "communities" ? (
            communities.map((c) => (
              <article key={c.id} className="v7-card tight">
                <div className="v7-between" style={{ alignItems: "flex-start" }}>
                  <div>
                    <div className="v7-row" style={{ gap: 6 }}>
                      <strong style={{ fontSize: 19 }}>{c.name}</strong>
                      <span className={`v7-tag ${c.status === "ACTIVE" ? "ok" : "no"}`}>{c.status === "ACTIVE" ? "Open" : c.status}</span>
                    </div>
                    <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{c.description || "No description yet"}</p>
                    <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{c.member_count} member{c.member_count === 1 ? "" : "s"} · {c.events?.length || 0} meet-up{c.events?.length === 1 ? "" : "s"}{c.city ? ` · ${c.city}` : ""}</p>
                  </div>
                  <div className="v7-actions">
                    <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => copyLink(c.public_url)}>Copy link</button>
                    <a className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/communities/${c.slug}`} target="_blank" rel="noreferrer">View</a>
                    <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => openEdit(c)}>Edit</button>
                    <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `del-${c.id}`} onClick={() => deleteItem(c)}>Remove</button>
                  </div>
                </div>
                {(c.events || []).length > 0 && (
                  <div className="v7-row v7-mt sm" style={{ gap: 6 }}>
                    {c.events.slice(0, 6).map((e: any) => <span key={e.id} className="v7-tag">{e.title} · {e.start_time ? formatConferenceDate(e.start_time) : "No date"}</span>)}
                  </div>
                )}
              </article>
            ))
          ) : (
            series.map((s) => (
              <article key={s.id} className="v7-card tight">
                <div className="v7-between" style={{ alignItems: "flex-start" }}>
                  <div>
                    <div className="v7-row" style={{ gap: 6 }}>
                      <strong style={{ fontSize: 19 }}>{s.title}</strong>
                      <span className={`v7-tag ${s.status === "ACTIVE" ? "ok" : "no"}`}>{s.status === "ACTIVE" ? "Active" : "Archived"}</span>
                    </div>
                    <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{s.description || "No description yet"}</p>
                    <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{s.items?.length || 0} date{s.items?.length === 1 ? "" : "s"}</p>
                  </div>
                  <div className="v7-actions">
                    <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => copyLink(s.public_url)}>Copy link</button>
                    <a className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/series/${s.slug}`} target="_blank" rel="noreferrer">View</a>
                    <button type="button" className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} onClick={() => openEdit(s)}>Edit</button>
                    <button type="button" className="bt w2 v7-danger" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} disabled={busy === `del-${s.id}`} onClick={() => deleteItem(s)}>Remove</button>
                  </div>
                </div>
                {(s.items || []).length > 0 && (
                  <div className="v7-col v7-mt sm" style={{ gap: 6 }}>
                    {s.items.map((e: any) => (
                      <div key={e.id} className="v7-between" style={{ border: "1px solid var(--ln)", borderRadius: 12, padding: "8px 10px", gap: 8 }}>
                        <span className="v7-small"><strong>{e.start_time ? formatConferenceDate(e.start_time) : "No date"}</strong> · {e.title} <span className="v7-mu">· {e.tickets_sold || 0} tickets</span></span>
                        <span className="v7-actions">
                          <Link className="lk v7-small" href={`/organizer/events/${e.id}/overview`}>Manage date</Link>
                          <Link className="lk v7-small" href={`/organizer/events/${e.id}/attendees`}>Attendees</Link>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))
          )}
        </section>

        <aside className="v7-card">
          <span className="v7-eyebrow">{tab === "communities" ? "New community" : "New recurring series"}</span>
          <h2 style={{ fontSize: 22, margin: "4px 0 10px" }}>{tab === "communities" ? "Create a club or group" : "Create a series"}</h2>
          {tab === "series" && (
            <p className="v7-small v7-mu" style={{ marginBottom: 10 }}>
              Each date is its own event with its own sales &amp; attendees. <Link className="lk" href="/organizer/events/create">Create a date</Link> first, then link it here.
            </p>
          )}
          <form className="v7-col" onSubmit={createItem} noValidate>
            <label className="v7-label">{tab === "communities" ? "Community name" : "Series title"}<input className="in" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder={tab === "communities" ? "e.g. Saturday Run Club" : "e.g. Monthly Breakfast Meetup"} required /></label>
            <label className="v7-label">Description (optional)<textarea className="in" value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} /></label>
            {tab === "communities" && (
              <div className="v7-grid two" style={{ gap: 10 }}>
                <label className="v7-label">City<input className="in" value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} /></label>
                <label className="v7-label">Usual venue<input className="in" value={createForm.venue_name} onChange={(e) => setCreateForm({ ...createForm, venue_name: e.target.value })} /></label>
              </div>
            )}
            <div className="v7-label">
              Cover image (optional)
              <div className="v7-row">
                <input id="community-cover-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }} onChange={(e) => { uploadCover(e.target.files?.[0]); e.target.value = ""; }} />
                <button type="button" className="bt w2" disabled={coverUploading} onClick={() => document.getElementById("community-cover-input")?.click()}>{coverUploading ? "Uploading…" : createForm.cover_image ? "Change image" : "Upload image"}</button>
                {createForm.cover_image && <button type="button" className="lk v7-small" onClick={() => setCreateForm({ ...createForm, cover_image: "" })}>Remove</button>}
              </div>
              {createForm.cover_image && <img src={createForm.cover_image} alt="" style={{ width: "100%", borderRadius: 14, aspectRatio: "16/8", objectFit: "cover" }} />}
            </div>
            <button type="submit" className="bt" disabled={busy === "create"}>{busy === "create" ? "Creating…" : tab === "communities" ? "Create community" : "Create series"}</button>
          </form>
          <p className="v7-small v7-mu" style={{ marginTop: 10 }}>After creating, open Edit to pick the events that belong to it. Each event keeps its own tickets, sales and attendees.</p>
        </aside>
      </div>

      {editItem && editForm && (
        <div className="v7-modal-bg" role="dialog" aria-modal="true" aria-label="Edit" onClick={() => !busy && setEditItem(null)}>
          <div className="v7-modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="v7-between" style={{ alignItems: "flex-start", marginBottom: 8 }}>
              <h3>{tab === "communities" ? "Edit community" : "Edit recurring series"}</h3>
              <button type="button" className="ib o" aria-label="Close" onClick={() => setEditItem(null)}>✕</button>
            </div>
            <form className="v7-col" onSubmit={saveEdit} noValidate>
              <label className="v7-label">{tab === "communities" ? "Name" : "Title"}<input className="in" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required /></label>
              <label className="v7-label">Description<textarea className="in" value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} /></label>
              {tab === "communities" && (
                <div className="v7-grid two" style={{ gap: 10 }}>
                  <label className="v7-label">City<input className="in" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} /></label>
                  <label className="v7-label">State<input className="in" value={editForm.state} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} /></label>
                  <label className="v7-label">Usual venue<input className="in" value={editForm.venue_name} onChange={(e) => setEditForm({ ...editForm, venue_name: e.target.value })} /></label>
                </div>
              )}
              <label className="v7-label">
                Status
                <select className="in" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                  {tab === "communities" ? (
                    <><option value="ACTIVE">Open</option><option value="CLOSED">Closed</option></>
                  ) : (
                    <><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option></>
                  )}
                </select>
              </label>
              <div className="v7-label">
                Cover image
                <div className="v7-row">
                  <input id="edit-cover-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }} onChange={(e) => { uploadCover(e.target.files?.[0]); e.target.value = ""; }} />
                  <button type="button" className="bt w2" disabled={coverUploading} onClick={() => document.getElementById("edit-cover-input")?.click()}>{coverUploading ? "Uploading…" : editForm.cover_image ? "Change image" : "Upload image"}</button>
                  {editForm.cover_image && <button type="button" className="lk v7-small" onClick={() => setEditForm({ ...editForm, cover_image: "" })}>Remove</button>}
                </div>
                {editForm.cover_image && <img src={editForm.cover_image} alt="" style={{ width: "100%", borderRadius: 14, aspectRatio: "16/8", objectFit: "cover" }} />}
              </div>
              <div className="v7-label">
                Events in this {tab === "communities" ? "community" : "series"}
                {events.length === 0 ? (
                  <span className="v7-small v7-mu">You have no events yet. Create an event first.</span>
                ) : (
                  <div className="v7-col" style={{ gap: 6, maxHeight: 220, overflowY: "auto", border: "1px solid var(--ln)", borderRadius: 14, padding: 10 }}>
                    {events.map((ev: any) => {
                      const on = (editForm.event_ids || []).includes(ev.id);
                      return (
                        <label key={ev.id} className="v7-row" style={{ gap: 8, fontWeight: 400, cursor: "pointer" }}>
                          <input type="checkbox" checked={on} onChange={(e) => setEditForm({ ...editForm, event_ids: e.target.checked ? [...(editForm.event_ids || []), ev.id] : (editForm.event_ids || []).filter((x: number) => x !== ev.id) })} />
                          <span>{ev.title} <span className="v7-small v7-mu">· {ev.start_time ? formatConferenceDate(ev.start_time) : "No date"}</span></span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="v7-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="bt w2" onClick={() => setEditItem(null)}>Cancel</button>
                <button type="submit" className="bt" disabled={busy === "edit"}>{busy === "edit" ? "Saving…" : "Save changes"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
