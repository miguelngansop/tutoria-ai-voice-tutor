// THE GATE (see docs/adr-001-langchain-langgraph-scope.md).
//
// LangGraph is only worth adopting here if a graph node is still a first-class
// citizen of this app's observability. Two things must survive the framework's
// scheduler, and neither is documented as guaranteed:
//
//   1. AsyncLocalStorage — src/lib/observability/telemetry.ts groups every model
//      call by reading traceCtx inside recordLlm(). If a node body runs on a
//      context the store can't see, every embed/hype call inside the graph loses
//      its traceId and traceName and the dashboard silently fragments.
//   2. The OpenTelemetry active span — observedTrace() sets the Langfuse parent.
//      If a node doesn't see it, its spans become orphan traces rather than
//      children, and the Langfuse hierarchy breaks.
//
// If either assertion fails, do not port anything to LangGraph: uninstall it.
// These stay as permanent regression tests, because a LangGraph upgrade
// changing its scheduler would break observability silently otherwise.

import { describe, it, expect, beforeAll } from "vitest";
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { trace as otelTrace, context as otelContext } from "@opentelemetry/api";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { withTrace, currentTraceMeta } from "@/lib/observability/telemetry";

// Mirror production: src/instrumentation.ts registers a NodeTracerProvider,
// and .register() is what installs OTel's AsyncLocalStorage context manager.
// WITHOUT it the global context manager is a no-op that propagates nothing —
// so a gate run without this setup measures the harness, not LangGraph.
beforeAll(() => {
  new NodeTracerProvider().register();
});

const State = Annotation.Root({
  seen: Annotation<string[]>({
    reducer: (a, b) => a.concat(b),
    default: () => [],
  }),
});

describe("gate 1 — AsyncLocalStorage survives the graph scheduler", () => {
  it("resolves the enclosing trace inside a node body", async () => {
    const captured: (string | undefined)[] = [];

    const graph = new StateGraph(State)
      .addNode("first", async () => {
        captured.push(currentTraceMeta()?.name);
        return { seen: ["first"] };
      })
      .addNode("second", async () => {
        captured.push(currentTraceMeta()?.name);
        return { seen: ["second"] };
      })
      .addEdge(START, "first")
      .addEdge("first", "second")
      .addEdge("second", END)
      .compile();

    const out = await withTrace("ingest", () => graph.invoke({ seen: [] }), {
      userId: "u1",
      sessionId: "s1",
    });

    expect(out.seen).toEqual(["first", "second"]);
    // Both nodes must see the trace — not just the first one.
    expect(captured).toEqual(["ingest", "ingest"]);
  });

  it("carries userId/sessionId into nodes, so recordLlm can stamp them", async () => {
    let meta: ReturnType<typeof currentTraceMeta>;
    const graph = new StateGraph(State)
      .addNode("only", async () => {
        meta = currentTraceMeta();
        return { seen: ["only"] };
      })
      .addEdge(START, "only")
      .addEdge("only", END)
      .compile();

    await withTrace("ingest", () => graph.invoke({ seen: [] }), {
      userId: "user-42",
      sessionId: "set-7",
    });

    expect(meta).toMatchObject({ userId: "user-42", sessionId: "set-7" });
  });

  it("still resolves inside parallel branches", async () => {
    const seenNames = new Set<string | undefined>();
    const graph = new StateGraph(State)
      .addNode("a", async () => {
        seenNames.add(currentTraceMeta()?.name);
        return { seen: ["a"] };
      })
      .addNode("b", async () => {
        seenNames.add(currentTraceMeta()?.name);
        return { seen: ["b"] };
      })
      .addEdge(START, "a")
      .addEdge(START, "b")
      .addEdge("a", END)
      .addEdge("b", END)
      .compile();

    await withTrace("ingest", () => graph.invoke({ seen: [] }));
    expect([...seenNames]).toEqual(["ingest"]);
  });
});

describe("gate 2 — the OpenTelemetry active span survives the graph scheduler", () => {
  it("sees the enclosing span inside a node, so Langfuse nests instead of orphaning", async () => {
    const tracer = otelTrace.getTracer("gate");
    const parent = tracer.startSpan("ingest");
    let childOfParent = false;
    let sawAnySpan = false;

    const graph = new StateGraph(State)
      .addNode("only", async () => {
        const active = otelTrace.getActiveSpan();
        sawAnySpan = !!active;
        childOfParent =
          active?.spanContext().traceId === parent.spanContext().traceId;
        return { seen: ["only"] };
      })
      .addEdge(START, "only")
      .addEdge("only", END)
      .compile();

    await otelContext.with(otelTrace.setSpan(otelContext.active(), parent), () =>
      graph.invoke({ seen: [] })
    );
    parent.end();

    expect(sawAnySpan).toBe(true);
    // Same traceId => the node's spans will hang under observedTrace's root.
    expect(childOfParent).toBe(true);
  });
});
