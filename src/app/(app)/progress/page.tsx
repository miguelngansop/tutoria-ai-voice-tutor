import {
  Clock,
  Flame,
  Trophy,
  Target,
  AudioLines,
  AlertCircle,
  Brain,
  BookOpen,
  Moon,
  Zap,
  GraduationCap,
} from "lucide-react";
import { SectionTitle } from "@/components/ui/card";
import { studySets, sessions, quizzes, demoUser, tintClass } from "@/lib/mock-data";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { PageHeader } from "@/components/layout/page-header";
import { cn } from "@/lib/utils";
import { getTranslations } from "next-intl/server";

const mastery = [
  { setId: "bio", pct: 88 },
  { setId: "calc", pct: 54 },
  { setId: "hist", pct: 76 },
  { setId: "cs", pct: 41 },
  { setId: "chem", pct: 69 },
];

const scoreHistory = [
  { day: "mon", v: 60 },
  { day: "tue", v: 72 },
  { day: "wed", v: 58 },
  { day: "thu", v: 80 },
  { day: "fri", v: 74 },
  { day: "sat", v: 86 },
  { day: "sun", v: 80 },
];

const focusAreas = [
  { key: "krebs" },
  { key: "convergence" },
  { key: "dijkstra" },
];

export default async function ProgressPage() {
  const t = await getTranslations("progress");

  const totalMin = sessions.reduce((a, s) => a + s.durationMin, 0);
  const avgScore = Math.round(
    quizzes
      .filter((q) => typeof q.lastScore === "number")
      .reduce((a, q) => a + (q.lastScore ?? 0), 0) /
      quizzes.filter((q) => typeof q.lastScore === "number").length
  );

  const stats = [
    { label: t("statSessionsThisWeek"), value: sessions.length, icon: AudioLines, tint: "bg-mint" },
    { label: t("statStudyTime"), value: t("studyTimeValue", { hours: Math.floor(totalMin / 60), minutes: totalMin % 60 }), icon: Clock, tint: "bg-lavender" },
    { label: t("statAvgQuizScore"), value: t("percentValue", { value: avgScore }), icon: Trophy, tint: "bg-cream" },
    { label: t("statDayStreak"), value: demoUser.streak, icon: Flame, tint: "bg-peach" },
  ];

  const maxV = Math.max(...scoreHistory.map((s) => s.v));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
      />

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-[var(--radius-card)] border border-line bg-surface p-5"
          >
            <div className={cn("grid h-9 w-9 place-items-center rounded-xl", s.tint)}>
              <s.icon className="h-[18px] w-[18px] text-ink/70" />
            </div>
            <p className="mt-3 text-[24px] font-semibold leading-none tracking-[-0.01em]">
              {s.value}
            </p>
            <p className="mt-1.5 text-[13px] text-muted">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Mastery by subject */}
        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <SectionTitle>{t("masteryBySubject")}</SectionTitle>
          <div className="mt-4 flex flex-col gap-4">
            {mastery.map((m) => {
              const set = studySets.find((s) => s.id === m.setId)!;
              return (
                <div key={m.setId}>
                  <div className="mb-1.5 flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-2 font-medium">
                      <span className={cn("grid h-6 w-6 place-items-center rounded-md", tintClass(set.tint))}>
                        <SubjectIcon name={set.icon} className="h-3.5 w-3.5 text-ink/70" />
                      </span>
                      {set.name}
                    </span>
                    <span className="tabular-nums text-muted">{t("percentValue", { value: m.pct })}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-line">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        m.pct >= 75 ? "bg-emerald" : m.pct >= 50 ? "bg-brand" : "bg-amber"
                      )}
                      style={{ width: `${m.pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Score history */}
        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <SectionTitle>{t("quizScoresThisWeek")}</SectionTitle>
          <div className="mt-6 flex h-44 items-stretch justify-between gap-3">
            {scoreHistory.map((s) => (
              <div key={s.day} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="flex w-full items-start justify-center rounded-t-lg bg-brand pt-1.5 text-[10px] font-semibold text-white"
                    style={{ height: `${(s.v / maxV) * 100}%` }}
                  >
                    {s.v}
                  </div>
                </div>
                <span className="text-[11px] text-faint">{t(`day_${s.day}`)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Focus areas */}
      <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-amber" />
          <SectionTitle>{t("focusAreasTitle")}</SectionTitle>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {focusAreas.map((f) => (
            <div
              key={f.key}
              className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
              <div>
                <p className="text-[14px] font-medium leading-snug">{t(`focus_${f.key}_topic`)}</p>
                <p className="mt-0.5 text-[12px] text-muted">{t(`focus_${f.key}_set`)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Achievements */}
      <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <SectionTitle>{t("achievements")}</SectionTitle>

        {/* XP / level */}
        <div className="mt-4 flex items-center gap-4 rounded-2xl border border-line bg-surface-2 p-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand text-[14px] font-bold text-white">
            {t("levelBadge", { level: demoUser.level })}
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-medium">{t("levelLabel", { level: demoUser.level })}</span>
              <span className="text-muted">
                {t("xpProgress", { xp: demoUser.xp, remaining: demoUser.xpToNext, nextLevel: demoUser.level + 1 })}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-brand"
                style={{
                  width: `${Math.round(
                    (demoUser.xp / (demoUser.xp + demoUser.xpToNext)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Badges */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {BADGES.map((b) => (
            <div
              key={b.key}
              className={cn(
                "flex flex-col items-center gap-2 rounded-2xl border p-4 text-center",
                b.earned
                  ? "border-line bg-surface-2"
                  : "border-dashed border-line bg-transparent opacity-50"
              )}
            >
              <b.icon
                strokeWidth={1.75}
                className={cn("h-6 w-6", b.earned ? "text-brand" : "text-faint")}
              />
              <span className="text-[12px] font-medium leading-tight">{t(`badge_${b.key}`)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const BADGES = [
  { icon: Target, key: "firstSession", earned: true },
  { icon: Flame, key: "fiveDayStreak", earned: true },
  { icon: Brain, key: "quizAce", earned: true },
  { icon: BookOpen, key: "readTenDocs", earned: false },
  { icon: Moon, key: "nightOwl", earned: false },
  { icon: Zap, key: "speedLearner", earned: true },
  { icon: Trophy, key: "subjectMaster", earned: false },
  { icon: GraduationCap, key: "thirtyDayStreak", earned: false },
];
