// Who may use a title, and whose content it is.
//
// THE ONE RULE EVERY AI ROUTE NOW SHARES
// --------------------------------------
// Retrieval filters chunks by their OWNER (`match_chunks(owner := …)`), and the
// owner of a title's chunks is the publisher who indexed it — never the reader.
// So a route that receives (caller, studySetId) must not pass the caller's id to
// retrieval: it must first establish that the caller may use the title, then
// retrieve as the title's owner. Before this module, every route passed the
// caller's id, which is correct for a student's own classeur and returns nothing
// for a reader on a publisher's title.
//
// Two ways to be allowed in:
//   • you own the title (the student/publisher path — unchanged), or
//   • you activated a copy of it (a row in title_access).
//
// SERVER ONLY — uses the service-role client so the check is authoritative and
// does not depend on which RLS policy happened to let a row through.

import { createAdminClient } from "@/lib/supabase/admin";

export interface TitleRow {
  id: string;
  user_id: string;
  name: string | null;
  tutor_name: string | null;
  tutor_locale: string | null;
  tutor_tone: string | null;
  tutor_voice_id: string | null;
  publisher: string | null;
  isbn: string | null;
  edition: string | null;
  published_year: number | null;
  /** What the publisher agreed to with us: 'usage' | 'subscription'. */
  billing_plan: string | null;
}

export type TitleRole = "owner" | "reader";

export interface TitleAccess {
  set: TitleRow;
  /** Whose chunks to retrieve — the title owner's, never the reader's. */
  ownerId: string;
  role: TitleRole;
}

export const TITLE_COLUMNS =
  "id,user_id,name,tutor_name,tutor_locale,tutor_tone,tutor_voice_id,publisher,isbn,edition,published_year,billing_plan";

/**
 * Resolve a caller's right to use a title. Returns null when the title does not
 * exist or the caller has neither ownership nor an activated copy.
 */
export async function resolveTitleAccess(
  userId: string,
  studySetId: string
): Promise<TitleAccess | null> {
  const admin = createAdminClient();
  const { data: set } = await admin
    .from("study_sets")
    .select(TITLE_COLUMNS)
    .eq("id", studySetId)
    .maybeSingle<TitleRow>();
  if (!set) return null;

  if (set.user_id === userId) return { set, ownerId: set.user_id, role: "owner" };

  const { data: access } = await admin
    .from("title_access")
    .select("study_set_id")
    .eq("user_id", userId)
    .eq("study_set_id", studySetId)
    .maybeSingle();
  if (!access) return null;

  return { set, ownerId: set.user_id, role: "reader" };
}

/**
 * The owner id to retrieve with, for callers that only need that. When no title
 * is given (a student's "all my documents" retrieval), it is the caller.
 */
export async function retrievalOwnerFor(
  userId: string,
  studySetId: string | null | undefined
): Promise<string | null> {
  if (!studySetId) return userId;
  const a = await resolveTitleAccess(userId, studySetId);
  return a ? a.ownerId : null;
}

/** A title is an éditeur's ouvrage — not a student's classeur — when it carries
 *  publishing identity. Drives what the UI shows and hides. */
export function isPublishedTitle(set: Pick<TitleRow, "publisher" | "isbn">): boolean {
  return !!(set.publisher || set.isbn);
}
