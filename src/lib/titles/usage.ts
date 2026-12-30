// The usage ledger — what the publisher is billed on.
//
// Pricing is per usage, paid by the publisher in V1. The billable UNIT is not
// decided (session? question? active reader?), so every natural usage event is
// recorded with its kind and actor, and the unit is a query over this table
// later — not a decision baked into the app now.
//
// Fire-and-forget, never throws, never awaited on the request path: a ledger
// hiccup must not slow a student's board or fail a chat answer. The same stance
// as observability (src/lib/observability/telemetry.ts), for the same reason.
//
// SERVER ONLY — service role; clients cannot write to title_usage under RLS.

import { createAdminClient } from "@/lib/supabase/admin";

export type UsageKind = "activation" | "session" | "question" | "search" | "board" | "quiz";

export interface UsageEvent {
  kind: UsageKind;
  /** The title used. */
  studySetId: string;
  /** The publisher billed — the title's owner, from resolveTitleAccess(). */
  ownerId: string;
  /** Who used it. Equal to ownerId when a publisher tests their own title. */
  userId: string;
  /** Free-form context, e.g. { source: "voice" | "text" | "studio" }. */
  meta?: Record<string, unknown>;
}

/** Record one usage event. Returns immediately; the write happens in the
 *  background and any failure is logged, never thrown. */
export function recordUsage(e: UsageEvent): void {
  void (async () => {
    try {
      const { error } = await createAdminClient().from("title_usage").insert({
        study_set_id: e.studySetId,
        owner_id: e.ownerId,
        user_id: e.userId,
        kind: e.kind,
        meta: e.meta ?? null,
      });
      if (error) console.warn("[usage] not recorded:", e.kind, error.message);
    } catch (err) {
      console.warn("[usage] not recorded:", e.kind, err);
    }
  })();
}
