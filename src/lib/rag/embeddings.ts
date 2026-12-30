import { openai } from "@/lib/ai";
import { recordLlm } from "@/lib/observability/telemetry";
import { tokenCostUsd, isModelPriced } from "@/lib/observability/pricing";

const MODEL = process.env.EMBEDDING_MODEL ?? "text-embedding-3-large";
const DIMS = Number(process.env.EMBEDDING_DIMS ?? 1536);

/** How hard to try. The right answer differs by CALLER, not by model:
 *  • "live"   — a student is waiting (retrieval for the board or a voice turn).
 *               Fail fast: retrieval degrades gracefully, so burning seconds on
 *               SDK backoff is strictly worse than reporting the failure now.
 *  • "batch"  — ingestion. Nobody is watching a spinner tick, and giving up on a
 *               transient 429 costs the student their whole document. */
export type EmbedEffort = "live" | "batch";

/**
 * Embed one or many strings. We shorten text-embedding-3-large to 1536 dims via
 * the `dimensions` param so the vectors fit pgvector's HNSW index (≤ 2000 dims).
 */
export async function embed(
  input: string | string[],
  effort: EmbedEffort = "live"
): Promise<number[][]> {
  const texts = Array.isArray(input) ? input : [input];
  const start = Date.now();
  try {
    const res = await openai().embeddings.create(
      { model: MODEL, input: texts, dimensions: DIMS },
      { maxRetries: effort === "batch" ? 3 : 0 }
    );
    const inputTokens = res.usage?.prompt_tokens;
    recordLlm({
      op: "embed",
      provider: "openai",
      model: MODEL,
      latencyMs: Date.now() - start,
      inputTokens,
      costUsd: tokenCostUsd(MODEL, { inputTokens }),
      priced: isModelPriced(MODEL),
      ok: true,
    });
    return res.data.map((d) => d.embedding);
  } catch (e) {
    recordLlm({
      op: "embed",
      provider: "openai",
      model: MODEL,
      latencyMs: Date.now() - start,
      costUsd: 0,
      priced: isModelPriced(MODEL),
      ok: false,
      error: (e instanceof Error ? e.message : String(e)).slice(0, 300),
    });
    throw e;
  }
}

export async function embedOne(text: string): Promise<number[]> {
  return (await embed(text))[0];
}
