"use client";

// Renders one FigItem as handwritten DOM/SVG. The parent sets `revealed`, which
// toggles the .is-revealed class that fires the write-on wipe (CSS) and tells
// SVG annotations to draw themselves. No tldraw, no coordinates from the model —
// vertical position comes from normal flow; only diagrams place children.

import { Icon } from "@iconify/react";
import { cn } from "@/lib/utils";
import type { SketchKind } from "@/lib/whiteboard";
import {
  type FigItem,
  type FigNodeRect,
  type FigDiagram,
  edgeAnchors,
  normalizeIconName,
  FIG,
} from "./figboard-layout";
import { DrawnArrow, DrawnLine, type Pt } from "./figboard-annotations";
import { FigFormula } from "./figboard-formula";
import { FigMermaid } from "./figboard-mermaid";

/** Write-on duration scales with how much there is to "write". */
function durFor(item: FigItem): number {
  const len =
    item.kind === "title"
      ? item.text.length
      : item.kind === "step"
        ? item.heading.length + item.body.length
        : item.kind === "note"
          ? item.text.length
          : item.kind === "formula"
            ? item.latex.length
            : 24;
  return Math.round(Math.min(1300, Math.max(420, len * 18)));
}

export function FigBlock({ item, revealed }: { item: FigItem; revealed: boolean }) {
  return (
    <div
      className={cn("fig-item", revealed && "is-revealed")}
      data-kind={item.kind}
      style={{ ["--fig-dur"]: `${durFor(item)}ms` } as React.CSSProperties}
    >
      <Inner item={item} revealed={revealed} />
    </div>
  );
}

function Inner({ item, revealed }: { item: FigItem; revealed: boolean }) {
  switch (item.kind) {
    case "title":
      return (
        <h2 className="fig-title">
          <span className="fig-write">
            <span className="fig-mark">{item.text}</span>
          </span>
        </h2>
      );
    case "step":
      return (
        <div className="fig-write">
          <p className="fig-step-head">
            <span className="fig-step-num">{item.index}.</span> {item.heading}
          </p>
          {item.body && <p className="fig-step-body">{item.body}</p>}
        </div>
      );
    case "formula":
      return <FigFormula latex={item.latex} />;
    case "note":
      return (
        <p className="fig-note" data-tone={item.tone}>
          <span className="fig-write">{item.text}</span>
        </p>
      );
    case "box":
      return (
        <div className="fig-write">
          <span className="fig-box">{item.label}</span>
        </div>
      );
    case "icon":
      return (
        <div style={{ width: "100%", textAlign: "center" }}>
          <span className="fig-icon fig-pop" style={{ color: "var(--fig-ink)", display: "inline-block" }}>
            <Icon icon={normalizeIconName(item.name)} width={84} height={84} />
          </span>
          {item.caption && (
            <div className="fig-icon-cap fig-write" style={{ marginTop: 6 }}>
              {item.caption}
            </div>
          )}
        </div>
      );
    case "sketch":
      return (
        <div style={{ width: "100%" }}>
          <Sketch kind={item.sketch} play={revealed} />
          {item.caption && (
            <div className="fig-sketch-cap fig-write" style={{ marginTop: 6 }}>
              {item.caption}
            </div>
          )}
        </div>
      );
    case "diagram":
      return <DiagramView diagram={item.diagram} caption={item.caption} play={revealed} />;
    case "mermaid":
      return <FigMermaid code={item.code} caption={item.caption} />;
  }
}

/** Point on a node rect for an edge endpoint (handles the cycle case by aiming
 *  at the other node's centre so lines stay outside the boxes). */
function anchorPoint(
  node: FigNodeRect,
  anchor: { x: number; y: number },
  other: FigNodeRect,
  dir: FigDiagram["dir"]
): Pt {
  if (dir === "auto") {
    const c = { x: node.x + node.w / 2, y: node.y + node.h / 2 };
    const oc = { x: other.x + other.w / 2, y: other.y + other.h / 2 };
    const ang = Math.atan2(oc.y - c.y, oc.x - c.x);
    return { x: c.x + Math.cos(ang) * (node.w / 2), y: c.y + Math.sin(ang) * (node.h / 2) };
  }
  return { x: node.x + node.w * anchor.x, y: node.y + node.h * anchor.y };
}

function DiagramView({
  diagram,
  caption,
  play,
}: {
  diagram: FigDiagram;
  caption?: string;
  play: boolean;
}) {
  const { width, height, nodes, edges, dir } = diagram;
  if (!nodes.length) return null;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const [a0, a1] = edgeAnchors(dir);

  return (
    <div style={{ width: "100%" }}>
      <div style={{ position: "relative", width, height, margin: "0 auto" }}>
        <svg
          width={width}
          height={height}
          style={{ position: "absolute", inset: 0, overflow: "visible" }}
        >
          {edges.map((e, i) => {
            const a = byId.get(e.from);
            const b = byId.get(e.to);
            if (!a || !b) return null;
            return (
              <DrawnArrow
                key={i}
                from={anchorPoint(a, a0, b, dir)}
                to={anchorPoint(b, a1, a, dir)}
                play={play}
                label={e.label}
              />
            );
          })}
        </svg>
        {nodes.map((n, i) =>
          n.figure ? (
            <div
              key={n.id}
              className="fig-node fig-node-fig fig-pop"
              style={{ left: n.x, top: n.y, width: n.w, height: n.h, animationDelay: `${i * 70}ms` }}
            >
              <span style={{ color: "var(--fig-ink)" }}>
                <Icon icon={normalizeIconName(n.icon!)} width={FIG} height={FIG} />
              </span>
              <span>{n.label}</span>
            </div>
          ) : (
            <div
              key={n.id}
              className="fig-node fig-node-box fig-pop"
              style={{ left: n.x, top: n.y, width: n.w, height: n.h, animationDelay: `${i * 70}ms` }}
            >
              {n.label}
            </div>
          )
        )}
      </div>
      {caption && (
        <div className="fig-diagram-cap fig-write" style={{ textAlign: "center", marginTop: 10 }}>
          {caption}
        </div>
      )}
    </div>
  );
}

/** Small curated sketches, drawn-on with stroke-dashoffset. Geometry kept simple
 *  and recognizable (richer glyphs are a later upgrade — same stance as the
 *  tldraw renderer's drawSketch). */
function Sketch({ kind, play }: { kind: SketchKind; play: boolean }) {
  const W = 380;
  const H = 132;
  const ink = "var(--fig-ink)";
  const wrap = (children: React.ReactNode) => (
    <svg width={W} height={H} style={{ overflow: "visible", display: "block", margin: "0 auto" }}>
      {children}
    </svg>
  );

  if (kind === "right-triangle") {
    return wrap(
      <>
        <DrawnLine from={{ x: 40, y: 110 }} to={{ x: 40, y: 24 }} play={play} />
        <DrawnLine from={{ x: 40, y: 110 }} to={{ x: 300, y: 110 }} play={play} delay={180} />
        <DrawnLine from={{ x: 300, y: 110 }} to={{ x: 40, y: 24 }} play={play} delay={360} />
        <rect x={40} y={96} width={14} height={14} fill="none" stroke={ink} strokeWidth={2} style={{ opacity: play ? 1 : 0, transition: "opacity 200ms ease 520ms" }} />
      </>
    );
  }
  if (kind === "axes") {
    return wrap(
      <>
        <DrawnLine from={{ x: 50, y: 116 }} to={{ x: 50, y: 14 }} play={play} />
        <DrawnLine from={{ x: 50, y: 116 }} to={{ x: 350, y: 116 }} play={play} delay={160} />
        <DrawnArrow from={{ x: 50, y: 22 }} to={{ x: 50, y: 12 }} play={play} dur={200} />
        <DrawnArrow from={{ x: 342, y: 116 }} to={{ x: 352, y: 116 }} play={play} dur={200} />
      </>
    );
  }
  if (kind === "number-line") {
    const ticks = [70, 130, 190, 250, 310];
    return wrap(
      <>
        <DrawnLine from={{ x: 30, y: 70 }} to={{ x: 350, y: 70 }} play={play} />
        {ticks.map((x, i) => (
          <DrawnLine key={i} from={{ x, y: 60 }} to={{ x, y: 80 }} play={play} delay={200 + i * 70} />
        ))}
      </>
    );
  }
  if (kind === "fraction-bar") {
    return wrap(
      <>
        <text x={W / 2} y={56} textAnchor="middle" fill={ink} style={{ fontFamily: "var(--fig-font)", fontSize: 30, opacity: play ? 1 : 0, transition: "opacity 240ms ease" }}>
          a
        </text>
        <DrawnLine from={{ x: W / 2 - 40, y: 70 }} to={{ x: W / 2 + 40, y: 70 }} play={play} delay={160} width={3} />
        <text x={W / 2} y={104} textAnchor="middle" fill={ink} style={{ fontFamily: "var(--fig-font)", fontSize: 30, opacity: play ? 1 : 0, transition: "opacity 240ms ease 320ms" }}>
          b
        </text>
      </>
    );
  }
  // bracket
  return wrap(
    <>
      <DrawnLine from={{ x: 150, y: 24 }} to={{ x: 130, y: 24 }} play={play} />
      <DrawnLine from={{ x: 130, y: 24 }} to={{ x: 130, y: 108 }} play={play} delay={140} />
      <DrawnLine from={{ x: 130, y: 108 }} to={{ x: 150, y: 108 }} play={play} delay={300} />
    </>
  );
}
