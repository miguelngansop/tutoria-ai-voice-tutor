import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Stream a document's PDF from the private 'materials' bucket through our own
 * origin (same-origin → no CORS, auth via the user's cookie). Used by the
 * in-app PDF source viewer.
 *
 * GET /api/documents/pdf?id=<documentId> -> application/pdf
 */
export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const admin = createAdminClient();
  const { data: doc } = await admin
    .from("documents")
    .select("storage_path,user_id")
    .eq("id", id)
    .maybeSingle();
  if (!doc || doc.user_id !== user.id || !doc.storage_path)
    return NextResponse.json({ error: "not found" }, { status: 404 });

  const { data: file, error } = await admin.storage
    .from("materials")
    .download(doc.storage_path);
  if (error || !file)
    return NextResponse.json({ error: "download failed" }, { status: 500 });

  return new NextResponse(await file.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, max-age=600",
    },
  });
}
