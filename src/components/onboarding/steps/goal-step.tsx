"use client";

import { Target, Lightbulb, CalendarCheck, Compass, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Goal } from "@/lib/onboarding";

const OPTIONS: { key: Goal; icon: LucideIcon }[] = [
  { key: "exam", icon: Target },
  { key: "understand", icon: Lightbulb },
  { key: "daily", icon: CalendarCheck },
  { key: "curious", icon: Compass },
];

/** ② Objectif — one optional question, fully skippable. */
export function GoalStep({
  value,
  onChange,
  onNext,
  onSkip,
}: {
  value: Goal | null;
  onChange: (g: Goal) => void;
  onNext: () => void;
  onSkip: () => void;
}) {
  const t = useTranslations("onboarding");

  return (
    <div className="mx-auto max-w-lg">
      <h1
        id="onboarding-heading"
        tabIndex={-1}
        className="text-center text-[26px] font-semibold tracking-[-0.02em] outline-none"
      >
        {t("goal.title")}
      </h1>
      <p className="mt-2 text-center text-[15px] text-muted">
        {t("goal.subtitle")}
      </p>

      <div role="radiogroup" className="mt-7 grid gap-3 sm:grid-cols-2">
        {OPTIONS.map(({ key, icon: Icon }) => {
          const selected = value === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(key)}
              className={cn(
                "flex items-start gap-3 rounded-[var(--radius-card)] border p-4 text-left transition-all",
                selected
                  ? "border-brand bg-brand-soft ring-1 ring-brand"
                  : "border-line bg-surface hover:border-line-strong hover:bg-surface-2"
              )}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface text-ink/80 shadow-sm">
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-medium">
                  {t(`goal.${key}`)}
                </span>
                <span className="mt-0.5 block text-[13px] text-muted">
                  {t(`goal.${key}Hint`)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-8 flex flex-col items-center gap-3">
        <Button
          variant="primary"
          size="lg"
          className="w-full max-w-xs"
          onClick={onNext}
          disabled={!value}
        >
          {t("continue")}
        </Button>
        <button
          onClick={onSkip}
          className="text-[13px] font-medium text-muted transition-colors hover:text-ink"
        >
          {t("goal.skip")}
        </button>
      </div>
    </div>
  );
}
