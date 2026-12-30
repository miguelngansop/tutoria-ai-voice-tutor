// Core whiteboard-lesson generation, shared by the two callers that need it:
//   • /api/whiteboard/generate — the studio (user-authed, may pass a doc/photo/PDF)
//   • /api/agent/draw          — the live voice agent (secret-authed, topic only)
// Keeping it here means both surfaces ground + prompt + call the LLM identically;
// the board only ever renders one DSL (src/components/whiteboard/apply-lesson.ts).
//
// SERVER ONLY — imports the LLM registry and the service-role Supabase client.

import { llmObject, fastProvider, LlmMediaUnsupportedError, type LlmMedia } from "@/lib/llm";
import { createAdminClient } from "@/lib/supabase/admin";
import { retrieve, buildContext } from "@/lib/rag/retrieve";
import { tutorFromRow } from "@/lib/tutor";
import {
  DRAW_LESSON_TOOL,
  buildLessonSystem,
  type DrawLessonResult,
  type LessonOp,
} from "@/lib/whiteboard";
import type { Citation } from "@/lib/types";
import { validateLesson, repairInstruction, type DroppedOp } from "@/lib/whiteboard-schema";

/** The `study_sets` columns the lesson needs: the classeur name + tutor persona.
 *  Loaded by the caller under its own auth (RLS cookie or admin) and passed in. */
export type LessonPersona =
  | {
      name?: string | null;
      tutor_name?: string | null;
      tutor_locale?: string | null;
      tutor_tone?: string | null;
      tutor_voice_id?: string | null;
    }
  | null
  | undefined;

export interface GenerateLessonInput {
  /** The caller — kept for observability and authorship. */
  userId: string;
  /** Whose CONTENT to ground in. A reader on a publisher's title must ground in
   *  the publisher's chunks, not their own (they have none). Resolved by
   *  resolveTitleAccess() in the route; defaults to the caller for a student's
   *  own classeur. */
  ownerId?: string;
  studySetId?: string | null;
  /** Ground in one specific document's chunks instead of hybrid retrieval. */
  documentId?: string | null;
  /** What to teach. Falls back to "explain the worked example" when empty. */
  prompt?: string;
  /** A `data:…;base64,…` URL of a photo or PDF of the exercise (Claude vision). */
  media?: string | null;
  /** Plain-text outline of what's ALREADY on the board (agent `_board_text`).
   *  When set, the model produces a NEW SECTION continuing that board instead
   *  of a standalone lesson — the in-session continuity behaviour. */
  existingBoard?: string | null;
  /** The classeur persona row, loaded by the caller. */
  set?: LessonPersona;
}

export type GenerateLessonResult =
  | { ok: true; title: string; ops: LessonOp[]; citations: Citation[] }
  | { ok: false; status: 400 | 502; error: string };

/**
 * Ground a lesson (document chunks, hybrid RAG, or an attached photo/PDF), then
 * ask Claude — via the forced `draw_lesson` tool — for the board DSL. Returns a
 * discriminated result so HTTP callers can map cleanly to 400 / 502.
 */
export async function generateLesson(
  input: GenerateLessonInput
): Promise<GenerateLessonResult> {
  const { userId, studySetId = null, documentId = null, set = null } = input;
  const owner = input.ownerId ?? userId;
  const ask = (input.prompt ?? "").trim();
  const mediaBlock = parseDataUrl(input.media ?? null);

  if (!ask && !documentId && !mediaBlock)
    return { ok: false, status: 400, error: "Give the board something to explain." };

  // ---- Ground the lesson ----------------------------------------------------
  let context = "";
  let citations: Citation[] = [];
  const query = ask || "Explain the main worked example or exercise, step by step.";

  if (documentId) {
    // Document picked explicitly → ground in that document's own chunks, spread
    // across its pages (mirrors the sampling in /api/quiz/generate).
    const admin = createAdminClient();
    const [{ data: doc }, { data: rows }] = await Promise.all([
      admin
        .from("documents")
        .select("title")
        .eq("id", documentId)
        .eq("user_id", owner)
        .maybeSingle(),
      admin
        .from("chunks")
        .select("content,page,section")
        .eq("user_id", owner)
        .eq("document_id", documentId)
        .order("page", { ascending: true })
        .limit(60),
    ]);
    const title = doc?.title ?? "Document";
    const all = rows ?? [];
    const step = Math.max(1, Math.floor(all.length / 16));
    const sample = all.filter((_, i) => i % step === 0).slice(0, 16);
    context = sample
      .map((c, i) => `[${i + 1}] (${title}, p.${c.page} — ${c.section})\n${c.content}`)
      .join("\n\n");
    citations = sample.map((c) => ({ doc: title, page: c.page }));
  } else if (!mediaBlock) {
    // No document and no media → hybrid RAG retrieval scoped to the classeur.
    const { chunks } = await retrieve(query, owner, [], 8, studySetId);
    const built = buildContext(chunks);
    context = built.context;
    citations = built.citations;
  }

  // ---- Build the prompt (with the exercise photo/PDF when provided) ---------
  const userText =
    (context ? `Context from the student's materials:\n\n${context}\n\n---\n` : "") +
    (ask ? `Task: ${ask}` : "Task: Teach the exercise shown, step by step.");

  const system = buildLessonSystem(tutorFromRow(set), set?.name, {
    grounded: !!context,
    hasImage: !!mediaBlock,
    existingBoard: input.existingBoard ?? null,
  });
  // The live board is latency-critical — a student is watching it write. Use the
  // fast provider (DeepSeek if keyed: ~6× quicker than the dev bridge). Media
  // boards need a vision provider, so keep the configured one there.
  const provider = mediaBlock ? undefined : fastProvider();

  const draw = (prompt: string, op: string) =>
    llmObject<DrawLessonResult>({
      schema: DRAW_LESSON_TOOL.input_schema,
      system,
      prompt,
      media: mediaBlock,
      maxTokens: 4096,
      provider,
      op,
    });

  let out: DrawLessonResult | undefined;
  try {
    out = await draw(userText, "draw");
  } catch (err) {
    if (err instanceof LlmMediaUnsupportedError)
      return { ok: false, status: 400, error: err.message };
    console.error("lesson generation failed:", err);
    return { ok: false, status: 502, error: "generation failed" };
  }

  // Validate SHAPE, not just op name. generateObject only guarantees the output
  // parses as JSON — the schema is a hint the model may ignore, and
  // @ai-sdk/deepseek strips it entirely — so an op like {op:"title"} with no
  // `text` used to sail through and crash the renderer mid-session. Broken ops
  // are dropped individually: 4 good ops out of 5 is a lesson, not a failure.
  let { title, ops, dropped } = validateLesson(out);

  // Only an EMPTY board is worth a second model call. A partial board ships as
  // is, so the happy path stays exactly one call and p50 is unchanged; the
  // repair turn costs latency only on requests that today return nothing at all.
  if (!ops.length) {
    const repair = repairInstruction(dropped);
    if (repair) {
      try {
        const fixed = await draw(`${userText}\n\n${repair}`, "draw.repair");
        const v = validateLesson(fixed);
        if (v.ops.length) ({ title, ops, dropped } = v);
      } catch (err) {
        console.error("lesson repair failed:", err);
      }
    }
  }

  if (dropped.length) reportDropped(dropped, ops.length);
  if (!ops.length) return { ok: false, status: 502, error: "generation failed" };

  return { ok: true, title, ops, citations };
}

/** Surface DSL violations so the real per-kind violation rate is knowable (it
 *  never was: nothing validated shape). Metadata only — op kinds and schema
 *  reasons, never the student's topic — matching the telemetry invariant the
 *  agent worker follows. Best-effort: logging must never fail a generation. */
function reportDropped(dropped: DroppedOp[], kept: number): void {
  try {
    const byKind: Record<string, number> = {};
    for (const d of dropped) byKind[d.kind] = (byKind[d.kind] ?? 0) + 1;
    console.warn(
      `[lesson] dropped ${dropped.length} unusable op(s), kept ${kept}:`,
      JSON.stringify({ byKind, reasons: dropped.map((d) => `ops[${d.index}] ${d.reasons[0]}`) })
    );
  } catch {
    /* best-effort */
  }
}

/** Split a `data:…;base64,…` URL into an LLM image or PDF media block. */
function parseDataUrl(url: string | null): LlmMedia | null {
  if (!url) return null;
  const img = /^data:(image\/(?:png|jpeg|gif|webp));base64,(.+)$/.exec(url);
  if (img) return { kind: "image", mediaType: img[1], data: img[2] };
  const pdf = /^data:application\/pdf;base64,(.+)$/.exec(url);
  if (pdf) return { kind: "pdf", data: pdf[1] };
  return null;
}
