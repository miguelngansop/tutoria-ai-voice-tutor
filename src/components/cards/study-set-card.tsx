import Link from "next/link";
import { AudioLines, ListChecks, FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ProgressRing } from "@/components/ui/progress-ring";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { tintClass } from "@/lib/mock-data";
import type { StudySet } from "@/lib/types";

export async function StudySetCard({ set }: { set: StudySet }) {
  const t = await getTranslations("studySet");
  return (
    <div
      data-studyset-card
      className={`group flex w-[260px] shrink-0 flex-col justify-between rounded-[var(--radius-card)] border border-black/[0.04] ${tintClass(
        set.tint
      )} p-5`}
    >
      <div className="flex items-start justify-between">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-surface/80 text-ink/70 shadow-sm">
          <SubjectIcon name={set.icon} className="h-[22px] w-[22px]" />
        </div>
        <ProgressRing value={set.indexedPct} label={t("indexed", { pct: set.indexedPct })} />
      </div>

      <div className="mt-5">
        <h3 className="text-[15px] font-semibold leading-snug tracking-[-0.01em]">
          {set.name}
        </h3>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink/55">
          <FileText className="h-3.5 w-3.5" />
          {t("docCount", { count: set.docCount })}
          {set.indexedPct < 100 && (
            <span className="text-amber"> {t("indexing")}</span>
          )}
        </p>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <Link
          href={`/tutor?set=${set.id}`}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-night px-3 py-2 text-[13px] font-medium text-on-night transition hover:opacity-90"
        >
          <AudioLines className="h-3.5 w-3.5" /> {t("tutor")}
        </Link>
        <Link
          href={`/quizzes?set=${set.id}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 text-[13px] font-medium text-ink transition hover:bg-surface-2"
        >
          <ListChecks className="h-3.5 w-3.5" /> {t("quiz")}
        </Link>
      </div>
    </div>
  );
}
