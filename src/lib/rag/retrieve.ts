import { createAdminClient } from "@/lib/supabase/admin";
import { embed } from "./embeddings";
import { transformQuery } from "./query-transform";
import { rerank } from "./rerank";

export interface RetrievedChunk {
  id: string;
  documentId: string;
  docTitle: string;
  content: string;
  page: number;
  section: string;
  score: number;
}

interface MatchRow {
  id: string;
  document_id: string;
  content: string;
  contextual_header: string;
  page: number;
  section: string;
  score: number;
}

/**
 * Which stage stopped working, when retrieval came back thin or empty.
 *
 * This exists because an empty chunk list is ambiguous, and the two meanings
 * need OPPOSITE answers from the tutor: "your materials don't cover this" vs
 * "I couldn't search them just now". Callers used to guess, and guessed
 * differently — the voice agent always said the first, /api/chat always said the
 * second — so one of them was lying to the student on every failure.
 */
export type RetrievalDegradation = "transform" | "embed" | "search" | "rerank";

export interface RetrievalResult {
  chunks: RetrievedChunk[];
  /** null = the search really ran; the result is the truth about the corpus. */
  degraded: RetrievalDegradation | null;
}

/**
 * Full retrieval pipeline (RAG_Techniques):
 *   query transform → multi-probe embed → hybrid RRF (vector + FTS + HyPE)
 *   → rerank → ready for compression/synthesis.
 */
export async function retrieve(
  rawQuery: string,
  userId: string,
  history: string[] = [],
  topK = 6,
  /** When set, scope retrieval to documents in this study set (the active classeur). */
  studySetId: string | null = null
): Promise<RetrievalResult> {
  // Retrieval is an ENHANCEMENT, not a lifeline: if any stage dies (embeddings
  // quota, rerank outage, DB hiccup), the tutor must keep answering — ungrounded
  // and citation-less — rather than 500 the whole conversation. But it now says
  // WHICH stage died, so the caller can tell the student the truth.
  try {
    return await retrievePipeline(rawQuery, userId, history, topK, studySetId);
  } catch (err) {
    console.error("retrieval unavailable — answering without document context:", err);
    return { chunks: [], degraded: "search" };
  }
}

async function retrievePipeline(
  rawQuery: string,
  userId: string,
  history: string[],
  topK: number,
  studySetId: string | null
): Promise<RetrievalResult> {
  const supa = createAdminClient();
  let degraded: RetrievalDegradation | null = null;

  // 1) Transform the (often spoken) query into several retrieval probes.
  const t = await transformQuery(rawQuery, history);
  if (t.degraded) degraded = "transform";
  // Dedup: on a transform failure rewritten === stepBack === raw, and the old
  // truthiness-only filter kept both — paying for two identical embeddings and
  // firing two identical RPCs for one probe.
  const probes = [...new Set([t.rewritten, t.stepBack, ...t.subQueries].filter(Boolean))];

  // 2) Embed every probe.
  let vectors: number[][];
  try {
    vectors = await embed(probes);
  } catch (err) {
    // embeddings.ts uses maxRetries:0 on purpose (never burn a student's seconds
    // on a dead quota) — so this is the common failure, and it must NOT read as
    // "your documents don't cover this".
    console.error("embeddings unavailable — retrieval skipped:", err);
    return { chunks: [], degraded: "embed" };
  }

  // 3) Hybrid fused retrieval per probe, merged by id (keep best score).
  const candidates = new Map<string, MatchRow>();
  let failedProbes = 0;
  await Promise.all(
    probes.map(async (probe, i) => {
      const { data, error } = await supa.rpc("match_chunks", {
        query_embedding: vectors[i],
        query_text: probe,
        owner: userId,
        match_count: 20,
        set_id: studySetId ?? undefined,
      });
      if (error || !data) {
        failedProbes++;
        // Previously discarded entirely, so a broken RPC was indistinguishable
        // from an empty corpus.
        if (error) console.error("match_chunks failed for a probe:", error.message);
        return;
      }
      for (const row of data as MatchRow[]) {
        const prev = candidates.get(row.id);
        if (!prev || row.score > prev.score) candidates.set(row.id, row);
      }
    })
  );
  if (failedProbes === probes.length) return { chunks: [], degraded: "search" };
  if (failedProbes > 0) degraded ??= "search";

  // 4) Rerank the fused candidate set with a cross-encoder.
  //    Sort FIRST: the Map is in the arrival order of a Promise.all race, and
  //    rerank() falls back to `docs.slice(0, topN)` when Cohere is absent or
  //    fails. Without this sort that fallback keeps whichever probe replied
  //    first — and the probe set deliberately includes the BROADER stepBack
  //    query, so the tutor could end up grounded on the least specific match.
  const fused = [...candidates.values()].sort((a, b) => b.score - a.score);
  const reranked = await rerank(
    t.rewritten,
    fused.map((c) => ({
      id: c.id,
      text: `${c.contextual_header}\n${c.content}`,
      row: c,
    })),
    topK
  );

  // 5) Resolve document titles for the citations the tutor will speak.
  //    (This step used to claim it performed context-window enhancement —
  //    pulling neighbouring chunks at page ±1. It never did. Doing so needs a
  //    chunk ordinal column the schema doesn't have yet; until then the comment
  //    should describe the code.)
  const keep = reranked.map((r) => r.row);
  const docIds = [...new Set(keep.map((c) => c.document_id))];
  const { data: docs } = await supa
    .from("documents")
    .select("id,title")
    .in("id", docIds);
  const titleById = new Map((docs ?? []).map((d) => [d.id, d.title as string]));

  return {
    chunks: keep.map((c) => ({
      id: c.id,
      documentId: c.document_id,
      docTitle: titleById.get(c.document_id) ?? "Untitled",
      content: c.content,
      page: c.page,
      section: c.section,
      score: c.score,
    })),
    degraded,
  };
}

/** Build the grounded context block + citation list for the LLM prompt. */
export function buildContext(chunks: RetrievedChunk[]) {
  const context = chunks
    .map(
      (c, i) =>
        `[${i + 1}] (${c.docTitle}, p.${c.page} — ${c.section})\n${c.content}`
    )
    .join("\n\n");
  const citations = chunks.map((c) => ({ doc: c.docTitle, page: c.page }));
  return { context, citations };
}
