"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, CheckCheck, Download, ExternalLink, Link2, Loader2, Plus, Trash2, X } from "lucide-react";
import GalleryQRCard from "@/components/events/GalleryQRCard";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";
import { toast } from "react-hot-toast";

export default function OrganizerEventGalleryPage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session, status } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"PENDING" | "APPROVED" | "REJECTED" | "ALL">("PENDING");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const load = useCallback(async () => {
    if (!token || !eventId) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/queue/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not load gallery.");
      setData(json);
    } catch (e: any) {
      toast.error(e?.message || "Could not load gallery.");
    } finally {
      setLoading(false);
    }
  }, [token, eventId]);

  useEffect(() => {
    if (status === "loading") return;
    load();
  }, [load, status]);

  const moderate = async (id: number, action: "approve" | "reject") => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/${id}/moderate/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not update upload.");
      toast.success(json.detail || "Updated.");
      load();
    } catch (e: any) {
      toast.error(e?.message || "Could not update upload.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    if (!token || !confirm("Remove this upload permanently?")) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/${id}/moderate/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not remove upload.");
      toast.success("Upload removed.");
      load();
    } catch (e: any) {
      toast.error(e?.message || "Could not remove upload.");
    } finally {
      setBusy(false);
    }
  };

  const approveAll = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/queue/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "approve_all" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not approve uploads.");
      toast.success(json.detail || "All uploads approved.");
      load();
    } catch (e: any) {
      toast.error(e?.message || "Could not approve uploads.");
    } finally {
      setBusy(false);
    }
  };

  const extend = async (days: number) => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/queue/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "extend", days }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not extend the gallery.");
      toast.success(json.detail || "Gallery extended.");
      load();
    } catch (e: any) {
      toast.error(e?.message || "Could not extend the gallery.");
    } finally {
      setBusy(false);
    }
  };

  const downloadZip = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/download/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.detail || "Could not download the gallery.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${data?.event?.slug || "event"}-gallery.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      toast.error(e?.message || "Could not download the gallery.");
    } finally {
      setBusy(false);
    }
  };

  const addLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!linkTitle.trim() || !linkUrl.trim()) {
      toast.error("Enter a title and album link.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/links/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: linkTitle.trim(), url: linkUrl.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || "Could not add album link.");
      toast.success("Album link added.");
      setLinkTitle("");
      setLinkUrl("");
      load();
    } catch (e: any) {
      toast.error(e?.message || "Could not add album link.");
    } finally {
      setBusy(false);
    }
  };

  const deleteLink = async (linkId: number) => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/links/`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id: linkId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || "Could not remove album link.");
      toast.success("Album link removed.");
      load();
    } catch (e: any) {
      toast.error(e?.message || "Could not remove album link.");
    } finally {
      setBusy(false);
    }
  };

  const slug = data?.event?.slug || "";
  const galleryPath = `/e/${slug}/gallery`;
  const galleryUrl = typeof window !== "undefined" ? `${window.location.origin}${galleryPath}` : galleryPath;
  const galleryQrUrl = `${galleryUrl}${galleryUrl.includes("?") ? "&" : "?"}src=qr`;
  const externalLinks: any[] = data?.external_links || [];
  const allItems: any[] = data?.items || [];
  const items = tab === "ALL" ? allItems : allItems.filter((i) => i.status === tab);

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      <Link href={`/organizer/events/${eventId}/overview`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Back to Overview
      </Link>
      <header>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground">Event Gallery</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Approve photos and short videos from attendees. Uploads only appear on the event page after you approve them.
        </p>
      </header>

      {loading ? (
        <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : !data ? (
        <div className="p-6 rounded-xl border border-border text-sm text-muted-foreground">Could not load the gallery.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-5 space-y-3">
              <h2 className="font-bold text-foreground">Share the gallery link</h2>
              <p className="text-xs text-muted-foreground">
                Show this QR at the venue or share the link. Attendees open it, enter the email they bought with and add photos or videos.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="text-xs bg-secondary rounded-lg px-3 py-2 break-all">{galleryUrl}</code>
                <button
                  type="button"
                  onClick={() => { navigator.clipboard?.writeText(galleryUrl); toast.success("Gallery link copied."); }}
                  className="px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary"
                >
                  Copy link
                </button>
                <a href={galleryPath} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary">
                  <ExternalLink className="w-3.5 h-3.5" /> Open
                </a>
              </div>
              <p className="text-xs text-muted-foreground">
                Uploads close {data.deadline ? formatLagosDateTime(data.deadline) : "7 days after the event"}. You can extend by 7 days at a time.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => extend(7)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary disabled:opacity-60">
                  <Plus className="w-3.5 h-3.5" /> Extend 7 days
                </button>
                <button type="button" disabled={busy} onClick={downloadZip} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary disabled:opacity-60">
                  <Download className="w-3.5 h-3.5" /> Download all (zip)
                </button>
                <button type="button" disabled={busy || (data.counts?.pending || 0) === 0} onClick={approveAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 disabled:opacity-60">
                  <CheckCheck className="w-3.5 h-3.5" /> Approve all
                </button>
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5 flex flex-col items-center justify-center gap-2">
              <GalleryQRCard eventTitle={data?.event?.title || "Event"} url={galleryQrUrl} />
              <p className="text-[11px] text-muted-foreground text-center">
                Show this QR at the venue so guests can scan to view and add photos.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-primary" />
              <h2 className="font-bold text-foreground">Outside album links</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Add links to albums from photographers or other platforms (for example Google Drive or Pixieset). They appear on the event gallery and open in a new tab.
            </p>
            <form onSubmit={addLink} className="grid sm:grid-cols-[1fr,1.4fr,auto] gap-2">
              <input
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                placeholder="Album title (e.g. Official photos)"
                className="px-3 py-2 rounded-lg border border-border bg-background text-sm"
              />
              <input
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                className="px-3 py-2 rounded-lg border border-border bg-background text-sm"
              />
              <button disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold disabled:opacity-60">
                Add link
              </button>
            </form>
            {externalLinks.length > 0 && (
              <div className="space-y-2">
                {externalLinks.map((link: any) => (
                  <div key={link.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2">
                    <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1.5 min-w-0">
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{link.title}</span>
                    </a>
                    <span className="text-xs text-muted-foreground truncate max-w-[260px]">{link.url}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => deleteLink(link.id)}
                      className="ml-auto p-2 rounded-lg text-destructive hover:bg-destructive/10 disabled:opacity-60"
                      title="Remove album link"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {([
              ["PENDING", `Pending (${data.counts?.pending || 0})`],
              ["APPROVED", `Approved (${data.counts?.approved || 0})`],
              ["REJECTED", `Rejected (${data.counts?.rejected || 0})`],
              ["ALL", `All (${allItems.length})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-2 rounded-lg text-xs font-bold border ${tab === key ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-secondary"}`}
              >
                {label}
              </button>
            ))}
            {data.counts?.reported > 0 && (
              <span className="px-3 py-2 rounded-lg text-xs font-bold bg-destructive/10 text-destructive">Reported: {data.counts.reported}</span>
            )}
          </div>

          {items.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground border border-dashed border-border rounded-xl">
              No uploads in this tab yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map((item: any) => (
                <div key={item.id} className="rounded-2xl border border-border bg-card overflow-hidden">
                  <div className="aspect-video bg-secondary">
                    {item.media_type === "VIDEO" ? (
                      <video src={item.media_url} controls playsInline className="w-full h-full object-cover" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.media_url} alt={item.caption || "Gallery upload"} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">{item.uploader_name || "Attendee"}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{item.uploader_email}</p>
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.status === "APPROVED" ? "bg-success/10 text-success" :
                        item.status === "REJECTED" ? "bg-destructive/10 text-destructive" :
                        "bg-amber-500/10 text-amber-600"
                      }`}>{item.status}</span>
                    </div>
                    {item.caption && <p className="text-xs text-muted-foreground line-clamp-2">{item.caption}</p>}
                    {item.is_reported && (
                      <p className="text-[11px] text-destructive font-medium">Reported: {item.report_reason}</p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.status !== "APPROVED" && (
                        <button type="button" disabled={busy} onClick={() => moderate(item.id, "approve")} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-success/10 text-success text-[11px] font-bold hover:bg-success/20 disabled:opacity-60">
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                      )}
                      {item.status !== "REJECTED" && (
                        <button type="button" disabled={busy} onClick={() => moderate(item.id, "reject")} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-secondary text-foreground text-[11px] font-bold hover:bg-secondary/80 disabled:opacity-60">
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      )}
                      <button type="button" disabled={busy} onClick={() => remove(item.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-destructive text-[11px] font-bold hover:bg-destructive/10 disabled:opacity-60">
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
