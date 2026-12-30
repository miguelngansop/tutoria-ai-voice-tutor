import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UsageKind } from "@/lib/titles/usage";

/**
 * What the publisher is billed on, and what no print run ever told them: how
 * their title is actually used.
 *
 * Owner-only. Readers of the title are excluded from the counts by default
 * (`user_id <> owner_id`) so a publisher testing their own book does not bill
 * themselves; pass ?includeOwner=1 to see everything.
 *
 * GET /api/titles/[id]/usage?from=YYYY-MM-DD&to=YYYY-MM-DD&includeOwner=1
 *   -> { range, readers, activations, byKind, byMonth: [{ month, ...byKind }] }
 */
const KINDS: UsageKind[] = ["activation", "session", "question", "search", "board", "quiz"];

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const admin = createAdminClient();
  const { data: set } = await admin
    .from("study_sets")
    .select("id,user_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!set) return NextResponse.json({ error: "not found" }, { status: 404 });

  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const includeOwner = url.searchParams.get("includeOwner") === "1";

  let q = admin
    .from("title_usage")
    .select("kind,user_id,occurred_at")
    .eq("study_set_id", set.id)
    .order("occurred_at", { ascending: true })
    .limit(50_000);
  if (from) q = q.gte("occurred_at", from);
  if (to) q = q.lte("occurred_at", `${to}T23:59:59.999Z`);
  if (!includeOwner) q = q.neq("user_id", set.user_id);
  const { data: rows, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const byKind = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<UsageKind, number>;
  const readers = new Set<string>();
  const months = new Map<string, Record<string, number>>();
  for (const r of rows ?? []) {
    const k = r.kind as UsageKind;
    byKind[k] = (byKind[k] ?? 0) + 1;
    readers.add(r.user_id);
    const m = String(r.occurred_at).slice(0, 7); // YYYY-MM
    const bucket = months.get(m) ?? Object.fromEntries(KINDS.map((x) => [x, 0]));
    bucket[k] = (bucket[k] ?? 0) + 1;
    months.set(m, bucket);
  }

  return NextResponse.json({
    range: { from, to, includeOwner },
    readers: readers.size,
    activations: byKind.activation,
    byKind,
    byMonth: [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, counts]) => ({ month, ...counts })),
  });
}
