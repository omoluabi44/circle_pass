"use client";

import { useRef } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";

type FlyerProps = {
  contestTitle: string;
  categoryName?: string;
  name: string;
  photoUrl?: string;
  voteCode: string;
  voteUrl: string;
  color?: string;
  template?: string;
  showDownload?: boolean;
  compact?: boolean;
  downloadLabel?: string;
  headline?: string;
};

export const FLYER_DESIGNS = [
  { id: "spotlight", label: "Spotlight", color: "#5046e5" },
  { id: "bold", label: "Bold", color: "#100e24" },
  { id: "crown", label: "Crown", color: "#8a5a14" },
  { id: "stage", label: "Stage", color: "#0c6b4b" },
  { id: "split", label: "Split", color: "#9f1d55" },
  { id: "clean", label: "Clean", color: "#17549c" },
] as const;

const TEMPLATE_COLORS: Record<string, string> = {
  classic: "#5046e5",
  midnight: "#100e24",
  gold: "#8a5a14",
  emerald: "#0c6b4b",
  rose: "#9f1d55",
  sky: "#17549c",
  spotlight: "#5046e5",
  bold: "#100e24",
  crown: "#8a5a14",
  stage: "#0c6b4b",
  split: "#9f1d55",
  clean: "#17549c",
};

export function VotingFlyer({
  contestTitle, categoryName, name, photoUrl, voteCode, voteUrl,
  color, template = "spotlight", showDownload = true, compact = false, downloadLabel,
  headline = "Vote for",
}: FlyerProps) {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const palette = color || TEMPLATE_COLORS[template] || TEMPLATE_COLORS.classic;

  const download = () => {
    try {
      const W = 1080, H = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, palette);
      grad.addColorStop(1, "#12102b");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      const drawAll = (photo?: HTMLImageElement) => {
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 62px Arial, sans-serif";
        wrapText(ctx, contestTitle, 70, 130, 700, 68);
        ctx.font = "600 30px Arial, sans-serif";
        ctx.fillStyle = "#ffffffcc";
        ctx.fillText((categoryName || "Nominee").toUpperCase().slice(0, 42), 72, 280);

        if (photo) {
          ctx.save();
          roundRect(ctx, 600, 340, 400, 500, 44);
          ctx.clip();
          drawCover(ctx, photo, 600, 340, 400, 500);
          ctx.restore();
        } else {
          ctx.fillStyle = "#ffffff22";
          ctx.beginPath();
          ctx.arc(800, 570, 190, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = "#ffffffcc";
        ctx.font = "600 34px Arial, sans-serif";
        ctx.fillText(headline, 74, 720);

        ctx.fillStyle = "#ffffff";
        ctx.font = "800 86px Arial, sans-serif";
        wrapText(ctx, name, 72, 810, 520, 92);

        ctx.fillStyle = "#ffffff";
        roundRect(ctx, 72, 1050, 430, 110, 55);
        ctx.fill();
        ctx.fillStyle = "#100e24";
        ctx.font = "800 52px Arial, sans-serif";
        ctx.fillText(`Vote code ${voteCode}`, 106, 1120);

        ctx.fillStyle = "#ffffffcc";
        ctx.font = "500 28px Arial, sans-serif";
        ctx.fillText("Vote on CirclePass", 74, 1228);

        const qr = qrCanvasRef.current;
        if (qr) {
          const size = 200;
          ctx.fillStyle = "#ffffff";
          roundRect(ctx, 780, 1040, size + 40, size + 40, 28);
          ctx.fill();
          ctx.drawImage(qr, 800, 1060, size, size);
        }

        const a = document.createElement("a");
        a.download = `circlepass-flyer-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
        a.href = canvas.toDataURL("image/png");
        a.click();
      };

      if (photoUrl) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try { drawAll(img); } catch { drawAll(); }
        };
        img.onerror = () => drawAll();
        img.src = photoUrl;
      } else {
        drawAll();
      }
    } catch {
      alert("Could not create the flyer image. Try a different photo or take a screenshot of the flyer.");
    }
  };

  return (
    <div>
      <div className="v7-flyer" style={{ ["--c" as any]: palette }}>
        <div>
          <div className="vf-title">{contestTitle}</div>
          <div className="vf-small" style={{ marginTop: "1.5cqw" }}>{categoryName || "Nominee"}</div>
        </div>
        {photoUrl ? <img className="vf-photo" src={photoUrl} alt={name} /> : <div className="vf-photo" />}
        <div style={{ position: "relative", zIndex: 1, maxWidth: "62%" }}>
          <div className="vf-small" style={{ marginBottom: "1.5cqw" }}>{headline}</div>
          <div className="vf-name">{name}</div>
          <div style={{ marginTop: "3cqw" }}>
            <span className="vf-code">CODE {voteCode}</span>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "3cqw" }}>
          <div className="vf-small">Scan the QR or visit<br />the contest page on CirclePass</div>
          <div className="vf-qr"><QRCodeSVG value={voteUrl} level="M" /></div>
        </div>
      </div>
      <div style={{ display: "none" }} aria-hidden="true">
        <QRCodeCanvas value={voteUrl} size={360} level="M" ref={qrCanvasRef} />
      </div>
      {showDownload && !compact && (
        <button type="button" data-v7-flyer-download={name} className="bt w2 v7-mt sm" onClick={download} style={{ width: "100%" }}>
          {downloadLabel || "Download flyer"}
        </button>
      )}
    </div>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const words = String(text || "").split(/\s+/);
  let line = "";
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const ratio = Math.max(w / img.width, h / img.height);
  const dw = img.width * ratio;
  const dh = img.height * ratio;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
