import { after, NextResponse } from "next/server";
import { retrieve, buildContext } from "@/lib/rag/retrieve";
import { observedTrace } from "@/lib/observability/trace";
import { getLangfuseSpanProcessor } from "@/instrumentation";
import { retrievalOwnerFor } from "@/lib/titles/access";
import { recordUsage } from "@/lib/titles/usage";

/**
 * Internal retrieval endpoint for the LiveKit voice agent (in /agent).
 * Keeps the RAG pipeline in one place (TypeScript) instead of re-implementing
 * it in Python. Protected by a shared secret, not user cookies.
 *
 * POST { userId, query, history?, studySetId? }  header: x-agent-secret
 *   -> { context, citations, degraded }
 */
export async function POST(req: Request) {
  if (req.headers.get("x-agent-secret") !== process.env.AGENT_SECRET) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const { userId, query, history = [], studySetId = null } = await req.json();
  if (!userId || !query)
    return NextResponse.json({ error: "userId and query required" }, { status: 400 });

  // The voice tutor is the headline feature and this was its least observable
  // route: its query-transform and embed calls landed in the ring with no
  // traceId, no user and no session, and its Langfuse spans could be lost when
  // the process idled. Guarded early-returns stay OUTSIDE the wrapper so we
  // never trace a rejected request.
  // The agent passes the READER's identity. On a publisher's title the chunks
  // belong to the publisher, so retrieve as the title owner — after checking the
  // reader actually activated a copy.
  const ownerId = await retrievalOwnerFor(userId, studySetId);
  if (!ownerId) return NextResponse.json({ error: "not found" }, { status: 404 });
  // A voice question reached retrieval — billable usage on this title.
  if (studySetId) recordUsage({ kind: "search", studySetId, ownerId, userId, meta: { source: "voice" } });

  const { chunks, degraded } = await observedTrace(
    "search",
    () => retrieve(query, ownerId, history, 6, studySetId),
    { userId, sessionId: studySetId ?? undefined, input: { query } }
  );
  after(async () => {
    try {
      await getLangfuseSpanProcessor()?.forceFlush();
    } catch {
      /* flush is best-effort — never fail a succeeded request */
    }
  });

  // `degraded` lets the voice agent distinguish "your materials don't cover
  // this" from "I couldn't search them just now" — it used to speak the former
  // for both, so an embeddings quota error was reported to the student as a
  // fact about their own documents.
  return NextResponse.json({ ...buildContext(chunks), degraded });
}
