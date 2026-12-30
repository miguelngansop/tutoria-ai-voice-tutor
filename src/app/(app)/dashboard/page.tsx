import Link from "next/link";
import {
  Sparkles,
  Upload,
  AudioLines,
  ListChecks,
  ArrowRight,
  Clock,
  ScreenShare,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/card";
import { SearchBar, Chip } from "@/components/layout/search-bar";
import { StudySetCard } from "@/components/cards/study-set-card";
import { DifficultyBadge } from "@/components/ui/badge";
import {
  studySets,
  sessions,
  quizzes,
  demoUser,
  tintClass,
} from "@/lib/mock-data";
import { timeAgo } from "@/lib/utils";
import { EmptyDashboard } from "@/components/dashboard/empty-state";
import { WelcomeBack } from "@/components/dashboard/welcome-back";
import { getTranslations, getLocale } from "next-intl/server";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ empty?: string }>;
}) {
  const { empty } = await searchParams;
  if (empty) return <EmptyDashboard />;

  const t = await getTranslations("dashboard");
  const c = await getTranslations("common");
  const time = await getTranslations("time");
  const locale = await getLocale();
  const firstName = demoUser.name.split(" ")[0].replace(/-.*/, "");

  return (
    <div className="flex flex-col gap-7">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">
            {t("welcome", { name: firstName })}
          </h1>
          <p className="mt-1 text-[15px] text-muted">{t("subtitle")}</p>
        </div>
        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:items-center">
          <Link href="/materials" className="w-full sm:w-auto">
            <Button variant="secondary" className="w-full sm:w-auto">
              <Upload className="h-4 w-4" /> {c("uploadMaterial")}
            </Button>
          </Link>
          <Link href="/tutor" className="w-full sm:w-auto">
            <Button variant="primary" className="w-full sm:w-auto">
              <Sparkles className="h-4 w-4" /> {c("startSession")}
            </Button>
          </Link>
        </div>
      </div>

      {/* Quiet-landing welcome strip — shows once, post-completion */}
      <WelcomeBack firstName={firstName} firstSubject={studySets[0]?.name ?? ""} />

      {/* Search + filters */}
      <div className="flex flex-col gap-3">
        <SearchBar placeholder={t("searchPlaceholder")} />
        <div className="flex flex-wrap items-center gap-2">
          <Chip active hasCaret={false}>
            {t("allSubjects")}
          </Chip>
          <Chip>{t("filterSubject")}</Chip>
          <Chip>{t("filterStatus")}</Chip>
          <Chip>{t("filterLastStudied")}</Chip>
        </div>
      </div>

      {/* Continue studying */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <SectionTitle>{t("continueStudying")}</SectionTitle>
          <Link
            href="/materials"
            className="flex items-center gap-1 text-[13px] font-medium text-muted hover:text-ink"
          >
            {t("viewAll")} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="scrollbar-none -mx-3 flex gap-4 overflow-x-auto px-3 pb-1">
          {studySets.map((set) => (
            <StudySetCard key={set.id} set={set} />
          ))}
        </div>
      </section>

      {/* Two columns: recent sessions + quizzes */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Recent sessions */}
        <section className="lg:col-span-2 flex flex-col gap-3">
          <SectionTitle>{t("recentSessions")}</SectionTitle>
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
            {sessions.map((s, i) => (
              <Link
                key={s.id}
                href={`/tutor?set=${s.studySetId}`}
                className={`flex items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-2 ${
                  i !== sessions.length - 1 ? "border-b border-line" : ""
                }`}
              >
                <div
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tintClass(
                    s.tint
                  )}`}
                >
                  <AudioLines className="h-[18px] w-[18px] text-ink/70" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{s.title}</p>
                  <p className="truncate text-[13px] text-muted">
                    {s.studySetName}
                  </p>
                </div>
                <div className="hidden items-center gap-4 text-[13px] text-muted sm:flex">
                  {s.screenShared && (
                    <span className="inline-flex items-center gap-1 text-emerald">
                      <ScreenShare className="h-3.5 w-3.5" /> {t("screenShared")}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> {t("minutesShort", { min: s.durationMin })}
                  </span>
                  <span className="w-16 text-right">{timeAgo(s.startedAt, time, locale)}</span>
                </div>
                <ChevronRight className="h-4 w-4 text-faint" />
              </Link>
            ))}
          </div>
        </section>

        {/* Quizzes */}
        <section className="flex flex-col gap-3">
          <SectionTitle>{t("yourQuizzes")}</SectionTitle>
          <div className="flex flex-col gap-3">
            {quizzes.map((q) => (
              <Link
                key={q.id}
                href={`/quizzes/${q.id}`}
                className="group rounded-[var(--radius-card)] border border-line bg-surface p-4 transition-colors hover:border-line-strong"
              >
                <div className="flex items-center justify-between">
                  <DifficultyBadge level={q.difficulty} />
                  {typeof q.lastScore === "number" ? (
                    <span
                      className={`text-[13px] font-semibold ${
                        q.lastScore >= 70 ? "text-emerald" : "text-amber"
                      }`}
                    >
                      {q.lastScore}%
                    </span>
                  ) : (
                    <span className="text-[12px] font-medium text-muted">
                      {t("notTaken")}
                    </span>
                  )}
                </div>
                <p className="mt-2.5 text-[14px] font-medium leading-snug">
                  {q.title}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
                  <ListChecks className="h-3.5 w-3.5" />
                  {t("questionsCount", { count: q.questions.length })} · {q.studySetName.split(" — ")[0]}
                </p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
