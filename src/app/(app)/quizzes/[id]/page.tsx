import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { QuizRunner } from "@/components/quiz/quiz-runner";
import { createClient } from "@/lib/supabase/server";
import type { Quiz, QuizQuestion, Tint } from "@/lib/types";
import { demoMode } from "@/lib/demo";
import { quizzes as sampleQuizzes } from "@/lib/mock-data";

/** Shown when the quiz id is unknown, or the quiz has no questions. Declared at
 *  module scope on purpose: a component created inside render is a new type on
 *  every render, so React remounts it and throws away its state. */
function QuizNotFound({ back, title, hint }: { back: string; title: string; hint: string }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link
        href="/quizzes"
        className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
      >
        <ChevronLeft className="h-4 w-4" /> {back}
      </Link>
      <div className="rounded-[var(--radius-card)] border border-dashed border-line bg-surface-2 px-5 py-12 text-center">
        <p className="text-[14px] font-medium">{title}</p>
        <p className="mt-1 text-[13px] text-muted">{hint}</p>
      </div>
    </div>
  );
}

export default async function QuizPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations("quizzes");
  const sample = demoMode && sampleQuizzes.find((q) => q.id === id);
  if (sample) return <QuizRunner quiz={sample} />;
  const supabase = await createClient();

  // RLS scopes this to the owner; a foreign/missing id returns null.
  const { data: quiz } = await supabase
    .from("quizzes")
    .select("id,study_set_id,document_id,title,difficulty,created_at")
    .eq("id", id)
    .maybeSingle();

  const notFound = (
    <QuizNotFound
      back={t("backToQuizzes")}
      title={t("quizNotFoundTitle")}
      hint={t("quizNotFoundHint")}
    />
  );

  if (!quiz) return notFound;

  const [{ data: qrows }, { data: set }, { data: docs }] = await Promise.all([
    supabase
      .from("quiz_questions")
      .select("id,type,prompt,options,answer,source_document_id,source_page,explanation")
      .eq("quiz_id", id),
    quiz.study_set_id
      ? supabase
          .from("study_sets")
          .select("name,color_tint")
          .eq("id", quiz.study_set_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("documents").select("id,title"),
  ]);

  const docTitle = new Map(
    (docs ?? []).map((d) => [d.id as string, d.title as string])
  );

  const questions: QuizQuestion[] = (qrows ?? []).map((q) => ({
    id: q.id,
    type: q.type === "mcq" ? "mcq" : "short",
    prompt: q.prompt,
    options: Array.isArray(q.options) ? (q.options as string[]) : undefined,
    answerIndex: q.type === "mcq" ? Number(q.answer) : undefined,
    answer: q.type === "mcq" ? undefined : q.answer ?? "",
    explanation: q.explanation ?? "",
    sourceDoc: docTitle.get(q.source_document_id) ?? quiz.title ?? "Materials",
    sourceDocId: q.source_document_id ?? undefined,
    sourcePage: q.source_page ?? 1,
  }));

  if (questions.length === 0) return notFound;

  const quizObj: Quiz = {
    id: quiz.id,
    studySetId: quiz.study_set_id ?? "",
    studySetName: set?.name ?? "My Materials",
    tint: (set?.color_tint as Tint) ?? "mint",
    title: quiz.title ?? "Practice set",
    difficulty: (quiz.difficulty as Quiz["difficulty"]) ?? "medium",
    questions,
    createdAt: quiz.created_at,
  };

  return <QuizRunner quiz={quizObj} />;
}
