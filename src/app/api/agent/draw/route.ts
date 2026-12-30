import { after, NextResponse } from "next/server";
import { generateLesson } from "@/lib/whiteboard-generate";
import { observedTrace } from "@/lib/observability/trace";
import { getLangfuseSpanProcessor } from "@/instrumentation";
import { resolveTitleAccess } from "@/lib/titles/access";
import { recordUsage } from "@/lib/titles/usage";

/**
 * Internal "draw on the board" endpoint for the LiveKit voice agent (in /agent).
 * The agent's draw_on_board tool calls this with a topic; we generate the same
 * lesson DSL the studio uses (src/lib/whiteboard-generate.ts) and hand the ops
 * back, which the agent then streams to the browser over a LiveKit data channel.
 * Protected by a shared secret, not user cookies (mirrors /api/agent/retrieve).
 *
 * POST { userId, studySetId?, topic }  header: x-agent-secret
 *   -> { title, ops, citations }
 */
export async function POST(req: Request) {
  if (req.headers.get("x-agent-secret") !== process.env.AGENT_SECRET) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { userId, studySetId = null, topic = "", existingBoard = null } = await req.json();
  if (!userId)
    return NextResponse.json({ error: "userId required" }, { status: 400 });

  // Who may use this title, and whose content it is. The agent passes the
  // READER's identity; on a publisher's title the reader owns no chunks, so the
  // board must ground in the title owner's. (This used to filter the set by
  // user_id = reader, which returned nothing for any activated title.)
  const access = studySetId ? await resolveTitleAccess(userId, studySetId) : null;
  if (studySetId && !access)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  const set = access?.set ?? null;
  const ownerId = access?.ownerId ?? userId;
  if (studySetId) recordUsage({ kind: "board", studySetId, ownerId, userId, meta: { source: "voice" } });

  // One observability trace per board = the draw + its retrieval (query-transform
  // + embed) grouped (local dashboard + Langfuse), tagged with the user/session.
  const result = await observedTrace(
    "draw",
    () => generateLesson({ userId, ownerId, studySetId, prompt: topic, existingBoard, set }),
    { userId, sessionId: studySetId ?? undefined, input: { topic, append: !!existingBoard } }
  );
  // Flush spans after the response so nothing is lost if the process idles/freezes.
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
