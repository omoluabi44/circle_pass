"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { Copy } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { getPromoterHubLinks } from "@/lib/api/promoters";

export default function PromoterHubLinksPage() {
  const { data: session, status } = useSession();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const token = session?.accessToken as string;
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      setRows(await getPromoterHubLinks(token));
    } catch (err: any) {
      setError(err.message || "Could not load links");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy");
    }
  };

  if (loading) return <p className="text-sm text-muted-foreground">Loading your links...</p>;
  if (error) return <p className="text-sm text-muted-foreground">{error}</p>;
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No promotional links yet.</p>;
  }

  return (
    <div className="space-y-4">
      {rows.map((row) => (
        <div key={row.id} className="bg-card border border-border rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold">{row.event_title}</h2>
              <p className="text-xs text-muted-foreground">
                {row.clicks} click{row.clicks === 1 ? "" : "s"} recorded · Status: {row.status}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-secondary text-xs font-semibold">
              Code: {row.code}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              readOnly
              value={row.link}
              className="flex-1 px-3 py-2 rounded-xl border border-border bg-secondary/40 text-xs font-mono"
            />
            <button
              onClick={() => copy(row.link, "Promoter link")}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary"
            >
              <Copy className="w-3.5 h-3.5" /> Copy link
            </button>
            <button
              onClick={() => copy(row.code, "Promoter code")}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary"
            >
              Copy code
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`${row.event_title} ${row.link}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center px-3 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary"
            >
              Share on WhatsApp
            </a>
          </div>
        </div>
      ))}
    </div>
  );
}
