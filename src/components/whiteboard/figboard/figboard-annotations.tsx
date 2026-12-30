"use client";

// Self-contained SVG annotations that "draw themselves" via stroke-dashoffset.
// Each takes a `play` boolean and animates with an inline CSS transition, so it
// works the same whether it lives inside a revealed .fig-item (diagram edges) or
// in the world-spanning overlay (cross-item arrows) — no reliance on ancestors.

export interface Pt {
  x: number;
  y: number;
}

/** A hand-drawn arrow from one point to another: a shaft that draws on, then a
 *  small head that pops in. Coordinates are in the parent <svg> user space. */
export function DrawnArrow({
  from,
  to,
  play,
  color = "var(--fig-ink)",
  label,
  dur = 620,
  width = 2.5,
}: {
  from: Pt;
  to: Pt;
  play: boolean;
  color?: string;
  label?: string;
  dur?: number;
  width?: number;
}) {
  const ang = Math.atan2(to.y - from.y, to.x - from.x);
  // Stop the shaft a touch short so the arrowhead caps it cleanly.
  const ex = to.x - Math.cos(ang) * 9;
  const ey = to.y - Math.sin(ang) * 9;
  const shaftLen = Math.max(1, Math.hypot(ex - from.x, ey - from.y));
  const head = 14;
  const headPath =
    `M ${to.x} ${to.y} L ${to.x - Math.cos(ang - 0.42) * head} ${to.y - Math.sin(ang - 0.42) * head} ` +
    `M ${to.x} ${to.y} L ${to.x - Math.cos(ang + 0.42) * head} ${to.y - Math.sin(ang + 0.42) * head}`;
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };

  return (
    <g>
      <line
        x1={from.x}
        y1={from.y}
        x2={ex}
        y2={ey}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        style={{
          strokeDasharray: shaftLen,
          strokeDashoffset: play ? 0 : shaftLen,
          transition: `stroke-dashoffset ${dur}ms ease`,
        }}
      />
      <path
        d={headPath}
        stroke={color}
        strokeWidth={width}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          opacity: play ? 1 : 0,
          transition: `opacity 180ms ease ${Math.round(dur * 0.66)}ms`,
        }}
      />
      {label && (
        <text
          x={mid.x}
          y={mid.y - 6}
          textAnchor="middle"
          fill="var(--fig-muted)"
          style={{
            fontFamily: "var(--fig-font)",
            fontSize: 18,
            opacity: play ? 1 : 0,
            transition: `opacity 220ms ease ${Math.round(dur * 0.7)}ms`,
            paintOrder: "stroke",
            stroke: "var(--fig-paper)",
            strokeWidth: 4,
          }}
        >
          {label}
        </text>
      )}
    </g>
  );
}

/** A cross-item connector: an elbow that routes out to the right margin and back,
 *  so it stays legible no matter how close the two blocks are (a straight arrow
 *  between adjacent blocks is cramped). Draws itself on, head pointing left into
 *  the target's right edge. `from`/`to` are the right-centre of each block. */
export function DrawnElbow({
  from,
  to,
  play,
  label,
  color = "var(--fig-ink)",
  dur = 700,
}: {
  from: Pt;
  to: Pt;
  play: boolean;
  label?: string;
  color?: string;
  dur?: number;
}) {
  const margin = 48;
  const xR = Math.max(from.x, to.x) + margin;
  const head = 13;
  const tipX = to.x + 2; // tip just off the block's right edge
  const d = `M ${from.x} ${from.y} L ${xR} ${from.y} L ${xR} ${to.y} L ${tipX} ${to.y}`;
  const len = xR - from.x + Math.abs(to.y - from.y) + (xR - tipX) + 1;
  // Head points left (the last leg approaches from the right).
  const headPath =
    `M ${tipX} ${to.y} L ${tipX + Math.cos(0.42) * head} ${to.y - Math.sin(0.42) * head} ` +
    `M ${tipX} ${to.y} L ${tipX + Math.cos(0.42) * head} ${to.y + Math.sin(0.42) * head}`;
  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          strokeDasharray: len,
          strokeDashoffset: play ? 0 : len,
          transition: `stroke-dashoffset ${dur}ms ease`,
        }}
      />
      <path
        d={headPath}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          opacity: play ? 1 : 0,
          transition: `opacity 180ms ease ${Math.round(dur * 0.7)}ms`,
        }}
      />
      {label && (
        <text
          x={xR + 8}
          y={(from.y + to.y) / 2}
          dominantBaseline="middle"
          fill="var(--fig-muted)"
          style={{
            fontFamily: "var(--fig-font)",
            fontSize: 18,
            opacity: play ? 1 : 0,
            transition: `opacity 220ms ease ${Math.round(dur * 0.75)}ms`,
            paintOrder: "stroke",
            stroke: "var(--fig-paper)",
            strokeWidth: 4,
          }}
        >
          {label}
        </text>
      )}
    </g>
  );
}

/** A straight stroke that draws itself — used by sketches (number line, axes…). */
export function DrawnLine({
  from,
  to,
  play,
  color = "var(--fig-ink)",
  width = 2.5,
  dur = 520,
  delay = 0,
  dash,
}: {
  from: Pt;
  to: Pt;
  play: boolean;
  color?: string;
  width?: number;
  dur?: number;
  delay?: number;
  dash?: string;
}) {
  const len = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y));
  return (
    <line
      x1={from.x}
      y1={from.y}
      x2={to.x}
      y2={to.y}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={dash ?? len}
      style={
        dash
          ? { opacity: play ? 1 : 0, transition: `opacity ${dur}ms ease ${delay}ms` }
          : {
              strokeDashoffset: play ? 0 : len,
              transition: `stroke-dashoffset ${dur}ms ease ${delay}ms`,
            }
      }
    />
  );
}
