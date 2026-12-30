import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCode } from "@/lib/titles/codes";

/**
 * What does this code open? Answers WITHOUT authentication, so a reader holding
 * a book can see which title they are about to open before being asked to
 * create an account. Asking someone to sign up before telling them what for is
 * how you lose them on the doorstep.
 *
 * Deliberately narrow: the book's name, its publisher and its edition. No
 * content, no counts, nothing about who else activated it.
 *
 * GET /api/titles/preview?code=TUT-XXXX-XXXX -> { name, publisher, edition }
 */
export async function GET(req: Request) {
  const code = normalizeCode(new URL(req.url).searchParams.get("code"));
  if (!code) return NextResponse.json({ error: "code_invalid" }, { status: 400 });

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("access_codes")
    .select("study_set_id,active")
    .eq("code", code)
    .maybeSingle();
  if (!row || !row.active)
    return NextResponse.json({ error: "code_unknown" }, { status: 404 });

  const { data: set } = await admin
    .from("study_sets")
    .select("name,publisher,edition")
    .eq("id", row.study_set_id)
    .maybeSingle();
  if (!set) return NextResponse.json({ error: "code_unknown" }, { status: 404 });

  return NextResponse.json({
    name: set.name, publisher: set.publisher, edition: set.edition,
  });
}
