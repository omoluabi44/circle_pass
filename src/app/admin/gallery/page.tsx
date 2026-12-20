"use client";

import { useCallback, useEffect, useState } from "react";
import { Flag, Loader2, Trash2 } from "lucide-react";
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
