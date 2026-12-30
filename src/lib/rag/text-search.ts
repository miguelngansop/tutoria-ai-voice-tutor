// Which Postgres text-search configuration analyses a document's text.
//
// The lexical arm of hybrid retrieval used to be hardcoded to 'english' on both
// sides (the generated tsvector and the query), which for French material meant
// French stop-words polluting the index and accent-free queries — the norm in
// typed input and in speech-to-text transcripts — failing to match. See
// supabase/migrations/20250101000005_text_search_locale.sql for the measured
// before/after.
//
// Both configs put `unaccent` ahead of the stemmer, so "energie" and "énergie"
// collide. They are created by that migration; these names must match it.
//
// THE USER CHOOSES, PER DOCUMENT.
// Not the classeur's tutor_locale — that says which language the tutor SPEAKS,
// and a French classeur can perfectly well hold an English textbook. And not a
// heuristic either: the person uploading the file knows what language it is in,
// so asking beats guessing. The locale is only a sensible pre-fill.
//
// Cheap to change afterwards: chunks.tsv is a GENERATED column over chunks.lang,
// so switching a document's language is a plain UPDATE — Postgres rebuilds the
// vectors itself. No re-parsing, no re-embedding.

export type TextSearchConfig = "fr_unaccent" | "en_unaccent";

export const TEXT_SEARCH_CONFIGS: readonly TextSearchConfig[] = [
  "fr_unaccent",
  "en_unaccent",
] as const;

/** Narrow untrusted input (a request body) to a valid config, or undefined. */
export function asTextSearchConfig(v: unknown): TextSearchConfig | undefined {
  return typeof v === "string" && (TEXT_SEARCH_CONFIGS as readonly string[]).includes(v)
    ? (v as TextSearchConfig)
    : undefined;
}

/**
 * The default the language picker starts on, from the classeur's tutor locale.
 * A suggestion the user can override — never a decision made on their behalf.
 */
export function defaultConfigForLocale(locale?: string | null): TextSearchConfig {
  return locale?.trim().toLowerCase().startsWith("en") ? "en_unaccent" : "fr_unaccent";
}
