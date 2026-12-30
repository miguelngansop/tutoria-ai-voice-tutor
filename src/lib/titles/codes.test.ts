import { describe, it, expect } from "vitest";
import { generateCode, generateCodes, normalizeCode, CODE_PREFIX } from "./codes";

describe("generateCode — what ends up printed in the book", () => {
  it("has the printed shape TUT-XXXX-XXXX", () => {
    for (let i = 0; i < 50; i++)
      expect(generateCode()).toMatch(/^TUT-[23456789BCDFGHJKMNPQRSTVWXZ]{4}-[23456789BCDFGHJKMNPQRSTVWXZ]{4}$/);
  });

  it("never uses a glyph that reads as another one", () => {
    // A reader types this off paper. 0/O, 1/I/L and vowels are the classic
    // misreads — none may ever be printed.
    const forbidden = /[01OIL AEUY]/;
    for (let i = 0; i < 200; i++) expect(generateCode().replace(/^TUT-/, "")).not.toMatch(forbidden);
  });

  it("produces distinct codes for a print run", () => {
    const run = generateCodes(4000);
    expect(new Set(run).size).toBe(4000);
  });
});

describe("normalizeCode — what a reader actually types", () => {
  const code = "TUT-7K3M-QX9B";

  it("accepts the code exactly as printed", () => {
    expect(normalizeCode(code)).toBe(code);
  });

  it("forgives case, spaces, and missing dashes", () => {
    expect(normalizeCode("tut 7k3m qx9b")).toBe(code);
    expect(normalizeCode("7K3MQX9B")).toBe(code);
    expect(normalizeCode("  TUT-7K3M-QX9B\n")).toBe(code);
  });

  it("rejects a code with a glyph the alphabet never prints", () => {
    // O and I are mapped to 0 and 1 — which are not in the alphabet either, so
    // a code containing them cannot exist; the reader misread something else.
    expect(normalizeCode("TUT-7K3M-QXOB")).toBeNull();
    expect(normalizeCode("TUT-7K3M-QX1B")).toBeNull();
  });

  it("rejects the wrong length and non-strings", () => {
    for (const bad of ["TUT-7K3M", "TUT-7K3M-QX9BX", "", null, 42, {}, undefined])
      expect(normalizeCode(bad)).toBeNull();
  });

  it("round-trips every generated code", () => {
    for (let i = 0; i < 100; i++) {
      const c = generateCode();
      expect(normalizeCode(c)).toBe(c);
      expect(normalizeCode(c.toLowerCase().replace(/-/g, " "))).toBe(c);
    }
  });

  it("keeps the prefix a constant the migration's readers can rely on", () => {
    expect(CODE_PREFIX).toBe("TUT");
  });
});
