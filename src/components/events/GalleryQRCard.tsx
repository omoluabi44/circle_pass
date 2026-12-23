"use client";

import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download } from "lucide-react";

type Props = {
  eventTitle: string;
  url: string;
};

/** Branded downloadable "EVENT GALLERY" QR card (Part 4 item 53 / Attachment H). */
export default function GalleryQRCard({ eventTitle, url }: Props) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  const download = () => {
    try {
      setBusy(true);
      const qrCanvas = holderRef.current?.querySelector("canvas");
      if (!qrCanvas) throw new Error("QR not ready");
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No canvas");

      // Background
      ctx.fillStyle = "#F4F3FF";
      ctx.fillRect(0, 0, W, H);

      // Soft shadow + rounded white card
      ctx.save();
      ctx.shadowColor = "rgba(80, 70, 229, 0.22)";
      ctx.shadowBlur = 60;
      ctx.shadowOffsetY = 24;
      ctx.fillStyle = "#ffffff";
      drawRoundedRect(ctx, 90, 100, W - 180, H - 200, 56);
      ctx.fill();
      ctx.restore();

      // Top accent bar
      ctx.fillStyle = "#5046E5";
      drawRoundedRect(ctx, 150, 170, W - 300, 14, 7);
      ctx.fill();

      // Label
      ctx.textAlign = "center";
      ctx.fillStyle = "#5046E5";
      ctx.font = "900 68px Roboto, Arial, sans-serif";
      ctx.fillText("EVENT GALLERY", W / 2, 310);

      // Event name
      ctx.fillStyle = "#111827";
      ctx.font = "bold 46px Roboto, Arial, sans-serif";
      wrapText(ctx, eventTitle, W / 2, 390, W - 300, 56, 2);

      // QR card
      ctx.save();
      ctx.shadowColor = "rgba(17, 24, 39, 0.12)";
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = "#ffffff";
      drawRoundedRect(ctx, 240, 500, 600, 600, 36);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "#E5E7EB";
      ctx.lineWidth = 4;
      drawRoundedRect(ctx, 240, 500, 600, 600, 36);
      ctx.stroke();
      ctx.drawImage(qrCanvas, 270, 530, 540, 540);

      // Instruction text
      ctx.fillStyle = "#374151";
      ctx.font = "bold 40px Roboto, Arial, sans-serif";
      ctx.fillText("Scan to view and add photos", W / 2, 1200);

      // Brand footer
      ctx.fillStyle = "#5046E5";
      ctx.beginPath();
      ctx.arc(W / 2 - 180, 1275, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5046E5";
      ctx.font = "bold 38px Roboto, Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("CirclePass", W / 2 - 146, 1288);
      ctx.fillStyle = "#6B7280";
      ctx.font = "32px Roboto, Arial, sans-serif";
      ctx.fillText("thecirclepass.com", W / 2 + 52, 1288);

      const link = document.createElement("a");
      link.download = `circlepass-gallery-qr-${(eventTitle || "event").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="w-full max-w-[230px] rounded-2xl bg-white p-4 shadow-[0_14px_40px_rgba(80,70,229,0.18)] border border-primary/10 text-center">
        <p className="text-[11px] font-black tracking-widest text-primary uppercase">Event Gallery</p>
        <p className="mt-1 text-sm font-bold text-foreground line-clamp-2">{eventTitle}</p>
        <div className="mt-3 inline-flex rounded-xl bg-white p-2 border border-border shadow-sm">
          <QRCodeCanvas value={url} size={150} level="H" />
        </div>
        <p className="mt-2 text-[11px] font-semibold text-foreground/80">Scan to view and add photos</p>
        <p className="mt-1 text-[10px] font-bold text-primary">CirclePass · thecirclepass.com</p>
      </div>
      <div ref={holderRef} style={{ display: "none" }} aria-hidden="true">
        <QRCodeCanvas value={url} size={540} level="H" />
      </div>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary disabled:opacity-60"
      >
        <Download className="w-3.5 h-3.5" /> {busy ? "Preparing..." : "Download QR card (PNG)"}
      </button>
    </div>
  );
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2,
) {
  const words = (text || "").split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((entry, idx) => {
    const final = idx === maxLines - 1 && lines.length > maxLines ? `${entry}...` : entry;
    ctx.fillText(final, cx, y + idx * lineHeight);
  });
}
