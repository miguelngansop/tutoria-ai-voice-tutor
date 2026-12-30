// Document ingestion as a LangGraph state machine.
//
// WHY THIS ONE PLACE AND NOWHERE ELSE (docs/adr-001-langchain-langgraph-scope.md)
// ------------------------------------------------------------------------------
// Ingestion is the only AI workload in this app that is genuinely a durable,
// multi-phase lifecycle rather than a straight line pretending to be one. It
// clears the admission test:
//   (a) bounded loop        — batches over a document's chunks;
//   (b) 2+ exits with different user-visible outcomes — ready / failed / ready
//       but un-enriched;
//   (c) state that must survive those paths — which chunks are committed
//       decides whether a later failure may downgrade the document.
// It is also the only one with NO latency budget, so the framework's overhead
// is free here in a way it never is on the 7-11s board path.
//
// THE INVARIANT THE GRAPH MAKES STRUCTURAL
// ----------------------------------------
// "Once the chunks are committed and the document is ready, nothing may mark it
// failed." That used to be a comment, and the code contradicted it: HyPE ran
// inside the same try as the insert, so one failed enrichment call wrote
// status='failed' over a perfectly good index. Here it is an EDGE — `hype` is
// downstream of `ready`, and no path leads from it back to `fail`. You cannot
// reintroduce the bug without redrawing the graph.
//
// Nodes are plain async functions calling the same helpers the old code did.
// No LangChain loaders, no vector store, no chat model — the provider registry
// in src/lib/llm.ts stays the only door to a model (see the ESLint rule in
// eslint.config.mjs, which bans every @langchain/* except langgraph itself).
//
// SERVER ONLY.

import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { llmText } from "@/lib/llm";
import { createAdminClient } from "@/lib/supabase/admin";
import { embed } from "./embeddings";
import { chunkDocument, embeddableText, type Chunk, type RawPage } from "./chunk";
import type { TextSearchConfig } from "./text-search";

/** Chunks per embed request / per insert. One request for a whole document
 *  exceeded the provider's per-request cap on any long PDF and failed it all. */
const BATCH = 128;

export interface IngestProgress {
  phase: "chunking" | "embedding" | "indexing" | "ready" | "enriching" | "failed";
  /** 0-1 within the current phase, when the phase is batched. */
  ratio?: number;
  chunks?: number;
}

const State = Annotation.Root({
  // ---- inputs (set once) ----
  documentId: Annotation<string>,
  userId: Annotation<string>,
  title: Annotation<string>,
  pages: Annotation<RawPage[]>,
  withHype: Annotation<boolean>,
  onProgress: Annotation<((p: IngestProgress) => void) | undefined>,
  // ---- derived ----
  /** The analyzer the USER picked for this document, read from documents.language
   *  in `chunk` and carried so `index` writes chunks.lang from the same value. */
  lang: Annotation<TextSearchConfig>({
    reducer: (_, b) => b,
    default: () => "fr_unaccent",
  }),
  chunks: Annotation<Chunk[]>({ reducer: (_, b) => b, default: () => [] }),
  vectors: Annotation<number[][]>({ reducer: (_, b) => b, default: () => [] }),
  inserted: Annotation<{ id: string; content: string }[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  error: Annotation<string | null>({ reducer: (_, b) => b, default: () => null }),
});

type S = typeof State.State;

const report = (s: S, p: IngestProgress) => {
  try {
    s.onProgress?.(p);
  } catch {
    /* a progress listener must never fail an ingest */
  }
};

// ── nodes ─────────────────────────────────────────────────────────────────────

async function chunking(s: S) {
  report(s, { phase: "chunking" });
  const chunks = chunkDocument(s.title, s.pages);
  if (!chunks.length) return { error: "document produced no chunks" };

  // The analyzer is the USER's choice, made at upload and stored on the
  // document. Read it once here and carry it in state, so `index` writes
  // chunks.lang from the same value — the two must agree, and a mismatch does
  // not error, it silently stops matching.
  const { data: doc } = await createAdminClient()
    .from("documents")
    .select("language")
    .eq("id", s.documentId)
    .maybeSingle();

  return { chunks, lang: (doc?.language as TextSearchConfig) ?? "fr_unaccent" };
}

/** Embed everything BEFORE touching the table, so a failure here leaves the
 *  student's previous index intact rather than emptied. */
async function embedding(s: S) {
  const vectors: number[][] = [];
  for (let i = 0; i < s.chunks.length; i += BATCH) {
    const slice = s.chunks.slice(i, i + BATCH);
    // "batch" effort retries transient 429s — nobody is watching a spinner, and
    // giving up costs the student their whole document. The live retrieval path
    // keeps maxRetries:0 for the opposite reason.
    vectors.push(...(await embed(slice.map(embeddableText), "batch")));
    report(s, { phase: "embedding", ratio: Math.min(1, (i + BATCH) / s.chunks.length) });
  }
  return { vectors };
}

/** Replace this document's chunks. The delete is scoped to (document_id,
 *  user_id) and sits immediately before the first insert, so the window in
 *  which the student has no index is as short as possible. */
async function indexing(s: S) {
  const supa = createAdminClient();

  // chunks.lang MUST equal documents.language: the tsvector is generated from
  // chunks.lang and the query is parsed with the same column, so a mismatch
  // doesn't error — it silently stops matching. Both are written from the one
  // value decided in `chunk`, which is why it travels in state.
  const lang = s.lang;

  await supa
    .from("chunks")
    .delete()
    .eq("document_id", s.documentId)
    .eq("user_id", s.userId);

  const inserted: { id: string; content: string }[] = [];
  for (let i = 0; i < s.chunks.length; i += BATCH) {
    const rows = s.chunks.slice(i, i + BATCH).map((c, j) => ({
      document_id: s.documentId,
      user_id: s.userId,
      content: c.content,
      contextual_header: c.contextualHeader,
      page: c.page,
      section: c.section,
      token_count: c.tokenCount,
      embedding: s.vectors[i + j],
      lang,
    }));
    const { data, error } = await supa.from("chunks").insert(rows).select("id,content");
    if (error) return { error: error.message };
    if (data) inserted.push(...data);
    report(s, {
      phase: "indexing",
      ratio: Math.min(1, (i + BATCH) / s.chunks.length),
      chunks: inserted.length,
    });
  }
  return { inserted };
}

async function ready(s: S) {
  await createAdminClient()
    .from("documents")
    .update({ status: "ready" })
    .eq("id", s.documentId);
  report(s, { phase: "ready", chunks: s.inserted.length });
  return {};
}

/** Generate 2-3 hypothetical questions a chunk answers (HyPE). Lives here, with
 *  its only caller: keeping it in ingest.ts made that module and this one import
 *  each other. */
async function hypeQuestions(content: string): Promise<string[]> {
  const text = await llmText({
    system:
      "Generate 2-3 short questions that THIS passage directly answers. " +
      "Return one question per line, no numbering.",
    prompt: content.slice(0, 2000),
    maxTokens: 200,
    op: "hype",
  });
  return text
    .split("\n")
    .map((l) => l.replace(/^[-\d.\s]+/, "").trim())
    .filter((l) => l.length > 8)
    .slice(0, 3);
}

/** Past the point of no failure. HyPE only ADDS a retrieval signal, so every
 *  failure here is swallowed per chunk — and there is no edge from this node
 *  back to `fail`. */
async function enriching(s: S) {
  const supa = createAdminClient();
  let failed = 0;
  report(s, { phase: "enriching", chunks: s.inserted.length });
  for (const ch of s.inserted) {
    try {
      const qs = await hypeQuestions(ch.content);
      if (!qs.length) continue;
      const qVecs = await embed(qs, "batch");
      await supa.from("hype_questions").insert(
        qs.map((q, i) => ({
          chunk_id: ch.id,
          user_id: s.userId,
          question: q,
          embedding: qVecs[i],
        }))
      );
    } catch {
      failed++;
    }
  }
  if (failed)
    console.warn(`[ingest] HyPE skipped for ${failed}/${s.inserted.length} chunks (document is ready)`);
  return {};
}

async function failing(s: S) {
  await createAdminClient()
    .from("documents")
    .update({ status: "failed", error: s.error ?? "ingest failed" })
    .eq("id", s.documentId);
  report(s, { phase: "failed" });
  return {};
}

// ── graph ─────────────────────────────────────────────────────────────────────

const ok = (next: string) => (s: S) => (s.error ? "fail" : next);

export const ingestGraph = new StateGraph(State)
  .addNode("chunk", chunking)
  // Retries belong to the node that can transiently fail, not to the caller.
  .addNode("embed", embedding, { retryPolicy: { maxAttempts: 2 } })
  .addNode("index", indexing, { retryPolicy: { maxAttempts: 2 } })
  .addNode("ready", ready)
  .addNode("hype", enriching)
  .addNode("fail", failing)
  .addEdge(START, "chunk")
  .addConditionalEdges("chunk", ok("embed"), ["embed", "fail"])
  .addConditionalEdges("embed", ok("index"), ["index", "fail"])
  .addConditionalEdges("index", ok("ready"), ["ready", "fail"])
  // The one-way door: enrichment hangs off `ready`, and cannot reach `fail`.
  .addConditionalEdges("ready", (s: S) => (s.withHype ? "hype" : END), ["hype", END])
  .addEdge("hype", END)
  .addEdge("fail", END)
  .compile();

/** Mermaid source for the graph, for docs. Cheap to keep honest: it is derived
 *  from the compiled graph, so it cannot drift from the code. */
export const ingestGraphMermaid = () => ingestGraph.getGraph().drawMermaid();
