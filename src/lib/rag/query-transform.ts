import { llmText, fastProvider } from "@/lib/llm";

export interface TransformedQuery {
  rewritten: string; // cleaned, self-contained version of the raw query
  stepBack: string; // a more general "background" question
  subQueries: string[]; // decomposition for multi-part questions
  /** True when the model call or its JSON failed and we fell back to the raw
   *  query. Retrieval still runs — just with one literal probe instead of
   *  several — so the caller can report reduced recall rather than "no match". */
  degraded: boolean;
}

/**
 * Query transformation (RAG_Techniques): rewrite + step-back + decomposition.
 * Spoken/voice queries are noisy and context-dependent, so we clean them and
 * expand them into several retrieval probes.
 */
export async function transformQuery(
  raw: string,
  history: string[] = []
): Promise<TransformedQuery> {
  const fallback: TransformedQuery = {
    rewritten: raw,
    stepBack: raw,
    subQueries: [],
    degraded: true,
  };
  let text: string;
  try {
    text = await llmText({
      system:
        "You rewrite a student's spoken question for document retrieval. " +
        "Return STRICT JSON with keys: rewritten (a self-contained, typo-free version " +
        "resolving pronouns from context), stepBack (a broader background question), " +
        "subQueries (array of 1-3 atomic sub-questions; [] if already atomic). No prose.",
      prompt:
        (history.length ? `Conversation so far:\n${history.join("\n")}\n\n` : "") +
        `Student question: "${raw}"`,
      maxTokens: 400,
      // On the live retrieval path (voice/board) — keep it snappy, not on the CLI bridge.
      provider: fastProvider(),
      op: "query-transform",
    });
  } catch (err) {
    // The model call itself failed (quota, outage, timeout). Previously this
    // threw all the way out of retrieve() and was swallowed as "no results".
    console.error("query transform unavailable — probing with the raw query:", err);
    return fallback;
  }

  try {
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());
    return {
      rewritten: parsed.rewritten || raw,
      stepBack: parsed.stepBack || raw,
      subQueries: Array.isArray(parsed.subQueries) ? parsed.subQueries : [],
      degraded: false,
    };
  } catch {
    return fallback;
  }
}
