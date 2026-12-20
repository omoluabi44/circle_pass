"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Loader2, RefreshCw, Smartphone } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { toast } from "react-hot-toast";

export function AttendanceByQr({ eventId }: { eventId: string }) {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState("");
  const expiresRef = useRef<number>(0);

  const fetchToken = useCallback(async () => {
    if (!token || !eventId) return;
    try {
      const res = await fetch(`${API_URL}/check-in/self-token/?event_id=${encodeURIComponent(eventId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not load the attendance QR code.");
      setEnabled(Boolean(data.enabled));
      setQrUrl(data.url || "");
      expiresRef.current = Date.now() + (data.expires_in || 30) * 1000;
      setSecondsLeft(data.expires_in || 30);
      setError("");
    } catch (e: any) {
      setError(e.message || "Could not load the attendance QR code.");
    } finally {
      setLoading(false);
    }
  }, [eventId, token]);

  useEffect(() => {
    fetchToken();
  }, [fetchToken]);

  useEffect(() => {
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((expiresRef.current - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 0) fetchToken();
    }, 1000);
    return () => clearInterval(tick);
  }, [fetchToken]);

  const toggle = async () => {
    if (!token) return;
    setToggling(true);
    try {
      const res = await fetch(`${API_URL}/check-in/self-toggle/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ event_id: Number(eventId), enabled: !enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not update attendance by QR.");
      setEnabled(Boolean(data.enabled));
      toast.success(data.enabled ? "Attendance by QR is on." : "Attendance by QR is off.");
      if (data.enabled) fetchToken();
    } catch (e: any) {
      toast.error(e.message || "Could not update attendance by QR.");
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-secondary/40 border border-border rounded-xl p-4">
        <div>
          <h3 className="font-bold text-foreground flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-primary" /> Attendance by QR
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Show this QR on a screen or printout. Attendees scan it with their phone, sign in or enter their ticket email, and they are checked in.
            The code changes every 30 seconds and only works during the event.
          </p>
        </div>
        <button
          type="button"
          onClick={toggle}
          disabled={toggling || loading}
          className={`shrink-0 px-4 py-2 rounded-lg text-sm font-bold transition disabled:opacity-60 ${enabled ? "bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}
        >
          {toggling ? "Saving..." : enabled ? "Turn off" : "Turn on"}
        </button>
      </div>

      {loading ? (
        <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-destructive/10 text-destructive text-sm">{error}</div>
      ) : !enabled ? (
        <div className="p-8 text-center text-sm text-muted-foreground border border-dashed border-border rounded-xl">
          Turn on Attendance by QR to show the self check-in code for this event.
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <div className="bg-white p-4 rounded-2xl border border-border shadow-sm">
            {qrUrl ? <QRCodeSVG value={qrUrl} size={260} level="H" /> : null}
          </div>
          <p className="text-xs text-muted-foreground text-center max-w-sm">
            Attendees scan this code with their phone camera. It refreshes automatically every 30 seconds (next in {secondsLeft}s).
          </p>
          <button
            type="button"
            onClick={fetchToken}
            className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:underline"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh code now
          </button>
        </div>
      )}
    </div>
  );
}
