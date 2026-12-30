import { NextResponse } from "next/server";
import { recentEvents, summarize } from "@/lib/observability/telemetry";

/**
 * Dev-only observability read API for the /observability dashboard. Serves the
 * in-memory event ring from THIS server process (dev = one process, so it's the
 * live picture; Langfuse is the store of record for prod). Compiles away in prod.
 *
 * GET /api/observability?since=<ms>  ->  { summary, recent }
 */
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production")
    return NextResponse.json({ error: "not found" }, { status: 404 });

  const url = new URL(req.url);
  const sinceParam = Number(url.searchParams.get("since"));
  const since = Number.isFinite(sinceParam) && sinceParam > 0 ? sinceParam : undefined;

  return NextResponse.json(
    { summary: summarize(since), recent: recentEvents(120) },
    { headers: { "cache-control": "no-store" } }
  );
}
