"use client";

// Drives the figboard reveal from the tutor's ACTUAL SPOKEN WORDS, so each part
// of the board appears exactly when the voice reaches it — the tightest sync we
// can get client-side, with no agent/worker change.
//
// Why words, not a timer or a char count:
//   • The old agent timer advanced on a blind clock that started before the TTS,
//     so the board led the narration.
//   • The previous client version counted spoken CHARACTERS and divided by a magic
//     ratio to guess the op index. But how much the tutor says per part varies
//     wildly, so the guess drifts — never a real lock.
//
// The signal we DO have is exact: LiveKit streams the agent's transcript synced to
// TTS playback (it grows as the voice plays), and the narration is GROUNDED on the
// board content (see agent.py `_board_text`) — so the words the student hears
// contain the board's own words. We give each op an "anchor" (its distinctive
// words) and reveal it the instant those words are spoken. Order-locked: an op can
// only match after the previous one did, so a word reused later can't fire early.
//
// Safety nets, all biased so the writing TRAILS the voice rather than leading it
// (leading is the symptom we're fixing):
//   • Budget floor — if an anchor is paraphrased and missed, a spoken-length
//     estimate nudges the reveal forward, but at most ONE op past the last real
//     anchor and only after it's been stuck, so it can never run ahead.
//   • Tail-net — once the tutor goes quiet at the end, reveal whatever's left so
//     the board never strands half-written.
//   • Time fallback — if a setup streams no transcript at all, pace by speaking
//     time after a short grace.

import { useEffect, useRef, useState } from "react";
import { type FigItem, dwellFor } from "./figboard-layout";

// ── Tunables — adjust after a live session ───────────────────────────────────
// Share of an op's anchor words that must be heard before it's "spoken". Lower →
// reveals on the first matching word (snappier, more false-positive risk); higher
// → waits for more of the phrase (safer, slightly later).
const MATCH_FRACTION = 0.5;
// Budget floor: spoken characters per board-text character. Only used to recover
// from a missed anchor, never to lead — see MAX_BUDGET_LEAD. HIGHER → the floor
// trails more.
const SPOKEN_PER_BOARD_CHAR = 1.7;
// The budget floor may pull the board at most this many ops past the last word it
// actually heard, so a verbose-but-on-topic tutor can't make the writing race
// ahead. 1 = lead by one part at most, then it must hear the next anchor.
const MAX_BUDGET_LEAD = 1;
// The floor only kicks in once no anchor has matched for this long (the tutor has
// clearly moved on but we failed to catch the word), then steps no faster than this.
const STUCK_MS = 2200;
const BUDGET_STEP_MS = 420;
// If no transcript ever streams, pace by speaking time once the tutor has been
// talking this long with still-empty narration (covers non-streaming setups
// without firing during a short "let me sketch this out" lead-in).
const FALLBACK_GRACE_MS = 2500;
// Once the tutor has been silent this long after starting, assume the walkthrough
// is over and reveal whatever's left so the board is never stranded half-written.
const FINISH_AFTER_SILENCE_MS = 2000;
const TICK_MS = 90;

// Function words (en + fr) that carry no anchoring signal. Words shorter than 3
// chars are dropped anyway, so this only needs the longer ones.
const STOP = new Set([
  "the", "and", "for", "are", "its", "this", "that", "with", "you", "your",
  "our", "they", "them", "but", "not", "can", "will", "into", "out", "how",
  "what", "why", "when", "here", "there", "just", "like", "get", "let", "now",
  "one", "two", "also", "then", "than", "very", "much", "more", "most", "some",
  "any", "all", "have", "has", "was", "were", "from", "about", "over", "into",
  "les", "une", "des", "est", "sont", "dans", "sur", "pour", "avec", "par",
  "nous", "vous", "ils", "elles", "mais", "pas", "que", "qui", "quoi", "donc",
  "alors", "ici", "comme", "cette", "ces", "son", "ses", "aux", "ont", "cela",
  "ceci", "fait", "etre", "vais", "voici", "voila", "leur", "leurs", "ent",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip accents so "élève" ↔ "eleve"
    .replace(/[^a-z0-9\s]/g, " ") // punctuation → space
    .split(/\s+/)
    .filter(Boolean);
}

function significant(tokens: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of tokens) {
    if (w.length < 3 || STOP.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
  }
  return out;
}

/** The distinctive words the tutor will say about this op, and whether the op has
 *  too little text to anchor on reliably (a formula, an iconless sketch) — those
 *  lean on the budget floor / their neighbours instead. */
function opAnchor(item: FigItem): { tokens: string[]; weak: boolean } {
  switch (item.kind) {
    case "title":
      return { tokens: significant(tokenize(item.text)), weak: false };
    case "step":
      return { tokens: significant(tokenize(`${item.heading} ${item.body}`)).slice(0, 8), weak: false };
    case "note":
      return { tokens: significant(tokenize(item.text)).slice(0, 8), weak: false };
    case "box":
      return { tokens: significant(tokenize(item.label)), weak: false };
    case "icon": {
      const tokens = significant(tokenize(item.caption ?? ""));
      return { tokens, weak: tokens.length === 0 };
    }
    case "sketch": {
      const tokens = significant(tokenize(item.caption ?? ""));
      return { tokens, weak: tokens.length === 0 };
    }
    case "formula":
      // Letters spoken as words ("sqrt", named variables) are all we can match —
      // usually thin, so treat as weak and let neighbours/budget carry it.
      return { tokens: significant(tokenize(item.latex)), weak: true };
    case "diagram": {
      const labels = item.diagram.nodes.map((n) => n.label ?? "").join(" ");
      return { tokens: significant(tokenize(`${labels} ${item.caption ?? ""}`)).slice(0, 10), weak: false };
    }
    case "mermaid": {
      const tokens = significant(tokenize(item.caption ?? ""));
      return { tokens, weak: tokens.length === 0 };
    }
  }
}

/** Roughly how many characters the tutor speaks about this op (budget-floor only). */
function spokenWeight(item: FigItem): number {
  switch (item.kind) {
    case "title":
      return Math.max(10, item.text.length);
    case "step":
      return Math.max(16, item.heading.length + item.body.length);
    case "note":
      return Math.max(12, item.text.length);
    case "formula":
      return Math.max(18, Math.round(item.latex.length * 1.4));
    case "box":
      return Math.max(10, item.label.length);
    case "icon":
      return Math.max(10, item.caption?.length ?? 14);
    case "sketch":
      return Math.max(12, item.caption?.length ?? 16);
    case "diagram": {
      const labels = item.diagram.nodes.reduce((s, n) => s + (n.label?.length ?? 0), 0);
      return Math.max(20, labels + (item.caption?.length ?? 0) + 12);
    }
    case "mermaid":
      return Math.max(20, (item.caption?.length ?? 0) + 20);
  }
}

/**
 * How many of `anchor`'s words appear in `tokens[from..]`, and where the last one
 * is. Returns the index just past the last matched word when the anchor is
 * satisfied (≥ MATCH_FRACTION of its words heard), or -1 otherwise. Order-safe:
 * the caller advances `from` past it so a later op matches only later words.
 */
function matchAnchor(anchorTokens: string[], tokens: string[], from: number): number {
  if (anchorTokens.length === 0) return -1;
  const want = new Set(anchorTokens);
  const need = Math.max(1, Math.ceil(anchorTokens.length * MATCH_FRACTION));
  const seen = new Set<string>();
  let lastPos = -1;
  for (let i = from; i < tokens.length; i++) {
    if (want.has(tokens[i])) {
      seen.add(tokens[i]);
      lastPos = i;
      if (seen.size >= need) return lastPos + 1;
    }
  }
  return -1;
}

/**
 * Reveal count synced to the spoken narration. Driven by `narrationText` — the
 * tutor's transcript for THIS lesson so far (grows as it talks). Returns `null`
 * when disabled, so the caller can fall back to its own pacing (agent stream or
 * local timer).
 */
export function useVoiceSync(
  items: FigItem[],
  opts: { narrationText?: string | null; speaking?: boolean; enabled?: boolean }
): number | null {
  const { narrationText, speaking = false, enabled = true } = opts;
  const [count, setCount] = useState(0);

  // Live values the ticker reads each frame without restarting the interval.
  const narrationRef = useRef("");
  const speakingRef = useRef(false);
  useEffect(() => {
    narrationRef.current = narrationText ?? "";
  }, [narrationText]);
  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  useEffect(() => {
    if (!enabled) return;
    const n = items.length;
    if (n === 0) return;

    const anchors = items.map(opAnchor);
    // Cumulative spoken-weight thresholds for the budget floor.
    const cum: number[] = [];
    let acc = 0;
    for (const it of items) {
      acc += spokenWeight(it);
      cum.push(acc);
    }

    let shown = 0; // ops currently revealed (what we return)
    let anchored = 0; // ops justified by a real heard anchor (or the tail-net)
    let cursor = 0; // token index up to which the transcript is consumed
    let started = false;
    let usingTime = false;
    let transcriptLive = false;
    let elapsedSpeaking = 0;
    let firstSpeakAt = 0;
    let silenceAt = 0;
    let lastAnchorAt = 0;
    let lastBudgetStep = 0;
    let last = performance.now();
    // Tokenisation cache — re-tokenise only when the transcript actually grew.
    let cachedLen = -1;
    let tokens: string[] = [];
    // Opt-in tuning trace: set `window.__figSyncDebug = true` in the console to log
    // each reveal with what triggered it (anchor / budget / tail) and the words
    // just spoken — so a live session calibrates MATCH_FRACTION from real data.
    let loggedShown = 0;
    // No setCount(0) here: the canvas is keyed per lesson, so this hook remounts
    // (count → 0) on a new lesson. The interval is the sole writer of count.

    const id = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      const narration = narrationRef.current;
      const isSpeaking = speakingRef.current;
      let tickReason = "";

      if (narration.length !== cachedLen) {
        cachedLen = narration.length;
        tokens = tokenize(narration);
      }
      if (tokens.length > 0) transcriptLive = true;
      if (isSpeaking && firstSpeakAt === 0) firstSpeakAt = now;
      if (isSpeaking) {
        elapsedSpeaking += dt;
        silenceAt = 0;
      } else if (silenceAt === 0 && started) {
        silenceAt = now;
      }

      // Hold an empty board until the narration actually begins (no head-start).
      if (!started) {
        if (transcriptLive) {
          started = true;
        } else if (isSpeaking && firstSpeakAt && now - firstSpeakAt > FALLBACK_GRACE_MS) {
          started = true;
          usingTime = true; // transcript isn't streaming — pace by speaking time
        } else {
          return;
        }
        shown = 1; // the title (first op) lands as the tutor starts talking
        anchored = 1;
        lastAnchorAt = now;
        setCount(1);
      }

      if (transcriptLive) {
        // 1) Anchor advance: reveal each op whose words have now been spoken, in
        //    order. A weak op (formula / iconless sketch) that can't match is
        //    pulled through when the NEXT op's words land.
        let progressed = true;
        while (anchored < n && progressed) {
          progressed = false;
          const end = matchAnchor(anchors[anchored].tokens, tokens, cursor);
          if (end >= 0) {
            anchored += 1;
            cursor = end;
            lastAnchorAt = now;
            progressed = true;
            tickReason = "anchor";
            continue;
          }
          if (anchors[anchored].weak && anchored + 1 < n) {
            const end2 = matchAnchor(anchors[anchored + 1].tokens, tokens, cursor);
            if (end2 >= 0) {
              anchored += 1; // reveal the weak op now; its successor lands next loop
              lastAnchorAt = now;
              progressed = true;
              tickReason = "anchor(pull)";
            }
          }
        }
        if (anchored > shown) shown = anchored;

        // 2) Budget floor: recover from a missed/paraphrased anchor — but only when
        //    truly stuck, throttled, and never more than MAX_BUDGET_LEAD past the
        //    last word we actually heard. So the writing can never race the voice.
        if (
          shown < n &&
          shown < anchored + MAX_BUDGET_LEAD &&
          now - lastAnchorAt > STUCK_MS &&
          now - lastBudgetStep > BUDGET_STEP_MS
        ) {
          const budget = narration.length / SPOKEN_PER_BOARD_CHAR;
          let bk = 0;
          while (bk < cum.length && cum[bk] <= budget) bk++;
          if (bk > shown) {
            shown += 1;
            lastBudgetStep = now;
            tickReason = "budget";
          }
        }
      } else if (usingTime) {
        // No transcript at all — pace by how long the tutor has been speaking.
        let a = 0;
        let k = 0;
        for (; k < n; k++) {
          a += dwellFor(items[k]);
          if (a > elapsedSpeaking) break;
        }
        if (k > shown) {
          shown = k;
          tickReason = "time";
        }
      }

      // Tail-net: walkthrough finished (tutor went quiet) → reveal the remainder.
      if (started && silenceAt && now - silenceAt > FINISH_AFTER_SILENCE_MS) {
        anchored = n;
        if (n > shown) {
          shown = n;
          tickReason = "tail";
        }
      }

      shown = Math.max(1, Math.min(n, shown));
      setCount(shown);

      if (
        shown !== loggedShown &&
        typeof window !== "undefined" &&
        (window as unknown as { __figSyncDebug?: boolean }).__figSyncDebug
      ) {
        console.warn(
          `[figsync] reveal ${loggedShown}→${shown} (${tickReason || "start"}) | spoken: …${tokens
            .slice(-8)
            .join(" ")}`
        );
        loggedShown = shown;
      }
    }, TICK_MS);

    return () => clearInterval(id);
    // Resets when the lesson (items) changes or sync is toggled. `narrationText`
    // and `speaking` are read through refs, so their churn never restarts it.
  }, [items, enabled]);

  return enabled ? count : null;
}
