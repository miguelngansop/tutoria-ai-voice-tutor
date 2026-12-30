import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateCode } from "@/lib/titles/codes";

/**
 * The publisher's codes for one book — what goes in the colophon.
 *
 * Normally a book has ONE code, and a new edition gets another. `label` says
 * which is which ("4e édition"). `maxActivations` is left null by default:
 * capping readers protects nobody when the publisher pays for usage, and it is
 * there only for the cases that genuinely need rationing (a classroom licence,
 * or a per-copy scheme if the reader ever becomes the payer).
 *
 * Owner-only.
 *   POST { label?, maxActivations? } -> { code, label, maxActivations }
 *   GET                              -> { codes: [{ code, label, activations, … }] }
 */
async function ownedTitle(id: string, userId: string) {
  const { data } = await createAdminClient()
    .from("study_sets")
    .select("id,name,user_id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  return data;
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const set = await ownedTitle(id, user.id);
  if (!set) return NextResponse.json({ error: "not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const label = typeof body.label === "string" && body.label.trim()
    ? body.label.trim().slice(0, 80) : null;
  let maxActivations: number | null = null;
  if (body.maxActivations != null) {
    const n = Math.floor(Number(body.maxActivations));
    if (!Number.isFinite(n) || n < 1)
      return NextResponse.json({ error: "maxActivations must be a positive integer" }, { status: 400 });
    maxActivations = n;
  }

  // Uniqueness is the DB's job (access_codes.code UNIQUE). A collision is
  // astronomically unlikely at this alphabet; retry rather than hand back a
  // book with no code.
  const admin = createAdminClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateCode();
    const { data, error } = await admin
      .from("access_codes")
      .insert({ study_set_id: set.id, code, label, max_activations: maxActivations })
      .select("code,label,max_activations")
      .single();
    if (!error && data)
      return NextResponse.json({
        code: data.code, label: data.label, maxActivations: data.max_activations,
      });
    if (error && error.code !== "23505")
      return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ error: "could not mint a unique code" }, { status: 500 });
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const set = await ownedTitle(id, user.id);
  if (!set) return NextResponse.json({ error: "not found" }, { status: 404 });

  const { data: rows, error } = await createAdminClient()
    .from("access_codes")
    .select("code,label,activations,max_activations,active,created_at")
    .eq("study_set_id", set.id)
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    codes: (rows ?? []).map((r) => ({
      code: r.code, label: r.label, activations: r.activations,
      maxActivations: r.max_activations, active: r.active, createdAt: r.created_at,
    })),
  });
}
