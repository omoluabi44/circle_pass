import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const runtime = "edge";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const title = (searchParams.get("title") || "CirclePass Event").slice(0, 120);
  const meta = (searchParams.get("meta") || "").slice(0, 200);
  const img = searchParams.get("img") || "";
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://thecirclepass.com").replace(/\/$/, "");

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          position: "relative",
          backgroundColor: "#111827",
          color: "white",
          overflow: "hidden",
        }}
      >
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: "blur(28px) brightness(0.45)",
              transform: "scale(1.15)",
            }}
          />
        ) : null}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(90deg, rgba(15,23,42,0.92) 0%, rgba(15,23,42,0.55) 100%)",
          }}
        />
        <div
          style={{
            position: "relative",
            display: "flex",
            width: "100%",
            height: "100%",
            padding: "56px",
            gap: "40px",
            alignItems: "center",
          }}
        >
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={img}
              alt=""
              style={{
                width: "340px",
                height: "425px",
                objectFit: "cover",
                borderRadius: "24px",
                border: "6px solid rgba(255,255,255,0.15)",
                flexShrink: 0,
              }}
            />
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: "20px" }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: "#a5b4fc", letterSpacing: 2 }}>CIRCLEPASS</div>
            <div style={{ fontSize: 58, fontWeight: 800, lineHeight: 1.1 }}>{title}</div>
            {meta ? (
              <div style={{ fontSize: 28, fontWeight: 500, color: "rgba(255,255,255,0.9)", lineHeight: 1.35 }}>{meta}</div>
            ) : null}
            <div style={{ fontSize: 24, color: "rgba(255,255,255,0.7)", marginTop: 8 }}>{siteUrl.replace(/^https?:\/\//, "")}</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
