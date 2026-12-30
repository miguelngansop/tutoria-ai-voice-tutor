import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parsePdf, ingestDocument } from "@/lib/rag/ingest";

/**
 * Kick off ingestion for an uploaded document: download from Storage → parse →
 * chunk → embed → index. Call this after uploading the PDF to the 'materials'
 * bucket and inserting the documents row. For production, run this on a queue
 * (Supabase Edge Function / background worker) rather than inline.
 *
 * POST { documentId } -> { ok, chunks }
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { documentId, withHype = false } = await req.json();
  const admin = createAdminClient();

  const { data: doc } = await admin
    .from("documents")
    .select("id,title,storage_path,user_id")
    .eq("id", documentId)
    .eq("user_id", user.id)
    .single();
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });

  await admin.from("documents").update({ status: "parsing" }).eq("id", documentId);

  const { data: file, error: dlErr } = await admin.storage
    .from("materials")
    .download(doc.storage_path);
  if (dlErr || !file) {
    await admin
      .from("documents")
      .update({ status: "failed", error: "download failed" })
      .eq("id", documentId);
    return NextResponse.json({ error: "download failed" }, { status: 500 });
  }

  try {
    const pages = await parsePdf(file, doc.title);
    const { chunks } = await ingestDocument({
      documentId,
      userId: user.id,
      title: doc.title,
      pages,
      withHype,
    });
    return NextResponse.json({ ok: true, chunks });
  } catch (e) {
    await admin
      .from("documents")
      .update({ status: "failed", error: String(e) })
      .eq("id", documentId);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
