"use client";

// Sequences the write-on: reveals items one by one, dwelling on each (by its
// dwellFor time) before the next appears — approximating "the tutor writes while
// it talks". Honors prefers-reduced-motion and a `playing` flag (both → show all
// at once). The consumer keys this component per lesson, so a new lesson remounts
// it and the timeline restarts cleanly from the top — no setState-in-effect, no
// flash of the finished board.
//
// Phase 3 (speech-paced): when a `speakingRef` is supplied, the gap between items
// shrinks while the tutor is actually speaking and stretches (but never freezes)
// when they pause — so the writing loosely tracks the narration. The ref is read
// at scheduling time, so live speech changes take effect without re-running the
// timeline.

import { useEffect, useRef, useState, type RefObject } from "react";
import { type FigItem, dwellFor } from "./figboard-layout";

/** How much slower items appear while the tutor is NOT speaking. >1 = slower,
 *  but finite so the board always finishes even in silence. */
const SILENT_FACTOR = 2.4;

function instantCount(items: FigItem[], playing: boolean): number {
  if (!items.length) return 0;
  if (!playing) return items.length;
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return reduce ? items.length : 0;
}

export function useReveal(
  items: FigItem[],
  playing = true,
  speakingRef?: RefObject<boolean>
): number {
  // Lazy initializer: animated runs start at 0, static cases show everything.
  const [count, setCount] = useState(() => instantCount(items, playing));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Already complete (reduced-motion / not playing / empty) → nothing to do.
    if (count >= items.length) return;
    let i = count;
    const schedule = (gap: number) => {
      timer.current = setTimeout(step, gap);
    };
    const step = () => {
      i += 1;
      setCount(i); // inside a timer callback — not a synchronous effect setState
      if (i >= items.length) return;
      // Pace the NEXT item by how long the one just shown takes to "say".
      const base = dwellFor(items[i - 1]);
      const silent = speakingRef && speakingRef.current === false;
      schedule(silent ? base * SILENT_FACTOR : base);
    };
    schedule(280);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // Runs once per mount; the canvas is keyed per lesson so a new lesson remounts
    // and restarts this timeline from the top.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return count;
}
