"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap, ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { StepProgress } from "./step-progress";
import { WelcomeStep } from "./steps/welcome-step";
import { GoalStep } from "./steps/goal-step";
import { SubjectStep } from "./steps/subject-step";
import { UploadStep } from "./steps/upload-step";
import { AskStep } from "./steps/ask-step";
import { DoneStep } from "./steps/done-step";
import type { ReadyDoc } from "./upload-dropzone";
import { demoUser } from "@/lib/mock-data";
import {
  STEPS,
  loadState,
  saveState,
  markOnboarded,
  track,
  type OnboardingStep,
  type Goal,
  type SubjectDraft,
} from "@/lib/onboarding";

const DEFAULT_SUBJECT: SubjectDraft = {
  name: "",
  tint: "mint",
  icon: "biology",
};

// Citation source shown on the aha step until a real upload replaces it.
const DEFAULT_DOC_TITLE = "Textbook Ch.7 — Cellular Respiration.pdf";

/**
 * The onboarding stepper. Full-screen, no sidebar,
 * resumable via localStorage, one decision per screen.
 */
export function OnboardingFlow() {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const firstName = demoUser.name.split(" ")[0].replace(/-.*/, "");

  const [step, setStep] = useState<OnboardingStep>("welcome");
  const [goal, setGoal] = useState<Goal | null>(null);
  const [subject, setSubject] = useState<SubjectDraft>(DEFAULT_SUBJECT);
  const [sample, setSample] = useState(false);
  const [docTitle, setDocTitle] = useState(DEFAULT_DOC_TITLE);

  // Resume where the user left off (principle #5). Restoring from localStorage
  // must happen after mount — reading it during render would mismatch the SSR
  // markup. The setState-in-effect rule is intentionally relaxed here.
  useEffect(() => {
    const s = loadState();
    /* eslint-disable react-hooks/set-state-in-effect */
    if (s.step) setStep(s.step);
    if (s.goal) setGoal(s.goal);
    if (s.subject) setSubject(s.subject);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (s.step === "done") markOnboarded();
    track("onboarding_started");
  }, []);

  // Move focus to the new heading on each step change (a11y).
  useEffect(() => {
    document.getElementById("onboarding-heading")?.focus();
  }, [step]);

  const index = STEPS.indexOf(step);

  function setStepPersist(next: OnboardingStep) {
    setStep(next);
    saveState({ step: next });
  }

  function advance(next: OnboardingStep) {
    track("onboarding_step_done", { step });
    setStepPersist(next);
    if (next === "done") {
      markOnboarded();
      track("onboarding_completed");
    }
  }

  function back() {
    if (index > 0) setStepPersist(STEPS[index - 1]);
  }

  function skipAll() {
    track("onboarding_skipped", { from: step });
    markOnboarded(false); // skipped ≠ completed — no dashboard greeting
    router.push("/dashboard");
  }

  function startSample() {
    const s: SubjectDraft = {
      name: t("welcome.sampleSubject"),
      tint: "mint",
      icon: "biology",
    };
    setSubject(s);
    setSample(true);
    saveState({ subject: s });
    track("sample_used");
    advance("upload");
  }

  function patchSubject(patch: Partial<SubjectDraft>) {
    setSubject((prev) => {
      const merged = { ...prev, ...patch };
      saveState({ subject: merged });
      return merged;
    });
  }

  function chooseGoal(g: Goal) {
    setGoal(g);
    saveState({ goal: g });
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-white">
              <GraduationCap className="h-[18px] w-[18px]" />
            </div>
            <span className="text-[16px] font-semibold tracking-[-0.02em]">
              tutoria
            </span>
          </div>
          {index > 0 && step !== "done" && (
            <button
              onClick={back}
              className="ml-1 inline-flex items-center gap-1 text-[13px] font-medium text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {t("back")}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
          {step !== "done" && (
            <button
              onClick={skipAll}
              className="hidden text-[13px] font-medium text-muted transition-colors hover:text-ink sm:block"
            >
              {t("skipAll")}
            </button>
          )}
        </div>
      </header>

      <StepProgress
        index={index}
        total={STEPS.length}
        label={t("step", { n: index + 1, total: STEPS.length })}
      />

      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div key={step} className="w-full animate-fade-up">
          {step === "welcome" && (
            <WelcomeStep
              name={firstName}
              onNext={() => advance("goal")}
              onSample={startSample}
            />
          )}
          {step === "goal" && (
            <GoalStep
              value={goal}
              onChange={chooseGoal}
              onNext={() => advance("subject")}
              onSkip={() => advance("subject")}
            />
          )}
          {step === "subject" && (
            <SubjectStep
              draft={subject}
              onChange={patchSubject}
              onNext={() => {
                track("first_subject_created");
                advance("upload");
              }}
            />
          )}
          {step === "upload" && (
            <UploadStep
              sample={sample}
              onReady={(doc: ReadyDoc) => {
                setDocTitle(doc.title);
                track("first_document_ready", { title: doc.title });
              }}
              onNext={() => advance("ask")}
            />
          )}
          {step === "ask" && (
            <AskStep docTitle={docTitle} onNext={() => advance("done")} />
          )}
          {step === "done" && (
            <DoneStep name={firstName} onFinish={() => router.push("/dashboard")} />
          )}
        </div>
      </main>
    </div>
  );
}
