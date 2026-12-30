import { after, NextResponse } from "next/server";
import { llmObject } from "@/lib/llm";
import { observedTrace } from "@/lib/observability/trace";
import { getLangfuseSpanProcessor } from "@/instrumentation";
import { resolveTitleAccess } from "@/lib/titles/access";
import { recordUsage } from "@/lib/titles/usage";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Forced tool so the model returns a valid, schema-checked quiz object
// (no fragile JSON parsing, no truncated-prose failures).
const QUIZ_TOOL = {
  name: "submit_quiz",
  description: "Return the generated quiz questions, grounded in the passages.",
  input_schema: {
    type: "object" as const,
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["mcq", "short"] },
            prompt: { type: "string" },
            options: {
              type: "array",
              items: { type: "string" },
              description: "Exactly 4 options — required for mcq.",
            },
            answerIndex: {
              type: "integer",
              description: "0-based index of the correct option (mcq only).",
            },
            answer: { type: "string", description: "Model answer (short only)." },
            explanation: { type: "string" },
            sourcePage: { type: "integer" },
          },
          required: ["type", "prompt", "explanation", "sourcePage"],
        },
      },
    },
    required: ["questions"],
  },
};

/**
 * Generate a quiz grounded in a document/study set.
 * POST { studySetId, documentId?, difficulty, count } -> { quizId, questions }
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { studySetId, documentId, difficulty = "medium", count = 5 } =
    await req.json();

  // A reader who activated a publisher's title quizzes on the PUBLISHER's
  // chunks; a student quizzes on their own. Resolve once, use everywhere below.
  const access = studySetId ? await resolveTitleAccess(user.id, studySetId) : null;
  if (studySetId && !access)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  const ownerId = access?.ownerId ?? user.id;
  if (studySetId) recordUsage({ kind: "quiz", studySetId, ownerId, userId: user.id, meta: { count: Number(count) } });

  // Pull representative chunks spread across the source (cover it, not just top-k).
  const admin = createAdminClient();
  let q = admin
    .from("chunks")
    .select("content,page,section,document_id")
    .eq("user_id", ownerId)
    .order("page", { ascending: true })
    .limit(60);
  if (documentId) {
    q = q.eq("document_id", documentId);
  } else if (studySetId) {
    // Scope to the classeur. Without this the query filtered on user_id alone,
    // so a quiz requested for a Biology classeur was happily generated from the
    // student's History documents — studySetId was read from the body and then
    // never used.
    const { data: docs } = await admin
      .from("documents")
      .select("id")
      .eq("user_id", ownerId)
      .eq("study_set_id", studySetId);
    const ids = (docs ?? []).map((d) => d.id);
    if (!ids.length)
      return NextResponse.json({ error: "no indexed content" }, { status: 400 });
    q = q.in("document_id", ids);
  }
  const { data: chunks } = await q;
  if (!chunks?.length)
    return NextResponse.json({ error: "no indexed content" }, { status: 400 });

  // Spread chunks across the whole document.
  const step = Math.max(1, Math.floor(chunks.length / Math.max(14, Number(count))));
  const sample = chunks.filter((_, i) => i % step === 0).slice(0, Math.max(14, Number(count)));

  // Generate in small PARALLEL batches (≤6 each) so no single response can be
  // truncated by max_tokens, regardless of how dense the source is. Each batch
  // draws from a different slice of the document to keep questions varied.
  const batchSizes: number[] = [];
  for (let r = Number(count); r > 0; r -= 6) batchSizes.push(Math.min(6, r));
  const perBatch = Math.ceil(sample.length / batchSizes.length);

  // One trace per quiz, so its N parallel model calls group under a single
  // named parent (local dashboard + Langfuse) instead of arriving untagged.
  const batches = await observedTrace(
    "quiz",
    () =>
      Promise.all(
        batchSizes.map((n, bi) => {
      const slice = sample.slice(bi * perBatch, (bi + 1) * perBatch);
      const used = slice.length ? slice : sample;
      // 1-indexed, matching every other context block in the app (retrieve.ts,
      // whiteboard-generate.ts) and the renderer, which resolves a marker [n] as
      // citations[n - 1]. This was the one 0-indexed site — a latent off-by-one
      // the moment quiz output reaches that renderer.
      const context = used
        .map((c, i) => `[${i + 1}] (p.${c.page}) ${c.content}`)
        .join("\n\n");
      return llmObject<{ questions?: Record<string, unknown>[] }>({
        schema: QUIZ_TOOL.input_schema,
        system:
          `Create a ${difficulty} quiz of exactly ${n} questions from the passages below. ` +
          "Mix 'mcq' (4 options + answerIndex) and 'short' (answer). Every question MUST be " +
          "answerable from the passages; set sourcePage to the page the answer comes from.",
        prompt: context,
        maxTokens: Math.min(4000, 500 + n * 340),
        op: "quiz",
      })
            .then((out) => out.questions ?? [])
            .catch((e) => {
              // A dropped batch is survivable; a silent one hides real misconfig
              // (bad provider/key) behind a vague "generation failed".
              console.error("quiz batch failed:", e);
              return [] as Record<string, unknown>[];
            });
        })
      ),
    { userId: user.id, sessionId: studySetId ?? undefined, input: { difficulty, count } }
  );
  after(async () => {
    try {
      await getLangfuseSpanProcessor()?.forceFlush();
    } catch {
      /* flush is best-effort — never fail a succeeded request */
    }
  });

  const questions = batches.flat().slice(0, Number(count));
  if (!questions.length)
    return NextResponse.json({ error: "generation failed" }, { status: 502 });

  // Persist quiz + questions.
  const { data: quiz } = await admin
    .from("quizzes")
    .insert({
      user_id: user.id,
      study_set_id: studySetId,
      document_id: documentId ?? sample[0].document_id,
      difficulty,
      title: "Practice set",
    })
    .select("id")
    .single();

  if (quiz) {
    await admin.from("quiz_questions").insert(
      questions.map((qq) => ({
        quiz_id: quiz.id,
        type: qq.type,
        prompt: qq.prompt,
        options: qq.options ?? null,
        answer:
          qq.type === "mcq" ? String(qq.answerIndex ?? "") : String(qq.answer ?? ""),
        source_document_id: documentId ?? sample[0].document_id,
        source_page: qq.sourcePage ?? null,
        explanation: qq.explanation,
      }))
    );
  }

  return NextResponse.json({ quizId: quiz?.id, questions });
}
