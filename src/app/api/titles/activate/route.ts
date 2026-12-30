import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCode } from "@/lib/titles/codes";
import { recordUsage } from "@/lib/titles/usage";

/**
 * A reader opens the assistant of the book they hold, with the code printed in
 * it. This is their ONLY way in — they never upload; the publisher indexed the
 * book, and the code sits in the colophon.
 *
 * ONE code per book, activatable by many readers. Per-copy codes were dropped:
 * they exist to ration access, and rationing protects nobody when the publisher
 * pays for usage rather than the reader.
 *
 * Runs with the service role on purpose: access_codes is owner-only under RLS,
 * so codes are never enumerable from a client, and the grant is written to a
 * table the reader cannot write to themselves.
 *
 * POST { code } -> { studySetId, name, publisher, alreadyYours }
 *   400 unreadable · 404 unknown or withdrawn · 409 activation limit reached
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const code = normalizeCode(body.code);
  if (!code) return NextResponse.json({ error: "code_invalid" }, { status: 400 });

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("access_codes")
    .select("id,study_set_id,active,activations,max_activations")
    .eq("code", code)
    .maybeSingle();
  // A withdrawn code and an unknown one look the same to a reader on purpose:
  // neither tells them whether some other book carries that code.
  if (!row || !row.active)
    return NextResponse.json({ error: "code_unknown" }, { status: 404 });

  const { data: set } = await admin
    .from("study_sets")
    .select("id,name,publisher,user_id")
    .eq("id", row.study_set_id)
    .maybeSingle();
  if (!set) return NextResponse.json({ error: "code_unknown" }, { status: 404 });

  // Already yours: re-entering your own code on a new device must succeed
  // quietly, and must not consume an activation a second time.
  const { data: existing } = await admin
    .from("title_access")
    .select("study_set_id")
    .eq("user_id", user.id)
    .eq("study_set_id", set.id)
    .maybeSingle();
  if (existing)
    return NextResponse.json({
      studySetId: set.id, name: set.name, publisher: set.publisher, alreadyYours: true,
    });

  if (row.max_activations !== null && row.activations >= row.max_activations)
    return NextResponse.json({ error: "code_exhausted" }, { status: 409 });

  // Grant first, count second: the grant is what opens the book, so a crash
  // between the two leaves an uncounted activation, never a reader who paid for
  // a book they cannot open.
  const { error: grantErr } = await admin
    .from("title_access")
    .insert({ user_id: user.id, study_set_id: set.id, code_id: row.id });
  if (grantErr) return NextResponse.json({ error: grantErr.message }, { status: 500 });

  await admin
    .from("access_codes")
    .update({ activations: row.activations + 1 })
    .eq("id", row.id);

  recordUsage({
    kind: "activation", studySetId: set.id, ownerId: set.user_id,
    userId: user.id, meta: { codeId: row.id },
  });

  return NextResponse.json({
    studySetId: set.id, name: set.name, publisher: set.publisher, alreadyYours: false,
  });
}
