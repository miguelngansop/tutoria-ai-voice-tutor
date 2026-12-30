"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Sparkles,
  ListChecks,
  Loader2,
  ChevronDown,
  Wand2,
  Trophy,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/card";
import { DifficultyBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { PageHeader } from "@/components/layout/page-header";
import { documents, quizzes as sampleQuizzes, tintClass } from "@/lib/mock-data";
import { demoMode } from "@/lib/demo";
import { createClient } from "@/lib/supabase/client";
import type { Tint } from "@/lib/types";

type Doc = { id: string; title: string; studySetId: string };
type QuizCard = {
  id: string;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  tint: Tint;
  count: number;
  lastScore: number | null;
  resume: boolean;
};

const SAMPLE_DOCS: Doc[] = documents
  .filter((d) => d.status === "ready")
  .map(({ id, title, studySetId }) => ({ id, title, studySetId }));
const SAMPLE_CARDS: QuizCard[] = sampleQuizzes.map((q) => ({
  id: q.id,
  title: q.title,
  difficulty: q.difficulty,
  tint: q.tint,
  count: q.questions.length,
  lastScore: q.lastScore ?? null,
  resume: false,
}));

export default function QuizzesPage() {
  const t = useTranslations("quizzes");
  const router = useRouter();

  const [docs, setDocs] = useState<Doc[]>(demoMode ? SAMPLE_DOCS : []);
  const [quizzes, setQuizzes] = useState<QuizCard[]>(demoMode ? SAMPLE_CARDS : []);
  const [loaded, setLoaded] = useState(demoMode);
  const [docId, setDocId] = useState(demoMode ? SAMPLE_DOCS[0].id : "");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [count, setCount] = useState(5);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (demoMode) return;
    const supabase = createClient();
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const [{ data: docRows }, { data: sets }, { data: qz }, { data: qq }, { data: att }] =
        await Promise.all([
          supabase
            .from("documents")
            .select("id,title,study_set_id,status")
            .eq("status", "ready")
            .order("created_at", { ascending: false }),
          supabase.from("study_sets").select("id,color_tint"),
          supabase
            .from("quizzes")
            .select("id,study_set_id,title,difficulty")
            .order("created_at", { ascending: false }),
          supabase.from("quiz_questions").select("quiz_id"),
          supabase
            .from("quiz_attempts")
            .select("quiz_id,score,finished_at")
            .order("started_at", { ascending: false }),
        ]);

      const tintBySet = new Map(
        (sets ?? []).map((s) => [s.id as string, (s.color_tint as Tint) ?? "mint"])
      );
      const countByQuiz = new Map<string, number>();
      (qq ?? []).forEach((r) =>
        countByQuiz.set(r.quiz_id, (countByQuiz.get(r.quiz_id) ?? 0) + 1)
      );
      // Latest finished score + whether an attempt is still open, per quiz.
      const lastScoreByQuiz = new Map<string, number>();
      const openByQuiz = new Set<string>();
      for (const a of att ?? []) {
        if (a.finished_at == null) openByQuiz.add(a.quiz_id);
        else if (!lastScoreByQuiz.has(a.quiz_id))
          lastScoreByQuiz.set(a.quiz_id, a.score ?? 0);
      }

      const readyDocs: Doc[] = (docRows ?? []).map((d) => ({
        id: d.id,
        title: d.title,
        studySetId: d.study_set_id ?? "",
      }));
      setDocs(readyDocs);
      setQuizzes(
        (qz ?? []).map((q) => ({
          id: q.id,
          title: q.title ?? "Practice set",
          difficulty: (q.difficulty as QuizCard["difficulty"]) ?? "medium",
          tint: tintBySet.get(q.study_set_id) ?? "mint",
          count: countByQuiz.get(q.id) ?? 0,
          lastScore: lastScoreByQuiz.has(q.id) ? lastScoreByQuiz.get(q.id)! : null,
          resume: openByQuiz.has(q.id),
        }))
      );

      // Preselect the document matching ?set=<study_set_id>, else the newest.
      const wantSet = new URLSearchParams(window.location.search).get("set");
      const preferred =
        (wantSet && readyDocs.find((d) => d.studySetId === wantSet)) ||
        readyDocs[0];
      if (preferred) setDocId(preferred.id);
      setLoaded(true);
    })();
  }, []);

  async function generate() {
    const doc = docs.find((d) => d.id === docId);
    if (!doc || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studySetId: doc.studySetId,
          documentId: doc.id,
          difficulty,
          count,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.quizId) throw new Error(data.error ?? "generation failed");
      router.push(`/quizzes/${data.quizId}`);
    } catch (e) {
      console.error("quiz generation failed:", e);
      setError(t("generateError"));
      setGenerating(false);
    }
  }

  const noMaterials = loaded && docs.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("pageTitle")} subtitle={t("pageSubtitle")} />

      {/* Generate panel */}
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-white">
            <Wand2 className="h-4 w-4" />
          </div>
          <SectionTitle>{t("generateTitle")}</SectionTitle>
        </div>

        {noMaterials ? (
          <div className="mt-4 flex flex-col items-start gap-2 rounded-2xl border border-dashed border-line bg-surface-2 px-5 py-6">
            <p className="text-[14px] font-medium">{t("noMaterialsTitle")}</p>
            <p className="text-[13px] text-muted">{t("noMaterialsHint")}</p>
            <Link href="/materials" className="mt-1">
              <Button variant="primary" size="sm">
                <FileText className="h-4 w-4" /> {t("goToMaterials")}
              </Button>
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <Field label={t("material")}>
                <div className="relative">
                  <select
                    value={docId}
                    onChange={(e) => setDocId(e.target.value)}
                    disabled={!loaded}
                    className="h-10 max-w-[260px] appearance-none truncate rounded-xl border border-line bg-surface pl-3 pr-9 text-[14px] outline-none hover:border-line-strong disabled:opacity-60"
                  >
                    {!loaded && <option>…</option>}
                    {docs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                </div>
              </Field>
              <Field label={t("difficulty")}>
                <div className="flex rounded-xl border border-line p-0.5">
                  {(["easy", "medium", "hard"] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => setDifficulty(d)}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-[13px] font-medium capitalize transition-colors",
                        difficulty === d ? "bg-night text-on-night" : "text-muted hover:text-ink"
                      )}
                    >
                      {t(d)}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={t("questions")}>
                <div className="flex rounded-xl border border-line p-0.5">
                  {[5, 10, 15].map((n) => (
                    <button
                      key={n}
                      onClick={() => setCount(n)}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                        count === n ? "bg-night text-on-night" : "text-muted hover:text-ink"
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </Field>
              <Button
                variant="brand"
                onClick={generate}
                disabled={generating || !loaded || !docId}
                className="ml-auto"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> {t("generating")}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> {t("generate")}
                  </>
                )}
              </Button>
            </div>
            {error && (
              <p className="mt-3 rounded-lg bg-danger/[0.08] px-3 py-2 text-[13px] text-danger">
                {error}
              </p>
            )}
          </>
        )}
      </div>

      {/* Quiz grid */}
      <section className="flex flex-col gap-3">
        <SectionTitle>{t("allQuizzes")}</SectionTitle>
        {loaded && quizzes.length === 0 ? (
          <div className="rounded-[var(--radius-card)] border border-dashed border-line bg-surface-2 px-5 py-10 text-center text-[13px] text-muted">
            {t("emptyQuizzesHint")}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {quizzes.map((q) => (
              <div
                key={q.id}
                className="flex flex-col justify-between rounded-[var(--radius-card)] border border-line bg-surface p-5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        "grid h-9 w-9 place-items-center rounded-xl text-ink/70",
                        tintClass(q.tint)
                      )}
                    >
                      <SubjectIcon name="default" className="h-[18px] w-[18px]" />
                    </span>
                    <DifficultyBadge level={q.difficulty} />
                  </div>
                  <h3 className="mt-3 text-[15px] font-semibold leading-snug">{q.title}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                    <ListChecks className="h-3.5 w-3.5" />{" "}
                    {t("questionCount", { count: q.count })}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  {typeof q.lastScore === "number" ? (
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-emerald">
                      <Trophy className="h-3.5 w-3.5" /> {t("lastScore", { score: q.lastScore })}
                    </span>
                  ) : (
                    <span className="text-[13px] text-faint">{t("notTaken")}</span>
                  )}
                  <Link href={`/quizzes/${q.id}`}>
                    <Button
                      size="sm"
                      variant={q.resume ? "brand" : q.lastScore != null ? "secondary" : "primary"}
                    >
                      {q.resume ? t("resume") : q.lastScore != null ? t("retake") : t("start")}
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] font-medium text-muted">{label}</span>
      {children}
    </div>
  );
}
