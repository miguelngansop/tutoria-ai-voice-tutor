"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MessageSquare, FileText, ArrowRight, ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { MicOrb, type OrbState } from "@/components/tutor/mic-orb";
import { SAMPLE_CITATIONS, track } from "@/lib/onboarding";
import { cn } from "@/lib/utils";

type Phase = "prompt" | "listening" | "thinking" | "answered";

/** ⑤ Première réponse sourcée — the aha. Voice (simulated) or text fallback. */
export function AskStep({
  docTitle,
  onNext,
}: {
  docTitle: string;
  onNext: () => void;
}) {
  const t = useTranslations("onboarding");
  const [phase, setPhase] = useState<Phase>("prompt");
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const ts = timers.current;
    return () => ts.forEach((id) => clearTimeout(id));
  }, []);

  const at = (fn: () => void, ms: number) =>
    timers.current.push(window.setTimeout(fn, ms));

  function reveal() {
    setPhase("answered");
    track("first_grounded_answer");
  }
  function askByVoice() {
    track("first_question_asked", { mode: "voice" });
    setPhase("listening");
    at(() => setPhase("thinking"), 1300);
    at(reveal, 2300);
  }
  function askByText() {
    track("first_question_asked", { mode: "text" });
    setPhase("thinking");
    at(reveal, 800);
  }

  const orbState: OrbState =
    phase === "listening" ? "listening" : phase === "thinking" ? "thinking" : "idle";

  return (
    <div className="mx-auto max-w-2xl">
      <h1
        id="onboarding-heading"
        tabIndex={-1}
        className="text-center text-[26px] font-semibold tracking-[-0.02em] outline-none"
      >
        {t("ask.title")}
      </h1>
      <p className="mt-2 text-center text-[15px] text-muted">
        {t("ask.subtitle")}
      </p>

      {/* Prompt — suggested question + the two ways to ask */}
      {phase === "prompt" && (
        <div className="mt-8 animate-fade-up">
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <span className="text-[12px] font-medium uppercase tracking-wide text-faint">
              {t("ask.suggested")}
            </span>
            <p className="mt-1.5 text-[16px] font-medium leading-snug">
              {t("ask.q")}
            </p>
          </div>
          <div className="mt-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              variant="primary"
              size="lg"
              className="w-full sm:w-auto"
              onClick={askByVoice}
            >
              <Mic className="h-4 w-4" /> {t("ask.askVoice")}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              className="w-full sm:w-auto"
              onClick={askByText}
            >
              <MessageSquare className="h-4 w-4" /> {t("ask.askText")}
            </Button>
          </div>
        </div>
      )}

      {/* Live orb while listening / thinking */}
      {(phase === "listening" || phase === "thinking") && (
        <div className="mt-10 flex flex-col items-center">
          <MicOrb state={orbState} />
          <p className="sr-only" aria-live="polite">
            {phase === "listening" ? t("ask.listening") : t("ask.thinking")}
          </p>
        </div>
      )}

      {/* Answered — grounded conversation */}
      {phase === "answered" && (
        <div className="mt-8 flex flex-col gap-3 animate-fade-up">
          {/* Student */}
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-soft px-4 py-2.5 text-[14px]">
              {t("ask.q")}
            </div>
          </div>
          {/* Tutor */}
          <div className="flex justify-start">
            <div className="max-w-[90%] rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-3">
              <p className="text-[14px] leading-relaxed">{t("ask.a")}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {SAMPLE_CITATIONS.map((c) => (
                  <span
                    key={c.page}
                    className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] text-muted"
                  >
                    <FileText className="h-3 w-3 shrink-0" />
                    <span className="truncate">{docTitle}</span>
                    <span className="shrink-0 font-medium text-ink">
                      · p.{c.page}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Aha banner */}
          <div
            className={cn(
              "mt-1 flex items-center justify-center gap-1.5 text-[13px] font-medium text-emerald"
            )}
          >
            <ArrowUp className="h-3.5 w-3.5" /> {t("ask.aha")}
          </div>

          <div className="mt-6 flex justify-center">
            <Button
              variant="primary"
              size="lg"
              className="w-full max-w-xs"
              onClick={onNext}
            >
              {t("continue")} <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
