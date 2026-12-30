"use client";

import { GraduationCap, FileText, AudioLines, BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** ① Bienvenue — set the tone, one CTA, plus the sample fast-path. */
export function WelcomeStep({
  name,
  onNext,
  onSample,
}: {
  name: string;
  onNext: () => void;
  onSample: () => void;
}) {
  const t = useTranslations("onboarding");
  const points = [
    { icon: FileText, text: t("welcome.point1") },
    { icon: AudioLines, text: t("welcome.point2") },
    { icon: BadgeCheck, text: t("welcome.point3") },
  ];

  return (
    <div className="mx-auto max-w-md text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand text-white">
        <GraduationCap className="h-6 w-6" />
      </div>

      <h1
        id="onboarding-heading"
        tabIndex={-1}
        className="mt-6 text-[28px] font-semibold tracking-[-0.02em] outline-none"
      >
        {t("welcome.title", { name })}
      </h1>
      <p className="mt-2 text-[15px] text-muted">{t("welcome.subtitle")}</p>

      <ul className="mx-auto mt-8 flex max-w-xs flex-col gap-3 text-left">
        {points.map((p, i) => (
          <li key={i} className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-ink/80">
              <p.icon className="h-[18px] w-[18px]" />
            </span>
            <span className="text-[14px]">{p.text}</span>
          </li>
        ))}
      </ul>

      <Button
        variant="primary"
        size="lg"
        className="mt-9 w-full"
        onClick={onNext}
      >
        {t("welcome.cta")}
      </Button>
      <button
        onClick={onSample}
        className="mt-3 text-[13px] font-medium text-muted transition-colors hover:text-ink"
      >
        {t("welcome.sample")}
      </button>
    </div>
  );
}
