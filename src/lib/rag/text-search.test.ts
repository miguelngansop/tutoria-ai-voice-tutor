import { describe, it, expect } from "vitest";
import { asTextSearchConfig, defaultConfigForLocale, TEXT_SEARCH_CONFIGS } from "./text-search";

// These names are a contract with
// supabase/migrations/20250101000005_text_search_locale.sql: the migration
// CREATEs exactly these two configurations, and documents.language has a CHECK
// constraint on them. A typo doesn't error at runtime — the tsvector just
// silently stops matching — so it is worth pinning.
describe("asTextSearchConfig — narrowing untrusted request input", () => {
  it("accepts the two configurations the migration creates", () => {
    for (const c of TEXT_SEARCH_CONFIGS) expect(asTextSearchConfig(c)).toBe(c);
  });

  it("rejects anything else, including SQL-ish strings", () => {
    for (const bad of ["french", "en", "", "fr_unaccent; drop table chunks", null, 7, {}, undefined])
      expect(asTextSearchConfig(bad)).toBeUndefined();
  });
});

describe("defaultConfigForLocale — a pre-fill, not a decision", () => {
  it("starts an English classeur on English", () => {
    for (const l of ["en-US", "en", "EN-us"]) expect(defaultConfigForLocale(l)).toBe("en_unaccent");
  });

  it("starts everything else on French — this corpus is French-first", () => {
    for (const l of ["fr-FR", "fr-CA", "de-DE", "", null, undefined])
      expect(defaultConfigForLocale(l)).toBe("fr_unaccent");
  });
});
