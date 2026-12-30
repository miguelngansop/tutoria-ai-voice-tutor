// The RUNTIME contract for the lesson DSL — the typed boundary between "what the
// model returned" and "what the renderer is allowed to see".
//
// Why this file exists
// --------------------
// The DSL used to be described in three places that could silently diverge: the
// TypeScript union `LessonOp` (compile-time only), the hand-written JSON Schema
// `DRAW_LESSON_TOOL.input_schema` (a hint to the model, enforced by nobody), and
// the `KNOWN_OPS` string set (which checked the op NAME and nothing else).
//
// Nothing checked op SHAPE. `{op:"title"}` with no `text` passed all three, then
// reached `op.text.trim()` in figboard-layout.ts and took down the React tree
// mid-voice-session — while the Python agent kept narrating a board the browser
// no longer had. That is the failure this file closes.
//
// Two schemas, truth flowing ONE direction
// ----------------------------------------
// We deliberately do NOT derive the model-facing schema from this one. The
// model-facing schema stays the flat property bag in whiteboard.ts (chosen for
// model reliability — a discriminated union emits `oneOf`, which degrades
// structured-output quality on several providers, and @ai-sdk/deepseek strips
// the schema entirely). So: emit FLAT to the model, validate STRICT on the way
// back in.
//
// Coerce-and-drop, never reject
// -----------------------------
// A board is a partial-credit artifact: 4 good ops out of 5 is a lesson, not a
// failure. So every op is parsed INDIVIDUALLY — a broken one is dropped and
// reported, the rest ship. This is strictly more permissive than the old
// KNOWN_OPS filter (which dropped by name only), so it can never turn a board
// that renders today into one that doesn't.

import { z } from "zod";
import type { DrawLessonResult, LessonOp } from "@/lib/whiteboard";

/** Trimmed non-empty string — the shape most ops need to render at all. */
const text = z.string().trim().min(1);
/** Optional free text: blank/whitespace collapses to undefined rather than "". */
const optText = z
  .string()
  .trim()
  .transform((s) => (s === "" ? undefined : s))
  .optional();

/** The spoken twin of an op. Never required: an op without `say` still renders,
 *  and the agent falls back to _op_spoken_fallback() for the narration. */
const say = optText;
const ref = optText;

const diagramNode = z.object({
  id: text,
  label: z.string().trim().default(""),
  icon: optText,
});

const diagramEdge = z.object({
  from: text,
  to: text,
  label: optText,
});

// Each variant lists ONLY the fields its renderer actually dereferences. Fields
// the renderer reads unguarded (.trim(), .length) are required; everything the
// renderer already defaults is optional.
const opSchemas = {
  title: z.object({ op: z.literal("title"), ref, say, text }),
  step: z.object({
    op: z.literal("step"),
    ref,
    say,
    // figboard-layout.ts reads .heading.length and .body.length unguarded, so
    // both must exist — but a step with one of the two is still teachable, so
    // default the missing one rather than dropping the op.
    index: z.coerce.number().int().min(0).catch(0),
    heading: z.string().trim().default(""),
    body: z.string().trim().default(""),
  }),
  formula: z.object({ op: z.literal("formula"), ref, say, latex: text }),
  note: z.object({
    op: z.literal("note"),
    ref,
    say,
    text,
    tone: z.enum(["info", "warn", "key"]).catch("info"),
  }),
  arrow: z.object({ op: z.literal("arrow"), ref, say, fromRef: text, toRef: text, label: optText }),
  box: z.object({ op: z.literal("box"), ref, say, label: text }),
  sketch: z.object({
    op: z.literal("sketch"),
    ref,
    say,
    kind: z.enum(["number-line", "axes", "right-triangle", "fraction-bar", "bracket"]),
    caption: optText,
  }),
  diagram: z.object({
    op: z.literal("diagram"),
    ref,
    say,
    layout: z.enum(["flow-down", "flow-right", "cycle"]).catch("flow-down"),
    nodes: z.array(diagramNode).min(1),
    edges: z.array(diagramEdge).default([]),
    caption: optText,
  }),
  icon: z.object({ op: z.literal("icon"), ref, say, name: text, caption: optText }),
  mermaid: z.object({ op: z.literal("mermaid"), ref, say, code: text, caption: optText }),
} as const;

export type OpKind = keyof typeof opSchemas;

/** One op the model produced that could not be rendered, with the reason. Fed to
 *  observability (aggregate violation rates per kind) and to the repair turn. */
export interface DroppedOp {
  /** Index in the model's original ops array — the repair prompt names it. */
  index: number;
  /** The op kind as claimed by the model ("?" when even that was missing). */
  kind: string;
  /** Zod's issue paths, e.g. "heading: expected string". */
  reasons: string[];
}

export interface ValidatedLesson {
  title: string;
  ops: LessonOp[];
  dropped: DroppedOp[];
}

/** Field-level issues, formatted "path: message" for prompts and telemetry. */
function issuesOf(err: z.ZodError): string[] {
  return err.issues.slice(0, 4).map((i) => {
    const path = i.path.join(".");
    return path ? `${path}: ${i.message}` : i.message;
  });
}

/**
 * Validate one model-produced lesson, dropping only the ops that cannot render.
 *
 * Cross-op rules JSON Schema cannot express are applied here too:
 *   • a diagram's edges may only join ids that exist among its own nodes;
 *   • an arrow may only reference refs that some surviving op actually declares
 *     (a dangling arrow points at nothing and paints a stray line).
 * Arrows are not board items, so dropping one does NOT shift the op/item counts
 * the agent's absolute reveal cues depend on.
 */
export function validateLesson(raw: unknown): ValidatedLesson {
  const dropped: DroppedOp[] = [];
  const root = z
    .object({ title: z.string().trim().default(""), ops: z.array(z.unknown()).default([]) })
    .safeParse(raw);

  if (!root.success) return { title: "", ops: [], dropped: [{ index: -1, kind: "<lesson>", reasons: issuesOf(root.error) }] };

  const kept: LessonOp[] = [];
  const declaredRefs = new Set<string>();

  root.data.ops.forEach((candidate, index) => {
    const kind = (candidate as { op?: unknown })?.op;
    const schema = typeof kind === "string" ? opSchemas[kind as OpKind] : undefined;
    if (!schema) {
      dropped.push({
        index,
        kind: typeof kind === "string" ? kind : "?",
        reasons: [`unknown op kind — expected one of ${Object.keys(opSchemas).join(", ")}`],
      });
      return;
    }

    const parsed = schema.safeParse(candidate);
    if (!parsed.success) {
      dropped.push({ index, kind: kind as string, reasons: issuesOf(parsed.error) });
      return;
    }

    const op = parsed.data as LessonOp;

    // A step whose heading AND body both defaulted to empty renders as a blank
    // slot — teach nothing, drop it.
    if (op.op === "step" && !op.heading && !op.body) {
      dropped.push({ index, kind: "step", reasons: ["step has neither heading nor body"] });
      return;
    }

    // Keep only edges whose endpoints exist among this diagram's own nodes.
    if (op.op === "diagram") {
      const ids = new Set(op.nodes.map((n) => n.id));
      const edges = op.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
      if (edges.length !== op.edges.length)
        dropped.push({
          index,
          kind: "diagram.edges",
          reasons: [`${op.edges.length - edges.length} edge(s) referenced a node id not in this diagram`],
        });
      op.edges = edges;
    }

    if (op.ref) declaredRefs.add(op.ref);
    kept.push(op);
  });

  // Second pass: arrows can only be resolved once every ref is known.
  const ops = kept.filter((op, i) => {
    if (op.op !== "arrow") return true;
    const ok = declaredRefs.has(op.fromRef) && declaredRefs.has(op.toRef);
    if (!ok)
      dropped.push({
        index: i,
        kind: "arrow",
        reasons: [`fromRef "${op.fromRef}" / toRef "${op.toRef}" do not both match a declared ref`],
      });
    return ok;
  });

  return { title: root.data.title, ops, dropped };
}

/**
 * A one-shot repair instruction naming exactly what to fix, or null when the
 * board is already clean. Deliberately narrow: it asks for the broken ops only,
 * so the repair turn is small and cannot rewrite the parts that were fine.
 */
export function repairInstruction(dropped: DroppedOp[]): string | null {
  const real = dropped.filter((d) => d.index >= 0);
  if (!real.length) return null;
  return (
    "Your previous board had unusable ops which were removed. Return a corrected " +
    "draw_lesson result containing ONLY replacements for these, in the same order:\n" +
    real.map((d) => `- ops[${d.index}] (op:"${d.kind}") — ${d.reasons.join("; ")}`).join("\n")
  );
}

/** Narrow a validated lesson back to the shared result type. */
export const toLesson = (v: ValidatedLesson): DrawLessonResult => ({ title: v.title, ops: v.ops });
