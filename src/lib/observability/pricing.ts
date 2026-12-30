// Cost model for the observability module. Rates are USD and EDITABLE — providers
// change prices often, so treat these as config, not truth. Override any of them
// at runtime with OBS_PRICES_JSON (a JSON object merged over the defaults), e.g.
//   OBS_PRICES_JSON={"deepseek-chat":{"in":0.28,"out":0.42}}
//
// Token prices are per 1,000,000 tokens. Non-token media (TTS chars, STT minutes)
// have their own units below.

export interface TokenRate {
  in: number; // USD per 1M input tokens
  out: number; // USD per 1M output tokens
}

// Defaults (as of mid-2026 — verify against each provider's pricing page).
const DEFAULT_TOKEN_PRICES: Record<string, TokenRate> = {
  // DeepSeek — the cheap/fast default for the live board.
  "deepseek-chat": { in: 0.28, out: 0.42 },
  "deepseek-reasoner": { in: 0.55, out: 2.19 },
  // Anthropic Claude (API).
  "claude-sonnet-4-6": { in: 3, out: 15 },
  "claude-opus-4-8": { in: 15, out: 75 },
  "claude-haiku-4-5": { in: 0.8, out: 4 },
  // claude-code CLI aliases — we capture the REAL cost from the CLI envelope
  // (total_cost_usd), so these are only a fallback if that's missing.
  sonnet: { in: 3, out: 15 },
  haiku: { in: 0.8, out: 4 },
  opus: { in: 15, out: 75 },
  // OpenAI embeddings (RAG).
  "text-embedding-3-large": { in: 0.13, out: 0 },
  "text-embedding-3-small": { in: 0.02, out: 0 },
};

// Media rates.
const DEFAULT_ELEVENLABS_PER_1K_CHARS = 0.15; // USD / 1000 characters (plan-dependent)
const DEFAULT_DEEPGRAM_PER_MINUTE = 0.0043; // USD / minute (nova-2/3, pay-as-you-go)

function tokenPrices(): Record<string, TokenRate> {
  const base = { ...DEFAULT_TOKEN_PRICES };
  const raw = process.env.OBS_PRICES_JSON;
  if (raw) {
    try {
      Object.assign(base, JSON.parse(raw));
    } catch {
      // Bad override JSON must never break costing — ignore and use defaults.
    }
  }
  return base;
}

const num = (v: string | undefined, d: number) => {
  // An empty/whitespace env var means "unset" → default (Number("") is 0, which
  // would silently zero the rate; matches the Python mirror in agent/obs.py).
  const s = (v ?? "").trim();
  if (s === "") return d;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

/** Cost of one token-based LLM call. Unknown model → 0 (still traced, just
 *  uncosted — add its rate to the table / OBS_PRICES_JSON). Never returns NaN:
 *  a partial OBS_PRICES_JSON override (missing in/out) must not poison the total. */
export function tokenCostUsd(
  model: string,
  usage: { inputTokens?: number | null; outputTokens?: number | null }
): number {
  const rate = tokenPrices()[model];
  if (!rate) return 0;
  const inRate = Number.isFinite(rate.in) ? rate.in : 0;
  const outRate = Number.isFinite(rate.out) ? rate.out : 0;
  const inTok = usage.inputTokens ?? 0;
  const outTok = usage.outputTokens ?? 0;
  const cost = (inTok * inRate + outTok * outRate) / 1_000_000;
  return Number.isFinite(cost) ? cost : 0;
}

/** True when we have a published rate for this model (so the dashboard can flag
 *  uncosted calls instead of silently reporting $0). */
export function isModelPriced(model: string): boolean {
  return model in tokenPrices();
}

/** ElevenLabs TTS cost from character count. */
export function ttsCostUsd(chars: number): number {
  return (chars / 1000) * num(process.env.OBS_ELEVENLABS_PER_1K_CHARS, DEFAULT_ELEVENLABS_PER_1K_CHARS);
}

/** Deepgram STT cost from audio minutes. */
export function sttCostUsd(minutes: number): number {
  return minutes * num(process.env.OBS_DEEPGRAM_PER_MINUTE, DEFAULT_DEEPGRAM_PER_MINUTE);
}
