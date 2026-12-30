import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { asTextSearchConfig, defaultConfigForLocale } from "@/lib/rag/text-search";

/**
 * Receive a PDF, store it in the private 'materials' bucket, and create the
 * documents row (status 'uploading'). Returns the documentId; the client then
 * calls /api/documents/ingest to parse → chunk → embed → index it.
 *
 * Upload runs through the service-role client so it works without per-bucket
 * Storage RLS policies; the user is still authenticated via their cookie
 * session and the row is owned by their user id.
 *
 * POST multipart { file } -> { documentId, studySet }
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File))
    return NextResponse.json({ error: "file required" }, { status: 400 });

  const admin = createAdminClient();
  const targetSetId = (form.get("studySetId") as string) || "";

  // Attach to the chosen classeur (verified owned by this user), else the user's
  // first study set, creating a default "My Materials" only if they have none.
  let set: { id: string; name: string; tutor_locale?: string | null } | null = null;
  if (targetSetId) {
    const { data } = await admin
      .from("study_sets")
      .select("id,name,tutor_locale")
      .eq("id", targetSetId)
      .eq("user_id", user.id)
      .maybeSingle();
    set = data;
  }
  if (!set) {
    const { data } = await admin
      .from("study_sets")
      .select("id,name,tutor_locale")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    set = data;
  }
  if (!set) {
    const ins = await admin
      .from("study_sets")
      .insert({ user_id: user.id, name: "My Materials", color_tint: "mint" })
      .select("id,name,tutor_locale")
      .single();
    if (ins.error)
      return NextResponse.json({ error: ins.error.message }, { status: 500 });
    set = ins.data;
  }

  const documentId = randomUUID();
  const storagePath = `${user.id}/${documentId}.pdf`;
  const title = (form.get("title") as string) || file.name || "Untitled.pdf";

  const bytes = new Uint8Array(await file.arrayBuffer());
  const up = await admin.storage
    .from("materials")
    .upload(storagePath, bytes, { contentType: "application/pdf", upsert: true });
  if (up.error)
    return NextResponse.json({ error: up.error.message }, { status: 500 });

  const ins = await admin
    .from("documents")
    .insert({
      id: documentId,
      user_id: user.id,
      study_set_id: set.id,
      title,
      storage_path: storagePath,
      status: "uploading",
      // Which analyzer indexes this document's text — the uploader's choice.
      // The classeur's locale is only the fallback when the client sends
      // nothing (older clients, or the onboarding flow).
      language:
        asTextSearchConfig(form.get("language")) ??
        defaultConfigForLocale(set.tutor_locale),
    })
    .select("id")
    .single();
  if (ins.error)
    return NextResponse.json({ error: ins.error.message }, { status: 500 });

  return NextResponse.json({ documentId, studySet: set });
}
