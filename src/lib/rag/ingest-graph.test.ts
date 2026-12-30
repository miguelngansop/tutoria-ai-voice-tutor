// The ingest graph's SHAPE is the guarantee, so the shape is what we test.
//
// The bug this replaced was an ordering bug: HyPE enrichment ran inside the
// same try/catch as the chunk insert, so one failed enrichment call wrote
// status='failed' over an index that was already committed and searchable. The
// student re-uploaded, and — with no delete anywhere — the corpus doubled.
//
// As a graph, "once ready, nothing may fail the document" stops being a comment
// that a future edit can quietly violate: `hype` is downstream of `ready` and
// has no path to `fail`. These tests assert exactly that, from the compiled
// graph rather than from the source, so they fail if the edges are redrawn.

import { describe, it, expect } from "vitest";
import { ingestGraph } from "./ingest-graph";

const graph = () => ingestGraph.getGraph();

/** All node ids reachable from `from`, following edges forward. */
function reachable(from: string): Set<string> {
  const { edges } = graph();
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const n = stack.pop()!;
    for (const e of edges) {
      if (e.source !== n) continue;
      if (seen.has(e.target)) continue;
      seen.add(e.target);
      stack.push(e.target);
    }
  }
  return seen;
}

describe("the one-way door: past `ready`, nothing may fail the document", () => {
  it("`fail` is NOT reachable from `ready`", () => {
    expect([...reachable("ready")]).not.toContain("fail");
  });

  it("`fail` is NOT reachable from `hype`", () => {
    // The enrichment node only ADDS a retrieval signal. If a future edit routes
    // its errors to `fail`, this test is the thing that notices.
    expect([...reachable("hype")]).not.toContain("fail");
  });

  it("`fail` IS reachable from every phase that runs before the commit", () => {
    for (const phase of ["chunk", "embed", "index"])
      expect([...reachable(phase)]).toContain("fail");
  });
});

describe("the phases exist and are ordered", () => {
  it("has exactly the expected nodes", () => {
    // `nodes` is a plain id-keyed object in @langchain/langgraph 1.4; __start__
    // and __end__ are the framework's own sentinels.
    const ids = Object.keys(graph().nodes).filter((n) => !n.startsWith("__"));
    expect(new Set(ids)).toEqual(
      new Set(["chunk", "embed", "index", "ready", "hype", "fail"])
    );
  });

  it("embeds BEFORE it touches the table", () => {
    // Embedding first is what keeps a failure from leaving the student with an
    // emptied index: the delete only happens once every vector is in hand.
    const fromEmbed = reachable("embed");
    expect([...fromEmbed]).toContain("index");
    expect([...reachable("index")]).not.toContain("embed");
  });

  it("reaches `ready` only through `index`", () => {
    const { edges } = graph();
    const intoReady = edges.filter((e) => e.target === "ready").map((e) => e.source);
    expect(intoReady).toEqual(["index"]);
  });
});
