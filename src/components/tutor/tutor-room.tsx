"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  ScreenShare,
  ScreenShareOff,
  ChevronDown,
  FileText,
  BookOpen,
  Monitor,
  Maximize2,
  Minimize2,
  Captions,
  SignalHigh,
  Send,
  Loader2,
  Settings2,
  PenLine,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { RecentBoard } from "@/components/whiteboard/figboard/figboard-overlay";
// Static (not lazy): the boundary must already be mounted when the lazily-loaded
// board first renders, otherwise there is nothing there to catch its crash.
import { FigboardErrorBoundary } from "@/components/whiteboard/figboard/figboard-error-boundary";
import type { DrawLessonResult, LessonOp } from "@/lib/whiteboard";
import { MicOrb, type OrbState } from "@/components/tutor/mic-orb";
import { RichText } from "@/components/tutor/rich-text";
import { TutorConfigDialog } from "@/components/tutor/tutor-config-dialog";
import { useMicLevel } from "@/components/tutor/use-mic-level";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sampleConversation, studySets, tintClass } from "@/lib/mock-data";
import { demoMode } from "@/lib/demo";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_TUTOR, tutorFromRow, type TutorConfig } from "@/lib/tutor";
import type { ChatTurn, Citation, SubjectKey, Tint } from "@/lib/types";
import type {
  Room as LKRoom,
  TranscriptionSegment,
  LocalVideoTrack,
  ScreenShareCaptureOptions,
} from "livekit-client";

/**
 * The handwritten Figboard — THE board renderer (custom DOM/CSS/SVG,
 * stack; no tldraw, no canvas licence). Two chromes over the same surface:
 * the in-room stage card and the full-screen "expanded tutor" overlay. Both
 * lazy-loaded so voice-only sessions never pay for them.
 */
const FigboardSurface = dynamic(
  () =>
    import("@/components/whiteboard/figboard/figboard-surface").then(
      (m) => m.FigboardSurface
    ),
  {
    ssr: false,
    loading: () => (
      <div className="absolute inset-0 grid place-items-center bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    ),
  }
);
const FigboardOverlay = dynamic(
  () =>
    import("@/components/whiteboard/figboard/figboard-overlay").then(
      (m) => m.FigboardOverlay
    ),
  { ssr: false }
);

/**
 * Capture options tuned for tutoring: students share documents, diagrams and
 * exercises — mostly static text — so we bias for sharpness over framerate and
 * never grab tab audio (it would echo into the mic). `selfBrowserSurface` hides
 * the Tutoria tab itself from the picker (no hall-of-mirrors), and
 * `surfaceSwitching` lets the student swap what they share without re-prompting.
 */
const SCREEN_OPTS: ScreenShareCaptureOptions = {
  audio: false,
  contentHint: "text",
  selfBrowserSurface: "exclude",
  surfaceSwitching: "include",
  resolution: { width: 1920, height: 1080 },
};

/** Soft, transient hints surfaced under the stage when a share can't start. */
type ScreenNote = "canceled" | "unsupported" | "error";

/** Attaches a live screen-share track to a <video>; detaches on unmount.
 *  A track can drive several elements at once, so the inline stage and the
 *  fullscreen overlay can each mount their own copy safely. */
function ScreenVideo({
  track,
  className,
}: {
  track: LocalVideoTrack;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      className={className}
      aria-hidden
    />
  );
}

/** Circular control that reads on the dark screen-share surface. */
function GlassBtn({
  onClick,
  title,
  tone = "neutral",
  disabled = false,
  children,
}: {
  onClick: () => void;
  title: string;
  tone?: "neutral" | "active" | "share" | "danger";
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={cn(
        "grid h-11 w-11 place-items-center rounded-full border transition-colors disabled:opacity-40",
        tone === "danger"
          ? "border-transparent bg-danger text-white hover:brightness-110"
          : tone === "share"
            ? "border-transparent bg-emerald text-white hover:brightness-110"
            : tone === "active"
              ? "border-transparent bg-white text-[#111] hover:bg-white/90"
              : "border-white/15 bg-white/10 text-white hover:bg-white/20"
      )}
    >
      {children}
    </button>
  );
}

type TutorSet = {
  id: string;
  name: string;
  tint: Tint;
  icon: SubjectKey;
  docCount: number;
  tutor: TutorConfig;
};

const SAMPLE_SETS: TutorSet[] = studySets.map((s) => ({
  id: s.id,
  name: s.name,
  tint: s.tint,
  icon: s.icon as SubjectKey,
  docCount: s.docCount,
  tutor: DEFAULT_TUTOR,
}));

const ORB_LABEL: Record<OrbState, string> = {
  idle: "orbIdle",
  connecting: "orbConnecting",
  listening: "orbListening",
  thinking: "orbThinking",
  speaking: "orbSpeaking",
};

/** One transcript turn. `lg` is the roomier reading-mode variant. */
function Turn({ turn, lg = false }: { turn: ChatTurn; lg?: boolean }) {
  const t = useTranslations("tutor");
  const isStudent = turn.role === "student";
  return (
    <div className={cn("flex flex-col gap-1.5", isStudent ? "items-end" : "items-start")}>
      <span className="px-1 text-[11px] font-medium uppercase tracking-wide text-faint">
        {isStudent ? t("speakerYou") : t("speakerTutor")}
      </span>
      <div
        className={cn(
          "rounded-2xl leading-relaxed",
          lg ? "max-w-[680px] px-5 py-3.5 text-[15px]" : "max-w-[85%] px-4 py-2.5 text-[14px]",
          isStudent
            ? "bg-night text-on-night"
            : "border border-line bg-surface-2 text-ink"
        )}
      >
        {isStudent ? (
          <span className="whitespace-pre-wrap">{turn.text}</span>
        ) : (
          <RichText text={turn.text} citations={turn.citations} />
        )}
        {!isStudent && turn.citations && turn.citations.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {turn.citations.map((c, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-emerald/10 px-2 py-0.5 text-[11px] font-medium text-emerald ring-1 ring-emerald/20"
              >
                <FileText className="h-3 w-3" /> {t("citationPage", { page: c.page })}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Compact, always-on voice control — keeps the tutor "present" in reading mode. */
function VoiceDock({
  orb,
  muted,
  onMute,
  onEnd,
}: {
  orb: OrbState;
  muted: boolean;
  onMute: () => void;
  onEnd: () => void;
}) {
  const t = useTranslations("tutor");
  const speaking = orb === "speaking";
  const listening = orb === "listening";
  const dot = speaking
    ? "bg-brand"
    : listening
      ? "bg-emerald"
      : orb === "thinking" || orb === "connecting"
        ? "bg-amber"
        : "bg-faint";
  return (
    <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-line bg-surface/95 p-1.5 pl-3 shadow-float backdrop-blur">
      <span className="flex items-center gap-2 pr-0.5">
        <span className="relative flex h-2.5 w-2.5">
          {(speaking || listening) && (
            <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", dot)} />
          )}
          <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", dot)} />
        </span>
        <span className="text-[12px] font-medium text-muted">{t(ORB_LABEL[orb])}</span>
      </span>
      <button
        onClick={onMute}
        className={cn(
          "grid h-9 w-9 place-items-center rounded-full border transition-colors",
          muted
            ? "border-transparent bg-ink text-white"
            : "border-line bg-surface text-ink hover:bg-surface-2"
        )}
        title={muted ? t("unmute") : t("mute")}
      >
        {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
      </button>
      <button
        onClick={onEnd}
        className="grid h-9 w-9 place-items-center rounded-full bg-danger text-white transition hover:brightness-105"
        title={t("endSession")}
      >
        <PhoneOff className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Merge incoming transcription segments into the running transcript. */
function upsertSegments(
  prev: ChatTurn[],
  segments: TranscriptionSegment[],
  isStudent: boolean
): ChatTurn[] {
  const next = [...prev];
  for (const seg of segments) {
    const idx = next.findIndex((m) => m.id === seg.id);
    if (idx >= 0) next[idx] = { ...next[idx], text: seg.text };
    else
      next.push({
        id: seg.id,
        role: isStudent ? "student" : "tutor",
        text: seg.text,
      });
  }
  return next;
}

export function TutorRoom({ initialSet }: { initialSet?: string }) {
  const t = useTranslations("tutor");
  const [sets, setSets] = useState<TutorSet[]>(demoMode ? SAMPLE_SETS : []);
  const [setId, setSetId] = useState(initialSet ?? (demoMode ? SAMPLE_SETS[0].id : ""));
  const activeSet = sets.find((s) => s.id === setId) ?? sets[0];
  const activeName = activeSet?.name ?? "…";
  const activeTint = activeSet?.tint ?? "mint";
  const activeIcon = activeSet?.icon ?? "default";

  const [started, setStarted] = useState(false);
  const [orb, setOrb] = useState<OrbState>("idle");
  const [muted, setMuted] = useState(false);
  const [screen, setScreen] = useState(false);
  const [screenTrack, setScreenTrack] = useState<LocalVideoTrack | null>(null);
  const [screenPending, setScreenPending] = useState(false);
  const [screenNote, setScreenNote] = useState<ScreenNote | null>(null);
  const [transcript, setTranscript] = useState<ChatTurn[]>(demoMode ? sampleConversation : []);
  const [sources, setSources] = useState<Citation[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [reading, setReading] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  // The lesson the agent last drew (kept so a closed board can reopen), and
  // whether the board currently owns the stage.
  const [board, setBoard] = useState<DrawLessonResult | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  // Bumped on every board-context change (new board, reopen) and stable across
  // appended sections — it keys the canvas, so appending never remounts it.
  const [boardKey, setBoardKey] = useState(0);
  // Ref mirrors for the LiveKit data handler (stable closure → stale state).
  const boardRef = useRef<DrawLessonResult | null>(null);
  const currentBoardIdRef = useRef<string | null>(null);
  // Reveal cues are honoured only while true — flipped off the instant the
  // student starts a new / reopens a board, so an in-flight walkthrough's late
  // cues can't scribble on the replacement board. A fresh lesson re-arms it.
  const cuesEnabledRef = useRef(false);
  // Figboard (opt-in): the handwritten "writes-itself" presentation, shown as a
  // full-screen overlay when the student expands the board. Purely additive — it
  // reads `board` and never touches the tldraw rendering path.
  const [expanded, setExpanded] = useState(false);
  // Agent-driven reveal count for true voice sync (null → the figboard uses its
  // own local pacing; set by the "figboard" reveal stream).
  const [figReveal, setFigReveal] = useState<number | null>(null);
  // Voice sync: a freshly-drawn board is narrated (pace the writing to the tutor's
  // actual speech), while a reopened/blank board is not. `narrationBaseLen` is the
  // length of the tutor's transcript when the current lesson arrived, so the text
  // PAST it = the narration spoken for THIS lesson (robust to whether the narration
  // lands in a new turn or continues the lead-in's turn). The figboard anchors each
  // part to the words in that text, so it writes exactly when the voice says them.
  const [boardNarrated, setBoardNarrated] = useState(false);
  const [narrationBaseLen, setNarrationBaseLen] = useState(0);
  // Boards drawn this classeur, newest first — saved so they show up in the
  // figboard "Boards" menu and can be reopened to review/continue.
  const [recentBoards, setRecentBoards] = useState<RecentBoard[]>([]);
  const [currentBoardId, setCurrentBoardId] = useState<string | null>(null);
  // Set when the browser/OS blocks (or lacks) the mic, so we can prompt the
  // student to allow it instead of surfacing a raw NotAllowedError.
  const [micError, setMicError] = useState<"denied" | "missing" | null>(null);

  // Real mic loudness drives the orb while the student is talking (falls back to 0).
  const level = useMicLevel(started && orb === "listening" && !muted);
  const lastTutorLine = [...transcript].reverse().find((t) => t.role === "tutor")?.text;
  // Everything the tutor has said so far (in order), reactive + mirrored in a ref so
  // the lesson handler can snapshot the baseline length without reading state in
  // render. Segments grow in place as the voice plays, so this string grows at the
  // end with the live narration.
  const tutorText = useMemo(
    () => transcript.filter((tt) => tt.role === "tutor").map((tt) => tt.text).join("\n"),
    [transcript]
  );
  const tutorTextRef = useRef("");
  useEffect(() => {
    tutorTextRef.current = tutorText;
  }, [tutorText]);
  // Narration spoken for the CURRENT drawn lesson = the transcript past the baseline.
  // The figboard anchors each part to these words; null for a reopened/blank board.
  const figNarrationText = boardNarrated ? tutorText.slice(narrationBaseLen) : null;

  // Screen capture needs a secure context + a supporting browser. When it's
  // missing we disable the control and explain, rather than throwing on click.
  const screenSupported =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function";

  const roomRef = useRef<LKRoom | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const agentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const readingRef = useRef<HTMLDivElement>(null);

  // Keep both the inline card and the reading overlay pinned to the latest turn.
  useEffect(() => {
    for (const el of [transcriptRef.current, readingRef.current]) {
      el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [transcript, reading]);

  // Screen-share hints (canceled / unsupported / error) are transient.
  useEffect(() => {
    if (!screenNote) return;
    const id = setTimeout(() => setScreenNote(null), 4500);
    return () => clearTimeout(id);
  }, [screenNote]);

  // While a fullscreen overlay is open: lock body scroll and let Esc close it.
  useEffect(() => {
    if (!reading && !immersive && !expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setReading(false);
        setImmersive(false);
        setExpanded(false);
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [reading, immersive, expanded]);

  // Tell the agent when the student is in the expanded handwritten board, so it
  // teaches ON the board (draws a lesson per explanation) while expanded, and
  // goes back to voice-first when collapsed. (Topic "board_mode"; additive — the
  // agent ignores it if it doesn't understand it.)
  useEffect(() => {
    const room = roomRef.current;
    if (!started || !room) return;
    try {
      void room.localParticipant.publishData(
        new TextEncoder().encode(JSON.stringify({ on: expanded })),
        { reliable: true, topic: "board_mode" }
      );
    } catch (err) {
      console.error("board_mode publish failed:", err);
    }
  }, [expanded, started]);

  // Load this classeur's saved boards for the figboard "Boards" menu when the
  // student opens the expanded view.
  useEffect(() => {
    if (!activeSet?.id || !expanded) return;
    const supabase = createClient();
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("whiteboard_lessons")
        .select("id,title,ops")
        .eq("study_set_id", activeSet.id)
        .order("created_at", { ascending: false })
        .limit(40);
      if (!cancelled && data) setRecentBoards(data as RecentBoard[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeSet?.id, expanded]);

  // Load the user's real study sets (with doc counts) for the material picker.
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const [{ data: rows }, { data: docs }] = await Promise.all([
        supabase
          .from("study_sets")
          .select(
            "id,name,color_tint,subject,tutor_name,tutor_locale,tutor_tone,tutor_voice_id"
          )
          .order("created_at", { ascending: true }),
        supabase.from("documents").select("study_set_id"),
      ]);
      const docCount = new Map<string, number>();
      (docs ?? []).forEach(
        (d) =>
          d.study_set_id &&
          docCount.set(d.study_set_id, (docCount.get(d.study_set_id) ?? 0) + 1)
      );
      const real: TutorSet[] = (rows ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        tint: (s.color_tint as Tint) ?? "mint",
        icon: (s.subject as SubjectKey) ?? "default",
        docCount: docCount.get(s.id) ?? 0,
        tutor: tutorFromRow(s),
      }));
      setSets(real);
      setSetId((cur) =>
        cur && real.some((s) => s.id === cur) ? cur : real[0]?.id ?? ""
      );
    })();
  }, []);

  // Connect to a LiveKit room; the Python agent (in /agent) joins the same room
  // and runs Deepgram STT → Claude (RAG) → ElevenLabs TTS.
  async function start() {
    setTranscript([]);
    setSources([]);
    setMicError(null);
    setStarted(true);
    setOrb("connecting");
    try {
      const res = await fetch("/api/livekit/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: setId }),
      });
      const data = await res.json();
      if (!res.ok || !data.token || !data.url)
        throw new Error(data.error ?? "token request failed");

      // Lazy-load the browser SDK (keeps it out of SSR + the initial bundle).
      const { Room, RoomEvent, Track } = await import("livekit-client");
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;

      room
        .on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === Track.Kind.Audio && audioRef.current) {
            track.attach(audioRef.current);
          }
        })
        .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          const localId = room.localParticipant.identity;
          const agentSpeaking = speakers.some((s) => s.identity !== localId);
          // Speaking when the agent talks; otherwise just listening — never an
          // endless "thinking", which misled when no agent was present.
          setOrb(agentSpeaking ? "speaking" : "listening");
        })
        .on(RoomEvent.TranscriptionReceived, (segments, participant) => {
          const isStudent =
            participant?.identity === room.localParticipant.identity;
          setTranscript((prev) => upsertSegments(prev, segments, isStudent));
        })
        // The agent streams drawn lessons here (draw_on_board → publish_data,
        // topic "lesson"). Boards are CONTINUOUS within a session: `append: true`
        // extends the current board with a new section instead of replacing it.
        // Reveal cues arrive on topic "figboard" as ABSOLUTE item counts
        // ({t:"reveal", n}) sent at each part's real TTS playout — idempotent, so
        // appends can't drift.
        .on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
          if (topic === "lesson") {
            try {
              const data = JSON.parse(new TextDecoder().decode(payload)) as {
                title?: string;
                ops?: LessonOp[];
                append?: boolean;
              };
              if (data?.ops?.length)
                handleLesson({ title: data.title ?? "", ops: data.ops }, !!data.append);
            } catch (err) {
              console.error("bad board payload:", err);
            }
            return;
          }
          if (topic === "figboard") {
            try {
              const msg = JSON.parse(new TextDecoder().decode(payload)) as {
                t?: string;
                n?: number;
              };
              // Ignore reveal cues from a walkthrough that belongs to a board the
              // student has since replaced (new/reopen mid-narration) — cues are
              // re-enabled only when the next lesson for the CURRENT board lands.
              if (msg.t === "reveal" && typeof msg.n === "number" && cuesEnabledRef.current)
                setFigReveal(msg.n);
            } catch (err) {
              console.error("bad figboard payload:", err);
            }
          }
        })
        // The published screen-share track is the single source of truth for the
        // sharing UI, so the preview, the controls and the browser's own "Stop
        // sharing" bar can never drift out of sync.
        .on(RoomEvent.LocalTrackPublished, (pub) => {
          if (pub.source === Track.Source.ScreenShare) {
            setScreenPending(false);
            setScreenNote(null);
            setScreen(true);
            setScreenTrack(pub.videoTrack ?? null);
          }
        })
        .on(RoomEvent.LocalTrackUnpublished, (pub) => {
          if (pub.source === Track.Source.ScreenShare) {
            setScreen(false);
            setScreenTrack(null);
            setScreenPending(false);
          }
        })
        .on(RoomEvent.Disconnected, () => {
          if (agentTimerRef.current) clearTimeout(agentTimerRef.current);
          roomRef.current = null;
          setStarted(false);
          setOrb("idle");
          setScreen(false);
          setScreenTrack(null);
          setScreenPending(false);
          setImmersive(false);
          resetBoard();
        });

      await room.connect(data.url, data.token);

      // The voice tutor needs the mic. If the browser or OS blocks it, stop
      // cleanly with a clear prompt instead of letting a raw NotAllowedError
      // bubble up as a scary console error — the student just allows it and retries.
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch (micErr) {
        const name = (micErr as { name?: string })?.name;
        console.warn("microphone unavailable:", name ?? micErr);
        room.disconnect();
        roomRef.current = null;
        setStarted(false);
        setOrb("idle");
        setMicError(name === "NotFoundError" ? "missing" : "denied");
        return;
      }
      setOrb("listening");

      // The Python voice agent should join within seconds. If it never does,
      // the worker isn't running — say so instead of spinning forever.
      room.on(RoomEvent.ParticipantConnected, () => {
        if (agentTimerRef.current) clearTimeout(agentTimerRef.current);
      });
      if (room.remoteParticipants.size === 0) {
        agentTimerRef.current = setTimeout(() => {
          if (roomRef.current === room && room.remoteParticipants.size === 0) {
            setTranscript((prev) => [
              ...prev,
              { id: `sys-${Date.now()}`, role: "tutor", text: t("noAgent") },
            ]);
          }
        }, 12000);
      }
    } catch (e) {
      console.error("voice session failed:", e);
      roomRef.current = null;
      setStarted(false);
      setOrb("idle");
    }
  }

  function end() {
    if (agentTimerRef.current) clearTimeout(agentTimerRef.current);
    roomRef.current?.disconnect();
    roomRef.current = null;
    setStarted(false);
    setOrb("idle");
    setScreen(false);
    setScreenTrack(null);
    setScreenPending(false);
    setImmersive(false);
    resetBoard();
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    void roomRef.current?.localParticipant.setMicrophoneEnabled(!next);
  }

  // A lesson (or a new SECTION of the current board) arrived over the data
  // channel. Append extends the board in place — same canvas instance (stable
  // boardKey), no remount, the camera just keeps walking — while a fresh board
  // remounts the canvas and starts blank.
  function handleLesson(lesson: DrawLessonResult, append = false) {
    // An "append" only makes sense if there's still a board to append to. If the
    // student cleared it (new/reopen) between the agent deciding to append and
    // this arriving, honour the reset: render it as a fresh board so the agent's
    // absolute cues (which count from the start) can't overshoot.
    const doAppend = append && !!boardRef.current;
    const merged: DrawLessonResult = doAppend
      ? {
          title: boardRef.current?.title || lesson.title,
          ops: [...(boardRef.current?.ops ?? []), ...lesson.ops],
        }
      : lesson;
    boardRef.current = merged;
    cuesEnabledRef.current = true; // this lesson IS the current board → accept its cues
    setBoard(merged);
    setBoardOpen(true);
    if (!doAppend) {
      // Start blank: the agent cues each part's reveal at the exact moment its
      // sentence starts playing (its `reveal 0` was sent before the lesson —
      // reliable FIFO — this is just the belt).
      setFigReveal(0);
      setBoardKey((k) => k + 1);
      // Transcript-anchored voice sync stays armed as the FALLBACK pacer.
      setBoardNarrated(true);
      setNarrationBaseLen(tutorTextRef.current.length);
    }
    void saveBoard(merged, append);
  }

  // Persist the CURRENT board so it shows up in the figboard "Boards" menu and
  // can be reopened later. A new board inserts a row; an appended section
  // UPDATES that same row with the combined ops (one board = one row). Best
  // effort — a failed save never blocks the live board.
  async function saveBoard(lesson: DrawLessonResult, append = false) {
    if (!activeSet || !lesson.ops?.length) return;
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      if (append && currentBoardIdRef.current) {
        await supabase
          .from("whiteboard_lessons")
          .update({ title: lesson.title || null, ops: lesson.ops })
          .eq("id", currentBoardIdRef.current);
        setRecentBoards((prev) =>
          prev.map((b) =>
            b.id === currentBoardIdRef.current
              ? { ...b, title: lesson.title || b.title, ops: lesson.ops }
              : b
          )
        );
        return;
      }
      const { data } = await supabase
        .from("whiteboard_lessons")
        .insert({
          user_id: user.id,
          study_set_id: activeSet.id,
          title: lesson.title || null,
          ops: lesson.ops,
          is_template: false,
        })
        .select("id,title,ops")
        .single();
      if (data) {
        const row = data as RecentBoard;
        setRecentBoards((prev) => [row, ...prev].slice(0, 40));
        setCurrentBoardId(row.id);
        currentBoardIdRef.current = row.id;
      }
    } catch (err) {
      console.error("save board failed:", err);
    }
  }

  /** Tell the agent the board context changed (new blank board / reopened one),
   *  so it stops appending to its previous board. */
  function sendBoardCtlNew() {
    const room = roomRef.current;
    if (!room) return;
    try {
      void room.localParticipant.publishData(
        new TextEncoder().encode(JSON.stringify({ t: "new" })),
        { reliable: true, topic: "figboard_ctl" }
      );
    } catch (err) {
      console.error("figboard_ctl publish failed:", err);
    }
  }

  // Reopen a saved board (review): show it fully on the figboard. The agent's
  // append context resets — the next drawing starts a fresh board.
  function reopenBoard(b: RecentBoard) {
    if (!b.ops?.length) return;
    const lesson = { title: b.title ?? "", ops: b.ops };
    boardRef.current = lesson;
    cuesEnabledRef.current = false; // reject a prior walkthrough's in-flight cues
    setBoard(lesson);
    setBoardOpen(true);
    setCurrentBoardId(b.id);
    currentBoardIdRef.current = b.id;
    setBoardKey((k) => k + 1);
    setBoardNarrated(false); // already-taught → not narrated now (show complete)
    setFigReveal(Number.MAX_SAFE_INTEGER); // already-taught board → show it complete
    sendBoardCtlNew();
  }

  // Clear the board to a blank sheet (the tutor will fill the next one).
  function newBoard() {
    boardRef.current = null;
    cuesEnabledRef.current = false; // reject a prior walkthrough's in-flight cues
    setBoard(null);
    setBoardOpen(false);
    setCurrentBoardId(null);
    currentBoardIdRef.current = null;
    setBoardKey((k) => k + 1);
    setFigReveal(null);
    setBoardNarrated(false);
    sendBoardCtlNew();
  }

  // Tuck the board away (back to the voice/orb stage). The lesson is kept, so
  // the "Show board" pill can bring it back.
  function closeBoard() {
    setBoardOpen(false);
  }

  function resetBoard() {
    boardRef.current = null;
    currentBoardIdRef.current = null;
    setBoard(null);
    setBoardOpen(false);
  }

  // Start/stop screen share. The room's track events flip the UI state; here we
  // only drive the request and handle the one thing events can't: the student
  // dismissing the OS picker (a no-op, not an error worth shouting about).
  async function toggleScreen() {
    const room = roomRef.current;
    if (!room || screenPending) return;

    if (screen) {
      try {
        await room.localParticipant.setScreenShareEnabled(false);
      } catch (err) {
        console.error("stop screen share failed:", err);
      }
      return; // LocalTrackUnpublished resets the UI
    }

    if (!screenSupported) {
      setScreenNote("unsupported");
      return;
    }

    setScreenNote(null);
    setScreenPending(true);
    try {
      const pub = await room.localParticipant.setScreenShareEnabled(
        true,
        SCREEN_OPTS
      );
      // Success is normally delivered via LocalTrackPublished; set it here too
      // so the stage flips even if event ordering differs across browsers.
      if (pub) {
        setScreen(true);
        setScreenTrack(pub.videoTrack ?? null);
      }
      setScreenPending(false);
    } catch (err) {
      setScreenPending(false);
      const name = (err as { name?: string })?.name;
      if (name === "NotAllowedError" || name === "AbortError") {
        // Student closed the picker without choosing — stay quiet, soft hint.
        setScreenNote("canceled");
      } else {
        console.error("screen share failed:", err);
        setScreenNote("error");
      }
    }
  }

  // Text RAG: type a question → /api/chat → grounded answer + citations.
  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    const q = input.trim();
    if (!q || sending) return;
    const studentTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "student",
      text: q,
    };
    setTranscript((prev) => [...prev, studentTurn]);
    setInput("");
    setSending(true);
    setOrb("thinking");
    try {
      const history = transcript
        .slice(-6)
        .map((m) => `${m.role === "student" ? "Student" : "Tutor"}: ${m.text}`);
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: q, history, studySetId: setId }),
      });
      // A crashed route can answer 500 with an EMPTY body — don't let res.json()
      // turn that into a SyntaxError that masks the real failure.
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `chat failed (${res.status})`);
      const tutorTurn: ChatTurn = {
        id: `a-${Date.now()}`,
        role: "tutor",
        text: data.answer ?? "",
        citations: data.citations ?? [],
      };
      setTranscript((prev) => [...prev, tutorTurn]);
      if (tutorTurn.citations?.length) {
        setSources((prev) => {
          const seen = new Set(prev.map((c) => `${c.doc}#${c.page}`));
          const next = [...prev];
          tutorTurn.citations!.forEach((c) => {
            if (!seen.has(`${c.doc}#${c.page}`)) next.push(c);
          });
          return next;
        });
      }
    } catch (err) {
      console.error("chat error:", err);
      setTranscript((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: "tutor", text: t("chatError") },
      ]);
    } finally {
      setSending(false);
      setOrb("idle");
    }
  }

  useEffect(() => () => void roomRef.current?.disconnect(), []);

  return (
    <div className="flex flex-col gap-5">
      {/* Agent audio sink — LiveKit attaches the tutor's voice track here. */}
      <audio ref={audioRef} className="hidden" />

      {/* Per-classeur tutor editor (name, language, tone). */}
      {configOpen && activeSet && (
        <TutorConfigDialog
          set={{ id: activeSet.id, name: activeSet.name, tutor: activeSet.tutor }}
          onClose={() => setConfigOpen(false)}
          onSaved={(tutor) => {
            setSets((prev) =>
              prev.map((s) => (s.id === activeSet.id ? { ...s, tutor } : s))
            );
            setConfigOpen(false);
          }}
        />
      )}

      {/* Immersive fullscreen mode */}
      {immersive && started && (
        <div
          className={cn(
            "fixed inset-0 z-40 flex flex-col items-center justify-center px-6",
            screen && screenTrack
              ? "bg-[#0b0b0c]"
              : "bg-gradient-to-b from-surface to-surface-2"
          )}
        >
          {/* Shared screen as the backdrop — you and the tutor look at it together. */}
          {screen && screenTrack && (
            <>
              <ScreenVideo
                track={screenTrack}
                className="absolute inset-0 h-full w-full object-contain"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/45" />
            </>
          )}

          <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-6 py-5">
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full text-[13px] font-medium",
                screen && screenTrack
                  ? "bg-black/45 px-3 py-1.5 text-white backdrop-blur"
                  : "text-emerald"
              )}
            >
              <SignalHigh className="h-4 w-4" /> {t("immersiveLive", { name: activeName })}
            </span>
            <button
              onClick={() => setImmersive(false)}
              className={cn(
                "grid h-10 w-10 place-items-center rounded-full border transition-colors",
                screen && screenTrack
                  ? "border-white/15 bg-white/10 text-white backdrop-blur hover:bg-white/20"
                  : "border-line bg-surface text-ink hover:bg-surface-2"
              )}
              title={t("exitFullscreen")}
            >
              <Minimize2 className="h-5 w-5" />
            </button>
          </div>

          {/* Tutor presence: big centered orb normally; a calm floating PiP while
              the screen has the stage. */}
          {screen && screenTrack ? (
            <div className="absolute left-6 top-20 z-10 flex items-center gap-3 rounded-2xl bg-black/45 px-3 py-2 backdrop-blur">
              <MicOrb state={orb} muted={muted} level={level} size="sm" hideLabel />
              <div className="pr-1 leading-tight text-white">
                <p className="text-[13px] font-semibold">{activeName}</p>
                <p className="text-[11px] text-white/70">{t(ORB_LABEL[orb])}</p>
              </div>
            </div>
          ) : (
            <MicOrb state={orb} muted={muted} level={level} />
          )}

          {captionsOn && lastTutorLine && (
            <div
              className={cn(
                "z-10 max-w-2xl text-center leading-relaxed",
                screen && screenTrack
                  ? "absolute bottom-28 left-1/2 max-w-[min(42rem,calc(100%-3rem))] -translate-x-1/2 rounded-2xl bg-black/55 px-5 py-3 text-[17px] text-white backdrop-blur"
                  : "mt-10 text-[18px] text-ink"
              )}
            >
              <RichText text={lastTutorLine} />
            </div>
          )}

          <div className="absolute bottom-12 z-10 flex items-center gap-2.5">
            <button
              onClick={toggleMute}
              className={cn(
                "grid h-12 w-12 place-items-center rounded-full border transition-colors",
                muted ? "border-transparent bg-ink text-white" : "border-line bg-surface text-ink hover:bg-surface-2"
              )}
              title={muted ? t("unmute") : t("mute")}
              aria-label={muted ? t("unmute") : t("mute")}
            >
              {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
            <button
              onClick={toggleScreen}
              disabled={screenPending || (!screenSupported && !screen)}
              className={cn(
                "grid h-12 w-12 place-items-center rounded-full border transition-colors disabled:opacity-40",
                screen ? "border-transparent bg-emerald text-white" : "border-line bg-surface text-ink hover:bg-surface-2"
              )}
              title={screen ? t("stopSharing") : t("shareScreen")}
              aria-label={screen ? t("stopSharing") : t("shareScreen")}
            >
              {screenPending ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : screen ? (
                <ScreenShareOff className="h-5 w-5" />
              ) : (
                <ScreenShare className="h-5 w-5" />
              )}
            </button>
            <button
              onClick={() => setCaptionsOn((v) => !v)}
              className={cn(
                "grid h-12 w-12 place-items-center rounded-full border transition-colors",
                captionsOn ? "border-transparent bg-night text-on-night" : "border-line bg-surface text-ink hover:bg-surface-2"
              )}
              title={captionsOn ? t("hideCaptions") : t("showCaptions")}
              aria-label={captionsOn ? t("hideCaptions") : t("showCaptions")}
            >
              <Captions className="h-5 w-5" />
            </button>
            <button
              onClick={end}
              className="grid h-12 w-12 place-items-center rounded-full bg-danger text-white transition hover:brightness-105"
              title={t("endSession")}
              aria-label={t("endSession")}
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Figboard — the expanded, handwritten presentation of the live lesson
          (opt-in module; overlays everything, leaves the tldraw board intact). */}
      {expanded && started && (
        <FigboardOverlay
          lesson={board}
          tutorName={activeName}
          orb={orb}
          muted={muted}
          caption={lastTutorLine}
          captionsOn={captionsOn}
          externalCount={figReveal}
          narrationText={figNarrationText}
          boardKey={boardKey}
          transcript={transcript}
          recentBoards={recentBoards}
          currentBoardId={currentBoardId}
          onReopenBoard={reopenBoard}
          onNewBoard={newBoard}
          onMute={toggleMute}
          onEnd={() => {
            setExpanded(false);
            end();
          }}
          onClose={() => setExpanded(false)}
        />
      )}

      {/* Reading mode — focused, comfortable transcript with the voice session
          kept "present" as a floating widget, plus the text composer. */}
      {reading && (
        <div className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-surface to-surface-2">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className={cn("grid h-9 w-9 place-items-center rounded-xl", tintClass(activeTint))}>
                <SubjectIcon name={activeIcon} className="h-4 w-4 text-ink/70" />
              </span>
              <div className="leading-tight">
                <p className="text-[14px] font-semibold">{activeName}</p>
                <p className="flex items-center gap-1.5 text-[12px] text-muted">
                  <BookOpen className="h-3.5 w-3.5" /> {t("liveTranscript")}
                </p>
              </div>
            </div>
            <button
              onClick={() => setReading(false)}
              className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-surface-2"
              title={t("collapse")}
            >
              <Minimize2 className="h-4 w-4" /> {t("collapse")}
            </button>
          </div>

          <div ref={readingRef} className="scrollbar-thin flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-8">
              {transcript.length === 0 ? (
                <p className="py-20 text-center text-[14px] text-faint">
                  {t("transcriptEmpty")}
                </p>
              ) : (
                transcript.map((turn) => <Turn key={turn.id} turn={turn} lg />)
              )}
            </div>
          </div>

          {started && (
            <div className="pointer-events-none absolute inset-x-0 bottom-24 flex justify-center px-5">
              <div className="mx-auto flex w-full max-w-3xl justify-end">
                <VoiceDock orb={orb} muted={muted} onMute={toggleMute} onEnd={end} />
              </div>
            </div>
          )}

          <form
            onSubmit={handleAsk}
            className="border-t border-line bg-surface/80 px-5 py-4 backdrop-blur"
          >
            <div className="mx-auto flex max-w-3xl items-center gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("askPlaceholder")}
                className="h-11 flex-1 rounded-xl border border-line bg-surface-2 px-4 text-[14px] outline-none focus:border-brand"
              />
              <Button type="submit" variant="primary" disabled={sending || !input.trim()}>
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {t("send")}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Header: material picker + status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <div className="relative">
            <button
              onClick={() => setPickerOpen((v) => !v)}
              disabled={started}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium",
                started ? "opacity-60" : "hover:border-line-strong"
              )}
            >
              <span className={cn("h-5 w-5 grid place-items-center rounded-md", tintClass(activeTint))}>
                <SubjectIcon name={activeIcon} className="h-3.5 w-3.5 text-ink/70" />
              </span>
              {activeName}
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
            </button>
            {pickerOpen && !started && (
              <div className="absolute left-0 z-10 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
                {sets.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSetId(s.id);
                      setPickerOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] hover:bg-surface-2"
                  >
                    <span className={cn("h-7 w-7 grid place-items-center rounded-lg", tintClass(s.tint))}>
                      <SubjectIcon name={s.icon} className="h-4 w-4 text-ink/70" />
                    </span>
                    <span className="flex-1 truncate font-medium">{s.name}</span>
                    <span className="text-[11px] text-faint">{t("docCount", { count: s.docCount })}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => setConfigOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
            title={t("configureTutor")}
          >
            <Settings2 className="h-3.5 w-3.5" /> {t("tutorButton")}
          </button>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] font-medium",
            started ? "bg-mint text-emerald" : "bg-surface-2 text-muted border border-line"
          )}
        >
          <span className={cn("h-2 w-2 rounded-full", started ? "bg-emerald animate-pulse" : "bg-faint")} />
          {started ? t("statusLive") : t("statusNotConnected")}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Stage */}
        <div className="lg:col-span-2 flex flex-col gap-5">
          <div
            className={cn(
              "relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-[var(--radius-card)] border px-6 py-10 transition-colors duration-300",
              boardOpen && board
                ? "border-line-strong bg-white"
                : screen && screenTrack
                  ? "border-line-strong bg-[#0b0b0c]"
                  : "border-line bg-gradient-to-b from-surface to-surface-2"
            )}
          >
            {!started ? (
              <div className="flex flex-col items-center text-center">
                <MicOrb state="idle" />
                <p className="mt-2 max-w-sm text-[13px] text-faint">
                  {t.rich("startIntro", {
                    name: activeName,
                    set: (chunks) => (
                      <span className="font-medium text-muted">{chunks}</span>
                    ),
                  })}
                </p>
                <Button size="lg" variant="brand" className="mt-6" onClick={start}>
                  <Phone className="h-4 w-4" /> {t("startSession")}
                </Button>
                {micError && (
                  <div className="mt-4 flex max-w-sm items-start gap-2 rounded-xl border border-amber/30 bg-amber/10 px-3.5 py-2.5 text-left text-[12px] text-ink">
                    <MicOff className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
                    <span>{micError === "missing" ? t("micMissing") : t("micBlocked")}</span>
                  </div>
                )}
              </div>
            ) : boardOpen && board ? (
              /* Board stage — the tutor's drawn lesson takes over; voice stays
                 present in a dock. The board is the handwritten Figboard, kept
                 in sync with the agent's walkthrough cues. */
              <>
                {/* The board renders model-authored content, so it fails ALONE:
                    a crash here must never take the voice session down with it. */}
                <FigboardErrorBoundary
                  resetKey={boardKey}
                  fallback={
                    <div className="flex h-full w-full items-center justify-center p-8 text-center text-sm opacity-60">
                      {t("boardCrashed")}
                    </div>
                  }
                >
                  <FigboardSurface
                    lesson={board}
                    speaking={orb === "speaking"}
                    externalCount={figReveal}
                    boardKey={boardKey}
                  />
                </FigboardErrorBoundary>

                <div className="absolute left-4 top-4 z-10 inline-flex max-w-[60%] items-center gap-2 rounded-full bg-ink/85 px-3 py-1.5 text-[12px] font-medium text-white shadow-pop backdrop-blur">
                  <PenLine className="h-3.5 w-3.5 shrink-0 text-emerald" />
                  <span className="truncate">{board.title || t("boardLive")}</span>
                </div>

                <button
                  onClick={() => setExpanded(true)}
                  className="absolute right-16 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-ink/85 text-white shadow-pop backdrop-blur transition hover:bg-ink"
                  title={t("expandBoard")}
                  aria-label={t("expandBoard")}
                >
                  <Maximize2 className="h-4 w-4" />
                </button>

                <button
                  onClick={closeBoard}
                  className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-ink/85 text-white shadow-pop backdrop-blur transition hover:bg-ink"
                  title={t("closeBoard")}
                  aria-label={t("closeBoard")}
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2">
                  <VoiceDock orb={orb} muted={muted} onMute={toggleMute} onEnd={end} />
                </div>
              </>
            ) : screen && screenTrack ? (
              /* Presentation stage — the shared screen takes over; the tutor
                 stays present in a dock so you study side by side. */
              <div className="absolute inset-0">
                <ScreenVideo
                  track={screenTrack}
                  className="absolute inset-0 h-full w-full bg-black object-contain"
                />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/60 to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/70 to-transparent" />

                {/* Live badge */}
                <div className="absolute left-4 top-4 z-10 inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-[12px] font-medium text-white backdrop-blur">
                  <Monitor className="h-3.5 w-3.5 text-emerald" />
                  {t("sharingLive")}
                </div>

                {/* Expand to fullscreen */}
                <button
                  onClick={() => setImmersive(true)}
                  className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65"
                  title={t("fullscreen")}
                  aria-label={t("fullscreen")}
                >
                  <Maximize2 className="h-4 w-4" />
                </button>

                {/* Control dock with live tutor presence */}
                <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-black/55 p-1.5 pl-3 shadow-float backdrop-blur">
                  <span className="flex items-center gap-2 pr-1">
                    <span className="relative flex h-2.5 w-2.5">
                      {(orb === "speaking" || orb === "listening") && (
                        <span
                          className={cn(
                            "absolute inline-flex h-full w-full animate-ping rounded-full opacity-60",
                            orb === "speaking" ? "bg-white" : "bg-emerald"
                          )}
                        />
                      )}
                      <span
                        className={cn(
                          "relative inline-flex h-2.5 w-2.5 rounded-full",
                          orb === "speaking"
                            ? "bg-white"
                            : orb === "listening"
                              ? "bg-emerald"
                              : orb === "thinking" || orb === "connecting"
                                ? "bg-amber"
                                : "bg-white/40"
                        )}
                      />
                    </span>
                    <span className="hidden text-[12px] font-medium text-white/85 sm:inline">
                      {t(ORB_LABEL[orb])}
                    </span>
                  </span>
                  <span className="h-6 w-px bg-white/15" />
                  <GlassBtn
                    onClick={toggleMute}
                    tone={muted ? "active" : "neutral"}
                    title={muted ? t("unmute") : t("mute")}
                  >
                    {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </GlassBtn>
                  <GlassBtn onClick={toggleScreen} tone="share" title={t("stopSharing")}>
                    <ScreenShareOff className="h-4 w-4" />
                  </GlassBtn>
                  <GlassBtn onClick={end} tone="danger" title={t("endSession")}>
                    <PhoneOff className="h-4 w-4" />
                  </GlassBtn>
                </div>
              </div>
            ) : (
              <>
                <MicOrb state={orb} muted={muted} level={level} />
                <div className="mt-8 flex items-center gap-2.5">
                  <button
                    onClick={toggleMute}
                    className={cn(
                      "grid h-12 w-12 place-items-center rounded-full border transition-colors",
                      muted
                        ? "border-transparent bg-ink text-white"
                        : "border-line bg-surface text-ink hover:bg-surface-2"
                    )}
                    title={muted ? t("unmute") : t("mute")}
                    aria-label={muted ? t("unmute") : t("mute")}
                  >
                    {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </button>
                  <button
                    onClick={toggleScreen}
                    disabled={screenPending || !screenSupported}
                    className={cn(
                      "grid h-12 w-12 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
                    )}
                    title={screenSupported ? t("shareScreen") : t("screenUnsupported")}
                    aria-label={t("shareScreen")}
                  >
                    {screenPending ? (
                      <Loader2 className="h-5 w-5 animate-spin text-amber" />
                    ) : (
                      <ScreenShare className="h-5 w-5" />
                    )}
                  </button>
                  <button
                    onClick={() => setImmersive(true)}
                    className="grid h-12 w-12 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:bg-surface-2"
                    title={t("fullscreen")}
                    aria-label={t("fullscreen")}
                  >
                    <Maximize2 className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => setExpanded(true)}
                    className="grid h-12 w-12 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:bg-surface-2"
                    title={t("expandBoard")}
                    aria-label={t("expandBoard")}
                  >
                    <PenLine className="h-5 w-5" />
                  </button>
                  <button
                    onClick={end}
                    className="grid h-12 w-12 place-items-center rounded-full bg-danger text-white transition hover:brightness-105"
                    title={t("endSession")}
                    aria-label={t("endSession")}
                  >
                    <PhoneOff className="h-5 w-5" />
                  </button>
                </div>
              </>
            )}

            {/* The agent drew something, but the board is tucked away — offer it back. */}
            {started && board && !boardOpen && (
              <button
                onClick={() => setBoardOpen(true)}
                className={cn(
                  "absolute left-1/2 top-4 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium shadow-pop backdrop-blur transition-colors",
                  screen && screenTrack
                    ? "border-white/15 bg-black/55 text-white hover:bg-black/70"
                    : "border-line bg-surface/95 text-ink hover:bg-surface-2"
                )}
                title={t("showBoard")}
              >
                <PenLine className="h-3.5 w-3.5 text-emerald" /> {t("showBoard")}
              </button>
            )}

            {/* Transient hint when a share can't start (canceled / unsupported). */}
            {screenNote && !screen && (
              <div
                role="status"
                className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[12px] font-medium text-muted shadow-pop"
              >
                {screenNote === "unsupported"
                  ? t("screenUnsupported")
                  : screenNote === "canceled"
                    ? t("screenCanceled")
                    : t("screenError")}
              </div>
            )}
          </div>

          {/* Transcript */}
          <div className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface">
            <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-2.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-muted">
                <BookOpen className="h-4 w-4" /> {t("liveTranscript")}
              </div>
              <button
                type="button"
                onClick={() => setReading(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[12px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                title={t("expand")}
              >
                <Maximize2 className="h-3.5 w-3.5" /> {t("expand")}
              </button>
            </div>
            <div
              ref={transcriptRef}
              className="scrollbar-thin flex max-h-[clamp(280px,42vh,520px)] flex-col gap-4 overflow-y-auto p-5"
            >
              {transcript.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-faint">
                  {t("transcriptEmpty")}
                </p>
              ) : (
                transcript.map((turn) => <Turn key={turn.id} turn={turn} />)
              )}
            </div>
            <form
              onSubmit={handleAsk}
              className="flex items-center gap-2 border-t border-line p-3"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("askPlaceholder")}
                className="h-10 flex-1 rounded-xl border border-line bg-surface-2 px-3.5 text-[14px] outline-none focus:border-brand"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={sending || !input.trim()}
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {t("send")}
              </Button>
            </form>
          </div>
        </div>

        {/* Sources rail */}
        <div className="flex flex-col gap-3">
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <span className="h-2 w-2 rounded-full bg-emerald" /> {t("groundedTitle")}
            </div>
            <p className="mt-1.5 text-[12px] text-muted">
              {t("groundedBody")}
            </p>

            <div className="mt-4 flex flex-col gap-2">
              {sources.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[12px] text-faint">
                  {t("sourcesEmpty")}
                </div>
              ) : (
                sources.map((c, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5"
                  >
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">{c.doc}</p>
                      <p className="text-[12px] text-muted">{t("sourcePage", { page: c.page })}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <p className="text-[13px] font-semibold">{t("tipsTitle")}</p>
            <ul className="mt-2 flex flex-col gap-2 text-[12px] text-muted">
              <li className="flex gap-2"><span className="text-emerald">•</span> {t("tip1")}</li>
              <li className="flex gap-2"><span className="text-emerald">•</span> {t("tip2")}</li>
              <li className="flex gap-2"><span className="text-emerald">•</span> {t("tip3")}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
