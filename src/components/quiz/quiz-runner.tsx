"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  FileText,
  RotateCcw,
  ArrowRight,
  Trophy,
  Play,
  History,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DifficultyBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import { demoMode } from "@/lib/demo";
import type { Quiz, QuizQuestion } from "@/lib/types";

const PdfSourceViewer = dynamic(
  () => import("@/components/pdf/pdf-source-viewer").then((m) => m.PdfSourceViewer),
  { ssr: false }
);

type Attempt = {
  id: string;
  score: number | null;
  started_at: string;
  finished_at: string | null;
};

function gradeShort(given: string, expected: string) {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 3);
  const g = new Set(norm(given));
  const e = norm(expected);
  const hit = e.filter((w) => g.has(w)).length;
  return e.length ? hit / e.length >= 0.3 : false;
}

function isCorrect(q: QuizQuestion, answer: string | number | undefined) {
  if (answer === undefined || answer === "") return false;
  if (q.type === "mcq") return answer === q.answerIndex;
  return gradeShort(String(answer), q.answer ?? "");
}

export function QuizRunner({ quiz }: { quiz: Quiz }) {
  const t = useTranslations("quizzes");
  const [supabase] = useState(() => createClient());

  const [phase, setPhase] = useState<"intro" | "taking" | "done">("intro");
  const [ready, setReady] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [history, setHistory] = useState<Attempt[]>([]);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [resumed, setResumed] = useState(false);
  const [viewer, setViewer] = useState<{
    docId: string;
    page: number;
    title: string;
  } | null>(null);

  const total = quiz.questions.length;
  const correctCount = quiz.questions.filter((qq) =>
    isCorrect(qq, answers[qq.id])
  ).length;
  const score = total ? Math.round((correctCount / total) * 100) : 0;

  async function loadHistory() {
    const { data } = await supabase
      .from("quiz_attempts")
      .select("id,score,started_at,finished_at")
      .eq("quiz_id", quiz.id)
      .not("finished_at", "is", null)
      .order("finished_at", { ascending: false });
    setHistory((data as Attempt[]) ?? []);
  }

  // On mount: load history and resume any in-progress attempt.
  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setReady(true);
        return;
      }
      await loadHistory();
      const { data: open } = await supabase
        .from("quiz_attempts")
        .select("id")
        .eq("quiz_id", quiz.id)
        .is("finished_at", null)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (open) {
        const { data: saved } = await supabase
          .from("attempt_answers")
          .select("question_id,given")
          .eq("attempt_id", open.id);
        const restored: Record<string, string | number> = {};
        for (const r of saved ?? []) {
          const q = quiz.questions.find((x) => x.id === r.question_id);
          if (!q) continue;
          restored[r.question_id] = q.type === "mcq" ? Number(r.given) : r.given;
        }
        setAttemptId(open.id);
        setAnswers(restored);
        const firstUn = quiz.questions.findIndex(
          (q) => restored[q.id] === undefined || restored[q.id] === ""
        );
        setIdx(firstUn === -1 ? 0 : firstUn);
        setResumed(true);
        setPhase("taking");
      }
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Write the answered questions to attempt_answers (delete + reinsert).
  async function persist(final: boolean) {
    if (!attemptId) return;
    const answered = quiz.questions.filter(
      (q) => answers[q.id] !== undefined && answers[q.id] !== ""
    );
    await supabase.from("attempt_answers").delete().eq("attempt_id", attemptId);
    if (answered.length) {
      await supabase.from("attempt_answers").insert(
        answered.map((q) => ({
          attempt_id: attemptId,
          question_id: q.id,
          given: String(answers[q.id]),
          is_correct: final ? isCorrect(q, answers[q.id]) : null,
        }))
      );
    }
  }

  // Debounced autosave while taking, so progress survives a reload.
  useEffect(() => {
    if (phase !== "taking" || !attemptId) return;
    const tmr = setTimeout(() => void persist(false), 800);
    return () => clearTimeout(tmr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, phase, attemptId]);

  async function startNew() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      // Replace any stale open attempt with a fresh one.
      await supabase
        .from("quiz_attempts")
        .delete()
        .eq("quiz_id", quiz.id)
        .is("finished_at", null);
      const { data } = await supabase
        .from("quiz_attempts")
        .insert({ quiz_id: quiz.id, user_id: user.id })
        .select("id")
        .single();
      setAttemptId(data?.id ?? null);
    } else if (!demoMode) {
      return;
    }
    setAnswers({});
    setIdx(0);
    setResumed(false);
    setPhase("taking");
  }

  async function finish() {
    setPhase("done");
    if (attemptId) {
      await supabase
        .from("quiz_attempts")
        .update({ score, finished_at: new Date().toISOString() })
        .eq("id", attemptId);
      await persist(true);
      await loadHistory();
    }
  }

  // ---- Intro (history + start/resume) --------------------------------------
  if (phase === "intro") {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <Link
          href="/quizzes"
          className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" /> {t("backToQuizzes")}
        </Link>

        <div className="rounded-[var(--radius-card)] border border-line bg-surface p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-[20px] font-semibold tracking-[-0.01em]">
                {quiz.title}
              </h1>
              <p className="mt-1 text-[13px] text-muted">
                {t("questionCount", { count: total })}
              </p>
            </div>
            <DifficultyBadge level={quiz.difficulty} />
          </div>
          <Button
            variant="brand"
            className="mt-5"
            onClick={startNew}
            disabled={!ready}
          >
            {!ready ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {history.length ? t("retake") : t("start")}
          </Button>
          <p className="mt-2 text-[12px] text-faint">{t("savedNote")}</p>
        </div>

        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-muted">
            <History className="h-4 w-4" /> {t("attemptHistory")}
          </div>
          {ready && history.length === 0 ? (
            <div className="rounded-[var(--radius-card)] border border-dashed border-line bg-surface-2 px-5 py-8 text-center text-[13px] text-muted">
              {t("noAttemptsYet")}
            </div>
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
              {history.map((a, i) => (
                <div
                  key={a.id}
                  className={cn(
                    "flex items-center justify-between px-5 py-3",
                    i !== history.length - 1 && "border-b border-line"
                  )}
                >
                  <span className="inline-flex items-center gap-2 text-[13px] text-muted">
                    <span
                      className={cn(
                        "grid h-7 w-7 place-items-center rounded-full text-[12px] font-semibold",
                        (a.score ?? 0) >= 70
                          ? "bg-mint text-emerald"
                          : "bg-cream text-amber"
                      )}
                    >
                      {a.score ?? 0}%
                    </span>
                    {t("attemptNumber", { n: history.length - i })}
                  </span>
                  <span className="text-[12px] text-faint">
                    {a.finished_at
                      ? new Date(a.finished_at).toLocaleString()
                      : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  const q = quiz.questions[idx];
  const answered = answers[q.id] !== undefined && answers[q.id] !== "";

  // ---- Done (graded review) ------------------------------------------------
  if (phase === "done") {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Link
          href="/quizzes"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" /> {t("backToQuizzes")}
        </Link>

        <div className="flex items-center gap-5 rounded-[var(--radius-card)] border border-line bg-surface p-6">
          <div
            className={cn(
              "grid h-20 w-20 place-items-center rounded-full text-2xl font-semibold",
              score >= 70 ? "bg-mint text-emerald" : "bg-cream text-amber"
            )}
          >
            {score}%
          </div>
          <div className="flex-1">
            <h1 className="text-[20px] font-semibold tracking-[-0.01em]">
              {score >= 70 ? t("resultPass") : t("resultFail")}
            </h1>
            <p className="mt-1 text-[14px] text-muted">
              {t("resultSummary", { correct: correctCount, total, title: quiz.title })}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setPhase("intro")}>
              <RotateCcw className="h-4 w-4" /> {t("retake")}
            </Button>
            <Link href={`/tutor?set=${quiz.studySetId}`}>
              <Button variant="primary">
                {t("askTutor")} <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {quiz.questions.map((qq, i) => {
            const ok = isCorrect(qq, answers[qq.id]);
            return (
              <div
                key={qq.id}
                className="rounded-[var(--radius-card)] border border-line bg-surface p-5"
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-white",
                      ok ? "bg-emerald" : "bg-danger"
                    )}
                  >
                    {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                  </span>
                  <div className="flex-1">
                    <p className="text-[14px] font-medium">
                      {i + 1}. {qq.prompt}
                    </p>

                    {qq.type === "mcq" ? (
                      <div className="mt-2 flex flex-col gap-1 text-[13px]">
                        {qq.options!.map((opt, oi) => {
                          const chosen = answers[qq.id] === oi;
                          const right = qq.answerIndex === oi;
                          return (
                            <div
                              key={oi}
                              className={cn(
                                "rounded-lg px-2.5 py-1.5",
                                right && "bg-mint text-emerald font-medium",
                                chosen && !right && "bg-pink text-danger line-through"
                              )}
                            >
                              {opt}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-col gap-1.5 text-[13px]">
                        <p className="text-muted">
                          <span className="font-medium text-ink">{t("yourAnswer")} </span>
                          {answers[qq.id] ? String(answers[qq.id]) : <em>{t("blank")}</em>}
                        </p>
                        <p className="rounded-lg bg-mint px-2.5 py-1.5 text-emerald">
                          <span className="font-medium">{t("modelAnswer")} </span>
                          {qq.answer}
                        </p>
                      </div>
                    )}

                    <p className="mt-2.5 text-[13px] text-muted">{qq.explanation}</p>
                    <button
                      type="button"
                      onClick={() =>
                        qq.sourceDocId &&
                        setViewer({
                          docId: qq.sourceDocId,
                          page: qq.sourcePage,
                          title: qq.sourceDoc,
                        })
                      }
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand transition hover:brightness-95"
                    >
                      <FileText className="h-3 w-3" /> {t("source", { doc: qq.sourceDoc, page: qq.sourcePage })}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {viewer && (
          <PdfSourceViewer
            documentId={viewer.docId}
            page={viewer.page}
            docTitle={viewer.title}
            onClose={() => setViewer(null)}
          />
        )}
      </div>
    );
  }

  // ---- Taking --------------------------------------------------------------
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div className="flex items-center justify-between">
        <button
          onClick={() => setPhase("intro")}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" /> {t("exit")}
        </button>
        <div className="flex items-center gap-2">
          {resumed && (
            <span className="rounded-full bg-mint px-2 py-0.5 text-[11px] font-medium text-emerald">
              {t("resumedBadge")}
            </span>
          )}
          <DifficultyBadge level={quiz.difficulty} />
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between text-[13px] text-muted">
          <span className="font-medium text-ink">{quiz.title}</span>
          <span>
            {idx + 1} / {total}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-brand transition-all"
            style={{ width: `${((idx + 1) / total) * 100}%` }}
          />
        </div>
      </div>

      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-6">
        <p className="text-[17px] font-medium leading-snug">{q.prompt}</p>

        {q.type === "mcq" ? (
          <div className="mt-5 flex flex-col gap-2.5">
            {q.options!.map((opt, oi) => {
              const chosen = answers[q.id] === oi;
              return (
                <button
                  key={oi}
                  onClick={() => setAnswers((a) => ({ ...a, [q.id]: oi }))}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[14px] transition-colors",
                    chosen
                      ? "border-brand bg-brand-soft"
                      : "border-line hover:border-line-strong hover:bg-surface-2"
                  )}
                >
                  <span
                    className={cn(
                      "grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[12px] font-semibold",
                      chosen ? "border-brand bg-brand text-white" : "border-line text-muted"
                    )}
                  >
                    {String.fromCharCode(65 + oi)}
                  </span>
                  {opt}
                </button>
              );
            })}
          </div>
        ) : (
          <textarea
            value={(answers[q.id] as string) ?? ""}
            onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
            placeholder={t("answerPlaceholder")}
            rows={4}
            className="mt-5 w-full resize-none rounded-2xl border border-line bg-surface px-4 py-3 text-[14px] outline-none focus:border-brand"
          />
        )}
      </div>

      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          onClick={() => setIdx((i) => Math.max(0, i - 1))}
          disabled={idx === 0}
        >
          <ChevronLeft className="h-4 w-4" /> {t("previous")}
        </Button>
        {idx < total - 1 ? (
          <Button variant="primary" onClick={() => setIdx((i) => i + 1)} disabled={!answered}>
            {t("next")} <ChevronRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button variant="brand" onClick={finish} disabled={!answered}>
            <Trophy className="h-4 w-4" /> {t("finishGrade")}
          </Button>
        )}
      </div>
    </div>
  );
}
