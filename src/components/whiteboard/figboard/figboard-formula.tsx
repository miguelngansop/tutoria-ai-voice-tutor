"use client";

// Render a `formula` op as real math with KaTeX. The model emits "linear notation
// a student types" — a^2+b^2=c^2, (2x)/2, sqrt(2), never real LaTeX (see
// buildLessonSystem in src/lib/whiteboard.ts, which we must not change because the
// tldraw path shares it). A light preprocessor turns that notation into TeX; if
// KaTeX still can't parse it, we fall back to the plain text — so it's never worse
// than the old baseline.

import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

const UNICODE: [RegExp, string][] = [
  [/⟶|→|->/g, " \\rightarrow "],
  [/⇒|=>/g, " \\Rightarrow "],
  [/×/g, " \\times "],
  [/÷/g, " \\div "],
  [/·|⋅/g, " \\cdot "],
  [/≤/g, " \\le "],
  [/≥/g, " \\ge "],
  [/≠/g, " \\ne "],
  [/≈/g, " \\approx "],
  [/±/g, " \\pm "],
  [/∞/g, " \\infty "],
  [/π/g, " \\pi "],
  [/θ/g, " \\theta "],
  [/α/g, " \\alpha "],
  [/β/g, " \\beta "],
  [/Δ/g, " \\Delta "],
  [/°/g, "^{\\circ}"],
];

/** Best-effort: linear student notation → KaTeX-renderable TeX. */
function toTex(src: string): string {
  let s = src;
  for (const [re, rep] of UNICODE) s = s.replace(re, rep);
  // sqrt(x) → \sqrt{x}
  s = s.replace(/sqrt\s*\(([^()]*)\)/g, "\\sqrt{$1}");
  // Brace multi-char exponents/subscripts so x^10 → x^{10} (not x^1 then 0).
  s = s.replace(/\^(-?[A-Za-z0-9]{2,})/g, "^{$1}");
  s = s.replace(/_(-?[A-Za-z0-9]{2,})/g, "_{$1}");
  return s;
}

export function FigFormula({ latex }: { latex: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(toTex(latex), {
        throwOnError: true,
        displayMode: true,
        strict: false,
      });
    } catch {
      return null; // unparseable → render the raw text instead
    }
  }, [latex]);

  const style: React.CSSProperties = { width: "100%", textAlign: "center" };
  return html ? (
    <div className="fig-formula fig-write" style={style} dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <div className="fig-formula fig-write" style={style}>
      {latex}
    </div>
  );
}
