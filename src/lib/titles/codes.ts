// Activation codes — one per book, printed in the colophon.
//
// NOT one per copy. Per-copy codes exist to control access copy by copy, which
// only earns its cost if the reader pays; here the publisher does. So a book
// carries a single code, set at pre-press next to the ISBN, and the publisher
// needs no printing service to put it there.
//
// It is read by a person, off paper, possibly typed on a phone, so the alphabet
// matters more than the entropy: no 0/O, no 1/I/L, no vowels that could spell a
// word. 8 symbols from 24 is far more than the number of books that will ever
// carry one, while staying short enough to type without error.
//
// Pure functions, no IO: the uniqueness guarantee is the `access_codes.code` UNIQUE
// constraint, not this module.

import { randomBytes } from "node:crypto";

/** Unambiguous, non-vowel alphabet: nothing here reads as another symbol. */
const ALPHABET = "23456789BCDFGHJKMNPQRSTVWXZ";

export const CODE_PREFIX = "TUT";

/** e.g. TUT-7K3M-QX9B */
export function generateCode(): string {
  const bytes = randomBytes(8);
  let body = "";
  for (let i = 0; i < 8; i++) body += ALPHABET[bytes[i] % ALPHABET.length];
  return `${CODE_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}

export function generateCodes(count: number): string[] {
  const out = new Set<string>();
  while (out.size < count) out.add(generateCode());
  return [...out];
}

/**
 * Normalise what a reader typed: case, spaces, dashes, and the confusable
 * glyphs the alphabet deliberately excludes (a reader who types O for 0 meant
 * the same code). Returns null when the result cannot be a code at all.
 */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.startsWith(CODE_PREFIX)) s = s.slice(CODE_PREFIX.length);
  // Map the glyphs we never print onto the ones we do.
  s = s.replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== 8) return null;
  for (const ch of s) if (!ALPHABET.includes(ch) && ch !== "0" && ch !== "1") return null;
  // 0 and 1 are not in the alphabet either — a code containing them cannot exist.
  if (/[01]/.test(s)) return null;
  return `${CODE_PREFIX}-${s.slice(0, 4)}-${s.slice(4)}`;
}
