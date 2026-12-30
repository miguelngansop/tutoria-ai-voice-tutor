// Observability core — records every model call (LLM, embeddings) with tokens,
// cost and latency. Three sinks, all best-effort and NON-BLOCKING: observability
// must never add latency to, or throw on, the request path.
//   1. In-memory ring buffer  — powers the /observability dev dashboard (same
//      server process in dev; Langfuse is the store of record for prod).
//   2. JSONL file (opt-in)     — durable local log when OBS_JSONL=1.
//   3. Langfuse (opt-in)       — the real platform, when LANGFUSE_* is set.
//
// Trace grouping uses AsyncLocalStorage: wrap a unit of work in withTrace("draw",
// …) and every model call inside it auto-attaches to that trace — no id threading.
//
// SERVER ONLY (uses node:fs / node:async_hooks). Imported by lib/llm.ts.

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

export interface LlmEvent {
  id: string;
  ts: number; // epoch ms
  traceId?: string;
  traceName?: string;
  op: string; // "draw" | "chat" | "query-transform" | "quiz" | "hype" | "embed" | …
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number;
  priced: boolean; // false → cost is $0 because no rate is known (not truly free)
  ok: boolean;
  error?: string;
  // Full I/O for debugging — captured unless OBS_CAPTURE_IO=0, truncated to
  // OBS_IO_MAX_CHARS. Prompts contain lesson/material content but NEVER API keys
  // (keys are not part of any prompt). Stays local (ring/JSONL) + your Langfuse.
  system?: string;
  input?: string;
  output?: string;
}

// Smaller ring than metadata-only: each event may now carry ~2× IO_MAX chars.
const RING_MAX = Number(process.env.OBS_RING_MAX) || 2000;
const ring: LlmEvent[] = [];

/** Whether to capture prompt/response content. THE single privacy knob — it now
 *  governs BOTH the local ring and the Langfuse export (see lib/llm.ts). */
export const captureIO = () => process.env.OBS_CAPTURE_IO !== "0";
const ioMax = () => {
  const n = Number(process.env.OBS_IO_MAX_CHARS);
  return Number.isFinite(n) && n > 0 ? n : 8000;
};
/** Truncate a captured string (never throws; null-safe). CRITICAL: V8's
 *  String.slice returns a view that keeps the WHOLE parent string alive, and the
 *  template concat below doesn't flatten it — so we force a fresh flat copy of the
 *  prefix (Buffer round-trip) before concatenating. Without this the ring pins
 *  every original multi-MB prompt/output and grows to GBs (verified). */
function clip(s: string | undefined): string | undefined {
  if (s == null) return undefined;
  const max = ioMax();
  if (s.length <= max) return s;
  const prefix = Buffer.from(s.slice(0, max), "utf8").toString("utf8"); // detach from parent
  return `${prefix}… [+${s.length - max} chars]`;
}

interface TraceMeta {
  id: string;
  name: string;
  userId?: string;
  sessionId?: string;
}
const traceCtx = new AsyncLocalStorage<TraceMeta>();

/** Group all model calls made inside `fn` under one trace (auto-attached). The
 *  optional userId/sessionId flow to Langfuse (via the AI-SDK telemetry metadata
 *  in lib/llm.ts) for user/session filtering. */
export function withTrace<T>(
  name: string,
  fn: () => Promise<T>,
  meta?: { userId?: string; sessionId?: string }
): Promise<T> {
  return traceCtx.run({ id: randomUUID(), name, userId: meta?.userId, sessionId: meta?.sessionId }, fn);
}

/** The current trace's user/session (for attaching to Langfuse observations). */
export function currentTraceMeta(): { userId?: string; sessionId?: string; name?: string } | undefined {
  const t = traceCtx.getStore();
  return t ? { userId: t.userId, sessionId: t.sessionId, name: t.name } : undefined;
}

/** Record one model call. Never throws; never blocks (IO sinks are fire-and-forget). */
export function recordLlm(
  e: Omit<LlmEvent, "id" | "ts" | "traceId" | "traceName"> & { traceId?: string; traceName?: string }
): void {
  try {
    const trace = traceCtx.getStore();
    const io = captureIO();
    const ev: LlmEvent = {
      id: randomUUID(),
      ts: Date.now(),
      traceId: e.traceId ?? trace?.id,
      traceName: e.traceName ?? trace?.name,
      ...e,
      system: io ? clip(e.system) : undefined,
      input: io ? clip(e.input) : undefined,
      output: io ? clip(e.output) : undefined,
    };
    ring.push(ev);
    if (ring.length > RING_MAX) ring.splice(0, ring.length - RING_MAX);
    if (process.env.OBS_JSONL === "1") void appendJsonl(ev);
    // NB: Langfuse is fed via OpenTelemetry now (AI-SDK experimental_telemetry +
    // manual @langfuse/tracing observations in lib/llm.ts), NOT from here — this
    // ring stays the local dashboard's source of truth only.
  } catch {
    // Observability is never allowed to break the app.
  }
}

// ── Dashboard reads ───────────────────────────────────────────────────────────

export function recentEvents(limit = 200): LlmEvent[] {
  return ring.slice(-limit).reverse();
}

export interface ObsSummary {
  totalCostUsd: number;
  totalCalls: number;
  errorRate: number;
  uncostedCalls: number; // calls whose model had no rate
  byModel: { model: string; provider: string; calls: number; costUsd: number; errors: number }[];
  byOp: { op: string; calls: number; costUsd: number; avgLatencyMs: number }[];
  latencyMs: { p50: number; p95: number };
  windowStart: number | null;
}

export function summarize(sinceMs?: number): ObsSummary {
  const from = sinceMs ?? 0;
  const evs = ring.filter((e) => e.ts >= from);
  const totalCost = evs.reduce((s, e) => s + e.costUsd, 0);
  const errors = evs.filter((e) => !e.ok).length;
  const uncosted = evs.filter((e) => e.ok && !e.priced).length;

  const modelMap = new Map<string, { model: string; provider: string; calls: number; costUsd: number; errors: number }>();
  for (const e of evs) {
    const k = `${e.provider}/${e.model}`;
    const m = modelMap.get(k) ?? { model: e.model, provider: e.provider, calls: 0, costUsd: 0, errors: 0 };
    m.calls++; m.costUsd += e.costUsd; if (!e.ok) m.errors++;
    modelMap.set(k, m);
  }
  const opMap = new Map<string, { op: string; calls: number; costUsd: number; totalLat: number }>();
  for (const e of evs) {
    const m = opMap.get(e.op) ?? { op: e.op, calls: 0, costUsd: 0, totalLat: 0 };
    m.calls++; m.costUsd += e.costUsd; m.totalLat += e.latencyMs;
    opMap.set(e.op, m);
  }
  const lats = evs.map((e) => e.latencyMs).sort((a, b) => a - b);
  const pct = (p: number) => (lats.length ? lats[Math.min(lats.length - 1, Math.floor((p / 100) * lats.length))] : 0);

  return {
    totalCostUsd: totalCost,
    totalCalls: evs.length,
    errorRate: evs.length ? errors / evs.length : 0,
    uncostedCalls: uncosted,
    byModel: [...modelMap.values()].sort((a, b) => b.costUsd - a.costUsd),
    byOp: [...opMap.values()]
      .map((m) => ({ op: m.op, calls: m.calls, costUsd: m.costUsd, avgLatencyMs: Math.round(m.totalLat / m.calls) }))
      .sort((a, b) => b.costUsd - a.costUsd),
    latencyMs: { p50: pct(50), p95: pct(95) },
    windowStart: evs.length ? evs[0].ts : null,
  };
}

// ── Sinks ─────────────────────────────────────────────────────────────────────

async function appendJsonl(ev: LlmEvent): Promise<void> {
  try {
    const { appendFile, mkdir } = await import("node:fs/promises");
    const dir = `${process.cwd()}/.observability`;
    await mkdir(dir, { recursive: true });
    await appendFile(`${dir}/llm-events.jsonl`, JSON.stringify(ev) + "\n");
  } catch {
    /* best-effort */
  }
}
