"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { QRCodeCanvas } from "qrcode.react";
import { ArrowLeft, Download, Loader2, QrCode, RotateCcw } from "lucide-react";
import { getEventOverview } from "@/lib/api/events";
import { useSession } from "@/context/AuthContext";
import { toast } from "react-hot-toast";

export default function QrOnFlyerPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();

  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [flyerLoaded, setFlyerLoaded] = useState(false);
  const [pos, setPos] = useState({ x: 78, y: 82 });
  const [sizePct, setSizePct] = useState(18);
  const [aspect, setAspect] = useState<"original" | "4:5" | "1:1">("original");
  const [downloading, setDownloading] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (status === "loading" || !session?.accessToken || !id) return;
    getEventOverview(session.accessToken as string, id)
      .then((data) => setOverview(data))
      .catch((e: any) => setError(e?.message || "Failed to load event."))
      .finally(() => setLoading(false));
  }, [id, session?.accessToken, status]);

  const flyerSrc = overview?.cover_image || "";

  const moveFromPointer = useCallback((clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.min(96, Math.max(4, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(96, Math.max(4, ((clientY - rect.top) / rect.height) * 100));
    setPos({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }, []);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (draggingRef.current) moveFromPointer(e.clientX, e.clientY);
    };
    const up = () => { draggingRef.current = false; };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [moveFromPointer]);

  const download = async () => {
    const img = imgRef.current;
    const qrCanvas = document.getElementById("qr-flyer-qr") as HTMLCanvasElement | null;
    if (!img || !qrCanvas || !img.complete || !img.naturalWidth) {
      toast.error("Flyer is not ready yet.");
      return;
    }
    setDownloading(true);
    try {
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      let sx = 0, sy = 0, sw = nw, sh = nh;
      if (aspect === "4:5") {
        if (nw / nh > 4 / 5) { sw = Math.round(nh * 4 / 5); sx = Math.round((nw - sw) / 2); }
        else { sh = Math.round(nw * 5 / 4); sy = Math.round((nh - sh) / 2); }
      } else if (aspect === "1:1") {
        const s = Math.min(nw, nh);
        sw = s; sh = s; sx = Math.round((nw - s) / 2); sy = Math.round((nh - s) / 2);
      }
      const out = document.createElement("canvas");
      out.width = sw;
      out.height = sh;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("Canvas is not supported on this device.");
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const cardW = Math.max(60, Math.round((sizePct / 100) * sw));
      const pad = Math.round(cardW * 0.07);
      const qrSize = cardW - pad * 2;
      const labelSize = Math.max(8, Math.round(cardW * 0.075));
      const brandSize = Math.max(7, Math.round(cardW * 0.062));
      const cardH = qrSize + pad * 3 + labelSize + brandSize;
      const cx = Math.round((pos.x / 100) * sw - cardW / 2);
      const cy = Math.round((pos.y / 100) * sh - cardH / 2);
      const radius = Math.round(cardW * 0.08);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.18)";
      ctx.shadowBlur = Math.max(4, cardW * 0.04);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(cx + radius, cy);
      ctx.arcTo(cx + cardW, cy, cx + cardW, cy + cardH, radius);
      ctx.arcTo(cx + cardW, cy + cardH, cx, cy + cardH, radius);
      ctx.arcTo(cx, cy + cardH, cx, cy, radius);
      ctx.arcTo(cx, cy, cx + cardW, cy, radius);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.drawImage(qrCanvas, cx + pad, cy + pad, qrSize, qrSize);
      ctx.textAlign = "center";
      ctx.fillStyle = "#111827";
      ctx.font = `800 ${labelSize}px Arial, sans-serif`;
      ctx.fillText("SCAN TO GET TICKETS", cx + cardW / 2, cy + pad + qrSize + pad + labelSize * 0.9);
      ctx.fillStyle = "#5046E5";
      ctx.font = `800 ${brandSize}px Arial, sans-serif`;
      ctx.fillText("CirclePass", cx + cardW / 2, cy + pad + qrSize + pad + labelSize + brandSize * 1.25);
      ctx.fillStyle = "#6b7280";
      ctx.font = `500 ${Math.max(6, Math.round(brandSize * 0.78))}px Arial, sans-serif`;
      ctx.fillText("thecirclepass.com", cx + cardW / 2, cy + pad + qrSize + pad + labelSize + brandSize * 2.2);
      const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png", 0.95));
      if (!blob) throw new Error("Could not create the image.");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(overview?.slug || "event").replace(/[^a-z0-9-]/gi, "")}-flyer-with-qr.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Flyer downloaded.");
    } catch (e: any) {
      toast.error(e?.message || "Could not download the flyer. Try saving the image directly.");
    } finally {
      setDownloading(false);
    }
  };

  const downloadQrCard = () => {
    const qrCanvas = document.getElementById("qr-flyer-qr") as HTMLCanvasElement | null;
    if (!qrCanvas) {
      toast.error("QR code is not ready yet.");
      return;
    }
    const card = document.createElement("canvas");
    const size = 900;
    card.width = size;
    card.height = Math.round(size * 1.18);
    const ctx = card.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, card.width, card.height);
    const qrSize = size - 120;
    ctx.drawImage(qrCanvas, 60, 50, qrSize, qrSize);
    ctx.textAlign = "center";
    ctx.fillStyle = "#111827";
    ctx.font = "800 54px Arial, sans-serif";
    ctx.fillText("SCAN TO GET TICKETS", size / 2, 50 + qrSize + 70);
    ctx.fillStyle = "#5046E5";
    ctx.font = "800 46px Arial, sans-serif";
    ctx.fillText("CirclePass", size / 2, 50 + qrSize + 135);
    ctx.fillStyle = "#6b7280";
    ctx.font = "500 32px Arial, sans-serif";
    ctx.fillText("thecirclepass.com", size / 2, 50 + qrSize + 185);
    const link = document.createElement("a");
    link.href = card.toDataURL("image/png");
    link.download = `${(overview?.slug || "event").replace(/[^a-z0-9-]/gi, "")}-qr-card.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (loading) {
    return <div className="p-8 flex items-center gap-2 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" /> Loading flyer...</div>;
  }
  if (error || !overview) {
    return (
      <div className="p-8 max-w-lg mx-auto space-y-4">
        <div className="p-4 rounded-xl bg-destructive/10 text-destructive text-sm">{error || "Event not found."}</div>
        <Link href={`/organizer/events/${id}/overview`} className="text-primary text-sm font-bold hover:underline">Back to Overview</Link>
      </div>
    );
  }

  const eventUrl = `${typeof window !== "undefined" ? window.location.origin : "https://thecirclepass.com"}/e/${overview.slug || ""}?src=flyer-qr`;

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-6">
      <Link href={`/organizer/events/${id}/overview`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Back to Overview
      </Link>
      <header>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
          <QrCode className="w-7 h-7 text-primary" /> Place QR code on flyer
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Drag the QR code to move it, resize it, crop the flyer, then download the finished flyer ready to post.
        </p>
      </header>

      {!flyerSrc ? (
        <div className="p-6 rounded-2xl border border-border bg-card text-sm text-muted-foreground">
          Upload a flyer for this event first, then come back to place the QR code on it.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-card border border-border rounded-2xl p-4">
            <div
              ref={stageRef}
              className="relative mx-auto w-full max-w-md rounded-xl overflow-hidden bg-secondary touch-none select-none"
              style={{ aspectRatio: aspect === "4:5" ? "4 / 5" : aspect === "1:1" ? "1 / 1" : undefined }}
            >
              <img
                ref={imgRef}
                src={flyerSrc}
                alt={overview.title || "Event flyer"}
                crossOrigin="anonymous"
                onLoad={() => setFlyerLoaded(true)}
                className={`w-full h-auto block ${aspect !== "original" ? "absolute inset-0 h-full w-full object-cover" : ""}`}
                draggable={false}
              />
              <div
                role="button"
                aria-label="Drag QR code"
                onPointerDown={(e) => { draggingRef.current = true; e.preventDefault(); }}
                className="absolute cursor-move rounded-xl shadow-xl bg-white p-[5%] touch-none text-center"
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, width: `${sizePct}%`, transform: "translate(-50%, -50%)" }}
              >
                <QRCodeCanvas
                  id="qr-flyer-qr"
                  value={eventUrl}
                  size={512}
                  level="H"
                  includeMargin={false}
                  className="w-full h-auto block"
                />
                <p className="font-extrabold text-slate-900 leading-tight mt-1" style={{ fontSize: "clamp(5px, 1.1vw, 10px)" }}>SCAN TO GET TICKETS</p>
                <p className="font-extrabold text-[#5046E5] leading-tight" style={{ fontSize: "clamp(5px, 1vw, 9px)" }}>CirclePass</p>
                <p className="text-slate-500 leading-tight" style={{ fontSize: "clamp(4px, 0.8vw, 7px)" }}>thecirclepass.com</p>
              </div>
            </div>
            {!flyerLoaded && <p className="text-xs text-muted-foreground mt-2">Loading flyer...</p>}
          </div>

          <div className="space-y-5 bg-card border border-border rounded-2xl p-5 h-fit">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                QR size: {sizePct}%
              </label>
              <input
                type="range"
                min={8}
                max={45}
                step={1}
                value={sizePct}
                onChange={(e) => setSizePct(parseInt(e.target.value) || 18)}
                className="w-full accent-[#6366f1]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Flyer crop</label>
              <div className="grid grid-cols-3 gap-2">
                {(["original", "4:5", "1:1"] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAspect(a)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold border transition ${aspect === a ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-foreground hover:bg-secondary"}`}
                  >
                    {a === "original" ? "Original" : a === "4:5" ? "4:5" : "Square"}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setPos({ x: 78, y: 82 }); setSizePct(18); }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset position
              </button>
            </div>
            <button
              type="button"
              onClick={downloadQrCard}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm font-bold hover:bg-secondary"
            >
              <QrCode className="w-4 h-4" /> Download QR code
            </button>
            <button
              type="button"
              onClick={download}
              disabled={downloading || !flyerLoaded}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-60"
            >
              {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Download flyer with QR
            </button>
            <p className="text-xs text-muted-foreground">
              Tip: keep the QR away from faces and text. Anyone who scans it opens your event page.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
