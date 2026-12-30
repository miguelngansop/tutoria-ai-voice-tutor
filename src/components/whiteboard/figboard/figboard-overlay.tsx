"use client";

// The "expanded tutor" presentation shell. A full-screen sheet of handwritten
// "paper" that the lesson writes itself onto, with the voice session kept present
// in a dock + live caption. Mounted only when the user expands the board: it
// overlays everything (z-50) and never alters the tldraw board underneath.

import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  MessageCircle,
  PhoneOff,
  Minimize2,
  PenLine,
  Captions,
  CaptionsOff,
  Menu,
  Plus,
  History,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { DrawLessonResult, LessonOp } from "@/lib/whiteboard";
import type { OrbState } from "@/components/tutor/mic-orb";

/** A saved board the student can reopen from the Boards menu. */
export interface RecentBoard {
  id: string;
  title: string | null;
  ops: LessonOp[] | null;
}
import { RichText } from "@/components/tutor/rich-text";
import { cn } from "@/lib/utils";
import { caveat } from "./fonts";
import { FigboardCanvas } from "./figboard-canvas";
import "./figboard.css";

const ORB_DOT: Record<OrbState, string> = {
  idle: "bg-faint",
  connecting: "bg-amber",
  thinking: "bg-amber",
  listening: "bg-emerald",
  speaking: "bg-brand",
};

export function FigboardOverlay({
  lesson,
  tutorName,
  orb,
  muted,
  caption,
  captionsOn = true,
  externalCount,
  narrationText,
  handWriting = true,
  boardKey,
  transcript = [],
  recentBoards = [],
  currentBoardId,
  onReopenBoard,
  onNewBoard,
  onMute,
  onEnd,
  onClose,
}: {
  lesson: DrawLessonResult | null;
  tutorName: string;
  orb: OrbState;
  muted: boolean;
  caption?: string;
  captionsOn?: boolean;
  /** The agent's playout-synced reveal cues — the source of truth for the
   *  reveal (null → no agent stream). */
  externalCount?: number | null;
  /** The tutor's spoken transcript for this lesson so far — word-anchored
   *  FALLBACK pacer when no agent cues arrive. */
  narrationText?: string | null;
  /** Stable board identity — appended sections keep it, so the canvas never
   *  remounts mid-board. */
  boardKey?: number | string;
  /** Recent conversation turns for the chat bubble panel. */
  transcript?: { id: string; role: "student" | "tutor"; text: string }[];
  /** Trace each line with an on-screen marker hand. */
  handWriting?: boolean;
  /** Saved boards for this session, newest first (for the Boards menu). */
  recentBoards?: RecentBoard[];
  currentBoardId?: string | null;
  onReopenBoard?: (board: RecentBoard) => void;
  onNewBoard?: () => void;
  onMute: () => void;
  onEnd: () => void;
  onClose: () => void;
}) {
  // Phase 3: pace the write-on with the tutor's voice (faster while speaking).
  const speaking = orb === "speaking";
  const t = useTranslations("tutor");
  // The live transcript can cover the board — let the student tuck it away and
  // bring it back when they want it.
  const [showCaption, setShowCaption] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  // Chat bubble: the conversation transcript, tucked behind the avatar's bubble
  // button so it never covers the board unless asked for.
  const [showChat, setShowChat] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [transcript, showChat]);

  return (
    <div className={cn("figboard", caveat.variable)} style={{ position: "fixed", zIndex: 50 }}>
      {/* Top bar: boards menu + live title + collapse */}
      <div className="absolute inset-x-0 top-0 z-20 flex items-start justify-between px-6 py-5">
        <div className="flex max-w-[70%] items-center gap-2">
          {/* Boards menu (history) */}
          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink shadow-pop transition-colors hover:bg-surface-2"
              title={t("figboardMenu")}
              aria-label={t("figboardMenu")}
            >
              <Menu className="h-5 w-5" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div className="absolute left-0 top-12 z-20 w-72 overflow-hidden rounded-2xl border border-line bg-surface shadow-float">
                  <button
                    onClick={() => {
                      onNewBoard?.();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[14px] font-medium text-ink transition-colors hover:bg-active"
                  >
                    <Plus className="h-4 w-4 text-emerald" /> {t("figboardNewBoard")}
                  </button>
                  <div className="flex items-center gap-1.5 border-t border-line px-4 pb-1.5 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-faint">
                    <History className="h-3 w-3" /> {t("figboardRecent")}
                  </div>
                  {recentBoards.length === 0 ? (
                    <p className="px-4 pb-3 pt-1 text-[12px] text-muted">{t("figboardNoBoards")}</p>
                  ) : (
                    <ul className="max-h-[50vh] overflow-y-auto pb-1.5">
                      {recentBoards.map((b) => (
                        <li key={b.id}>
                          <button
                            onClick={() => {
                              onReopenBoard?.(b);
                              setMenuOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center gap-2 px-4 py-2 text-left text-[13px] transition-colors hover:bg-active",
                              b.id === currentBoardId ? "text-brand" : "text-ink"
                            )}
                          >
                            <PenLine className="h-3.5 w-3.5 shrink-0 text-faint" />
                            <span className="truncate">{b.title || t("figboardUntitled")}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
          <span className="inline-flex min-w-0 items-center gap-2 rounded-full bg-ink/85 px-3.5 py-1.5 text-[13px] font-medium text-white shadow-pop backdrop-blur">
            <PenLine className="h-4 w-4 shrink-0 text-emerald" />
            <span className="truncate">{lesson?.title || t("boardLive")}</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCaption((v) => !v)}
            aria-pressed={showCaption}
            className={cn(
              "grid h-10 w-10 place-items-center rounded-full border shadow-pop transition-colors",
              showCaption
                ? "border-line bg-surface text-ink hover:bg-surface-2"
                : "border-transparent bg-ink text-white"
            )}
            title={showCaption ? t("hideCaptions") : t("showCaptions")}
            aria-label={showCaption ? t("hideCaptions") : t("showCaptions")}
          >
            {showCaption ? <Captions className="h-5 w-5" /> : <CaptionsOff className="h-5 w-5" />}
          </button>
          <button
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-ink shadow-pop transition-colors hover:bg-surface-2"
            title={t("closeBoard")}
            aria-label={t("closeBoard")}
          >
            <Minimize2 className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* The writing surface. Keyed per lesson so a new lesson remounts it and
          the write-on timeline restarts cleanly from the top. */}
      <FigboardCanvas
        key={
          boardKey ??
          (lesson ? `${lesson.title}|${lesson.ops.length}|${lesson.ops[0]?.op ?? ""}` : "empty")
        }
        lesson={lesson}
        speaking={speaking}
        externalCount={externalCount}
        narrationText={narrationText}
        handWriting={handWriting}
      />

      {/* Empty state — paper waiting for the first lesson. */}
      {!lesson && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-3 text-center text-muted">
            <span className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-surface shadow-pop">
              <PenLine className="h-6 w-6 text-emerald" />
            </span>
            <p className="max-w-xs text-[15px]">{t("figboardEmpty", { name: tutorName })}</p>
          </div>
        </div>
      )}

      {/* Live caption — tuck-away-able so it never blocks the board. */}
      {captionsOn && showCaption && caption && (
        <div className="absolute bottom-28 left-1/2 z-10 max-w-[min(42rem,calc(100%-3rem))] -translate-x-1/2 rounded-2xl bg-ink/80 px-5 py-3 text-center text-[16px] leading-relaxed text-white shadow-pop backdrop-blur">
          <RichText text={caption} />
        </div>
      )}

      {/* Bottom-left: the tutor's avatar (ring pulses while it
          speaks) + a chat bubble that unfolds the conversation transcript. */}
      <div className="absolute bottom-8 left-6 z-10 flex items-center gap-2.5">
        <div className="relative">
          {orb === "speaking" && (
            <span className="absolute inset-0 animate-ping rounded-full bg-brand/40" />
          )}
          <div
            className={cn(
              "relative grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-brand to-emerald text-[19px] font-semibold text-white shadow-pop ring-2 transition-all",
              orb === "speaking" ? "ring-brand" : "ring-white/70"
            )}
            title={tutorName}
            aria-label={tutorName}
          >
            {tutorName.trim().charAt(0).toUpperCase() || "T"}
          </div>
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white",
              ORB_DOT[orb]
            )}
          />
        </div>
        <button
          onClick={() => setShowChat((v) => !v)}
          aria-pressed={showChat}
          className={cn(
            "grid h-10 w-10 place-items-center rounded-full border shadow-pop transition-colors",
            showChat
              ? "border-transparent bg-ink text-white"
              : "border-line bg-surface text-ink hover:bg-surface-2"
          )}
          title={t("figboardChat")}
          aria-label={t("figboardChat")}
        >
          <MessageCircle className="h-5 w-5" />
        </button>
      </div>

      {/* Transcript bubble — the conversation so far, floating over the board. */}
      {showChat && (
        <div className="absolute bottom-24 left-6 z-20 flex max-h-[52vh] w-[340px] flex-col overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-float backdrop-blur">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-faint">
            <MessageCircle className="h-3.5 w-3.5" /> {t("liveTranscript")}
          </div>
          <div ref={chatScrollRef} className="scrollbar-thin flex-1 overflow-y-auto px-3 py-3">
            {transcript.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-faint">{t("transcriptEmpty")}</p>
            ) : (
              <div className="flex flex-col gap-2">
                {transcript.slice(-40).map((turn) => (
                  <div
                    key={turn.id}
                    className={cn(
                      "max-w-[85%] rounded-xl px-3 py-1.5 text-[13px] leading-relaxed",
                      turn.role === "student"
                        ? "self-end bg-night text-on-night"
                        : "self-start border border-line bg-surface-2 text-ink"
                    )}
                  >
                    {turn.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom-right controls: mic + end. */}
      <div className="absolute bottom-8 right-6 z-10 flex items-center gap-2">
        <button
          onClick={onMute}
          className={cn(
            "grid h-12 w-12 place-items-center rounded-full border shadow-pop transition-colors",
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
          onClick={onEnd}
          className="grid h-12 w-12 place-items-center rounded-full bg-danger text-white shadow-pop transition hover:brightness-105"
          title={t("endSession")}
          aria-label={t("endSession")}
        >
          <PhoneOff className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
