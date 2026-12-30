// The AI whiteboard's "lesson DSL" — a small, closed set of teaching primitives
// the model emits via a schema-forced generation (mirrors the submit_quiz
// pattern in src/app/api/quiz/generate/route.ts). The handwritten Figboard
// (src/components/whiteboard/figboard/) renders each op — custom DOM/CSS/SVG,
// no canvas library — so the model never touches layout or coordinates.
//
// Shared by the generation pipeline (server) and the renderer (client).

import type { TutorConfig } from "@/lib/tutor";

export type LessonTone = "info" | "warn" | "key";

/** Curated diagram glyphs — the model picks from a known set rather than
 *  describing arbitrary geometry the interpreter couldn't draw reliably. */
export type SketchKind =
  | "number-line"
  | "axes"
  | "right-triangle"
  | "fraction-bar"
  | "bracket";

/** A node-and-arrow diagram — the board's main "visual representation" tool.
 *  flow-right = pipeline, flow-down = sequence, cycle = loop. */
export type DiagramLayout = "flow-down" | "flow-right" | "cycle";
export interface DiagramNode {
  id: string;
  label: string;
  /** Optional lucide icon name (rendered via Iconify), e.g. "sun", "droplet". */
  icon?: string;
}
export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
}

/**
 * One teaching step on the board. Ops are emitted in the order they should
 * appear top-to-bottom; the interpreter owns all layout. An optional `ref`
 * lets a later `arrow`/relation point back at an earlier op's shape.
 *
 * `say` is the op's SPOKEN twin: one short conversational sentence the voice
 * tutor utters while this exact part writes itself on the board. Generated in
 * the same model call as the board, so words and writing can never drift —
 * the agent walks through the ops speaking each `say` and cueing the reveal.
 */
export type LessonOp = (
  | { op: "title"; ref?: string; text: string }
  | { op: "step"; ref?: string; index: number; heading: string; body: string }
  | { op: "formula"; ref?: string; latex: string }
  | { op: "note"; ref?: string; text: string; tone?: LessonTone }
  | { op: "arrow"; ref?: string; fromRef: string; toRef: string; label?: string }
  | { op: "box"; ref?: string; label: string }
  | { op: "sketch"; ref?: string; kind: SketchKind; caption?: string }
  | {
      op: "diagram";
      ref?: string;
      layout: DiagramLayout;
      nodes: DiagramNode[];
      edges: DiagramEdge[];
      caption?: string;
    }
  | { op: "icon"; ref?: string; name: string; caption?: string }
  | { op: "mermaid"; ref?: string; code: string; caption?: string }
) & { say?: string };

export interface DrawLessonResult {
  title: string;
  ops: LessonOp[];
}

/**
 * Forced-tool schema. JSON Schema can't express a clean discriminated union, so
 * (like submit_quiz) we use one flat property bag keyed by `op` and discriminate
 * in the interpreter. Keep the op set small so the model stays reliable.
 */
export const DRAW_LESSON_TOOL = {
  name: "draw_lesson",
  description:
    "Return a compact, ordered teaching lesson to render on a whiteboard. " +
    "Emit ops in the exact order they should appear, top to bottom. Do NOT " +
    "include coordinates or sizes — the board lays everything out.",
  input_schema: {
    type: "object" as const,
    properties: {
      title: { type: "string", description: "Short lesson title (a few words)." },
      ops: {
        type: "array",
        description: "The ordered teaching steps.",
        items: {
          type: "object",
          properties: {
            op: {
              type: "string",
              enum: [
                "title",
                "step",
                "formula",
                "note",
                "arrow",
                "box",
                "sketch",
                "diagram",
                "icon",
                "mermaid",
              ],
            },
            ref: {
              type: "string",
              description: "Optional short id so an arrow can reference this op later.",
            },
            say: {
              type: "string",
              description:
                "REQUIRED for every op except 'arrow': ONE short conversational spoken " +
                "sentence (max ~25 words) the tutor says out loud while this exact part " +
                "is written on the board. Same language and tone as the board. Never " +
                "mention positions (top/left) or the board itself — just teach the part.",
            },
            // title / note
            text: { type: "string", description: "Text for a title or note op." },
            tone: {
              type: "string",
              enum: ["info", "warn", "key"],
              description: "note only — 'key' for the crucial idea, 'warn' for a pitfall.",
            },
            // step
            index: { type: "integer", description: "step only — 1-based step number." },
            heading: { type: "string", description: "step only — short step heading." },
            body: { type: "string", description: "step only — one or two short sentences." },
            // formula
            latex: {
              type: "string",
              description: "formula only — the equation as plain text (e.g. 'a^2 + b^2 = c^2').",
            },
            // arrow
            fromRef: { type: "string", description: "arrow only — ref of the source op." },
            toRef: { type: "string", description: "arrow only — ref of the target op." },
            // box (section divider) + arrow share `label`
            label: {
              type: "string",
              description: "box label (e.g. 'Given', 'Find', 'Solution') or an arrow's caption.",
            },
            // sketch
            kind: {
              type: "string",
              enum: ["number-line", "axes", "right-triangle", "fraction-bar", "bracket"],
              description: "sketch only — which diagram glyph to draw.",
            },
            caption: {
              type: "string",
              description: "sketch/diagram/icon only — short caption under the visual.",
            },
            name: {
              type: "string",
              description:
                "icon only — an Iconify name: 'flat-color-icons:database', 'fluent-color:bot-24', 'logos:react', or a lucide name like 'droplet'.",
            },
            code: {
              type: "string",
              description:
                "mermaid only — a SMALL, valid Mermaid diagram (≤ ~12 lines; " +
                "sequenceDiagram, stateDiagram-v2, classDiagram, erDiagram, timeline " +
                "or flowchart). No init/theme directives, no click handlers.",
            },
            // diagram (the main visual tool)
            layout: {
              type: "string",
              enum: ["flow-down", "flow-right", "cycle"],
              description:
                "diagram only — 'flow-right' for a pipeline, 'flow-down' for a sequence, 'cycle' for a loop.",
            },
            nodes: {
              type: "array",
              description: "diagram only — the labelled boxes.",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", description: "short node id, referenced by edges." },
                  label: { type: "string", description: "a few words shown in the box." },
                  icon: {
                    type: "string",
                    description:
                      "optional Iconify icon — renders the node as a labelled figure. Colour sets look best: 'flat-color-icons:database', 'fluent-color:cloud-24', 'logos:react'; or a lucide name like 'droplet'.",
                  },
                },
                required: ["id", "label"],
              },
            },
            edges: {
              type: "array",
              description: "diagram only — arrows connecting node ids.",
              items: {
                type: "object",
                properties: {
                  from: { type: "string" },
                  to: { type: "string" },
                  label: { type: "string", description: "short label on the arrow (optional)." },
                },
                required: ["from", "to"],
              },
            },
          },
          required: ["op"],
        },
      },
    },
    required: ["title", "ops"],
  },
};

const LOCALE_DIRECTIVE: Record<TutorConfig["locale"], string> = {
  "en-US": "Write the board in English.",
  "fr-FR": "Rédige le tableau en français (France), vocabulaire naturel et standard.",
  "fr-CA": "Rédige le tableau en français québécois.",
};

/**
 * System prompt for the board generator, built from the classeur's tutor
 * persona so the board "speaks" in the same name/voice/language as the voice
 * tutor (mirrors buildTutorSystem in src/lib/tutor.ts).
 */
export function buildLessonSystem(
  t: TutorConfig,
  setName?: string | null,
  opts: { grounded?: boolean; hasImage?: boolean; existingBoard?: string | null } = {}
): string {
  const name = t.name?.trim() || "Tutoria";
  return [
    `You are ${name}, a tutor who teaches on a whiteboard${
      setName ? ` for "${setName}"` : ""
    }.`,
    "Produce a clear, visual, step-by-step lesson by calling the draw_lesson tool — never plain prose.",
    opts.existingBoard
      ? "CONTINUE THE BOARD: the whiteboard already shows the content below. Produce ONLY the NEW section that answers the latest request — like a teacher adding to the same board, not starting over. Begin your ops with ONE `title` op naming the new section (short, distinct from existing headings). Do NOT repeat, rephrase or re-draw anything already on the board; refer to it in `say` if helpful. Keep the section compact (3-6 ops).\n--- ALREADY ON THE BOARD ---\n" +
        opts.existingBoard +
        "\n--- END OF BOARD ---"
      : "",
    opts.hasImage
      ? "An image or PDF of the student's material is attached: read the EXACT content shown and teach precisely that — re-expressed as a clear visual diagram."
      : "",
    opts.grounded
      ? "Ground every factual claim in the provided context from the student's materials; cite a source inline as [n] inside a note or step when you use it."
      : "",
    LOCALE_DIRECTIVE[t.locale] ?? LOCALE_DIRECTIVE["en-US"],
    "Teach VISUALLY — like a tutor drawing on a whiteboard, NOT writing an essay. A good board can be understood at a glance.",
    "- Whenever the content is a process, pipeline, sequence, comparison, cause→effect or cycle — and ALWAYS when the student asks for a diagram / schéma / visual — make a `diagram` op the centrepiece: labelled `nodes` (boxes) joined by `edges` (arrows). Use layout 'flow-right' for a pipeline, 'flow-down' for a sequence, 'cycle' for a loop, and give an edge a very short `label` (1–2 words, or none) when it clarifies the link. Build the actual relationships — don't just list the steps as text.",
    "- Keep each `diagram` to roughly 4–7 nodes with SHORT labels (1–4 words each). If a pipeline has many stages, prefer 'flow-down', or split it into two smaller diagrams rather than one cramped row.",
    "- Make diagram nodes look like an ARCHITECTURE/concept diagram: give most nodes an `icon`, which renders as a labelled FIGURE — a picture with its caption beneath, no box — connected by the arrows. Prefer COLOURFUL Iconify names (use the exact name): person → 'flat-color-icons:businessman' or 'fluent-color:person-24'; front-end/UI → 'logos:react' or 'flat-color-icons:template'; database → 'flat-color-icons:database' or 'logos:postgresql'; cloud → 'fluent-color:cloud-24'; AI / voice agent → 'fluent-color:bot-24' or 'logos:openai-icon'; phone/app → 'fluent-color:phone-24'; document → 'flat-color-icons:document'; backend/service → 'flat-color-icons:services' or 'flat-color-icons:data-configuration'; search → 'flat-color-icons:search'; web/network → 'flat-color-icons:globe' or 'fluent-color:globe-24'; process → 'flat-color-icons:workflow' or 'flat-color-icons:flow-chart'; idea → 'flat-color-icons:idea'; code → 'flat-color-icons:command-line' or 'logos:nodejs-icon'.",
    "- For a plain line symbol (science, nature, maths) use a lucide name instead, e.g. 'lucide:droplet', 'lucide:leaf', 'lucide:zap', 'lucide:atom', 'lucide:sun', 'lucide:flame', 'lucide:dna', 'lucide:thermometer', 'lucide:git-branch', 'lucide:sigma'. Use an icon whenever it pictures the node better than words.",
    "- Lead with the diagram(s), then keep words to a minimum: a short `title` and at most one or two `note`s for the key idea (tone 'key') or a pitfall (tone 'warn'). Do NOT also restate the diagram as a long list of `step` ops.",
    "- Reach for `step` only for genuinely sequential reasoning not already shown in a diagram; `box` only as a section divider (e.g. 'Given', 'Find', 'Solution').",
    "- Put equations in `formula` ops in plain linear notation a student would type — e.g. \"(2x)/2 = 4/2\", \"x^2\", \"sqrt(2)\". Never use LaTeX commands (no \\frac, \\sqrt, no $ … $): they are shown verbatim, not rendered.",
    "- Add a `sketch` (number line, axes, right triangle, fraction bar, bracket) when a quick glyph helps.",
    "- When the structure is genuinely RICHER than boxes-and-arrows — an exchange over time (sequenceDiagram), a state machine (stateDiagram-v2), a schema (classDiagram/erDiagram), a chronology (timeline) — use a `mermaid` op: `code` = a SMALL valid Mermaid diagram (≤ ~12 lines, short labels, no init/theme directives), plus a one-line `caption`. Use it only when it clearly beats the native `diagram`; never for a simple pipeline or cycle.",
    "Prefer one clear diagram over ten lines of text.",
    "NARRATION: give EVERY op (except `arrow`) a `say` — one natural spoken sentence (max ~25 words) walking the student through that exact part, in the same language as the board. The voice reads each `say` aloud precisely while its part is being written, so make it teach the part conversationally (no 'as you can see', no positions, no meta-talk about the board).",
  ]
    .filter(Boolean)
    .join("\n");
}
