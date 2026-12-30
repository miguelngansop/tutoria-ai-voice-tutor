import { ImageResponse } from "next/og";

export const alt = "Tutoria — your AI voice tutor, grounded in your own notes";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#F7F7F4",
          padding: "72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: "#1E3A2F",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 32,
              fontWeight: 700,
            }}
          >
            t
          </div>
          <div style={{ fontSize: 30, fontWeight: 600, color: "#1A1A1A" }}>
            tutoria
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div
            style={{
              fontSize: 72,
              fontWeight: 600,
              letterSpacing: "-0.03em",
              lineHeight: 1.05,
              color: "#1A1A1A",
              maxWidth: 900,
              display: "flex",
              flexWrap: "wrap",
            }}
          >
            Your PDFs, taught back to you —&nbsp;
            <span style={{ color: "#1E3A2F" }}>out loud.</span>
          </div>
          <div style={{ fontSize: 30, color: "#6B7280" }}>
            Grounded in your own materials · cites every page
          </div>
        </div>
      </div>
    ),
    size
  );
}
