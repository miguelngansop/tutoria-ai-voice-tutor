// Pure, renderer-agnostic planning for the Figboard. Turns the lesson DSL
// (DrawLessonResult) into an ordered list of render items + a side list of
// cross-item arrows. Vertical stacking is intentionally NOT computed here — the
// canvas stacks items with normal DOM flow (so text can never overlap, whatever
// its real rendered height). What we DO compute is each diagram's internal
// node geometry, which is self-contained and needs fixed coordinates for its
// SVG edges. Mirrors the layout intent of apply-lesson.ts (the tldraw renderer)
// so both surfaces teach the same shapes — just drawn differently.

import type {
  DrawLessonResult,
  LessonTone,
  SketchKind,
  DiagramLayout,
  DiagramNode,
  DiagramEdge,
} from "@/lib/whiteboard";

/** Column the diagrams must fit inside (matches .figboard-column width budget). */
const COL_W = 460;
const FIG = 66; // icon "figure" size, as in apply-lesson.ts

export interface FigNodeRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  icon?: string;
  /** A figure node is an icon+caption with no surrounding box. */
  figure: boolean;
}

export interface FigDiagram {
  layout: DiagramLayout;
  width: number;
  height: number;
  nodes: FigNodeRect[];
  edges: DiagramEdge[];
  /** Edge endpoints attach on these sides, per layout. */
  dir: "right" | "down" | "auto";
}

export type FigItem =
  | { kind: "title"; ref?: string; text: string }
  | { kind: "step"; ref?: string; index: number; heading: string; body: string }
  | { kind: "formula"; ref?: string; latex: string }
  | { kind: "note"; ref?: string; text: string; tone: LessonTone }
  | { kind: "box"; ref?: string; label: string }
  | { kind: "sketch"; ref?: string; sketch: SketchKind; caption?: string }
  | { kind: "diagram"; ref?: string; diagram: FigDiagram; caption?: string }
  | { kind: "icon"; ref?: string; name: string; caption?: string }
  | { kind: "mermaid"; ref?: string; code: string; caption?: string };

export interface FigArrow {
  fromRef: string;
  toRef: string;
  label?: string;
}

export interface FigPlan {
  title: string;
  items: FigItem[];
  arrows: FigArrow[];
}

/** Build the render plan from a lesson. Never throws on bad data — unknown ops
 *  and dangling refs are simply skipped (same forgiving stance as the tldraw
 *  interpreter), so a hallucinated op can't break the presentation. */
export function buildFigPlan(lesson: DrawLessonResult): FigPlan {
  const items: FigItem[] = [];
  const arrows: FigArrow[] = [];
  const title = lesson.title?.trim() ?? "";

  if (title) items.push({ kind: "title", text: title });
  const synthetic = title ? 1 : 0;

  for (const op of lesson.ops ?? []) {
    switch (op.op) {
      case "title": {
        // MUST match _walk_items (agent.py) exactly, so the agent's absolute
        // reveal cues line up with these items. Skip an empty title op, or the
        // redundant TOP title (already shown) — but keep an appended section
        // title even if it repeats the board title.
        const text = op.text.trim();
        const dupTop =
          text.toLowerCase() === title.toLowerCase() && items.length === synthetic;
        if (text !== "" && !dupTop)
          items.push({ kind: "title", ref: op.ref, text: op.text });
        break;
      }
      case "step":
        items.push({
          kind: "step",
          ref: op.ref,
          index: op.index,
          heading: op.heading,
          body: op.body,
        });
        break;
      case "formula":
        items.push({ kind: "formula", ref: op.ref, latex: op.latex });
        break;
      case "note":
        items.push({
          kind: "note",
          ref: op.ref,
          text: op.text,
          tone: op.tone ?? "info",
        });
        break;
      case "box":
        items.push({ kind: "box", ref: op.ref, label: op.label });
        break;
      case "sketch":
        items.push({
          kind: "sketch",
          ref: op.ref,
          sketch: op.kind,
          caption: op.caption,
        });
        break;
      case "mermaid":
        items.push({ kind: "mermaid", ref: op.ref, code: op.code, caption: op.caption });
        break;
      case "diagram":
        items.push({
          kind: "diagram",
          ref: op.ref,
          caption: op.caption,
          diagram: layoutDiagram(op.layout, op.nodes ?? [], op.edges ?? []),
        });
        break;
      case "icon":
        items.push({ kind: "icon", ref: op.ref, name: op.name, caption: op.caption });
        break;
      case "arrow":
        arrows.push({ fromRef: op.fromRef, toRef: op.toRef, label: op.label });
        break;
    }
  }

  return { title, items, arrows };
}

/** Compute node rectangles for a diagram in its own coordinate space (origin at
 *  0,0). Ported from apply-lesson.ts's drawDiagram so the two renderers agree on
 *  shape; here the result is plain geometry the React layer paints. */
function layoutDiagram(
  rawLayout: DiagramLayout,
  nodes: DiagramNode[],
  edges: DiagramEdge[]
): FigDiagram {
  if (!nodes.length)
    return { layout: rawLayout, width: 0, height: 0, nodes: [], edges: [], dir: "down" };

  const hasFig = nodes.some((n) => !!n.icon);
  // A long horizontal pipeline becomes unreadable — fall back to vertical.
  const layout = rawLayout === "flow-right" && nodes.length > 5 ? "flow-down" : rawLayout;
  const out: FigNodeRect[] = [];

  const push = (
    nd: DiagramNode,
    x: number,
    y: number,
    w: number,
    h: number
  ) => out.push({ id: nd.id, x, y, w, h, label: nd.label, icon: nd.icon, figure: !!nd.icon });

  if (layout === "flow-right") {
    const n = nodes.length;
    const gap = 26;
    const w = Math.max(120, Math.min(184, (COL_W - (n - 1) * gap) / n));
    const h = hasFig ? 108 : 84;
    let x = 0;
    for (const nd of nodes) {
      push(nd, x, 0, w, h);
      x += w + gap;
    }
    return { layout, width: n * w + (n - 1) * gap, height: h, nodes: out, edges, dir: "right" };
  }

  if (layout === "cycle") {
    const n = nodes.length;
    const r = Math.min(220, 120 + n * 16);
    const w = 150;
    const h = hasFig ? 108 : 64;
    const cx = r + w / 2;
    const cy = r + h / 2;
    nodes.forEach((nd, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      push(nd, cx + r * Math.cos(a) - w / 2, cy + r * Math.sin(a) - h / 2, w, h);
    });
    return { layout, width: 2 * r + w, height: 2 * r + h, nodes: out, edges, dir: "auto" };
  }

  // flow-down
  const w = hasFig ? 230 : Math.min(360, COL_W - 140);
  const h = hasFig ? 108 : 64;
  const gap = 46;
  let y = 0;
  for (const nd of nodes) {
    push(nd, 0, y, w, h);
    y += h + gap;
  }
  return { layout, width: w, height: y - gap, nodes: out, edges, dir: "down" };
}

const clamp = (lo: number, hi: number, v: number) => Math.max(lo, Math.min(hi, v));

/** How long the camera dwells on an item before revealing the next — scaled by
 *  how much there is to read/draw, so the pacing feels like real teaching. */
export function dwellFor(item: FigItem): number {
  switch (item.kind) {
    case "title":
      return 1000;
    case "step":
      return clamp(750, 2400, (item.heading.length + item.body.length) * 22);
    case "note":
      return clamp(700, 1900, item.text.length * 22);
    case "formula":
      return 1100;
    case "box":
      return 800;
    case "icon":
      return 900;
    case "mermaid":
      return 1600;
    case "sketch":
      return 1200;
    case "diagram":
      return clamp(1200, 2800, item.diagram.nodes.length * 300 + 700);
  }
}

/** Rough rendered height of an item (px). Used only to decide WHERE a column
 *  breaks — items never overlap (each column is its own flow), so an over/under
 *  estimate just makes columns a little uneven, never broken. */
export function estHeight(item: FigItem): number {
  // Calibrated for the uniform 34px/1.2 hand (~41px per wrapped line, ~30 chars
  // per line in a 480px column).
  switch (item.kind) {
    case "title":
      return 60;
    case "step":
      return 50 + Math.ceil(Math.max(1, item.body.length) / 30) * 41;
    case "note":
      return 28 + Math.ceil(Math.max(1, item.text.length) / 30) * 41;
    case "formula":
      return 66;
    case "box":
      return 66;
    case "icon":
      return 130 + (item.caption ? 41 : 0);
    case "sketch":
      return 150 + (item.caption ? 41 : 0);
    case "diagram":
      return item.diagram.height + (item.caption ? 50 : 0) + 16;
    case "mermaid":
      // Real height depends on the rendered SVG; the DOM flow absorbs the error
      // (estimates only pick column breaks).
      return 300 + (item.caption ? 50 : 0);
  }
}

/** Assign each item to a column: fill a column top→bottom until the next item
 *  wouldn't fit in `maxColH`, then start a new column to the right (the natural
 *  flow). Returns the column index per item + the column count. */
export function planColumns(
  items: FigItem[],
  maxColH: number,
  gap = 26
): { colOf: number[]; numCols: number } {
  const colOf: number[] = [];
  let col = 0;
  let h = 0;
  for (let i = 0; i < items.length; i++) {
    const ih = estHeight(items[i]);
    if (h > 0 && h + gap + ih > maxColH) {
      col += 1;
      h = 0;
    }
    colOf[i] = col;
    h += (h > 0 ? gap : 0) + ih;
  }
  return { colOf, numCols: col + 1 };
}

/** Edge endpoint anchors (as fractions of a node rect) for a given direction —
 *  mirrors diagramEdges() in apply-lesson.ts. */
export function edgeAnchors(dir: FigDiagram["dir"]): [
  { x: number; y: number },
  { x: number; y: number },
] {
  if (dir === "right") return [{ x: 1, y: 0.5 }, { x: 0, y: 0.5 }];
  if (dir === "down") return [{ x: 0.5, y: 1 }, { x: 0.5, y: 0 }];
  return [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }]; // cycle: center→center (clipped to edges visually)
}

/** A bare lucide name ("droplet") → a full Iconify name ("lucide:droplet").
 *  Mirrors normalizeIconName in apply-lesson.ts. */
export function normalizeIconName(name: string): string {
  const n = name.trim().toLowerCase().replace(/\s+/g, "-");
  return n.includes(":") ? n : `lucide:${n}`;
}

export { FIG };
