"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ImagePlus, Loader2, Play, X, Upload, Flag, Download, Share2, Link2, ExternalLink } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { toast } from "react-hot-toast";

type GalleryItem = {
  id: number;
  event_id: number;
  uploader_name: string;
  media_url: string;
  thumbnail_url?: string;
  media_type: "IMAGE" | "VIDEO";
  caption?: string;
  status?: string;
  created_at?: string;
};

async function prepareImage(file: File): Promise<File> {
  if (typeof document === "undefined" || !file.type.startsWith("image/")) return file;
  if (file.type === "image/webp" || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1800;
    let { width, height } = bitmap;
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
    if (!blob || !blob.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.webp`, { type: "image/webp" });
  } catch {
    return file;
  }
}

function videoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(video.duration) ? video.duration : 0);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    video.src = url;
  });
}

export function EventGallery({ eventId, eventTitle, eventSlug }: { eventId: number; eventTitle?: string; eventSlug?: string }) {
  const { data: session } = useSession();
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [externalLinks, setExternalLinks] = useState<any[]>([]);
  const [resolvedSlug, setResolvedSlug] = useState(eventSlug || "");
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(true);
  const [lightbox, setLightbox] = useState<GalleryItem | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploaderName, setUploaderName] = useState("");
  const [uploaderEmail, setUploaderEmail] = useState("");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (session?.user) {
      setUploaderName((session.user as any).name || (session.user as any).username || "");
      setUploaderEmail(session.user.email || "");
    }
  }, [session]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setItems(Array.isArray(data.items) ? data.items : []);
        setExternalLinks(Array.isArray(data.external_links) ? data.external_links : []);
        if (data.event_slug) setResolvedSlug(data.event_slug);
        setIsOpen(data.can_upload !== false);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load]);

  const pickFile = (f: File | null) => {
    setUploadError("");
    if (!f) {
      setFile(null);
      setPreviewUrl("");
      return;
    }
    if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) {
      setUploadError("Only photos and videos can be added.");
      return;
    }
    if (f.type.startsWith("video/") && f.size > 120 * 1024 * 1024) {
      setUploadError("That video is too large. Keep it under 120MB.");
      return;
    }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  };

  const submitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError("");
    if (!file) {
      setUploadError("Choose a photo or short video first.");
      return;
    }
    if (!uploaderEmail.trim()) {
      setUploadError("Enter the email you used for your ticket.");
      return;
    }
    setUploading(true);
    try {
      let toUpload = file;
      let mediaType: "IMAGE" | "VIDEO" = "IMAGE";
      if (file.type.startsWith("video/")) {
        mediaType = "VIDEO";
        const duration = await videoDuration(file);
        if (duration > 60.5) {
          throw new Error("Videos must be 60 seconds or shorter. Trim it and try again.");
        }
      } else {
        toUpload = await prepareImage(file);
      }
      const urlRes = await fetch(`${API_URL}/gallery/upload-url/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: toUpload.name, file_type: toUpload.type }),
      });
      const urlData = await urlRes.json();
      if (!urlRes.ok) throw new Error(urlData.error || "Could not start the upload.");
      const putRes = await fetch(urlData.upload_url, {
        method: "PUT",
        headers: { "Content-Type": toUpload.type },
        body: toUpload,
      });
      if (!putRes.ok) throw new Error("The upload was rejected. Try a smaller file.");
      const postRes = await fetch(`${API_URL}/events/${eventId}/gallery/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uploader_name: uploaderName.trim(),
          uploader_email: uploaderEmail.trim(),
          media_url: urlData.file_url,
          media_type: mediaType,
          caption: caption.trim(),
        }),
      });
      const postData = await postRes.json();
      if (!postRes.ok) throw new Error(postData.detail || "Could not submit your upload.");
      toast.success(postData.detail || "Upload sent for approval.");
      setUploadOpen(false);
      setFile(null);
      setPreviewUrl("");
      setCaption("");
    } catch (err: any) {
      setUploadError(err?.message || "Could not upload. Try again.");
    } finally {
      setUploading(false);
    }
  };

  const reportItem = async (item: GalleryItem) => {
    const reason = window.prompt("What is wrong with this upload?", "");
    if (reason === null) return;
    try {
      await fetch(`${API_URL}/gallery/${item.id}/report/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      toast.success("Thanks. We will review this upload.");
    } catch {
      toast.error("Could not send the report.");
    }
  };

  const downloadMedia = async (item: GalleryItem) => {
    try {
      const res = await fetch(item.media_url);
      if (!res.ok) throw new Error("download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const path = item.media_url.split("?")[0];
      const ext = item.media_type === "VIDEO"
        ? (path.split(".").pop() || "mp4")
        : (path.split(".").pop() || "jpg");
      const base = (item.uploader_name || "gallery").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gallery";
      a.href = url;
      a.download = `${base}-${item.id}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      window.open(item.media_url, "_blank", "noopener,noreferrer");
    }
  };

  const downloadAll = async () => {
    if (downloadingAll) return;
    setDownloadingAll(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/gallery/download/`, { cache: "no-store" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.detail || "Could not download the gallery.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = resolvedSlug || "event";
      a.href = url;
      a.download = `${slug}-gallery.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err?.message || "Could not download the gallery.");
    } finally {
      setDownloadingAll(false);
    }
  };

  const shareGallery = async () => {
    const slug = resolvedSlug;
    const path = slug ? `/e/${slug}/gallery` : window.location.pathname;
    const link = `${window.location.origin}${path}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${eventTitle || "Event"} gallery`, url: link });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(link);
        toast.success("Gallery link copied.");
      } else {
        window.prompt("Copy this gallery link", link);
      }
    } catch {
      // user dismissed the share sheet
    }
  };

  return (
    <section id="gallery" className="bg-background rounded-2xl p-6 sm:p-8 shadow-sm border border-border space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ImagePlus className="w-5 h-5 text-primary" /> Gallery
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Photos and short videos from {eventTitle || "this event"}. Uploads appear after the organiser approves them.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={shareGallery}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary"
          >
            <Share2 className="w-4 h-4" /> Share gallery
          </button>
          {items.length > 0 && (
            <button
              type="button"
              onClick={downloadAll}
              disabled={downloadingAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary disabled:opacity-60"
            >
              {downloadingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Download all
            </button>
          )}
          <Link
            href="/dashboard?score=1"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary"
          >
            Circle Score · earn 10 points
          </Link>
          <button
            type="button"
            onClick={() => { setUploadOpen(true); setUploadError(""); }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90"
          >
            <ImagePlus className="w-4 h-4" /> Add yours
          </button>
        </div>
      </div>

      {externalLinks.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {externalLinks.map((link: any) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-primary/30 bg-primary/5 text-primary text-xs font-bold hover:bg-primary/10"
            >
              <Link2 className="w-3.5 h-3.5" />
              {link.title}
              <ExternalLink className="w-3 h-3" />
            </a>
          ))}
        </div>
      )}

      {loading ? (
        <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No approved photos or videos yet. Be the first to add one!
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="group relative aspect-square rounded-xl overflow-hidden bg-secondary border border-border"
            >
              <button
                type="button"
                onClick={() => setLightbox(item)}
                className="absolute inset-0 w-full h-full"
                aria-label={item.caption || "Open gallery item"}
              >
                {item.media_type === "VIDEO" ? (
                  <>
                    <video src={item.media_url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                      <Play className="w-8 h-8" />
                    </span>
                  </>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.media_url} alt={item.caption || "Event photo"} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); downloadMedia(item); }}
                className="absolute bottom-2 right-2 z-10 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
                title="Download"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          <div className="max-w-3xl w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white mb-2">
              <span className="text-xs opacity-80">{lightbox.uploader_name}{lightbox.caption ? ` · ${lightbox.caption}` : ""}</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => downloadMedia(lightbox)} className="p-2 rounded-full hover:bg-white/10" title="Download">
                  <Download className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => reportItem(lightbox)} className="p-2 rounded-full hover:bg-white/10" title="Report this upload">
                  <Flag className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setLightbox(null)} className="p-2 rounded-full hover:bg-white/10" title="Close">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {lightbox.media_type === "VIDEO" ? (
              <video src={lightbox.media_url} controls autoPlay playsInline className="w-full max-h-[75vh] rounded-xl bg-black" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lightbox.media_url} alt={lightbox.caption || "Event photo"} className="w-full max-h-[75vh] object-contain rounded-xl bg-black" />
            )}
          </div>
        </div>
      )}

      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => { if (!uploading) setUploadOpen(false); }}>
          <div className="bg-card border border-border rounded-2xl max-w-md w-full p-6 relative" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => { if (!uploading) setUploadOpen(false); }} className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-secondary">
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold text-foreground mb-1">Add to the gallery</h3>
            <p className="text-xs text-muted-foreground mb-4">Photos or short videos up to 60 seconds. Your upload will be reviewed by the organiser before it shows. Add yours &amp; earn 10 points — <Link className="text-primary underline" href="/dashboard?score=1">see Circle Score</Link>.</p>
            <form onSubmit={submitUpload} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Your name</label>
                <input type="text" value={uploaderName} onChange={(e) => setUploaderName(e.target.value)} placeholder="Name shown on the photo" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Ticket email</label>
                <input type="email" required value={uploaderEmail} onChange={(e) => setUploaderEmail(e.target.value)} placeholder="you@example.com" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                <p className="text-[11px] text-muted-foreground mt-1">We check that this email has a ticket for the event.</p>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Caption (optional)</label>
                <input type="text" maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Say something about this moment" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
              </div>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,video/mp4,video/quicktime,video/webm"
                  className="hidden"
                  onChange={(e) => pickFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-border p-4 text-sm font-bold text-foreground hover:bg-secondary flex flex-col items-center gap-2"
                >
                  {previewUrl ? (
                    file?.type.startsWith("video/") ? (
                      <video src={previewUrl} muted controls className="max-h-40 rounded-lg" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={previewUrl} alt="Selected upload" className="max-h-40 rounded-lg object-contain" />
                    )
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-primary" />
                      Choose photo or video
                    </>
                  )}
                </button>
                {file && <p className="text-[11px] text-muted-foreground mt-1 truncate">{file.name}</p>}
              </div>
              {uploadError && <p className="text-xs text-destructive">{uploadError}</p>}
              <button
                type="submit"
                disabled={uploading || !isOpen}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {uploading ? <><Loader2 className="w-4 h-4 animate-spin" /> Uploading...</> : "Send for approval"}
              </button>
              {!isOpen && <p className="text-xs text-destructive text-center">The gallery is closed for new uploads.</p>}
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
