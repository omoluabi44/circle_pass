"use client";

import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download } from "lucide-react";
import { getTicketDesign } from "@/lib/ticketDesign";

type Props = {
  qrToken: string;
  eventTitle: string;
  tierLabel: string;
  attendeeName: string;
  dateText: string;
  venueText: string;
  filename?: string;
  designCategory?: string;
};

/** Downloads the digital pass as a 1080x1350 PNG with the QR code embedded. */
export default function DownloadTicketButton({
  qrToken,
  eventTitle,
  tierLabel,
  attendeeName,
  dateText,
  venueText,
  filename = "circlepass-ticket.png",
  designCategory = "GENERAL_ADMISSION",
}: Props) {
  const design = getTicketDesign(designCategory);
  const holderRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  const handleDownload = () => {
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

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = design.headerHex;
      ctx.fillRect(0, 0, W, 190);
      ctx.fillStyle = design.accentHex;
      ctx.fillRect(0, 184, W, 6);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 52px Roboto, Arial, sans-serif";
      ctx.fillText("CirclePass", 60, 95);
      ctx.font = "28px Roboto, Arial, sans-serif";
      ctx.fillText("Your Pass to the Next Experience", 60, 145);

      ctx.fillStyle = "#111827";
      ctx.font = "bold 46px Roboto, Arial, sans-serif";
      wrapText(ctx, eventTitle, 60, 300, W - 120, 56);

      ctx.fillStyle = design.key === "GENERAL_ADMISSION" ? "#5046E5" : design.headerHex;
      ctx.font = "bold 34px Roboto, Arial, sans-serif";
      ctx.fillText(`${design.ribbon} · ${tierLabel}`, 60, 420);

      ctx.fillStyle = "#374151";
      ctx.font = "30px Roboto, Arial, sans-serif";
      ctx.fillText(`Attendee: ${attendeeName}`, 60, 490);
      ctx.fillText(dateText, 60, 540);
      wrapText(ctx, venueText, 60, 590, W - 120, 40);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(240, 700, 600, 600);
      ctx.strokeStyle = design.accentHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(240, 700, 600, 600);
      ctx.drawImage(qrCanvas, 260, 720, 560, 560);

      ctx.fillStyle = "#6b7280";
      ctx.font = "24px monospace";
      ctx.textAlign = "center";
      ctx.fillText(qrToken.toUpperCase(), W / 2, 1335);

      const link = document.createElement("a");
      link.download = filename;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch {
      // silently ignore; the QR is still visible on screen
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div ref={holderRef} style={{ display: "none" }} aria-hidden="true">
        <QRCodeCanvas value={qrToken} size={560} level="H" />
      </div>
      <button
        type="button"
        onClick={handleDownload}
        disabled={busy}
        className="inline-flex items-center gap-2 px-6 py-2.5 border border-border rounded-lg font-medium text-foreground hover:bg-secondary transition disabled:opacity-50"
      >
        <Download className="w-4 h-4" />
        {busy ? "Preparing..." : "Download Ticket"}
      </button>
    </>
  );
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = (text || "").split(" ");
  let line = "";
  let cursorY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cursorY);
}
