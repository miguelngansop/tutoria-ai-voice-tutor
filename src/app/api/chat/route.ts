import { after, NextResponse } from "next/server";
import { llmText } from "@/lib/llm";
import { createClient } from "@/lib/supabase/server";
import { retrieve, buildContext } from "@/lib/rag/retrieve";
import { buildTutorSystem, tutorFromRow } from "@/lib/tutor";
import { observedTrace } from "@/lib/observability/trace";
import { getLangfuseSpanProcessor } from "@/instrumentation";
import { resolveTitleAccess } from "@/lib/titles/access";
import { recordUsage } from "@/lib/titles/usage";

/**
 * Text RAG chat — the same retrieval pipeline the voice tutor uses, exposed for
 * the typed fallback on /tutor. De-risks RAG before the realtime layer.
 *
 * POST { message, history?, studySetId? } -> { answer, citations }
 * When studySetId is given, retrieval + persona are scoped to that classeur.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { message, history = [], studySetId = null } = await req.json();
  if (!message) return NextResponse.json({ error: "message required" }, { status: 400 });

  // Who may use this title, and whose content it is: a student on their own
  // classeur, or a reader who activated a copy of a publisher's title. In the
  // second case retrieval must run as the title OWNER — the reader has no chunks.
  const access = studySetId ? await resolveTitleAccess(user.id, studySetId) : null;
  if (studySetId && !access)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  const set = access?.set ?? null;
  const ownerId = access?.ownerId ?? user.id;
  // Billable usage: one text question on this title (the publisher is billed
  // per usage in V1; the reader pays nothing here). Fire-and-forget.
  if (studySetId) recordUsage({ kind: "question", studySetId, ownerId, userId: user.id, meta: { source: "text" } });

  // One observability trace per answer = retrieval (query-transform + embed) +
  // the chat completion, grouped (local + Langfuse) and tagged with user/session.
  const { answer, citations } = await observedTrace("chat", async () => {
    // Retrieval scoped to the active study set (falls back to all docs if none).
    const { chunks, degraded } = await retrieve(message, ownerId, history, 6, studySetId);
    const { context, citations } = buildContext(chunks);
    // Three genuinely different situations, which used to collapse into two:
    //   • context found        → answer grounded, cite it;
    //   • search RAN, no match → say so honestly; it IS a fact about the corpus;
    //   • search FAILED        → never claim to have checked their materials.
    // Before, an empty result always produced the "retrieval is offline" prompt,
    // so a student whose documents genuinely didn't cover the topic was told the
    // system was broken.
    const prompt = context
      ? `Context from the student's materials:\n\n${context}\n\n---\nStudent question: ${message}`
      : degraded
        ? `(Retrieval is unavailable right now — you could NOT search the student's materials. Answer helpfully from general knowledge and do not claim to have checked their documents.)\n\nStudent question: ${message}`
        : `(Their materials were searched and contain nothing on this. Say so briefly, then teach it from general knowledge anyway.)\n\nStudent question: ${message}`;
    const answer = await llmText({
      system: buildTutorSystem(tutorFromRow(set), set?.name),
      prompt,
      maxTokens: 700,
      op: "chat",
    });
    return { answer, citations };
  }, { userId: user.id, sessionId: studySetId ?? undefined, input: { message } });
  after(async () => {
    try {
      await getLangfuseSpanProcessor()?.forceFlush();
    } catch {
      /* flush is best-effort — never fail a succeeded request */
    }
  });
  // Citations follow the retrieval, not the prose. This used to regex the answer
  // for refusal phrasings in EN and FR — a guess that was coupled to a system
  // prompt the app had already stopped using, and that silently missed any other
  // wording or locale. If nothing was retrieved there is nothing to cite, and
  // buildContext already returns [] in that case.
  return NextResponse.json({ answer, citations });
}
