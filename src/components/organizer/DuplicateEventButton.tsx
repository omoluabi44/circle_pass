"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2, X } from "lucide-react";
import toast from "react-hot-toast";
import { API_URL } from "@/lib/api/config";

export function DuplicateEventButton({
  eventId,
  eventTitle,
  token,
  compact = false,
  className = "",
}: {
  eventId: number | string;
  eventTitle?: string;
  token: string;
  compact?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [asNewEdition, setAsNewEdition] = useState(false);
  const [loading, setLoading] = useState(false);

  const duplicate = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/duplicate/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ as_new_edition: asNewEdition }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.detail || "Could not duplicate this event.");
        return;
      }
      toast.success(
        asNewEdition
          ? `New edition draft created (Edition ${data.edition_number || ""}).`
          : "Draft copy created.",
      );
      setOpen(false);
      router.push(`/organizer/events/${data.id}/edit`);
    } catch {
      toast.error("Can't reach CirclePass right now. Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          compact
            ? `inline-flex items-center gap-1.5 text-xs font-bold text-foreground bg-secondary hover:bg-secondary/70 border border-border px-3 py-2 rounded-lg transition-colors ${className}`
            : `inline-flex items-center gap-2 border border-border bg-background hover:bg-secondary text-foreground px-4 py-2 rounded-lg text-sm font-medium transition-colors ${className}`
        }
        title="Duplicate this event"
      >
        <Copy className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />
        Duplicate Event
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
          onClick={() => !loading && setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-background border border-border shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h3 className="text-lg font-bold text-foreground">Duplicate event</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Creates a new draft from {eventTitle ? `"${eventTitle}"` : "this event"}. Dates, sales and attendees are not copied.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !loading && setOpen(false)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-border bg-secondary/30 p-3 mb-5 cursor-pointer">
              <input
                type="checkbox"
                checked={asNewEdition}
                onChange={(e) => setAsNewEdition(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-primary"
              />
              <span className="text-sm">
                <span className="font-semibold text-foreground block">Save as a new edition of the same series</span>
                <span className="text-muted-foreground text-xs">Keeps both editions linked so they can be compared later.</span>
              </span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={loading}
                className="px-4 py-2.5 rounded-xl border border-border bg-background text-sm font-bold text-foreground hover:bg-secondary disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={duplicate}
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
                {asNewEdition ? "Create New Edition" : "Create Copy"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
