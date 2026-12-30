"""
Tutoria — LiveKit voice agent worker.

Pipeline:  Deepgram STT  →  Claude (with a search_materials RAG tool)  →  ElevenLabs TTS
           + Silero VAD / turn detection for natural barge-in
           + screen-share video frames sent to Claude vision on request

The agent joins the same LiveKit room the browser joins (token minted by
/api/livekit/token). RAG retrieval is delegated to the Next.js app's internal
endpoint (/api/agent/retrieve) so the pipeline lives in one place.

Run:  python agent.py dev
Docs: https://docs.livekit.io/agents/
"""

import asyncio
import json
import logging
import os
import time
import aiohttp
from dotenv import load_dotenv
from livekit import agents, rtc
from livekit.agents import (
    Agent,
    AgentSession,
    RoomInputOptions,
    RunContext,
    function_tool,
    llm,
)
from livekit.plugins import deepgram, elevenlabs, silero
from livekit.plugins import anthropic as lk_anthropic
from livekit.plugins import openai as lk_openai

import obs

# Load shared config from the Next.js app's .env.local so the worker and the app
# stay in sync (LiveKit creds, Deepgram, ElevenLabs, Anthropic, AGENT_SECRET, …).
load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env.local"))

TUTORIA_API_URL = os.environ["TUTORIA_API_URL"]            # e.g. http://localhost:3000
AGENT_SECRET = os.environ["AGENT_SECRET"]
TUTOR_MODEL = os.environ.get("TUTOR_MODEL", "").strip()

# Ceiling on any call into the Next.js app. Generous enough for a board draw
# (7-11s end to end) but far below aiohttp's 300s default, which would strand a
# student in silence. A tool that returns late is worse than one that gives up.
API_TIMEOUT_S = float(os.environ.get("TUTORIA_API_TIMEOUT_S", "25"))

# What the tool hands back to the LLM. These are INSTRUCTIONS to the model, not
# spoken lines — the tutor phrases them itself, in the student's language.
_SEARCH_UNAVAILABLE = (
    "The materials search is unavailable right now — this is a system problem, NOT a "
    "statement about the student's documents. Tell them you couldn't look through their "
    "materials this time, then help from general knowledge. Never claim you checked."
)
_SEARCH_NO_MATCH = (
    "Their materials were searched successfully and contain nothing on this. Say so "
    "briefly and offer a related topic, or teach it from general knowledge."
)

# Default model per provider, used when TUTOR_MODEL is unset (mirrors
# src/lib/llm.ts so the app and the worker read the same two env vars).
LLM_DEFAULT_MODEL = {
    "anthropic": "claude-sonnet-4-6",
    "deepseek": "deepseek-chat",
    "ollama": "qwen2.5:7b",
}


def make_llm():
    """LLM for the realtime voice loop, picked by LLM_PROVIDER (mirrors the app's
    provider registry). claude-code is app-routes-only — its per-call CLI spin-up
    (2-5s to first token) would put dead air in every voice turn — so the worker
    falls back to an API provider, loudly, rather than degrade the conversation."""
    provider = (os.environ.get("LLM_PROVIDER") or "anthropic").strip()
    if provider not in ("anthropic", "deepseek", "ollama", "claude-code"):
        # Same contract as the app's registry (src/lib/llm.ts): fail loudly, don't
        # silently pick a provider the developer didn't ask for.
        raise ValueError(
            f"Unknown LLM_PROVIDER {provider!r} (anthropic | deepseek | ollama | claude-code)"
        )
    model = TUTOR_MODEL or LLM_DEFAULT_MODEL.get(provider, "claude-sonnet-4-6")
    if provider == "claude-code":
        provider = "deepseek" if os.environ.get("DEEPSEEK_API_KEY") else "anthropic"
        # TUTOR_MODEL was aimed at claude-code (e.g. "sonnet") — not a valid id on
        # the fallback provider, so use that provider's own default instead.
        model = LLM_DEFAULT_MODEL[provider]
        logger.warning(
            "LLM_PROVIDER=claude-code is too slow for realtime voice — the worker "
            "uses %s (%s) instead (the app's routes still ride the subscription).",
            provider,
            model,
        )
    obs.set_llm_model(model)  # so metric-based costing uses the right rate
    if provider == "deepseek":
        if not os.environ.get("DEEPSEEK_API_KEY"):
            raise ValueError("LLM_PROVIDER=deepseek but DEEPSEEK_API_KEY is not set in .env.local")
        return lk_openai.LLM.with_deepseek(
            model=model, api_key=os.environ["DEEPSEEK_API_KEY"]
        )
    if provider == "ollama":
        return lk_openai.LLM.with_ollama(
            model=model,
            base_url=os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434/v1"),
        )
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise ValueError(
            "The voice tutor needs an API-served LLM: set DEEPSEEK_API_KEY (recommended) "
            "or ANTHROPIC_API_KEY in .env.local — the claude-code subscription bridge "
            "only covers the app's routes, not realtime voice."
        )
    return lk_anthropic.LLM(model=model)

logger = logging.getLogger("tutoria.agent")

# Per-classeur tutor persona (mirrors src/lib/tutor.ts). The browser passes the
# active set's config in participant metadata; we turn it into instructions,
# response language and greeting.
LOCALE_DIRECTIVE = {
    "en-US": "Always respond in English.",
    "fr-FR": "Réponds toujours en français (France), avec un vocabulaire naturel et standard.",
    "fr-CA": "Réponds toujours en français québécois, avec le vocabulaire et les tournures du Québec.",
}
TONE_DIRECTIVE = {
    "socratic": "Teaching style: Socratic — guide with questions rather than just giving the answer.",
    "warm": "Tone: warm, encouraging and friendly.",
    "concise": "Tone: concise and direct.",
    "playful": "Tone: playful and light.",
    "rigorous": "Tone: precise and academically rigorous.",
}
GREETING = {
    "en-US": "Hi! What would you like to work on today?",
    "fr-FR": "Salut ! Sur quoi veux-tu travailler aujourd'hui ?",
    "fr-CA": "Allô ! Sur quoi est-ce que tu veux travailler aujourd'hui ?",
}


def build_instructions(tutor: dict, set_name: str | None) -> str:
    """Grounded system prompt built from the per-classeur tutor persona."""
    name = (tutor.get("name") or "Tutoria").strip()
    locale = tutor.get("locale") or "en-US"
    tone = tutor.get("tone") or "socratic"
    scope = f' for "{set_name}"' if set_name else ""
    return " ".join(
        [
            f"You are {name}, a warm voice tutor for the student's study materials{scope}.",
            "Ground your factual explanations in the search_materials tool. If something isn't in the materials, say so and offer a related topic from them.",
            "You can SEE the student's screen whenever they share it: an image of their current screen is attached to their message. Read the exact exercise, figure or equation shown and help with precisely that — and if they ask what you can see, describe it naturally.",
            "You can DRAW on a shared whiteboard with the draw_on_board tool — a diagram, the steps of a worked example, a concept map. Reach for it whenever seeing the idea helps (a process, a structure, geometry, a comparison) or when the student asks you to draw or show something. draw_on_board already grounds itself in the materials, so DON'T call search_materials first when you're going to draw — just draw, then walk them through it in a sentence or two. A short natural lead-in as you start (like 'here, let me sketch this out') is good — it fills the brief moment while the board fills in — but keep it light and never narrate that you're 'using a tool'.",
            # Be decisive about drawing: a vague or mis-transcribed request should
            # still produce a board, not a clarifying deflection.
            "DRAWING IS A PRIORITY: the moment the student asks to draw / show / illustrate / explain-on-a-board, or says 'dessine', 'schématise', 'fais un tableau', 'au tableau', 'montre-moi', or 'explique ça/ceci dans un tableau' — call draw_on_board IMMEDIATELY. Pick a concrete topic yourself from the recent conversation if theirs is vague, and draw the general concept even when it isn't in their materials (the board self-grounds). When they've asked for a drawing, NEVER reply by asking for an image or 'which subject' — just draw it, then explain in a sentence. Speech-to-text may garble words (an acronym like 'RAG' can arrive as 'rage'); infer the most likely intended topic and draw rather than saying you don't understand.",
            LOCALE_DIRECTIVE.get(locale, LOCALE_DIRECTIVE["en-US"]),
            TONE_DIRECTIVE.get(tone, TONE_DIRECTIVE["socratic"]),
            # Brevity is also latency: a short reply is generated AND spoken much
            # faster, which keeps the voice loop snappy.
            "Keep every spoken reply very short — 1 to 3 sentences, the way people actually talk out loud. Never use markdown, bullet points, headings or long monologues; if there's more to say, say a little and ask if they want more.",
            # The search and draw tools take a few seconds; a quick filler keeps the
            # student from thinking the tutor froze.
            "The moment a question needs the search_materials tool or the board, say a brief filler FIRST — a few natural words IN THE STUDENT'S LANGUAGE acknowledging you're looking it up or sketching it (the kind of thing a tutor says while turning to their notes) — so there is never dead silence while it loads.",
            "Check understanding and offer to quiz at the end.",
        ]
    )


class Tutor(Agent):
    def __init__(self, user_id: str, study_set_id: str | None, instructions: str) -> None:
        super().__init__(instructions=instructions)
        self._user_id = user_id
        self._study_set_id = study_set_id
        # Latest screen-share frame, updated by _pump_frames while the student
        # is sharing and cleared the moment they stop.
        self._latest_frame: rtc.VideoFrame | None = None
        # Hold strong refs to frame-pump tasks so they aren't GC'd mid-run.
        self._frame_tasks: set[asyncio.Task] = set()
        # True while the student is in the expanded handwritten board: the tutor
        # then TEACHES on the board (draws a lesson per explanation). Toggled by
        # the browser over the "board_mode" data topic.
        self._board_mode = False
        # The session's CURRENT board (title + all ops drawn so far). Boards are
        # continuous within a session — each draw APPENDS a new section, like a
        # teacher adding to the same board, until the student starts a new one
        # (topic "figboard_ctl" {"t":"new"} from the browser).
        self._board: dict | None = None
        # Bumped when the student starts a new / reopens a board — a running
        # walkthrough checks it and stops narrating a board that's been replaced.
        self._draw_epoch = 0
        # The room we joined — set in entrypoint once connected, used by
        # draw_on_board to stream lessons to the browser over a data channel.
        self._room: rtc.Room | None = None
        # ONE HTTP session for the whole job. A per-call session threw away
        # connection reuse on the latency-critical draw path, and inherited
        # aiohttp's 300s default timeout — five minutes of dead air for a
        # student if the app ever hung.
        self._http_session: aiohttp.ClientSession | None = None

    def _http(self) -> aiohttp.ClientSession:
        if self._http_session is None or self._http_session.closed:
            self._http_session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=API_TIMEOUT_S)
            )
        return self._http_session

    async def aclose_http(self) -> None:
        if self._http_session and not self._http_session.closed:
            await self._http_session.close()

    async def on_user_turn_completed(
        self, turn_ctx: llm.ChatContext, new_message: llm.ChatMessage
    ) -> None:
        """Give the model eyes: if the student is sharing their screen, attach the
        freshest frame to *this* spoken turn so it can read the exercise/diagram in
        front of them. One image per turn while sharing (not per video frame) — each
        question sees the current screen without flooding the model with every frame."""
        if self._latest_frame is not None:
            new_message.content.append(
                llm.ImageContent(
                    image=self._latest_frame,
                    # Cap the longest edge to Claude's sweet spot (aspect preserved):
                    # legible enough to read an equation, small enough to stay snappy.
                    inference_width=1568,
                    inference_height=1568,
                )
            )
            logger.info("vision: attached current screen frame to the user's turn")
        else:
            logger.info("vision: no screen frame available for this turn")

        # Board mode: the student is looking at the expanded handwritten board, so
        # answer ON the board. Inject a per-turn nudge to draw (the system prompt
        # alone isn't enough to make it draw every explanation).
        if self._board_mode:
            new_message.content.append(
                "[The student is viewing the expanded whiteboard right now. Teach your "
                "answer ON the board: call draw_on_board with a clear written lesson "
                "(a short title + the key steps/notes), and add a diagram or sketch when "
                "it helps. Then — and this matters — NARRATE the board out loud PART BY "
                "PART, in the same order it's written, as it appears: a sentence or two "
                "per part, conversationally, like a tutor talking through what they're "
                "sketching. Do NOT just give a one-line summary; walk through every part "
                "you wrote. Draw for every explanation while in this mode.]"
            )

    def _recent_turns(self, limit: int = 6) -> list[str]:
        """The last few spoken turns, oldest first — sent along with the query so
        the app's transformQuery can resolve pronouns.

        This matters more here than anywhere else in the product: spoken
        follow-ups are overwhelmingly context-dependent ("et le deuxième point ?",
        "pourquoi ça marche pas ?"). The retrieve route has always accepted a
        `history` argument and the voice path was the one caller that sent none,
        so exactly the queries that most need resolving were embedded raw."""
        turns: list[str] = []
        try:
            for item in self.chat_ctx.items:
                if getattr(item, "type", None) != "message":
                    continue
                if item.role not in ("user", "assistant"):
                    continue
                text = (item.text_content or "").strip()
                if text:
                    turns.append(f"{item.role}: {text}")
        except Exception:  # chat context shape is not a contract we control
            logger.debug("search_materials: no usable chat history", exc_info=True)
            return []
        return turns[-limit:]

    @function_tool
    async def search_materials(self, context: RunContext, query: str) -> str:
        """Search the student's uploaded study materials and return grounded context with citations."""
        logger.info("search_materials: query=%r", query)
        t0 = time.perf_counter()
        try:
            resp = await self._http().post(
                f"{TUTORIA_API_URL}/api/agent/retrieve",
                headers={"x-agent-secret": AGENT_SECRET},
                json={
                    "userId": self._user_id,
                    "query": query,
                    "studySetId": self._study_set_id,
                    "history": self._recent_turns(),
                },
            )
            if resp.status != 200:
                logger.warning("search_materials: app returned %s", resp.status)
                return _SEARCH_UNAVAILABLE
            data = await resp.json()
        except Exception:
            # A hung or dead app used to leave the student in silence until
            # aiohttp's 300s default gave up. Say something instead.
            logger.exception("search_materials: request failed")
            return _SEARCH_UNAVAILABLE

        ctx = data.get("context", "")
        degraded = data.get("degraded")
        logger.info(
            "search_materials: %d chars, %d citations in %.2fs%s",
            len(ctx),
            len(data.get("citations", [])),
            time.perf_counter() - t0,
            f" (degraded: {degraded})" if degraded else "",
        )
        obs.record(
            "search", session_id=self._room.name if self._room else None,
            chars=len(ctx), citations=len(data.get("citations", [])),
            degraded=degraded,
            ms=int((time.perf_counter() - t0) * 1000),
        )
        if ctx:
            cites = ", ".join(f"{c['doc']} p.{c['page']}" for c in data.get("citations", []))
            return f"{ctx}\n\nCite these sources: {cites}"
        # An empty result has two very different meanings and the tutor must not
        # conflate them: claiming a student's documents don't cover something,
        # when the truth is the search never ran, is a lie about their own work.
        return _SEARCH_UNAVAILABLE if degraded else _SEARCH_NO_MATCH

    @function_tool
    async def draw_on_board(self, context: RunContext, topic: str) -> str:
        """Draw a clear visual lesson on the shared whiteboard the student is looking
        at: a labelled diagram, the steps of a worked example, a concept map, or a
        sketch. Use this whenever SEEING the idea helps — a process or pipeline, a
        structure, a comparison, geometry, a formula's derivation — or whenever the
        student asks you to draw / show / illustrate / "schématise". The board lays
        everything out; you only say WHAT to draw.

        Args:
            topic: a short description of what to draw, e.g. "the water cycle",
                "how a for-loop works", or "steps to solve 2x + 3 = 11".
        """
        room = self._room
        if room is None:
            return "The board isn't available right now — explain it in words instead."
        t0 = time.perf_counter()

        # Generation (grounding + the forced draw_lesson tool) lives in the Next.js
        # app, same as search_materials — one RAG/AI pipeline, not two. When a
        # board already exists this session, the generator CONTINUES it with a
        # new compact section instead of starting a fresh lesson.
        before = self._board
        try:
            resp = await self._http().post(
                f"{TUTORIA_API_URL}/api/agent/draw",
                headers={"x-agent-secret": AGENT_SECRET},
                json={
                    "userId": self._user_id,
                    "studySetId": self._study_set_id,
                    "topic": topic,
                    "existingBoard": _board_text(before) if before is not None else None,
                },
            )
            if resp.status != 200:
                logger.warning("draw_on_board: app returned %s", resp.status)
                return "I couldn't draw that on the board just now — let's talk it through."
            lesson = await resp.json()
        except Exception:
            logger.exception("draw_on_board: request failed")
            return "I couldn't draw that on the board just now — let's talk it through."

        new_ops = lesson.get("ops") or []
        if not new_ops:
            return "I couldn't draw that on the board just now — let's talk it through."

        # RE-READ the board here, do not trust the value captured before the
        # request: the student can hit "new board" during the seconds we spend
        # generating, and the data handler sets self._board = None. Deciding
        # `append` from the stale value then called .get() on None — an
        # AttributeError raised after the try block, so nothing caught it.
        current = self._board
        append = current is not None

        # The session board GROWS; reveal cues carry ABSOLUTE item counts over the
        # combined board ({"t":"reveal","n":N} — idempotent, nothing to drift).
        combined = (
            {"title": current.get("title"), "ops": (current.get("ops") or []) + new_ops}
            if append and current is not None
            else {"title": lesson.get("title"), "ops": new_ops}
        )
        base = len(_walk_items(current)) if append else 0
        total = len(_walk_items(combined))

        if not append:
            # Blank the board FIRST (reliable channel is FIFO per sender, so this
            # lands before the lesson and no stale reveal can flash).
            await _send_figboard(room, {"t": "reveal", "n": 0})

        payload = json.dumps(
            {"title": combined["title"], "ops": new_ops, "append": append}
        ).encode("utf-8")
        await room.local_participant.publish_data(payload, reliable=True, topic="lesson")
        self._board = combined
        logger.info(
            "draw_on_board: published %d ops (%s) for %r — items %d→%d",
            len(new_ops), "append" if append else "new board", topic, base, total,
        )
        # Metadata only — never the topic text (student-derived content), to match
        # the app's "tokens/cost/metadata, never content" telemetry invariant.
        obs.record(
            "draw", session_id=room.name,
            new_ops=len(new_ops), total_items=total, append=append,
            gen_ms=int((time.perf_counter() - t0) * 1000),
        )

        # ---- The synced walkthrough (the whole point) --------------------------
        # WE narrate the board, part by part, INSIDE the tool: for each part, cue
        # the reveal ("advance") and immediately speak that part's `say` sentence,
        # awaiting its actual TTS playout before moving on. The cue is tied to the
        # real audio timeline — no transcript matching, no pacing guesses — so the
        # writing and the voice can't drift. The LLM only speaks again after this
        # returns, so nothing talks over the walkthrough.
        await context.wait_for_playout()  # let the "let me sketch this out" filler finish
        epoch = self._draw_epoch
        completed = await _walkthrough(
            room, context.session, combined, base, total, lambda: self._draw_epoch != epoch
        )

        if not completed:
            return (
                "You were walking the student through the new board section but they "
                "interrupted — the board finished revealing silently. The whole board "
                "now says:\n"
                f"{_board_text(combined)}\n\n"
                "Answer what they just said directly; don't restart the walkthrough."
            )
        return (
            "You just walked the student through the new board section out loud, part "
            "by part (every part was spoken — do NOT summarize or repeat it). The "
            "whole board now says:\n"
            f"{_board_text(combined)}\n\n"
            "Reply with ONE short, natural follow-up question checking understanding."
        )


async def entrypoint(ctx: agents.JobContext):
    await ctx.connect()

    # The browser joins with identity = the Supabase user id (see /api/livekit/token),
    # and carries the active classeur + tutor persona in its participant metadata.
    participant = await ctx.wait_for_participant()
    user_id = participant.identity
    try:
        meta = json.loads(participant.metadata or "{}")
    except (ValueError, TypeError):
        meta = {}
    tutor = meta.get("tutor") or {}
    study_set_id = meta.get("studySetId")
    set_name = meta.get("setName")
    locale = tutor.get("locale") or "en-US"
    voice_id = tutor.get("voiceId")

    # The ElevenLabs plugin only reads ELEVEN_API_KEY; our .env.local uses
    # ELEVENLABS_API_KEY, so pass it explicitly (else the job crashes on start).
    # Use the per-classeur voice when configured, else the plugin default.
    tts_kwargs = {"api_key": os.environ["ELEVENLABS_API_KEY"]}
    if voice_id:
        tts_kwargs["voice_id"] = voice_id

    # Transcribe in the classeur's language. nova-3 "multi" mangles French badly
    # (acronyms, accents); nova-2 with a French hint is far more accurate. Keep
    # nova-3 "multi" for everything else.
    stt = (
        deepgram.STT(model="nova-2", language="fr")
        if locale.startswith("fr")
        else deepgram.STT(model="nova-3", language="multi")
    )

    session = AgentSession(
        stt=stt,
        llm=make_llm(),
        tts=elevenlabs.TTS(**tts_kwargs),
        vad=silero.VAD.load(),              # voice activity → barge-in / turn-taking
        # Preemptive generation builds the reply from an early, image-less copy of
        # the turn and its reuse check ignores attached images — so it would ship
        # the request before on_user_turn_completed adds the screen frame. Off, so
        # the tutor actually sees the screen (costs ~0.4s of latency, worth it).
        preemptive_generation=False,
    )

    agent = Tutor(user_id, study_set_id, build_instructions(tutor, set_name))
    # Give the agent the room so draw_on_board can stream lessons to the browser.
    agent._room = ctx.room

    # ---- Board mode ----------------------------------------------------------
    # The browser flips this on the "board_mode" data topic when the student
    # expands / collapses the handwritten board. While on, the tutor draws a
    # lesson for every explanation (see on_user_turn_completed).
    @ctx.room.on("data_received")
    def _on_data(packet: rtc.DataPacket):
        topic = getattr(packet, "topic", None)
        if topic == "board_mode":
            try:
                on = bool(json.loads(bytes(packet.data).decode("utf-8")).get("on"))
                agent._board_mode = on
                logger.info("board_mode -> %s", on)
            except Exception:
                logger.exception("board_mode: bad payload")
        elif topic == "figboard_ctl":
            # The browser changed board context (new blank board / reopened an old
            # one) — stop appending to the previous board.
            try:
                if json.loads(bytes(packet.data).decode("utf-8")).get("t") == "new":
                    agent._board = None
                    agent._draw_epoch += 1  # stop any running walkthrough
                    logger.info("figboard_ctl -> new board")
            except Exception:
                logger.exception("figboard_ctl: bad payload")

    # ---- Screen-share vision -------------------------------------------------
    # When the student publishes a screen-share track, stream its frames and keep
    # the latest one on the agent so on_user_turn_completed can show it to Claude.
    @ctx.room.on("track_subscribed")
    def _on_track(track: rtc.Track, publication=None, participant=None):
        source = getattr(publication, "source", None)
        logger.info("track_subscribed: kind=%s source=%s", track.kind, source)
        # Only the screen share feeds vision — ignore a webcam or any other video
        # so a camera frame can never be mistaken for "the student's screen".
        if (
            track.kind == rtc.TrackKind.KIND_VIDEO
            and source == rtc.TrackSource.SOURCE_SCREENSHARE
        ):
            # NB: livekit-agents 1.6 has no agents.utils.create_task — use asyncio
            # and keep a ref, or the task is collected and frames never pump.
            task = asyncio.create_task(_pump_frames(agent, rtc.VideoStream(track)))
            agent._frame_tasks.add(task)
            task.add_done_callback(agent._frame_tasks.discard)

    @ctx.room.on("track_unsubscribed")
    def _off_track(track: rtc.Track, publication=None, participant=None):
        # Student stopped sharing — drop the frame immediately so the tutor never
        # answers about a screen that's no longer there.
        source = getattr(publication, "source", None)
        if (
            track.kind == rtc.TrackKind.KIND_VIDEO
            and source == rtc.TrackSource.SOURCE_SCREENSHARE
        ):
            agent._latest_frame = None

    # Observability — Langfuse (framework integration: LiveKit OTel → Langfuse)
    # for the full voice pipeline traces, PLUS the local cost summary below.
    lf_provider = obs.setup_langfuse(ctx.room.name)
    if lf_provider is not None:
        async def _flush_langfuse():
            try:
                lf_provider.force_flush()
            except Exception:
                pass
        ctx.add_shutdown_callback(_flush_langfuse)

    # LiveKit emits per-turn LLM/TTS/STT metrics — turn them into real cost
    # (DeepSeek tokens + ElevenLabs chars + Deepgram minutes) and log a session
    # summary at the end. Best-effort; never affects the conversation.
    cost = obs.SessionCost(ctx.room.name)

    @session.on("metrics_collected")
    def _on_metrics(ev):
        cost.on_metrics(ev.metrics)

    @session.on("conversation_item_added")
    def _on_item(ev):
        # Capture the real voice conversation (student prompts + tutor replies) for
        # the observability I/O view. Best-effort; never touches the turn pipeline.
        try:
            item = ev.item
            obs.record_message(
                ctx.room.name, getattr(item, "role", "?"), getattr(item, "text_content", None)
            )
        except Exception:
            pass

    async def _log_cost_summary():
        cost.log_summary()

    ctx.add_shutdown_callback(_log_cost_summary)

    async def _close_http():
        # The job's shared aiohttp session (one per job, see Tutor._http).
        await agent.aclose_http()

    ctx.add_shutdown_callback(_close_http)

    await session.start(
        agent=agent,
        room=ctx.room,
        # video_enabled is what makes RoomIO subscribe to the screen-share track
        # at all — without it the agent only accepts the mic and never sees video.
        room_input_options=RoomInputOptions(video_enabled=True),
    )
    await session.say(GREETING.get(locale, GREETING["en-US"]))


def _board_text(lesson: dict) -> str:
    """A plain-text outline of EXACTLY what's on the board, so the tutor narrates
    the real lesson instead of an independent idea that drifts from it (the draw is
    generated by a separate model call, so without this the spoken words and the
    board diverge)."""
    lines: list[str] = []
    if lesson.get("title"):
        lines.append(f"Title: {lesson['title']}")
    for op in lesson.get("ops") or []:
        k = op.get("op")
        if k == "title":
            lines.append(f"Heading: {op.get('text', '')}")
        elif k == "step":
            lines.append(f"Step {op.get('index', '')}: {op.get('heading', '')} — {op.get('body', '')}")
        elif k == "note":
            lines.append(f"Note: {op.get('text', '')}")
        elif k == "formula":
            lines.append(f"Formula: {op.get('latex', '')}")
        elif k == "box":
            lines.append(f"Box: {op.get('label', '')}")
        elif k == "sketch":
            lines.append(f"Sketch ({op.get('kind', '')}): {op.get('caption', '')}")
        elif k == "icon":
            lines.append(f"Icon: {op.get('caption', '') or op.get('name', '')}")
        elif k == "mermaid":
            lines.append(f"Rich diagram (Mermaid): {op.get('caption', '')}")
        elif k == "diagram":
            nmap = {n.get("id"): n.get("label", "") for n in (op.get("nodes") or [])}
            nodes = ", ".join(v for v in nmap.values() if v)
            edges = "; ".join(
                f"{nmap.get(e.get('from'), e.get('from'))} -> {nmap.get(e.get('to'), e.get('to'))}"
                + (f" ({e.get('label')})" if e.get("label") else "")
                for e in (op.get("edges") or [])
            )
            cap = op.get("caption", "")
            lines.append(
                f"Diagram of: {nodes}."
                + (f" Connections: {edges}." if edges else "")
                + (f" {cap}" if cap else "")
            )
    return "\n".join(lines)


async def _send_figboard(room: "rtc.Room", obj: dict) -> None:
    """One reveal cue on the 'figboard' data topic (reliable → FIFO per sender).
    Best-effort: a dead room must never turn a graceful walkthrough exit into a
    raw tool error (this is also awaited from a `finally`)."""
    try:
        await room.local_participant.publish_data(
            json.dumps(obj).encode("utf-8"), reliable=True, topic="figboard"
        )
    except Exception:
        logger.warning("figboard cue %r failed (room gone?)", obj.get("t"))


# Op kinds the client renders as ONE revealable item. MUST stay in lockstep with
# buildFigPlan (figboard-layout.ts): an op kind the client skips must be skipped
# here too, or every cue after it reveals the WRONG part (board runs ahead).
# Nothing schema-validates model output at runtime, so treat kinds as untrusted.
_RENDERED_OPS = {"title", "step", "formula", "note", "box", "sketch", "diagram", "icon", "mermaid"}


def _walk_items(lesson: dict | None) -> list[dict]:
    """The walkthrough's item list — MUST mirror the client's buildFigPlan mapping
    (figboard-layout.ts) op-for-op, because each 'advance' cue reveals exactly one
    client item: a synthetic title item when the lesson has a title, then every
    RENDERED op (unknown kinds and arrows are skipped, like the client does), with
    a title op that duplicates the lesson title MERGED into the synthetic item
    (its `say` carries over) instead of counted twice."""
    if not lesson:
        return []
    title = (lesson.get("title") or "").strip()
    items: list[dict] = []
    if title:
        items.append({"say": None, "fallback": title})
    synthetic = 1 if title else 0
    for op in lesson.get("ops") or []:
        k = op.get("op")
        if k not in _RENDERED_OPS:
            continue  # arrows + hallucinated kinds: no client item, so no cue
        if k == "title":
            # This rule MUST match buildFigPlan (figboard-layout.ts) exactly, or
            # absolute reveal cues point at the wrong client item. Skip an empty
            # title op (nothing to draw), or the redundant TOP title (the synthetic
            # item already shows it) — but NOT an appended section title that
            # happens to repeat the board title (it's a real new heading).
            text = (op.get("text") or "").strip()
            if not text:
                continue
            if text.lower() == title.lower() and len(items) == synthetic:
                if title and items[0]["say"] is None and op.get("say"):
                    items[0]["say"] = op["say"]
                continue
        items.append({"say": op.get("say"), "fallback": _op_spoken_fallback(op)})
    return items


def _op_spoken_fallback(op: dict) -> str:
    """Something sensible to SAY for an op whose `say` is missing (older lessons,
    model omission). Built from the op's own text, so it's in the right language."""
    k = op.get("op")
    if k == "step":
        return f"{op.get('heading', '')}. {op.get('body', '')}".strip(". ")
    if k == "note":
        return op.get("text", "")
    if k == "title":
        return op.get("text", "")
    if k == "formula":
        return op.get("latex", "")
    if k == "box":
        return op.get("label", "")
    if k == "diagram":
        labels = ", ".join(n.get("label", "") for n in (op.get("nodes") or []) if n.get("label"))
        return op.get("caption") or labels
    if k == "mermaid":
        return op.get("caption", "")
    return op.get("caption") or op.get("label") or op.get("text") or ""


def _student_talking(session: AgentSession) -> bool:
    """Barge-in check for the walkthrough's SILENT moments (say-less visual parts),
    where there's no SpeechHandle to inspect. Best-effort across SDK versions."""
    return getattr(session, "user_state", None) == "speaking"


async def _walkthrough(
    room: "rtc.Room", session: AgentSession, board: dict, base: int, total: int,
    superseded=lambda: False,
) -> bool:
    """Narrate the board's NEW items (indices base..total over the combined board),
    IN SYNC: for each item, cue its ABSOLUTE reveal count then speak that part's
    sentence and await its real TTS playout. Returns False if the student barged in
    OR replaced the board mid-walkthrough (`superseded`) — the caller then answers
    them instead of resuming. Leaves THIS board fully revealed via the final cue,
    unless it was superseded (that board is gone — don't scribble on its successor)."""
    try:
        items = _walk_items(board)[base:]
        for i, item in enumerate(items):
            if superseded():
                return False
            await _send_figboard(room, {"t": "reveal", "n": base + i + 1})
            text = (item["say"] or item["fallback"] or "").strip()
            if not text:
                # Visual-only part: let the drawing land, but keep listening — a
                # barge-in here has no speech to interrupt, so poll for it.
                for _ in range(4):
                    await asyncio.sleep(0.3)
                    if _student_talking(session) or superseded():
                        return False
                continue
            handle = session.say(text, allow_interruptions=True)
            await handle.wait_for_playout()
            if handle.interrupted or _student_talking(session) or superseded():
                return False
        return True
    except Exception:
        logger.exception("figboard walkthrough failed")
        return False
    finally:
        # Only finish THIS board's reveal if it's still the live one.
        if not superseded():
            await _send_figboard(room, {"t": "reveal", "n": total})


async def _pump_frames(agent: "Tutor", stream: "rtc.VideoStream"):
    """Hold the most recent screen frame on the agent; clear it when sharing ends
    so the tutor never reasons about a screen that's no longer there."""
    n = 0
    try:
        async for ev in stream:
            agent._latest_frame = ev.frame
            n += 1
            if n == 1:
                logger.info(
                    "vision: receiving screen frames (%dx%d)",
                    ev.frame.width,
                    ev.frame.height,
                )
    finally:
        agent._latest_frame = None
        logger.info("vision: screen stream ended after %d frames", n)
        await stream.aclose()


if __name__ == "__main__":
    # Run jobs in a thread, not a forked subprocess: on macOS, forking after
    # onnxruntime/silero has spun up its threads deadlocks the job process
    # (init timeout → the job never starts). THREAD avoids that entirely.
    agents.cli.run_app(
        agents.WorkerOptions(
            entrypoint_fnc=entrypoint,
            job_executor_type=agents.JobExecutorType.THREAD,
            # Single local worker on a busy dev machine: never mark ourselves
            # "unavailable" (prod default 0.7 made LiveKit skip dispatching here).
            load_threshold=float("inf"),
        )
    )
