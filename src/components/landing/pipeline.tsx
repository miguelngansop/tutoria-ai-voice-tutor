"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Upload,
  QrCode,
  AudioLines,
  BarChart3,
  FileText,
  Check,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Reveal } from "@/components/landing/reveal";

/**
 * Interactive "how it works" pipeline — a self-driving stepper anchored by a
 * dark "live console" that mirrors Tutoria's real RAG path (ingest → retrieve →
 * see → lock in). Auto-advances, pauses on hover, fully clickable. The console
 * keeps its own dark palette in both themes (it is a product surface, not a
 * card), so colors are hard-set rather than themed.
 */

const DWELL = 4200; // ms each step stays active before auto-advancing

// The chain, not a feature list: the publisher opens it and closes it, and in
// between sits the one thing the reader touches — the code in the colophon.
// The printer is deliberately absent: a single code per book is set at
// pre-press, so no printing service stands between a publisher and this.
// Product features live in "Surfaces".
type StepId = "publisher" | "code" | "reader" | "readership";
const STEPS: { id: StepId; icon: LucideIcon; tint: string; shortKey: string }[] = [
  { id: "publisher", icon: Upload, tint: "bg-mint", shortKey: "p1Short" },
  { id: "code", icon: QrCode, tint: "bg-cream", shortKey: "p2Short" },
  { id: "reader", icon: AudioLines, tint: "bg-sky", shortKey: "p3Short" },
  { id: "readership", icon: BarChart3, tint: "bg-lavender", shortKey: "p4Short" },
];

export function Pipeline() {
  const t = useTranslations("landing");
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0); // bump to reset the dwell timer on manual pick
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    // No auto-advance when paused (hover) or the user prefers reduced motion —
    // reading the media query here keeps the preference out of render state.
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setActive((a) => (a + 1) % STEPS.length), DWELL);
    return () => clearInterval(id);
  }, [paused, cycle]);

  // Keep the active step centered in the horizontal scroller on mobile (where the
  // stepper overflows). On desktop there is no overflow, so this is a no-op.
  useEffect(() => {
    const ol = listRef.current;
    const li = ol?.children[active] as HTMLElement | undefined;
    if (!ol || !li) return;
    ol.scrollTo({ left: li.offsetLeft - (ol.clientWidth - li.clientWidth) / 2, behavior: "smooth" });
  }, [active]);

  function pick(i: number) {
    setActive(i);
    setCycle((c) => c + 1);
  }

  const copy = [
    { step: t("p1Step"), title: t("p1Title"), desc: t("p1Desc"), metric: t("p1Metric") },
    { step: t("p2Step"), title: t("p2Title"), desc: t("p2Desc"), metric: t("p2Metric") },
    { step: t("p3Step"), title: t("p3Title"), desc: t("p3Desc"), metric: t("p3Metric") },
    { step: t("p4Step"), title: t("p4Title"), desc: t("p4Desc"), metric: t("p4Metric") },
  ][active];
  const Icon = STEPS[active].icon;

  return (
    <section id="how" className="mx-auto max-w-[1180px] px-6 py-20 lg:py-24">
      <Reveal className="mx-auto max-w-2xl text-center">
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand">
          {t("pipelineEyebrow")}
        </span>
        <h2 className="mt-3 text-[32px] font-normal leading-[1.08] tracking-[-0.03em] sm:text-[40px]">
          {t("pipelineTitle")}
        </h2>
        <p className="mt-3 text-[16px] text-muted">{t("pipelineSub")}</p>
      </Reveal>

      {/* Stepper rail */}
      <div className="mt-12">
        <ol ref={listRef} className="scrollbar-none -mx-6 flex gap-1.5 overflow-x-auto px-6 sm:mx-0 sm:gap-2 sm:px-0">
          {STEPS.map((s, i) => {
            const isActive = i === active;
            const done = i < active;
            return (
              <li key={s.id} className="min-w-[152px] flex-1 sm:min-w-0">
                <button
                  onClick={() => pick(i)}
                  aria-current={isActive ? "step" : undefined}
                  className={cn(
                    "group relative flex w-full items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition-colors duration-300",
                    isActive
                      ? "border-line-strong bg-surface shadow-ring"
                      : "border-transparent bg-transparent hover:bg-surface-2"
                  )}
                >
                  <span
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold tabular-nums transition-colors duration-300",
                      isActive
                        ? "bg-brand text-white"
                        : done
                          ? "bg-mint text-emerald"
                          : "bg-active text-faint"
                    )}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={cn(
                        "block truncate text-[13px] font-semibold tracking-[-0.01em] transition-colors",
                        isActive ? "text-ink" : "text-muted"
                      )}
                    >
                      {t(s.shortKey)}
                    </span>
                  </span>
                  {/* auto-advance fill — replays whenever this step becomes active */}
                  <span className="pointer-events-none absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full">
                    {isActive && (
                      <span
                        key={cycle + "-" + active}
                        className="block h-full animate-[ts-fill_4200ms_linear_forwards] bg-brand/70"
                        style={{ animationPlayState: paused ? "paused" : "running" }}
                      />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Showcase: dark live console (left) + readable anchor (right) */}
      <div
        className="mt-6 grid items-stretch gap-5 lg:grid-cols-[1.45fr_1fr]"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <Console active={active} quote={t("mockQuote")} />

        {/* Readable anchor panel */}
        <div className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-6 sm:p-7">
          <div className={cn("grid h-11 w-11 place-items-center rounded-xl", STEPS[active].tint)}>
            <Icon className="h-5 w-5 text-ink/70" />
          </div>
          <span className="mt-5 text-[12px] font-semibold uppercase tracking-wider text-brand">
            {copy.step}
          </span>
          <h3
            key={"t" + active}
            className="mt-2 animate-fade-up text-[23px] font-normal leading-tight tracking-[-0.02em]"
          >
            {copy.title}
          </h3>
          <p
            key={"d" + active}
            className="mt-3 animate-fade-up text-[15px] leading-relaxed text-muted"
          >
            {copy.desc}
          </p>
          <div className="mt-auto pt-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-[12px] font-medium text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald" /> {copy.metric}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Dark live console ────────────────────────────────────────────────────── */

function Console({ active, quote }: { active: number; quote: string }) {
  const t = useTranslations("landing");
  const label = [t("console1"), t("console2"), t("console3"), t("console4")][active];
  const status = ["ready", "1 / 1", "38 ms", "live"][active];
  return (
    <div className="relative overflow-hidden rounded-[var(--radius-card)] bg-[#0f140f] p-1.5 shadow-float ring-1 ring-white/10">
      {/* ambient glow */}
      <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald/20 blur-3xl" />
      <div className="relative rounded-[calc(var(--radius-card)-6px)]">
        {/* title bar */}
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="ml-2 font-mono text-[11px] tracking-tight text-white/45">{label}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] text-[#7fe3a6]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7fe3a6] animate-ts-pulse" /> {status}
          </span>
        </div>

        {/* body — remounts per step so the line stagger replays */}
        <div key={active} className="min-h-[300px] px-4 pb-5 sm:min-h-[320px]">
          {active === 0 && <IngestBody />}
          {active === 1 && <CodeBody />}
          {active === 2 && <RetrieveBody quote={quote} />}
          {active === 3 && <ReadershipBody />}
        </div>
      </div>
    </div>
  );
}

/* Mono log line with staggered entrance. */
function Line({
  i,
  glyph,
  glyphClass,
  k,
  v,
  bar,
}: {
  i: number;
  glyph: string;
  glyphClass?: string;
  k: string;
  v?: React.ReactNode;
  bar?: number; // 0–1 score bar
}) {
  return (
    <div
      className="flex animate-row-in items-center gap-3 font-mono text-[12.5px] leading-7"
      style={{ animationDelay: `${i * 120}ms` }}
    >
      <span className={cn("w-3 shrink-0 text-center", glyphClass ?? "text-white/40")}>{glyph}</span>
      <span className="w-[108px] shrink-0 text-white/55">{k}</span>
      {bar !== undefined ? (
        <span className="flex flex-1 items-center gap-2">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <span
              className="block h-full origin-left animate-[grow-x_900ms_var(--ease-out)_both] rounded-full bg-[#7fe3a6]"
              style={{ width: `${Math.round(bar * 100)}%`, animationDelay: `${i * 120 + 120}ms` }}
            />
          </span>
          <span className="w-9 shrink-0 text-right tabular-nums text-[#7fe3a6]">{bar.toFixed(2)}</span>
        </span>
      ) : (
        <span className="min-w-0 flex-1 truncate text-white/85">{v}</span>
      )}
    </div>
  );
}

function IngestBody() {
  return (
    <div className="flex flex-col gap-1">
      <div className="mb-3 flex animate-row-in items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#7fe3a6]/15 text-[#7fe3a6]">
          <FileText className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-white/90">
            Comptabilité intermédiaire — 4e édition.pdf
          </span>
          <span className="block text-[11px] text-white/45">Éditions Saint-Laurent · ISBN 978-2-…</span>
        </span>
      </div>
      <Line i={0} glyph="▸" k="parse" v="312 pages" />
      <Line i={1} glyph="▸" k="chunk" v="1 940 segments · pagination conservée" />
      <Line i={2} glyph="▸" k="embed" v="text-embedding-3-large" />
      <Line i={3} glyph="✓" glyphClass="text-[#7fe3a6]" k="index" v="ready · 40s" />
      <div
        className="mt-3 flex animate-row-in items-center gap-3"
        style={{ animationDelay: "480ms" }}
      >
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <span
            className="block h-full animate-[ts-fill_1100ms_var(--ease-out)_forwards] rounded-full bg-[#7fe3a6]"
            style={{ animationDelay: "560ms" }}
          />
        </span>
        <span className="font-mono text-[11px] text-[#7fe3a6]">indexed 100%</span>
      </div>
    </div>
  );
}

function RetrieveBody({ quote }: { quote: string }) {
  const t = useTranslations("landing");
  return (
    <div className="flex flex-col gap-1">
      <Line
        i={0}
        glyph="▸"
        k="embed query"
        v={<span className="text-white/70">&ldquo;pourquoi le dégressif change le résultat ?&rdquo;</span>}
      />
      <Line i={1} glyph="▸" k="search" v="1 940 segments · 1 livre" />
      <Line i={2} glyph="◆" glyphClass="text-[#7fe3a6]" k="Ch. 7 · p. 214" bar={0.91} />
      <Line i={3} glyph="◆" glyphClass="text-[#7fe3a6]" k="Ch. 7 · p. 216" bar={0.87} />
      <Line i={4} glyph="✓" glyphClass="text-[#7fe3a6]" k="grounded" v="38 ms" />

      {/* spoken-back answer */}
      <div
        className="mt-3 animate-row-in rounded-xl bg-white/[0.04] p-3"
        style={{ animationDelay: "600ms" }}
      >
        <div className="flex items-center gap-2 text-[11px] text-white/45">
          <span className="flex items-end gap-0.5">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className="w-0.5 rounded-full bg-[#7fe3a6]"
                style={{ height: 8, animation: `bar-eq 0.9s ease-in-out ${i * 0.12}s infinite` }}
              />
            ))}
          </span>
          {t("consoleSpoken")}
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-white/80">{quote}</p>
        <div className="mt-2 flex gap-1.5">
          {["p.44", "p.28"].map((p) => (
            <span
              key={p}
              className="inline-flex items-center gap-1 rounded-full bg-[#7fe3a6]/12 px-2 py-0.5 font-mono text-[10.5px] text-[#7fe3a6]"
            >
              <FileText className="h-2.5 w-2.5" /> {p}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function CodeBody() {
  return (
    <div className="flex flex-col gap-3">
      <div className="animate-row-in overflow-hidden rounded-xl ring-1 ring-white/10">
        <div className="flex items-center gap-1.5 border-b border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono text-[11px] text-white/45">
          <QrCode className="h-3 w-3 text-[#7fe3a6]" /> colophon · page 4
        </div>
        {/* The code sits where a book already carries its identifiers, which is
            why no printing service is involved: it is a pre-press decision. */}
        <div className="flex flex-col gap-1 px-3 py-3 font-mono text-[11px] text-white/45">
          <span>Dépôt légal — 3e trimestre 2026</span>
          <span>ISBN 978-2-9999-0001-1</span>
          <span className="text-[#7fe3a6]">Assistant — TUT-7K3M-QX9B</span>
        </div>
      </div>
      <Line i={1} glyph="▸" k="pré-presse" v="1 ligne" />
      <Line i={2} glyph="✓" glyphClass="text-[#7fe3a6]" k="surcoût au tirage" v="aucun" />
    </div>
  );
}

function ReadershipBody() {
  const rows = [
    { ch: "Ch. 7 — Amortissements", pct: 0.94 },
    { ch: "Ch. 3 — Immobilisations", pct: 0.71 },
    { ch: "Ch. 12 — Impôts différés", pct: 0.58 },
  ];
  return (
    <div className="flex flex-col gap-3">
      <Line i={0} glyph="▸" k="activations" v="1 284 / 4 000" />
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div
            key={r.ch}
            className="animate-row-in flex items-center gap-3"
            style={{ animationDelay: `${140 + i * 110}ms` }}
          >
            <span className="w-[150px] shrink-0 truncate text-[12px] text-white/75">{r.ch}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
              <span
                className="block h-full rounded-full bg-[#7fe3a6]"
                style={{ width: `${r.pct * 100}%` }}
              />
            </span>
          </div>
        ))}
      </div>
      <Line i={4} glyph="✓" glyphClass="text-[#7fe3a6]" k="hors livre" v="12 questions" />
    </div>
  );
}
