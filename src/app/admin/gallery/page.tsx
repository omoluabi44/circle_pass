"use client";

import { useCallback, useEffect, useState } from "react";
import { Flag, Loader2, Trash2, Upload } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";
import { toast } from "react-hot-toast";

export default function AdminGalleryPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [uploadEventId, setUploadEventId] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/admin/gallery/reported/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) setItems(Array.isArray(json) ? json : []);
    } catch {
      toast.error("Could not load reported gallery uploads.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!token) return;
    fetch(`${API_URL}/admin/gallery/events/`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((json) => {
        const list = Array.isArray(json) ? json : [];
        setEvents(list);
        if (list.length && !uploadEventId) setUploadEventId(String(list[0].id));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const uploadToGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!uploadEventId || !uploadFile) {
      toast.error("Choose an event and a photo or video first.");
      return;
    }
    if (!uploadFile.type.startsWith("image/") && !uploadFile.type.startsWith("video/")) {
      toast.error("Only photos and videos can be added.");
      return;
    }
    setUploading(true);
    try {
      const mediaType = uploadFile.type.startsWith("video/") ? "VIDEO" : "IMAGE";
      const urlRes = await fetch(`${API_URL}/gallery/upload-url/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: uploadFile.name, file_type: uploadFile.type }),
      });
      const urlData = await urlRes.json().catch(() => ({}));
      if (!urlRes.ok) throw new Error(urlData.error || "Could not start the upload.");
      const putRes = await fetch(urlData.upload_url, {
        method: "PUT",
        headers: { "Content-Type": uploadFile.type },
        body: uploadFile,
      });
      if (!putRes.ok) throw new Error("The upload was rejected. Try a smaller file.");
      const postRes = await fetch(`${API_URL}/events/${uploadEventId}/gallery/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          media_url: urlData.file_url,
          media_type: mediaType,
          caption: uploadCaption.trim(),
        }),
      });
      const postData = await postRes.json().catch(() => ({}));
      if (!postRes.ok) throw new Error(postData.detail || "Could not add the gallery upload.");
      toast.success(postData.detail || "Added to the gallery and published.");
      setUploadFile(null);
      setUploadCaption("");
      load();
    } catch (err: any) {
      toast.error(err?.message || "Could not add the gallery upload.");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: number) => {
    if (!token || !confirm("Remove this upload from the event gallery?")) return;
    setBusyId(id);
    try {
      const res = await fetch(`${API_URL}/admin/gallery/reported/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Could not remove upload.");
      setItems((prev) => prev.filter((i) => i.id !== id));
      toast.success("Upload removed.");
    } catch (e: any) {
      toast.error(e?.message || "Could not remove upload.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <header>
        <h1 className="text-3xl font-bold text-foreground">Reported Gallery Uploads</h1>
        <p className="text-muted-foreground mt-1">Gallery photos and videos reported by visitors. Remove anything that breaks CirclePass rules.</p>
      </header>
      <form onSubmit={uploadToGallery} className="rounded-2xl border border-border bg-card p-5 space-y-3">
        <div>
          <h2 className="font-bold text-foreground">Add media to any event gallery</h2>
          <p className="text-sm text-muted-foreground">
            Admin uploads go live immediately without approval. The organiser receives a CirclePass Inbox notification.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            value={uploadEventId}
            onChange={(e) => setUploadEventId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-border bg-background text-sm"
          >
            <option value="">Select event</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.title} ({ev.status})</option>
            ))}
          </select>
          <input
            type="file"
            accept="image/*,video/*"
            onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
            className="px-3 py-2 rounded-lg border border-border bg-background text-sm"
          />
          <input
            value={uploadCaption}
            onChange={(e) => setUploadCaption(e.target.value)}
            placeholder="Caption (optional)"
            className="px-3 py-2 rounded-lg border border-border bg-background text-sm sm:col-span-2"
          />
        </div>
        <button
          type="submit"
          disabled={uploading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60"
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {uploading ? "Uploading..." : "Upload to gallery"}
        </button>
      </form>

      {loading ? (
        <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : items.length === 0 ? (
        <div className="p-10 text-center text-muted-foreground border border-dashed border-border rounded-xl">No reported gallery uploads.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <div key={item.id} className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="aspect-video bg-secondary">
                {item.media_type === "VIDEO" ? (
                  <video src={item.media_url} controls playsInline className="w-full h-full object-cover" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.media_url} alt="Reported upload" className="w-full h-full object-cover" />
                )}
              </div>
              <div className="p-3 space-y-2 text-xs">
                <p className="font-bold text-foreground">{item.event_title}</p>
                <p className="text-muted-foreground">By {item.uploader_name} · {item.uploader_email}</p>
                <p className="text-destructive flex items-start gap-1"><Flag className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {item.report_reason}</p>
                <p className="text-muted-foreground">{item.created_at ? formatLagosDateTime(item.created_at) : ""}</p>
                <button
                  type="button"
                  onClick={() => remove(item.id)}
                  disabled={busyId === item.id}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-destructive/10 text-destructive font-bold hover:bg-destructive/20 disabled:opacity-60"
                >
                  {busyId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Remove upload
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
