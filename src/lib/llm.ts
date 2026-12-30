// Provider-agnostic LLM access for every server-side generation in the app.
// ONE env switch decides who serves the tokens:
//
//   LLM_PROVIDER = anthropic | deepseek | ollama | claude-code
//   TUTOR_MODEL  = model id WITHIN that provider (optional — sane default per provider)
//
//   • anthropic   — Claude API (pay-per-token). Richest: vision + PDF.
//   • deepseek    — DeepSeek API (≈10-30× cheaper than Sonnet). Text-only.
//   • ollama      — any local model via Ollama's OpenAI-compatible endpoint. Free.
//   • claude-code — DEV ONLY: routes calls through the local `claude` CLI in
//                   headless mode, so tokens bill the developer's Claude
//                   SUBSCRIPTION (Pro/Max quota) instead of API credits.
//                   Hard-disabled in production builds.
//
// The three API providers ride the Vercel AI SDK (generateText/generateObject —
// uniform interface, JSON-mode/tool quirks handled per provider, schema-validated
// retries). claude-code is a thin child-process bridge behind the same two calls.
//
// Embeddings are NOT here — they stay on OpenAI in src/lib/ai.ts (src/lib/rag).

import { spawn } from "node:child_process";
import { generateText, generateObject, jsonSchema } from "ai";
import type { JSONSchema7 } from "@ai-sdk/provider";
import { startObservation } from "@langfuse/tracing";
import { recordLlm, currentTraceMeta, captureIO } from "@/lib/observability/telemetry";
import { tokenCostUsd, isModelPriced } from "@/lib/observability/pricing";

/** Hand-written JSON Schemas (the old Anthropic `input_schema` objects) are typed
 *  loosely — accept that shape and cast once here, instead of forcing `as const`
 *  ceremony onto every schema literal in the app. */
export type LooseJsonSchema = Record<string, unknown>;
import { createAnthropic } from "@ai-sdk/anthropic";
import { createDeepSeek } from "@ai-sdk/deepseek";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export type LlmProvider = "anthropic" | "deepseek" | "ollama" | "claude-code";

const DEFAULT_MODEL: Record<LlmProvider, string> = {
  anthropic: "claude-sonnet-4-6",
  deepseek: "deepseek-chat",
  ollama: "qwen2.5:7b",
  // Dev bridge defaults to haiku: a sonnet board took ~52s of dead air in a live
  // voice session — haiku lands in ~15-20s and dev boards don't need sonnet.
  // Want sonnet quality anyway? Set TUTOR_MODEL=sonnet.
  "claude-code": "haiku",
};

/** A photo or PDF attached to a generation (whiteboard "draw this exercise"). */
export type LlmMedia =
  | { kind: "image"; mediaType: string; data: string } // base64
  | { kind: "pdf"; data: string }; // base64

/** Thrown when the active provider can't read the attached image/PDF, so routes
 *  can answer 400 with a actionable message instead of a mystery 500. */
export class LlmMediaUnsupportedError extends Error {
  constructor(provider: LlmProvider) {
    super(
      `LLM provider "${provider}" cannot read images/PDFs — set LLM_PROVIDER=anthropic ` +
        "for media-grounded generation, or remove the attachment."
    );
    this.name = "LlmMediaUnsupportedError";
  }
}

export function llmProvider(): LlmProvider {
  const p = (process.env.LLM_PROVIDER ?? "anthropic").trim();
  if (p === "anthropic" || p === "deepseek" || p === "ollama") return p;
  if (p === "claude-code") {
    // A deployed app must never shell out to a developer CLI. Fail loudly at the
    // first call (not at import) so misconfig is visible in logs, not silent.
    if (process.env.NODE_ENV === "production")
      throw new Error("LLM_PROVIDER=claude-code is dev-only — pick an API provider in production.");
    return p;
  }
  throw new Error(`Unknown LLM_PROVIDER "${p}" (anthropic | deepseek | ollama | claude-code)`);
}

export function llmModel(): string {
  return process.env.TUTOR_MODEL?.trim() || DEFAULT_MODEL[llmProvider()];
}

/** Provider for LATENCY-CRITICAL, user-facing generation (the live board that a
 *  student is watching write itself): prefer DeepSeek when its key is set — it's
 *  ~6× faster than the claude-code dev bridge and costs cents — else fall back to
 *  the configured provider. So chat/quiz/RAG can stay on the free dev bridge
 *  while the board stays snappy. */
export function fastProvider(): LlmProvider {
  return process.env.DEEPSEEK_API_KEY ? "deepseek" : llmProvider();
}

/** Model for a resolved provider: an explicit override wins; otherwise the env
 *  TUTOR_MODEL applies only to the CONFIGURED provider (it's tuned for it), and a
 *  different (overridden) provider uses its own default. */
function modelFor(provider: LlmProvider): string {
  if (provider === llmProviderRaw()) return process.env.TUTOR_MODEL?.trim() || DEFAULT_MODEL[provider];
  return DEFAULT_MODEL[provider];
}

/** The configured provider WITHOUT the prod claude-code guard (for comparison). */
function llmProviderRaw(): string {
  return (process.env.LLM_PROVIDER ?? "anthropic").trim();
}

/** Only Anthropic reads images/PDF among the wired providers. */
export function llmSupportsMedia(provider: LlmProvider = llmProvider()): boolean {
  return provider === "anthropic";
}

// ── AI SDK model factory (the three API providers) ───────────────────────────

function apiModel(provider: LlmProvider, model: string) {
  switch (provider) {
    case "anthropic":
      return createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY })(model);
    case "deepseek":
      return createDeepSeek({ apiKey: process.env.DEEPSEEK_API_KEY })(model);
    case "ollama":
      return createOpenAICompatible({
        name: "ollama",
        baseURL: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1",
      })(model);
    default:
      throw new Error(`apiModel() called for non-API provider "${provider}"`);
  }
}

type UserPart =
  | { type: "text"; text: string }
  | { type: "image"; image: string; mediaType?: string }
  | { type: "file"; data: string; mediaType: string };

function toParts(prompt: string, media?: LlmMedia | null): UserPart[] {
  const parts: UserPart[] = [];
  if (media?.kind === "image")
    parts.push({ type: "image", image: media.data, mediaType: media.mediaType });
  else if (media?.kind === "pdf")
    parts.push({ type: "file", data: media.data, mediaType: "application/pdf" });
  parts.push({ type: "text", text: prompt });
  return parts;
}

// ── Public surface ────────────────────────────────────────────────────────────

interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number; // set when the provider reports real cost (claude-code CLI)
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

interface IO {
  system?: string;
  input?: string;
  output?: string;
}

/** Emit one observability event for a completed (or failed) model call. */
function trace(op: string, provider: string, model: string, start: number, u: Usage, ok: boolean, io?: IO, error?: string) {
  const priced = u.costUsd != null || isModelPriced(model);
  recordLlm({
    op,
    provider,
    model,
    latencyMs: Date.now() - start,
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    costUsd: u.costUsd ?? tokenCostUsd(model, u),
    priced,
    ok,
    error,
    system: io?.system,
    input: io?.input,
    output: io?.output,
  });
}

/** Plain text generation. Pass `provider` (e.g. `fastProvider()`) to override the
 *  configured provider for this one call; `op` labels it in observability. */
export async function llmText(opts: {
  system?: string;
  prompt: string;
  maxTokens?: number;
  provider?: LlmProvider;
  op?: string;
}): Promise<string> {
  const provider = opts.provider ?? llmProvider();
  const model = modelFor(provider);
  const op = opts.op ?? "llm.text";
  const start = Date.now();
  const io: IO = { system: opts.system, input: opts.prompt };
  try {
    if (provider === "claude-code") {
      const r = await claudeCodeRun(opts.system, opts.prompt, model);
      trace(op, provider, model, start, r, true, { ...io, output: r.text });
      lfGeneration(op, model, r, { ...io, output: r.text }, true);
      return r.text;
    }
    const res = await generateText({
      model: apiModel(provider, model),
      system: opts.system,
      prompt: opts.prompt,
      maxOutputTokens: opts.maxTokens,
      experimental_telemetry: aiTelemetry(op),
    });
    trace(op, provider, model, start, { inputTokens: res.usage.inputTokens, outputTokens: res.usage.outputTokens }, true, { ...io, output: res.text });
    return res.text;
  } catch (e) {
    trace(op, provider, model, start, {}, false, io, errMsg(e));
    throw e;
  }
}

/**
 * Structured generation against a JSON Schema (replaces the old Anthropic
 * "forced tool" pattern — same schemas, provider-agnostic). Throws on failure;
 * callers map that to their 502/catch paths.
 */
export async function llmObject<T>(opts: {
  system?: string;
  prompt: string;
  schema: LooseJsonSchema;
  media?: LlmMedia | null;
  maxTokens?: number;
  provider?: LlmProvider;
  op?: string;
}): Promise<T> {
  const provider = opts.provider ?? llmProvider();
  const model = modelFor(provider);
  const op = opts.op ?? "llm.object";
  if (opts.media && !llmSupportsMedia(provider)) throw new LlmMediaUnsupportedError(provider);

  const start = Date.now();
  const io: IO = { system: opts.system, input: opts.prompt };
  try {
    if (provider === "claude-code") {
      const r = await claudeCodeJson<T>(opts.system, opts.prompt, opts.schema, model);
      const rio = { ...io, output: safeJson(r.value) };
      trace(op, provider, model, start, r, true, rio);
      lfGeneration(op, model, r, rio, true);
      return r.value;
    }
    const res = await generateObject({
      model: apiModel(provider, model),
      schema: jsonSchema<T>(opts.schema as JSONSchema7),
      system: opts.system,
      messages: [{ role: "user", content: toParts(opts.prompt, opts.media) }],
      maxOutputTokens: opts.maxTokens,
      experimental_telemetry: aiTelemetry(op),
    });
    trace(op, provider, model, start, { inputTokens: res.usage?.inputTokens, outputTokens: res.usage?.outputTokens }, true, { ...io, output: safeJson(res.object) });
    return res.object;
  } catch (e) {
    trace(op, provider, model, start, {}, false, io, errMsg(e));
    throw e;
  }
}

const safeJson = (v: unknown): string => {
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
};

// ── Langfuse (via OpenTelemetry) ──────────────────────────────────────────────
// AI-SDK calls export automatically through experimental_telemetry (below); the
// claude-code bridge doesn't use the AI SDK, so we create its Langfuse generation
// by hand. Both attach the trace's user/session and nest under the route's parent
// span. Best-effort — a Langfuse hiccup must never affect the request.

/** Telemetry option for AI-SDK generateText/generateObject. recordInputs/Outputs
 *  honour OBS_CAPTURE_IO so the one privacy knob gates the Langfuse export too. */
function aiTelemetry(op: string) {
  const m = currentTraceMeta();
  const metadata: Record<string, string> = {};
  if (m?.userId) metadata.userId = m.userId;
  if (m?.sessionId) metadata.sessionId = m.sessionId;
  const io = captureIO();
  return { isEnabled: true, functionId: op, metadata, recordInputs: io, recordOutputs: io };
}

/** Emit a Langfuse generation for a non-AI-SDK call (the claude-code bridge).
 *  Content (input/output) is only sent when OBS_CAPTURE_IO allows it. */
function lfGeneration(op: string, model: string, u: Usage, io: IO, ok: boolean, error?: string) {
  try {
    const m = currentTraceMeta();
    const withIO = captureIO();
    startObservation(
      op,
      {
        model,
        input: withIO && (io.system || io.input) ? { system: io.system, prompt: io.input } : undefined,
        output: withIO ? io.output : undefined,
        usageDetails: { input: u.inputTokens ?? 0, output: u.outputTokens ?? 0 },
        costDetails: { total: u.costUsd ?? tokenCostUsd(model, u) },
        level: ok ? "DEFAULT" : "ERROR",
        statusMessage: error,
        metadata: { provider: "claude-code", userId: m?.userId, sessionId: m?.sessionId },
      },
      { asType: "generation" }
    ).end();
  } catch {
    /* never break the request on a telemetry error */
  }
}

// ── claude-code bridge (dev-only) ─────────────────────────────────────────────
// `claude -p` headless: prompt on stdin, one-shot, no tools, JSON envelope out.
// Bills the developer's subscription — the whole point — so the child env MUST
// NOT carry ANTHROPIC_API_KEY (the CLI would silently prefer it and bill the
// API account instead).

const CLAUDE_TIMEOUT_MS = 180_000;

function claudeCodeExec(args: string[], stdin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
    delete env.ANTHROPIC_BASE_URL;
    const child = spawn("claude", args, { env });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("claude-code bridge timed out"));
    }, CLAUDE_TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`claude CLI not runnable: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`claude CLI exit ${code}: ${err.slice(0, 400)}`));
      resolve(out);
    });
    // If the CLI dies before draining stdin, the write EPIPEs — as a stream
    // 'error' event, which is FATAL to the whole Node process unless handled.
    child.stdin.on("error", () => {});
    child.stdin.write(stdin);
    child.stdin.end();
  });
}

interface ClaudeCodeResult extends Usage {
  text: string;
}

async function claudeCodeRun(
  system: string | undefined,
  prompt: string,
  model: string
): Promise<ClaudeCodeResult> {
  const args = ["-p", "--output-format", "json", "--model", model, "--tools", ""];
  if (system) args.push("--system-prompt", system);
  const raw = await claudeCodeExec(args, prompt);
  const envelope = JSON.parse(raw) as {
    is_error?: boolean;
    result?: string;
    total_cost_usd?: number;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  if (envelope.is_error) throw new Error(`claude-code error: ${envelope.result?.slice(0, 400)}`);
  // The CLI reports the REAL API-equivalent cost + tokens — capture them (the
  // spend is on the dev's subscription, but the cost figure is accurate).
  return {
    text: envelope.result ?? "",
    inputTokens: envelope.usage?.input_tokens,
    outputTokens: envelope.usage?.output_tokens,
    costUsd: envelope.total_cost_usd,
  };
}

/** Strip ```json fences a chatty model may add despite instructions. */
function unfence(s: string): string {
  return s.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
}

async function claudeCodeJson<T>(
  system: string | undefined,
  prompt: string,
  schema: LooseJsonSchema,
  model: string
): Promise<{ value: T } & Usage> {
  const jsonSystem =
    (system ? `${system}\n\n` : "") +
    "Respond with ONLY one valid JSON object matching this JSON Schema — no prose, " +
    `no markdown fences:\n${JSON.stringify(schema)}`;
  const first = await claudeCodeRun(jsonSystem, prompt, model);
  const acc: Usage = {
    inputTokens: first.inputTokens ?? 0,
    outputTokens: first.outputTokens ?? 0,
    costUsd: first.costUsd ?? 0,
  };
  try {
    return { value: JSON.parse(unfence(first.text)) as T, ...acc };
  } catch {
    // One repair pass: show the model its own broken output (its cost adds up).
    const fixed = await claudeCodeRun(
      jsonSystem,
      `${prompt}\n\nYour previous reply was not valid JSON:\n${first.text.slice(0, 2000)}\n\nReturn ONLY the corrected JSON object.`,
      model
    );
    acc.inputTokens = (acc.inputTokens ?? 0) + (fixed.inputTokens ?? 0);
    acc.outputTokens = (acc.outputTokens ?? 0) + (fixed.outputTokens ?? 0);
    acc.costUsd = (acc.costUsd ?? 0) + (fixed.costUsd ?? 0);
    return { value: JSON.parse(unfence(fixed.text)) as T, ...acc };
  }
}
