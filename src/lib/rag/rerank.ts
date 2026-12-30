// Cross-encoder reranking via Cohere rerank-3.5. Called over the fused candidate
// set from hybrid retrieval to push the truly-relevant chunks to the top.
//
// Every fallback here returns `docs.slice(0, topN)`, so the CALLER must hand
// them in already sorted by score — see the sort in retrieve.ts.

import { recordLlm } from "@/lib/observability/telemetry";

export interface Rerankable {
  id: string;
  text: string;
}

/** Cohere bills rerank per SEARCH (one call), not per token. Override the rate
 *  with OBS_COHERE_PER_SEARCH if your contract differs. */
const perSearchUsd = () => {
  const n = Number(process.env.OBS_COHERE_PER_SEARCH);
  return Number.isFinite(n) && n >= 0 ? n : 0.001;
};

/** A rerank is a paid API call and was the one such call invisible to the cost
 *  dashboard. Best-effort, like every other observability sink. */
function trace(start: number, ok: boolean, error?: string) {
  recordLlm({
    op: "rerank",
    provider: "cohere",
    model: "rerank-v3.5",
    latencyMs: Date.now() - start,
    costUsd: ok ? perSearchUsd() : 0,
    priced: true,
    ok,
    error,
  });
}

export async function rerank<T extends Rerankable>(
  query: string,
  docs: T[],
  topN = 6
): Promise<T[]> {
  if (!process.env.COHERE_API_KEY || docs.length === 0) {
    return docs.slice(0, topN); // not configured: caller's fused order stands
  }

  const start = Date.now();
  try {
    const res = await fetch("https://api.cohere.com/v2/rerank", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.COHERE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "rerank-v3.5",
        query,
        documents: docs.map((d) => d.text),
        top_n: Math.min(topN, docs.length),
      }),
      // A stalled connection here used to be able to hold the live board for
      // undici's full default timeout. Reranking is an optimisation; give up.
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) {
      trace(start, false, `HTTP ${res.status}`);
      return docs.slice(0, topN);
    }

    const data = (await res.json()) as {
      results?: { index: number; relevance_score: number }[];
    };
    trace(start, true);
    // Guard the index: an out-of-range or absent entry produced `undefined`
    // here, which then threw while mapping rows in retrieve.ts and was swallowed
    // by its catch as an empty retrieval — a rerank glitch reading as "you have
    // no matching documents".
    const picked = (data.results ?? [])
      .map((r) => docs[r.index])
      .filter((d): d is T => d !== undefined);
    return picked.length ? picked : docs.slice(0, topN);
  } catch (e) {
    trace(start, false, (e instanceof Error ? e.message : String(e)).slice(0, 200));
    return docs.slice(0, topN);
  }
}
