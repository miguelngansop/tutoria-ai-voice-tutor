"use client";

// The Figboard "paper" as a self-contained surface: the dotted background, the
// handwriting font variable, and the writing canvas — sized to fill whatever
// positioned box it's dropped into. The full-screen tutor overlay and the studio
// preview both render the lesson the same way; only their chrome differs.

import { cn } from "@/lib/utils";
import type { DrawLessonResult } from "@/lib/whiteboard";
import { caveat } from "./fonts";
import { FigboardCanvas } from "./figboard-canvas";
import "./figboard.css";

export function FigboardSurface({
  lesson,
  playing = true,
  speaking,
  externalCount,
  handWriting = false,
  boardKey,
  className,
}: {
  lesson: DrawLessonResult | null;
  playing?: boolean;
  /** When provided, the write-on paces with the tutor's speech (Phase 3). */
  speaking?: boolean;
  /** Agent-driven reveal count for true voice sync (null → local reveal). */
  externalCount?: number | null;
  /** Trace each line with an on-screen marker hand. */
  handWriting?: boolean;
  /** Stable identity of the CURRENT board: appended sections keep the same key,
   *  so the canvas never remounts mid-board (camera + reveal state survive).
   *  Omitted → key derives from the lesson (remount per lesson, studio-style). */
  boardKey?: number | string;
  className?: string;
}) {
  return (
    <div className={cn("figboard", caveat.variable, className)}>
      <FigboardCanvas
        key={
          boardKey ??
          (lesson ? `${lesson.title}|${lesson.ops.length}|${lesson.ops[0]?.op ?? ""}` : "empty")
        }
        lesson={lesson}
        playing={playing}
        speaking={speaking}
        externalCount={externalCount}
        handWriting={handWriting}
      />
    </div>
  );
}
