# ADR-001 — Where LangChain / LangGraph belong in tutoria

**Status:** accepted · **Date:** 2026-07-06

## The question

> "Migrate to use LangChain or LangGraph **in the right place**, instead of going
> without a framework as we do today. The goal is reasonably clean code, a better
> experience, and AI features that are more robust and more functional."

## Decision

**Adopt LangGraph for document ingestion.** Keep the rest of the LangChain
ecosystem out, and enforce that with a lint rule rather than a convention.

Ingestion is the one AI workload here that is genuinely a durable, multi-phase
lifecycle rather than a straight line pretending to be one, and the only one
with no latency budget. Everywhere else, model access stays on the provider
registry in `src/lib/llm.ts`.

## A correction, recorded on purpose

An earlier draft of this ADR argued against LangChain partly because
`@langchain/openai` declares `engines: node >= 22` while the dev machine runs
v20.17.0. **That was a bad argument and it was rejected.** The runtime is a
deployment choice, not a property of whoever's laptop ran `npm install`. The
right response was to pin Node, not to route around it.

So: `engines: { node: ">=22" }`, `.nvmrc` → 24, and a `Dockerfile` on
`node:24-alpine` (Krypton, the active LTS). Before this, `package.json` had **no
`engines` field at all** — the real defect was that the Node version was
unpinned, which is exactly what made it look like a constraint.

For the record, LangGraph never needed 22 anyway: `@langchain/langgraph`
declares `node >= 18` and `@langchain/core` `node >= 20`.

## Why ingestion, specifically

It clears the admission test below on all three counts:

- **(a) a bounded loop** — batches over a document's chunks;
- **(b) 2+ exits with different user-visible outcomes** — ready / failed / ready
  but un-enriched;
- **(c) state that must survive those paths** — whether the chunks are already
  committed decides whether a later failure is allowed to downgrade the document.

And it converts a comment into a structural guarantee. The rule *"once the
chunks are committed and the document is ready, nothing may mark it failed"*
used to be prose, and the code contradicted it: HyPE enrichment ran inside the
same `try` as the insert, so one failed enrichment call wrote `status='failed'`
over an index that was already committed and searchable. The student re-uploaded
— and with no `DELETE` anywhere, the corpus doubled, both copies then matching in
RRF fusion.

In the graph, `hype` is downstream of `ready` and **has no edge to `fail`**. You
cannot reintroduce that bug without redrawing the graph, and
`ingest-graph.test.ts` asserts the reachability directly from the compiled graph.

## The gate it had to pass first

LangGraph was only worth adopting if a node stayed a first-class citizen of this
app's observability. Two things had to survive its scheduler, neither documented
as guaranteed:

1. **AsyncLocalStorage** — `recordLlm()` reads `traceCtx` to group calls. If a
   node body runs on a context the store can't see, every embed/hype call inside
   the graph loses its `traceId` and the dashboard silently fragments.
2. **The OTel active span** — `observedTrace()` sets the Langfuse parent. If a
   node doesn't see it, its spans orphan instead of nesting.

**Both passed, including across parallel branches** (`ingest-graph.gate.test.ts`,
4/4). One note for anyone re-running it: without a registered
`NodeTracerProvider`, OTel's global context manager is a **no-op** that
propagates nothing, so a gate run without that setup measures the harness, not
LangGraph. The test registers one, mirroring `src/instrumentation.ts`.

These stay as permanent regression tests — a LangGraph upgrade that changed the
scheduler would otherwise break observability silently.

## Why the rest of the ecosystem stays out

Not Node, and not taste. Three concrete couplings:

1. **The provider registry has no LangChain equivalent.**
   `LLM_PROVIDER=claude-code` shells out to the local `claude` CLI so dev tokens
   bill a subscription instead of API credits. There is no `BaseChatModel` for
   that, nor for `fastProvider()`'s latency routing.
2. **Cost accounting would fork.** `recordLlm()` has one writer and no subscriber
   mechanism; feeding it from LangChain means hand-writing a
   `BaseCallbackHandler` that reconstructs ten fields from generic run envelopes,
   with silent failure modes (miss the raw model id and `pricing.ts` returns 0,
   so the call reads as free).
3. **A second observability vendor.** `@langchain/core` hard-depends on
   `langsmith`, in a codebase whose constraint is one OTel pipeline.

Measured footprint of what we *did* install: `@langchain` 26 MB + `langsmith`
5.1 MB + `js-tiktoken` 21 MB ≈ **52 MB**. Paid once, off the latency path,
enforced to stay there.

Enforcement is `no-restricted-imports` in `eslint.config.mjs`: every
`@langchain/*` is an error under `src/`, with `src/lib/rag/ingest-graph.ts` and
its gate test as the only exemptions. Verified in both directions.

## What the code was ALSO missing, and no framework would have fixed

A runtime contract at the model boundary. The lesson DSL was described in
**three** places that could diverge — the TypeScript union `LessonOp`, the
hand-written JSON Schema sent to the model, and a `KNOWN_OPS` string set — and
**none checked op shape**.

`generateObject` only guarantees the output parses as JSON. `jsonSchema()`
accepts a `validate` option the app never passed, and `@ai-sdk/deepseek` strips
the schema entirely, so on the live board the DSL was enforced by prompt text
alone. `{op:"title"}` with no `text` passed every check, reached
`op.text.trim()` in `figboard-layout.ts`, and — with no error boundary anywhere
in `src/` — took down the React subtree **mid-voice-session** while the Python
agent kept narrating a board the browser no longer had.

That is now `src/lib/whiteboard-schema.ts` (zod discriminated union,
coerce-and-drop), plus a `FigboardErrorBoundary` so the board fails alone.

## Net dependency change

`+@langchain/langgraph`, `+@langchain/core`, `+zod` (already deduped on disk —
zero bytes), `+vitest` (dev); `−langfuse@3` (unused), `−@anthropic-ai/sdk`
(dead).

## Admission test for any future graph

Write a **function** unless all three hold: (a) a bounded loop, (b) two or more
exits with genuinely different user-visible outcomes, and (c) state that must
survive across those paths.

## Revisit the scope when any TWO hold

- A real job runner exists, so a checkpointer has something to resume.
- An AI flow needs more than three conditional branches, or a human-in-the-loop
  pause.
- The eval harness shows a graph-shaped feature measurably beating the
  straight-line version.

## Honest caveat

Most of what was actually wrong here was not orchestration, and the graph did
not fix it: retrieval that reported an embeddings outage to students as a fact
about their own documents; a quiz scoped to the wrong classeur; several comments
that no longer described the code. In a codebase this deliberately commented,
**comments that lie are the real cleanliness defect** — making the code fulfil
its own documented intent is framework-independent work, and most of this
migration was that.
