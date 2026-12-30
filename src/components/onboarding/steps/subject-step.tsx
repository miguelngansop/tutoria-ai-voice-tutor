"use client";

import { Check, FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ProgressRing } from "@/components/ui/progress-ring";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { tintClass } from "@/lib/mock-data";
import { cn } from "@/lib/utils";
import { TINTS, SUBJECT_ICONS, type SubjectDraft } from "@/lib/onboarding";

/** ③ Première matière — name + tint + icon, with a live preview card. */
export function SubjectStep({
  draft,
  onChange,
  onNext,
}: {
  draft: SubjectDraft;
  onChange: (patch: Partial<SubjectDraft>) => void;
  onNext: () => void;
}) {
  const t = useTranslations("onboarding");
  const name = draft.name.trim();
  const previewName = name || t("subject.placeholder");

  return (
    <div className="mx-auto max-w-2xl">
      <h1
        id="onboarding-heading"
        tabIndex={-1}
        className="text-center text-[26px] font-semibold tracking-[-0.02em] outline-none"
      >
        {t("subject.title")}
      </h1>
      <p className="mt-2 text-center text-[15px] text-muted">
        {t("subject.subtitle")}
      </p>

      <div className="mt-8 grid gap-6 sm:grid-cols-[1fr_260px] sm:items-start">
        {/* Form */}
        <div className="flex flex-col gap-5">
          <div>
            <label
              htmlFor="subject-name"
              className="mb-1.5 block text-[13px] font-medium text-muted"
            >
              {t("subject.label")}
            </label>
            <input
              id="subject-name"
              type="text"
              autoFocus
              value={draft.name}
              onChange={(e) => onChange({ name: e.target.value })}
              placeholder={t("subject.placeholder")}
              className="h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-[15px] outline-none transition-colors focus:border-brand"
            />
          </div>

          <div>
            <span className="mb-2 block text-[13px] font-medium text-muted">
              {t("subject.color")}
            </span>
            <div className="flex flex-wrap gap-2.5">
              {TINTS.map((tint) => (
                <button
                  key={tint}
                  type="button"
                  aria-label={tint}
                  aria-pressed={draft.tint === tint}
                  onClick={() => onChange({ tint })}
                  className={cn(
                    "h-9 w-9 rounded-full border border-black/[0.06] transition-all",
                    tintClass(tint),
                    draft.tint === tint
                      ? "ring-2 ring-ink/40 ring-offset-2 ring-offset-canvas"
                      : "hover:scale-105"
                  )}
                />
              ))}
            </div>
          </div>

          <div>
            <span className="mb-2 block text-[13px] font-medium text-muted">
              {t("subject.icon")}
            </span>
            <div className="flex flex-wrap gap-2.5">
              {SUBJECT_ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  aria-label={icon}
                  aria-pressed={draft.icon === icon}
                  onClick={() => onChange({ icon })}
                  className={cn(
                    "grid h-10 w-10 place-items-center rounded-xl border transition-all",
                    draft.icon === icon
                      ? "border-brand bg-brand-soft text-ink"
                      : "border-line bg-surface text-ink/70 hover:border-line-strong"
                  )}
                >
                  <SubjectIcon name={icon} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live preview */}
        <div>
          <span className="mb-2 block text-[13px] font-medium text-muted">
            {t("subject.preview")}
          </span>
          <div
            className={cn(
              "flex flex-col justify-between rounded-[var(--radius-card)] border border-black/[0.04] p-5",
              tintClass(draft.tint)
            )}
          >
            <div className="flex items-start justify-between">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-surface/80 text-ink/70 shadow-sm">
                <SubjectIcon name={draft.icon} className="h-[22px] w-[22px]" />
              </div>
              <ProgressRing value={0} label="0% indexed" />
            </div>
            <div className="mt-5">
              <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug tracking-[-0.01em]">
                {previewName}
              </h3>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink/55">
                <FileText className="h-3.5 w-3.5" />
                {t("subject.docCount")}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 flex justify-center">
        <Button
          variant="primary"
          size="lg"
          className="w-full max-w-xs"
          onClick={onNext}
          disabled={!name}
        >
          <Check className="h-4 w-4" /> {t("continue")}
        </Button>
      </div>
    </div>
  );
}
