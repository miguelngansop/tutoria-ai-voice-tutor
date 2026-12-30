"use client";

// Rich diagrams (sequence, state, class, ER, timeline…) on the handwritten
// board, rendered by Mermaid in its hand-drawn look so they sit naturally next
// to the Caveat writing. The library (~large) is dynamically imported the first
// time a mermaid op actually appears — lessons without one never pay for it.
// Model-generated code is untrusted: a parse/render failure degrades to a quiet
// caption block, never a broken board.

import { useEffect, useRef, useState } from "react";

let mermaidReady: Promise<typeof import("mermaid")["default"]> | null = null;
function loadMermaid() {
  return (mermaidReady ??= import("mermaid").then((m) => {
    m.default.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      look: "handDrawn",
      theme: "neutral",
      fontFamily: "var(--fig-font), 'Caveat', cursive",
    });
    return m.default;
  }));
}

let renderSeq = 0;

export function FigMermaid({ code, caption }: { code: string; caption?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;
    (async () => {
      try {
        const mermaid = await loadMermaid();
        const { svg } = await mermaid.render(`figmermaid-${++renderSeq}`, code.trim());
        if (!cancelled && hostRef.current) hostRef.current.innerHTML = svg;
      } catch (err) {
        console.warn("mermaid render failed:", err);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (failed) {
    // The spoken walkthrough already carries the idea; show the caption as a
    // simple note instead of an empty hole or raw mermaid source.
    return <div className="fig-note fig-write">{caption ?? "…"}</div>;
  }
  return (
    <div style={{ width: "100%" }}>
      <div ref={hostRef} className="fig-mermaid fig-pop" />
      {caption && (
        <div className="fig-diagram-cap fig-write" style={{ marginTop: 6 }}>
          {caption}
        </div>
      )}
    </div>
  );
}
