"""
Observability for the voice agent — mirrors the app's src/lib/observability. It
records the REAL cost of a conversation: DeepSeek LLM tokens, ElevenLabs TTS
characters, Deepgram STT minutes, plus tool timings (draw/search). Sinks are all
best-effort and NEVER raise into the agent:
  • structured logs (always)
  • JSONL file  .observability/agent-events.jsonl   (when OBS_JSONL=1)
  • Langfuse    (when LANGFUSE_* is set; dynamic import, degrades to no-op)

Rates come from the same env knobs as the TS side (OBS_PRICES_JSON,
OBS_ELEVENLABS_PER_1K_CHARS, OBS_DEEPGRAM_PER_MINUTE) so both agree.
"""

import json
import logging
import os
import time

logger = logging.getLogger("tutoria.obs")

# ── Pricing (mirror of src/lib/observability/pricing.ts) ──────────────────────
_DEFAULT_TOKEN_PRICES = {
    "deepseek-chat": {"in": 0.28, "out": 0.42},
    "deepseek-reasoner": {"in": 0.55, "out": 2.19},
    "claude-sonnet-4-6": {"in": 3.0, "out": 15.0},
    "claude-haiku-4-5": {"in": 0.8, "out": 4.0},
    "claude-opus-4-8": {"in": 15.0, "out": 75.0},
}


def _token_prices() -> dict:
    prices = dict(_DEFAULT_TOKEN_PRICES)
    raw = os.environ.get("OBS_PRICES_JSON")
    if raw:
        try:
            prices.update(json.loads(raw))
        except Exception:
            pass
    return prices


def _num(env: str, default: float) -> float:
    try:
        v = float(os.environ.get(env, ""))
        return v if v >= 0 else default
    except (ValueError, TypeError):
        return default


def llm_cost(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    rate = _token_prices().get(model)
    if not rate:
        return 0.0
    # .get with fallback so a partial OBS_PRICES_JSON override can't crash costing.
    return (prompt_tokens * rate.get("in", 0) + completion_tokens * rate.get("out", 0)) / 1_000_000


def tts_cost(chars: int) -> float:
    return (chars / 1000) * _num("OBS_ELEVENLABS_PER_1K_CHARS", 0.15)


def stt_cost(minutes: float) -> float:
    return minutes * _num("OBS_DEEPGRAM_PER_MINUTE", 0.0043)


# ── Sinks ─────────────────────────────────────────────────────────────────────
_langfuse = None
_langfuse_tried = False


def _to_langfuse(ev: dict) -> None:
    global _langfuse, _langfuse_tried
    if not (os.environ.get("LANGFUSE_SECRET_KEY") and os.environ.get("LANGFUSE_PUBLIC_KEY")):
        return
    try:
        if _langfuse is None and not _langfuse_tried:
            _langfuse_tried = True
            from langfuse import Langfuse  # type: ignore

            _langfuse = Langfuse(
                public_key=os.environ["LANGFUSE_PUBLIC_KEY"],
                secret_key=os.environ["LANGFUSE_SECRET_KEY"],
                host=os.environ.get("LANGFUSE_HOST", "https://cloud.langfuse.com"),
            )
        if _langfuse is not None:
            # Best-effort: create a scored event. API shape varies by SDK version,
            # so any failure just falls back to logs/JSONL.
            _langfuse.create_event(name=ev.get("kind", "agent"), metadata=ev)  # type: ignore
    except Exception:
        pass


_QUIET_FIELDS = {"session_id", "text", "system", "input", "output"}


def record(kind: str, **fields) -> None:
    """Record one agent observability event. Never raises."""
    try:
        ev = {"kind": kind, "ts": time.time(), **fields}
        # Keep the console log compact — big content (message text) goes to
        # JSONL/Langfuse only, not the terminal.
        logger.info("obs %s %s", kind, {k: v for k, v in fields.items() if k not in _QUIET_FIELDS})
        if os.environ.get("OBS_JSONL") == "1":
            try:
                os.makedirs(".observability", exist_ok=True)
                with open(".observability/agent-events.jsonl", "a") as f:
                    f.write(json.dumps(ev) + "\n")
            except Exception:
                pass
        _to_langfuse(ev)
    except Exception:
        pass  # observability must never break the agent


def setup_langfuse(session_id: str):
    """Wire LiveKit Agents' OpenTelemetry tracing to Langfuse (the framework
    integration — auto-captures LLM/TTS/STT spans of the voice pipeline). Returns
    the TracerProvider for force_flush, or None when Langfuse isn't configured or
    setup fails (never raises — voice must work regardless of observability)."""
    pub = os.environ.get("LANGFUSE_PUBLIC_KEY")
    sec = os.environ.get("LANGFUSE_SECRET_KEY")
    base = os.environ.get("LANGFUSE_BASE_URL") or os.environ.get("LANGFUSE_HOST")
    if not (pub and sec and base):
        return None
    try:
        from opentelemetry.sdk.trace import TracerProvider
        from livekit.agents.telemetry import set_tracer_provider
        from langfuse import Langfuse

        tp = TracerProvider()
        # session id groups a whole conversation's spans in Langfuse.
        set_tracer_provider(tp, metadata={"langfuse.session.id": session_id})
        Langfuse(
            public_key=pub,
            secret_key=sec,
            base_url=base,
            tracer_provider=tp,
            # LiveKit emits many internal spans — export them all so nothing is lost.
            should_export_span=lambda span: True,
        )
        logger.info("langfuse voice tracing enabled → %s", base)
        return tp
    except Exception:
        logger.exception("langfuse setup failed (voice tracing disabled)")
        return None


def _clip(s):
    """Truncate captured message text (mirrors the TS clip())."""
    if not s:
        return s
    try:
        m = int(os.environ.get("OBS_IO_MAX_CHARS", "8000") or "8000")
    except (ValueError, TypeError):
        m = 8000
    if m <= 0:
        m = 8000
    return s if len(s) <= m else s[:m] + f"… [+{len(s) - m} chars]"


def record_message(session_id, role, text) -> None:
    """Capture one turn of the voice conversation (student prompt / tutor reply),
    unless OBS_CAPTURE_IO=0. Truncated; never raises."""
    if os.environ.get("OBS_CAPTURE_IO") == "0" or not text:
        return
    record("message", session_id=session_id, role=role, text=_clip(text))


# The voice LLM model, set by make_llm so metric costing uses the right rate.
_llm_model = "deepseek-chat"


def set_llm_model(model: str) -> None:
    global _llm_model
    _llm_model = model or _llm_model


class SessionCost:
    """Accumulates a conversation's cost so we can log a summary at the end."""

    def __init__(self, session_id: str) -> None:
        self.session_id = session_id
        self.llm = 0.0
        self.tts = 0.0
        self.stt = 0.0
        self.turns = 0

    @property
    def total(self) -> float:
        return self.llm + self.tts + self.stt

    def on_metrics(self, m) -> None:
        """Handle one MetricsCollectedEvent.metrics (LLM/TTS/STT)."""
        try:
            t = getattr(m, "type", "")
            if t == "llm_metrics":
                cost = llm_cost(_llm_model, getattr(m, "prompt_tokens", 0) or 0, getattr(m, "completion_tokens", 0) or 0)
                self.llm += cost
                self.turns += 1
                record(
                    "llm", session_id=self.session_id, model=_llm_model,
                    prompt_tokens=getattr(m, "prompt_tokens", 0),
                    completion_tokens=getattr(m, "completion_tokens", 0),
                    ttft=round(getattr(m, "ttft", 0) or 0, 3),
                    duration=round(getattr(m, "duration", 0) or 0, 3),
                    cost_usd=round(cost, 6),
                )
            elif t == "tts_metrics":
                chars = getattr(m, "characters_count", 0) or 0
                cost = tts_cost(chars)
                self.tts += cost
                record(
                    "tts", session_id=self.session_id, characters=chars,
                    audio_s=round(getattr(m, "audio_duration", 0) or 0, 2),
                    ttfb=round(getattr(m, "ttfb", 0) or 0, 3), cost_usd=round(cost, 6),
                )
            elif t == "stt_metrics":
                minutes = (getattr(m, "audio_duration", 0) or 0) / 60.0
                cost = stt_cost(minutes)
                self.stt += cost
                record(
                    "stt", session_id=self.session_id,
                    audio_s=round(getattr(m, "audio_duration", 0) or 0, 2), cost_usd=round(cost, 6),
                )
        except Exception:
            pass

    def log_summary(self) -> None:
        record(
            "session_summary", session_id=self.session_id, turns=self.turns,
            llm_usd=round(self.llm, 5), tts_usd=round(self.tts, 5),
            stt_usd=round(self.stt, 5), total_usd=round(self.total, 5),
        )
