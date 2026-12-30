import { after, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateLesson } from "@/lib/whiteboard-generate";
import { observedTrace } from "@/lib/observability/trace";
import { getLangfuseSpanProcessor } from "@/instrumentation";
import { resolveTitleAccess } from "@/lib/titles/access";
import { recordUsage } from "@/lib/titles/usage";

/**
 * Generate a whiteboard lesson for the studio, grounded in the classeur. The
 * forced-tool generation lives in src/lib/whiteboard-generate.ts (shared with the
 * live voice agent's /api/agent/draw); here we just authenticate, load the
 * classeur persona under the user's own RLS, and pass the request through.
 *
 * POST { studySetId?, documentId?, prompt?, media? } -> { title, ops, citations }
 *   • documentId → ground in that specific document's chunks
 *   • else prompt/studySetId → hybrid RAG retrieval scoped to the classeur
 *   • media (a data URL of a photo or PDF of the exercise) → Claude reads it
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const {
    studySetId = null,
    documentId = null,
    prompt = "",
    media = null,
  }: {
    studySetId?: string | null;
    documentId?: string | null;
    prompt?: string;
    media?: string | null;
  } = await req.json();

  // Who may use this title, and whose content it is. A student owns their
  // classeur; a reader has activated a copy of a publisher's title — in that
  // case the board must ground in the PUBLISHER's chunks, not the reader's.
  const access = studySetId ? await resolveTitleAccess(user.id, studySetId) : null;
  if (studySetId && !access)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  const set = access?.set ?? null;
  const ownerId = access?.ownerId ?? user.id;
  if (studySetId) recordUsage({ kind: "board", studySetId, ownerId, userId: user.id, meta: { source: "studio" } });

  const result = await observedTrace(
    "draw",
    () => generateLesson({ userId: user.id, ownerId, studySetId, documentId, prompt, media, set }),
    { userId: user.id, sessionId: studySetId ?? undefined, input: { prompt, documentId } }
  );
  after(async () => {
    try {
      await getLangfuseSpanProcessor()?.forceFlush();
    } catch {
      /* flush is best-effort — never fail a succeeded request */
    }
  });
  if (!result.ok)
    return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json({
    title: result.title,
    ops: result.ops,
    citations: result.citations,
  });
}
