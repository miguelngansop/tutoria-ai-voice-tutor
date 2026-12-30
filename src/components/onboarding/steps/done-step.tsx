"use client";

import Link from "next/link";
import {
  BadgeCheck,
  Upload,
  ListChecks,
  AudioLines,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** ⑥ Prêt — sense of completion, a few next actions, into the dashboard. */
export function DoneStep({
  name,
  onFinish,
}: {
  name: string;
  onFinish: () => void;
}) {
  const t = useTranslations("onboarding");
  const shortcuts: { href: string; icon: LucideIcon; title: string; hint: string }[] = [
    { href: "/materials", icon: Upload, title: t("done.nextImport"), hint: t("done.nextImportHint") },
    { href: "/quizzes", icon: ListChecks, title: t("done.nextQuiz"), hint: t("done.nextQuizHint") },
    { href: "/tutor", icon: AudioLines, title: t("done.nextTutor"), hint: t("done.nextTutorHint") },
  ];

  return (
    <div className="mx-auto max-w-md text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald/10 text-emerald">
        <BadgeCheck className="h-7 w-7" />
      </div>

      <h1
        id="onboarding-heading"
        tabIndex={-1}
        className="mt-6 text-[28px] font-semibold tracking-[-0.02em] outline-none"
      >
        {t("done.title", { name })}
      </h1>
      <p className="mt-2 text-[15px] text-muted">{t("done.subtitle")}</p>

      <div className="mt-8 flex flex-col gap-2.5 text-left">
        {shortcuts.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-surface-2"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-ink/80">
              <s.icon className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium">{s.title}</span>
              <span className="block text-[13px] text-muted">{s.hint}</span>
            </span>
            <ChevronRight className="h-4 w-4 text-faint transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>

      <Button
        variant="primary"
        size="lg"
        className="mt-8 w-full"
        onClick={onFinish}
      >
        {t("done.cta")}
      </Button>
    </div>
  );
}
