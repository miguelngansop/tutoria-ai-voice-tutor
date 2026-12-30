"use client";

// The on-screen marker hand that "writes" the board. A writing-hand glyph whose
// pen nib is offset onto the wrapper origin, so the canvas can translate it to a
// point and have the nib land exactly there. The text never moves — only the hand
// does, tracing each line as it is revealed (the canvas clips the active block in
// step with the nib via blockPolygon). Lives inside .figboard-columns so it pans
// and zooms with the board for free.

import { Icon } from "@iconify/react";

export function HandMarker({ ref }: { ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div className="figboard-hand" ref={ref} aria-hidden="true">
      <div className="figboard-hand__nib">
        <div className="figboard-hand__icon">
          <Icon icon="noto:writing-hand" width={94} height={94} />
        </div>
      </div>
    </div>
  );
}

/** One visual line of a text block, in two coordinate spaces:
 *  - x0/x1/baseline: columns-local px (where the nib goes), pan-invariant.
 *  - lx0/lx1/ltop/lbottom + W: block-local px (for the clip-path on the block). */
export interface Seg {
  x0: number;
  x1: number;
  baseline: number;
  lx0: number;
  lx1: number;
  ltop: number;
  lbottom: number;
  W: number;
}

/** Read the per-block write-on duration the block published as `--fig-dur`. */
export function readDur(el: HTMLElement): number {
  const v = getComputedStyle(el).getPropertyValue("--fig-dur").trim();
  const ms = v.endsWith("ms")
    ? parseFloat(v)
    : v.endsWith("s")
      ? parseFloat(v) * 1000
      : parseFloat(v);
  return Number.isFinite(ms) && ms > 0 ? ms : 700;
}

/** Measure the visual line boxes of a `.fig-write` element (clip-path is paint-
 *  only, so the text is fully laid out even while hidden). Coordinates are divided
 *  by the current zoom so they live in the unscaled column space.
 *
 *  We walk the TEXT NODES (not the element) and rect each one: a range over a text
 *  node yields one box per visual line and never the tall block rect a multi-line
 *  <p> would add — those block rects used to swallow the line breaks. */
export function measureSegments(writeEl: HTMLElement, colsEl: HTMLElement, z: number): Seg[] {
  const colsRect = colsEl.getBoundingClientRect();
  const wRect = writeEl.getBoundingClientRect();

  const rects: DOMRect[] = [];
  const walker = document.createTreeWalker(writeEl, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const r = document.createRange();
    r.selectNodeContents(node);
    for (const rect of Array.from(r.getClientRects())) {
      if (rect.width >= 0.5 && rect.height >= 0.5) rects.push(rect);
    }
  }
  // Top-to-bottom, then left-to-right, so same-line fragments are adjacent.
  rects.sort((a, b) => a.top - b.top || a.left - b.left);

  // Merge fragments that sit on the same visual line.
  type Line = { top: number; bottom: number; left: number; right: number };
  const lines: Line[] = [];
  for (const r of rects) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(r.top - last.top) < r.height * 0.5) {
      last.left = Math.min(last.left, r.left);
      last.right = Math.max(last.right, r.right);
      last.top = Math.min(last.top, r.top);
      last.bottom = Math.max(last.bottom, r.bottom);
    } else {
      lines.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
  }

  const W = wRect.width / z;
  return lines.map((l) => ({
    x0: (l.left - colsRect.left) / z,
    x1: (l.right - colsRect.left) / z,
    baseline: (l.bottom - colsRect.top) / z - 4,
    lx0: (l.left - wRect.left) / z,
    lx1: (l.right - wRect.left) / z,
    ltop: (l.top - wRect.top) / z,
    lbottom: (l.bottom - wRect.top) / z,
    W,
  }));
}

/** A clip-path polygon that reveals lines 0..k-1 fully and line k up to fraction
 *  f — i.e. the staircase of "what the pen has written so far". */
export function blockPolygon(segs: Seg[], k: number, f: number): string {
  const W = segs[0].W;
  const cur = segs[k];
  const nib = cur.lx0 + (cur.lx1 - cur.lx0) * f;
  const top = cur.ltop;
  const bottom = cur.lbottom;
  return `polygon(0px 0px, ${W}px 0px, ${W}px ${top}px, ${nib}px ${top}px, ${nib}px ${bottom}px, 0px ${bottom}px)`;
}
