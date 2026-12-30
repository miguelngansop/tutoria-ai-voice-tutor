import { createAdminClient } from "@/lib/supabase/admin";
import { ingestGraph, type IngestProgress } from "./ingest-graph";
import type { RawPage } from "./chunk";

/**
 * Parse a PDF into per-page text using LlamaParse (best for tables/math).
 * Falls back to a clear error if no key is configured — wire `pdf-parse` here
 * for a no-key local fallback.
 */
export async function parsePdf(file: Blob, _title: string): Promise<RawPage[]> {
  const key = process.env.LLAMA_CLOUD_API_KEY;
  if (!key) {
    throw new Error(
      "LLAMA_CLOUD_API_KEY not set — add it, or implement a pdf-parse fallback in parsePdf()."
    );
  }

  const form = new FormData();
  form.append("file", file, "upload.pdf");
  form.append("result_type", "markdown");

  const up = await fetch("https://api.cloud.llamaindex.ai/api/parsing/upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  // Check the upload before destructuring: on a 401/413 the body has no `id`,
  // and the old code sailed on to poll `/job/undefined` for two minutes before
  // failing with the misleading "LlamaParse returned no content".
  if (!up.ok) throw new Error(`LlamaParse upload failed (${up.status})`);
  const { id } = (await up.json()) as { id?: string };
  if (!id) throw new Error("LlamaParse upload returned no job id");

  // Poll until the job is done.
  let done = false;
  for (let i = 0; i < 60; i++) {
    const s = await fetch(
      `https://api.cloud.llamaindex.ai/api/parsing/job/${id}`,
      { headers: { Authorization: `Bearer ${key}` } }
    );
    const job = (await s.json()) as { status: string };
    if (job.status === "SUCCESS") {
      done = true;
      break;
    }
    if (job.status === "ERROR") throw new Error("LlamaParse failed");
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (!done) throw new Error("LlamaParse timed out after 2 minutes");

  // Prefer the JSON result (per-page content). The /result/markdown endpoint
  // returns a single combined `{ markdown }` string with no page boundaries,
  // so fall back to that as a one-page document only if JSON has no pages.
  const jsonRes = await fetch(
    `https://api.cloud.llamaindex.ai/api/parsing/job/${id}/result/json`,
    { headers: { Authorization: `Bearer ${key}` } }
  );
  const jsonData = (await jsonRes.json()) as {
    pages?: { page: number; text?: string; md?: string }[];
  };
  if (jsonData.pages?.length) {
    return jsonData.pages.map((p) => ({
      page: p.page,
      text: p.md ?? p.text ?? "",
    }));
  }

  const mdRes = await fetch(
    `https://api.cloud.llamaindex.ai/api/parsing/job/${id}/result/markdown`,
    { headers: { Authorization: `Bearer ${key}` } }
  );
  const mdData = (await mdRes.json()) as { markdown?: string };
  const text = mdData.markdown ?? "";
  if (!text.trim()) throw new Error("LlamaParse returned no content");
  return [{ page: 1, text }];
}

/**
 * Index a parsed document. The pipeline itself lives in the ingest GRAPH
 * (src/lib/rag/ingest-graph.ts) — this stays the stable entry point, so callers
 * and the graph can evolve independently.
 *
 * Why a graph here and nowhere else: ingestion is the one AI workload that is a
 * real durable lifecycle (chunk -> embed -> index -> ready -> enrich) with more
 * than one meaningful exit, and the only one with no latency budget. The rule
 * that used to be a comment — "once the chunks are committed, nothing may mark
 * the document failed" — is now an EDGE: `hype` sits downstream of `ready` and
 * has no path back to `fail`. See docs/adr-001-langchain-langgraph-scope.md.
 */
export async function ingestDocument(opts: {
  documentId: string;
  userId: string;
  title: string;
  pages: RawPage[];
  withHype?: boolean;
  /** Per-phase progress, for the upload UI. */
  onProgress?: (p: IngestProgress) => void;
}) {
  await createAdminClient()
    .from("documents")
    .update({ status: "indexing", page_count: opts.pages.length })
    .eq("id", opts.documentId);

  const out = await ingestGraph.invoke({
    documentId: opts.documentId,
    userId: opts.userId,
    title: opts.title,
    pages: opts.pages,
    withHype: !!opts.withHype,
    onProgress: opts.onProgress,
  });

  // The graph already recorded status='failed'; surface it to the caller, whose
  // HTTP contract is still "throws on failure".
  if (out.error) throw new Error(out.error);
  return { chunks: out.inserted.length };
}

