import { describe, it, expect } from "vitest";
import { validateLesson, repairInstruction } from "./whiteboard-schema";
import { buildFigPlan } from "@/components/whiteboard/figboard/figboard-layout";

// The bug this contract exists to kill: the old filter checked the op NAME only,
// so a shape-broken op reached the renderer and threw inside a style
// computation — taking down the tutor subtree mid-voice-session.
describe("shape validation (the crash that used to happen)", () => {
  it("drops a title op with no text instead of letting it reach op.text.trim()", () => {
    const v = validateLesson({ title: "T", ops: [{ op: "title" }] });
    expect(v.ops).toHaveLength(0);
    expect(v.dropped[0].kind).toBe("title");
  });

  it("survives the renderer for every op the old name-only filter admitted", () => {
    const hostile = {
      title: "Hostile",
      ops: [
        { op: "title" }, // no text          -> .trim() of undefined
        { op: "step" }, // no heading/body   -> .length of undefined
        { op: "formula" }, // no latex
        { op: "note" }, // no text
        { op: "box" }, // no label
        { op: "icon" }, // no name
        { op: "mermaid" }, // no code
        { op: "diagram" }, // no nodes
        { op: "sketch", kind: "not-a-kind" },
        { op: "arrow", fromRef: "ghost", toRef: "ghost" },
      ],
    };
    // Proof the contract is load-bearing: unvalidated, this input crashes the
    // renderer — which is what used to happen live, since the old filter checked
    // `KNOWN_OPS.has(op.op)` and every one of these has a known op name.
    expect(() =>
      buildFigPlan(hostile as unknown as Parameters<typeof buildFigPlan>[0])
    ).toThrow();

    const v = validateLesson(hostile);
    expect(v.ops).toHaveLength(0);
    expect(v.dropped).toHaveLength(10);
    // Validated, the same input is inert.
    expect(() => buildFigPlan({ title: v.title, ops: v.ops })).not.toThrow();
  });
});

describe("partial credit — a broken op must not cost the whole board", () => {
  it("keeps the good ops and drops only the broken one", () => {
    const v = validateLesson({
      title: "Photosynthèse",
      ops: [
        { op: "title", text: "Les étapes", say: "Voici les étapes." },
        { op: "step", index: 1, heading: "Lumière", body: "Absorbée par la chlorophylle." },
        { op: "formula" }, // broken
        { op: "note", text: "L'eau est indispensable.", tone: "key" },
      ],
    });
    expect(v.ops).toHaveLength(3);
    expect(v.dropped).toHaveLength(1);
    expect(v.dropped[0].index).toBe(2);
  });

  it("coerces a salvageable step rather than dropping it", () => {
    const v = validateLesson({
      title: "T",
      ops: [{ op: "step", index: "2", heading: "Isoler x", body: "" }],
    });
    expect(v.ops).toHaveLength(1);
    expect(v.ops[0]).toMatchObject({ op: "step", index: 2, heading: "Isoler x", body: "" });
  });

  it("defaults an unknown tone instead of dropping the note", () => {
    const v = validateLesson({ title: "T", ops: [{ op: "note", text: "hi", tone: "nope" }] });
    expect(v.ops[0]).toMatchObject({ op: "note", tone: "info" });
  });
});

describe("cross-op rules JSON Schema cannot express", () => {
  it("drops a dangling arrow but keeps a resolvable one", () => {
    const v = validateLesson({
      title: "T",
      ops: [
        { op: "box", ref: "a", label: "Given" },
        { op: "box", ref: "b", label: "Find" },
        { op: "arrow", fromRef: "a", toRef: "b" },
        { op: "arrow", fromRef: "a", toRef: "ghost" },
      ],
    });
    expect(v.ops.filter((o) => o.op === "arrow")).toHaveLength(1);
  });

  it("prunes diagram edges pointing at a node id that does not exist", () => {
    const v = validateLesson({
      title: "T",
      ops: [
        {
          op: "diagram",
          layout: "flow-right",
          nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
          edges: [{ from: "a", to: "b" }, { from: "a", to: "zzz" }],
        },
      ],
    });
    const diagram = v.ops[0];
    expect(diagram.op).toBe("diagram");
    if (diagram.op === "diagram") expect(diagram.edges).toHaveLength(1);
  });
});

describe("op-count parity with the agent's reveal cues", () => {
  // The Python agent sends ABSOLUTE reveal cues computed over the ops it
  // receives. Validation runs BEFORE the ops leave the server, so both sides
  // must see the same list — and dropping an arrow must not shift item counts,
  // because arrows are not board items.
  it("dropping an arrow leaves the rendered item count untouched", () => {
    const ops = [
      { op: "box", ref: "a", label: "Given" },
      { op: "note", text: "keep me" },
    ];
    const withGhost = validateLesson({ title: "T", ops: [...ops, { op: "arrow", fromRef: "a", toRef: "ghost" }] });
    const without = validateLesson({ title: "T", ops });
    expect(buildFigPlan({ title: withGhost.title, ops: withGhost.ops }).items).toHaveLength(
      buildFigPlan({ title: without.title, ops: without.ops }).items.length
    );
  });
});

describe("repair instruction", () => {
  it("is null for a clean board", () => {
    const v = validateLesson({ title: "T", ops: [{ op: "note", text: "fine" }] });
    expect(repairInstruction(v.dropped)).toBeNull();
  });

  it("names each broken op by its original index", () => {
    const v = validateLesson({ title: "T", ops: [{ op: "note" }, { op: "formula" }] });
    const msg = repairInstruction(v.dropped)!;
    expect(msg).toContain("ops[0]");
    expect(msg).toContain("ops[1]");
  });
});

describe("hostile input never throws", () => {
  it.each([null, undefined, 42, "a string", [], { ops: "not an array" }, { title: 5 }])(
    "returns a result for %p",
    (input) => {
      expect(() => validateLesson(input)).not.toThrow();
      expect(validateLesson(input).ops).toEqual([]);
    }
  );
});
