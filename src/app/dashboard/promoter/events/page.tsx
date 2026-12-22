"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { formatNaira, getPromoterHubEvents } from "@/lib/api/promoters";

export default function PromoterHubEventsPage() {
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
      setRows(await getPromoterHubEvents(token));
    } catch (err: any) {
      setError(err.message || "Could not load events");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  if (loading) return <p className="text-sm text-muted-foreground">Loading your events...</p>;
  if (error) return <p className="text-sm text-muted-foreground">{error}</p>;
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">You have no promoter partnerships yet.</p>;
  }

  return (
    <div className="space-y-4">
      {rows.map((p) => (
        <div key={p.id} className="bg-card border border-border rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">{p.event_title}</h2>
              <p className="text-xs text-muted-foreground">
                {p.event_start_time
                  ? new Date(p.event_start_time).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })
                  : "Date to be announced"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="px-2.5 py-1 rounded-full bg-secondary">Partnership: {p.status}</span>
              <span className="px-2.5 py-1 rounded-full bg-secondary">Event: {p.event_status}</span>
              {p.terms_pending && (
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">Terms update pending</span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Agreed terms</div>
              <div className="font-semibold">
                {p.terms?.default_type === "FIXED"
                  ? `${formatNaira(p.terms?.default_value)} / ticket`
                  : `${p.terms?.default_value ?? 0}% / ticket`}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Tickets sold</div>
              <div className="font-semibold">{p.tickets_sold}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Sales value</div>
              <div className="font-semibold">{formatNaira(p.sales_value_kobo)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Pending</div>
              <div className="font-semibold">{formatNaira(p.pending_kobo)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Available</div>
              <div className="font-semibold">{formatNaira(p.available_kobo)}</div>
            </div>
          </div>
          {p.terms?.terms_text && (
            <p className="text-xs text-muted-foreground whitespace-pre-line border-t border-border pt-3">
              {p.terms.terms_text}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                navigator.clipboard.writeText(p.link);
                toast.success("Link copied");
              }}
              className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary"
            >
              Copy link
            </button>
            <a
              href={p.link}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary"
            >
              Open event page
            </a>
          </div>
        </div>
      ))}
    </div>
  );
}
