import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { asTextSearchConfig } from "@/lib/rag/text-search";

/**
 * Change which language a document is indexed in, after the fact.
 *
 * This is cheap, which is why it can be a plain toggle in the UI rather than a
 * re-upload: `chunks.tsv` is a GENERATED column over `chunks.lang`, so updating
 * that column makes Postgres rebuild every vector itself. No re-parsing, no
 * re-embedding, no LLM call — the embeddings are language-agnostic and stay put.
 *
 * POST { documentId, language: "fr_unaccent" | "en_unaccent" } -> { ok, chunks }
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const documentId = typeof body.documentId === "string" ? body.documentId : null;
  const language = asTextSearchConfig(body.language);
  if (!documentId || !language)
    return NextResponse.json(
      { error: "documentId and a valid language are required" },
      { status: 400 }
    );

  const admin = createAdminClient();

  // Scope every write to this user: the admin client bypasses RLS, so ownership
  // is checked here rather than assumed.
  const { data: doc } = await admin
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });

  const { error: docErr } = await admin
    .from("documents")
    .update({ language })
    .eq("id", documentId)
    .eq("user_id", user.id);
  if (docErr) return NextResponse.json({ error: docErr.message }, { status: 500 });

  // documents.language and chunks.lang must agree — the query is parsed with
  // chunks.lang while the tsvector is generated from it, so a mismatch doesn't
  // error, it silently stops matching.
  const { data: rows, error: chunkErr } = await admin
    .from("chunks")
    .update({ lang: language })
    .eq("document_id", documentId)
    .eq("user_id", user.id)
    .select("id");
  if (chunkErr) return NextResponse.json({ error: chunkErr.message }, { status: 500 });

  return NextResponse.json({ ok: true, chunks: rows?.length ?? 0 });
}
