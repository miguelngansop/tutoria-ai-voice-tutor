"use client";

// DEV-ONLY preview for the Figboard renderer. Renders a fixture lesson that
// exercises every op kind, in two modes:
//   • "overlay"  — the full-screen tutor presentation (FigboardOverlay)
//   • "surface"  — the contained studio preview (FigboardSurface in a box)
// plus a "speaking" toggle to eyeball the Phase 3 speech-paced reveal. Returns
// null in production so it never ships as a public route. Visit /figboard-preview.

import { useRef, useState } from "react";
import {
  FigboardOverlay,
  type RecentBoard,
} from "@/components/whiteboard/figboard/figboard-overlay";
import { FigboardSurface } from "@/components/whiteboard/figboard/figboard-surface";
import type { DrawLessonResult } from "@/lib/whiteboard";

const FAKE_BOARDS: RecentBoard[] = [
  { id: "b1", title: "How Photosynthesis Works", ops: [{ op: "title", text: "How Photosynthesis Works" }, { op: "note", tone: "key", text: "Light + water + CO2 → glucose + oxygen." }] },
  { id: "b2", title: "The Water Cycle", ops: [{ op: "title", text: "The Water Cycle" }, { op: "step", index: 1, heading: "Evaporation", body: "The sun heats water; it rises as vapour." }] },
  { id: "b3", title: "Newton's Second Law", ops: [{ op: "title", text: "Newton's Second Law" }, { op: "formula", latex: "F = m * a" }] },
];

// A grounded walkthrough of the FIXTURE, part by part in order — what the voice
// tutor would actually say. Used by "sim voice" to exercise the word-anchoring.
const SIM_NARRATION =
  "Okay, let's look at how photosynthesis works. First, light hits the leaf: the " +
  "chlorophyll inside the chloroplasts absorbs that sunlight, mostly the red and " +
  "blue wavelengths. The key thing to remember is that the inputs are water and " +
  "carbon dioxide plus light, and the outputs are glucose and oxygen. We can write " +
  "that reaction as six CO2 plus six H2O plus light gives glucose, C6H12O6, plus " +
  "six O2. As a quick aside, here is the quadratic formula with that square root for " +
  "solving equations. Now look at this diagram: sunlight reaches the leaf, and the " +
  "leaf stores the energy as glucose — the light reactions feed the sugar building " +
  "Calvin cycle. If we sketch the rate, it rises with light intensity and then " +
  "plateaus. This stage here, the Calvin cycle, is where the sugar actually gets " +
  "built. But watch out: too much light can damage the chloroplast, and that is " +
  "called photoinhibition. The net result is that the plant grows.";

const FIXTURE: DrawLessonResult = {
  title: "How Photosynthesis Works",
  ops: [
    {
      op: "step",
      index: 1,
      heading: "Light hits the leaf",
      body: "Chlorophyll in the chloroplasts absorbs sunlight — mostly the red and blue wavelengths.",
    },
    {
      op: "note",
      tone: "key",
      text: "Inputs: water + carbon dioxide + light.  Outputs: glucose + oxygen.",
    },
    { op: "formula", latex: "6 CO_{2} + 6 H_{2}O → C_{6}H_{12}O_{6} + 6 O_{2}" },
    { op: "formula", latex: "x = (-b ± sqrt(b^2 - 4ac)) / (2a)" },
    {
      op: "diagram",
      layout: "flow-right",
      caption: "The light reactions feed the sugar-building Calvin cycle.",
      nodes: [
        { id: "sun", label: "Sunlight", icon: "twemoji:sun" },
        { id: "leaf", label: "Leaf", icon: "twemoji:fallen-leaf" },
        { id: "sugar", label: "Glucose", icon: "flat-color-icons:positive-dynamic" },
      ],
      edges: [
        { from: "sun", to: "leaf", label: "absorbed" },
        { from: "leaf", to: "sugar", label: "stored" },
      ],
    },
    { op: "sketch", kind: "axes", caption: "Rate rises with light intensity, then plateaus." },
    { op: "box", ref: "cycle", label: "Calvin cycle" },
    {
      op: "note",
      ref: "risk",
      tone: "warn",
      text: "Too much light can damage the chloroplast (photoinhibition).",
    },
    { op: "arrow", fromRef: "cycle", toRef: "risk", label: "watch out" },
    { op: "icon", name: "lucide:sprout", caption: "Net result: the plant grows." },
    {
      op: "mermaid",
      caption: "The two stages, in order.",
      code: "flowchart LR\n  L[Light reactions] -->|ATP + NADPH| C[Calvin cycle]\n  C -->|glucose| S[Sugar]",
    },
  ],
};

// A second lesson to exercise APPEND (continues the board without a reset).
const FIXTURE_APPEND: DrawLessonResult = {
  title: "Zoom: the Calvin cycle",
  ops: [
    { op: "title", text: "Zoom: the Calvin cycle" },
    {
      op: "mermaid",
      caption: "One turn of the cycle.",
      code: "stateDiagram-v2\n  [*] --> Fixation\n  Fixation --> Reduction\n  Reduction --> Regeneration\n  Regeneration --> Fixation",
    },
    { op: "note", tone: "key", text: "It runs in the stroma, and needs no light directly." },
  ],
};

const FAKE_TRANSCRIPT = [
  { id: "1", role: "student" as const, text: "Explain photosynthesis on the board." },
  { id: "2", role: "tutor" as const, text: "Sure — let me sketch this out for you." },
  { id: "3", role: "tutor" as const, text: "So the leaf turns sunlight straight into sugar…" },
  { id: "4", role: "student" as const, text: "And what happens in the Calvin cycle exactly?" },
];

export default function FigboardPreviewPage() {
  const [k, setK] = useState(0);
  const [mode, setMode] = useState<"overlay" | "surface">("overlay");
  const [speaking, setSpeaking] = useState(true);
  const [hand, setHand] = useState(true);
  const [lesson, setLesson] = useState<DrawLessonResult | null>(FIXTURE);
  const [curBoard, setCurBoard] = useState<string | null>(null);
  // Simulated agent-driven reveal (the old blind stream). null → local pacing.
  const [ext, setExt] = useState<number | null>(null);
  const syncRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Simulated spoken narration (the words stream in at a speaking rate) to exercise
  // the content-anchored useVoiceSync without a mic. null → voice sync off.
  const [narrText, setNarrText] = useState<string | null>(null);
  const narrRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // NODE_ENV is inlined at build — this whole route compiles away to null in prod.
  if (process.env.NODE_ENV === "production") return null;

  const stopSync = () => {
    if (syncRef.current) clearInterval(syncRef.current);
    syncRef.current = null;
    if (narrRef.current) clearInterval(narrRef.current);
    narrRef.current = null;
  };
  const replay = () => {
    stopSync();
    setExt(null);
    setNarrText(null);
    setK((v) => v + 1);
  };
  // Mimic the tutor narrating the FIXTURE part by part: stream the words in at a
  // speaking rate so the content-anchored useVoiceSync reveals each op the instant
  // its words are "spoken" (and the tail-net finishes it once we go quiet).
  const simVoice = () => {
    stopSync();
    setExt(null);
    setSpeaking(true);
    setNarrText("");
    setK((v) => v + 1);
    const words = SIM_NARRATION.split(/\s+/);
    let i = 0;
    narrRef.current = setInterval(() => {
      i = Math.min(words.length, i + 2); // ~2 words per 130ms ≈ a speaking pace
      setNarrText(words.slice(0, i).join(" "));
      if (i >= words.length) {
        if (narrRef.current) clearInterval(narrRef.current);
        narrRef.current = null;
        setSpeaking(false); // go quiet → tail-net reveals any remainder
      }
    }, 130);
  };
  // Mimic the agent's absolute reveal cues: reveal n=1,2,… every 800ms.
  const simSync = () => {
    stopSync();
    setLesson(FIXTURE);
    setK((v) => v + 1);
    setExt(0);
    const target = FIXTURE.ops.length + 1;
    let n = 0;
    syncRef.current = setInterval(() => {
      n += 1;
      setExt(n);
      if (n >= target) stopSync();
    }, 800);
  };
  // Mimic APPEND: extend the current board (NO key bump) with a second section,
  // revealing its new items with absolute cues continuing from the current count.
  const simAppend = () => {
    stopSync();
    setLesson((cur) => {
      const base = cur ?? FIXTURE;
      const merged = {
        title: base.title,
        ops: [...base.ops, ...FIXTURE_APPEND.ops],
      };
      const start = base.ops.length + 1; // items already shown (title + ops)
      const end = merged.ops.length + 1;
      setExt(start);
      let n = start;
      syncRef.current = setInterval(() => {
        n += 1;
        setExt(n);
        if (n >= end) stopSync();
      }, 800);
      return merged;
    });
  };

  return (
    <div style={{ position: "fixed", inset: 0 }}>
      {/* Dev controls */}
      <div
        style={{ position: "fixed", top: 12, left: "50%", transform: "translateX(-50%)", zIndex: 60 }}
        className="flex items-center gap-2 rounded-full border border-line bg-surface/95 px-2 py-1.5 text-[12px] font-medium shadow-pop backdrop-blur"
      >
        <button
          onClick={() => setMode((m) => (m === "overlay" ? "surface" : "overlay"))}
          className="rounded-full px-3 py-1 hover:bg-active"
        >
          mode: {mode}
        </button>
        <span className="h-4 w-px bg-line" />
        <button
          onClick={() => setSpeaking((s) => !s)}
          className="rounded-full px-3 py-1 hover:bg-active"
        >
          speaking: {speaking ? "on" : "off"}
        </button>
        <span className="h-4 w-px bg-line" />
        <button
          onClick={() => setHand((h) => !h)}
          className="rounded-full px-3 py-1 hover:bg-active"
        >
          hand: {hand ? "on" : "off"}
        </button>
        <span className="h-4 w-px bg-line" />
        <button onClick={replay} className="rounded-full px-3 py-1 hover:bg-active">
          replay
        </button>
        <span className="h-4 w-px bg-line" />
        <button onClick={simSync} className="rounded-full px-3 py-1 hover:bg-active">
          sim stream {ext != null ? "●" : ""}
        </button>
        <span className="h-4 w-px bg-line" />
        <button onClick={simVoice} className="rounded-full px-3 py-1 hover:bg-active">
          sim voice {narrText != null ? "●" : ""}
        </button>
        <span className="h-4 w-px bg-line" />
        <button onClick={simAppend} className="rounded-full px-3 py-1 hover:bg-active">
          sim append
        </button>
      </div>

      {mode === "overlay" ? (
        <FigboardOverlay
          key={k}
          lesson={lesson}
          tutorName="Mr. Bloom"
          orb={speaking ? "speaking" : "listening"}
          caption="So the leaf turns sunlight straight into sugar…"
          muted={false}
          externalCount={ext}
          narrationText={narrText}
          handWriting={hand}
          boardKey={k}
          transcript={FAKE_TRANSCRIPT}
          recentBoards={FAKE_BOARDS}
          currentBoardId={curBoard}
          onReopenBoard={(b) => {
            setLesson({ title: b.title ?? "", ops: b.ops ?? [] });
            setCurBoard(b.id);
            setExt(Number.MAX_SAFE_INTEGER);
            setK((v) => v + 1);
          }}
          onNewBoard={() => {
            setLesson(null);
            setCurBoard(null);
            setExt(null);
            setK((v) => v + 1);
          }}
          onMute={() => {}}
          onEnd={() => {}}
          onClose={replay}
        />
      ) : (
        <div className="grid h-full w-full place-items-center bg-canvas p-10">
          <div className="relative h-full max-h-[680px] w-full max-w-[920px] overflow-hidden rounded-card border border-line shadow-card">
            <FigboardSurface key={k} lesson={FIXTURE} speaking={speaking} externalCount={ext} handWriting={hand} />
          </div>
        </div>
      )}
    </div>
  );
}
