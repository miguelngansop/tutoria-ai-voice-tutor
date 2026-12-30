"use client";

// The AI Whiteboard studio. Point the tutor at an exercise (an indexed document
// or a photo/PDF), and it lays out a step-by-step lesson on the handwritten
// Figboard — the same custom DOM renderer the live tutor uses ( no
// tldraw, no canvas licence). Lessons persist as the ops DSL, replayable
// anywhere. Standalone surface — it shares the classeur, RAG grounding and
// tutor persona with /tutor but touches none of the live voice path.

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  PenLine,
  Plus,
  Save,
  BookmarkPlus,
  Loader2,
  Check,
  Wand2,
  FileText,
  GraduationCap,
  LogIn,
  FolderPlus,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { tutorFromRow } from "@/lib/tutor";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  ExerciseBench,
  type StudioSet,
  type StudioDoc,
  type Source,
} from "./exercise-bench";
import type { DrawLessonResult } from "@/lib/whiteboard";
import type { Citation, Tint } from "@/lib/types";
import { FigboardErrorBoundary } from "./figboard/figboard-error-boundary";

const FigboardSurface = dynamic(
  () => import("./figboard/figboard-surface").then((m) => m.FigboardSurface),
  { ssr: false, loading: () => <div className="skeleton absolute inset-0" /> }
);

interface SavedLesson {
  id: string;
  title: string | null;
  is_template: boolean;
  study_set_id: string | null;
}

export function WhiteboardStudio({
  initialSet,
  initialDoc,
}: {
  initialSet?: string;
  initialDoc?: string;
}) {
  const t = useTranslations("whiteboard");
  const [sets, setSets] = useState<StudioSet[]>([]);
  const [allDocs, setAllDocs] = useState<StudioDoc[]>([]);
  const [setId, setSetId] = useState(initialSet ?? "");
  const [source, setSource] = useState<Source>({ kind: "none" });
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lessonTitle, setLessonTitle] = useState<string | null>(null);
  const [citations, setCitations] = useState<Citation[]>([]);
  const [hasLesson, setHasLesson] = useState(false);
  const [lastOps, setLastOps] = useState<DrawLessonResult["ops"] | null>(null);
  const [reveal, setReveal] = useState(true);
  const [saved, setSaved] = useState<SavedLesson[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  // Never fail silently: distinguish "still loading" from "no session" so the
  // empty binder is explained, not mysterious.
  const [loadState, setLoadState] = useState<"loading" | "anon" | "ready">("loading");

  const activeSet = sets.find((s) => s.id === setId) ?? sets[0];
  const setKey = activeSet?.id ?? "";
  const docs = allDocs.filter((d) => d.studySetId === setKey);

  // Load the user's classeurs + their ready documents (RLS scopes to this user).
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setLoadState("anon");
        return;
      }
      const [{ data: rows }, { data: docRows }] = await Promise.all([
        supabase
          .from("study_sets")
          .select(
            "id,name,color_tint,subject,tutor_name,tutor_locale,tutor_tone,tutor_voice_id"
          )
          .order("created_at", { ascending: true }),
        supabase.from("documents").select("id,title,study_set_id,status"),
      ]);
      const realSets: StudioSet[] = (rows ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        tint: (s.color_tint as Tint) ?? "mint",
        tutor: tutorFromRow(s),
      }));
      const readyDocs: StudioDoc[] = (docRows ?? [])
        .filter((d) => d.status === "ready" && d.study_set_id)
        .map((d) => ({ id: d.id, title: d.title, studySetId: d.study_set_id as string }));
      setSets(realSets);
      setAllDocs(readyDocs);
      setSetId((cur) =>
        cur && realSets.some((s) => s.id === cur) ? cur : realSets[0]?.id ?? ""
      );
      if (initialDoc) {
        const d = readyDocs.find((x) => x.id === initialDoc);
        if (d) setSource({ kind: "doc", id: d.id, title: d.title });
      }
      setLoadState("ready");
    })();
  }, [initialDoc]);

  // Saved lessons + templates for the active classeur.
  useEffect(() => {
    if (!setKey) return;
    const supabase = createClient();
    (async () => {
      const { data } = await supabase
        .from("whiteboard_lessons")
        .select("id,title,is_template,study_set_id")
        .eq("study_set_id", setKey)
        .order("created_at", { ascending: false });
      setSaved((data as SavedLesson[]) ?? []);
    })();
  }, [setKey]);

  function switchSet(id: string) {
    setSetId(id);
    // A document source belongs to one classeur; drop it when switching.
    setSource((s) => (s.kind === "doc" ? { kind: "none" } : s));
  }

  async function generate() {
    if (!activeSet || generating) return;
    setError(null);
    setGenerating(true);
    try {
      const body: Record<string, unknown> = { studySetId: activeSet.id, prompt };
      if (source.kind === "doc") body.documentId = source.id;
      if (source.kind === "media") body.media = source.dataUrl;
      const res = await fetch("/api/whiteboard/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ops) throw new Error(data.error ?? "failed");
      setLessonTitle(data.title ?? null);
      setCitations(data.citations ?? []);
      setLastOps(data.ops);
      setHasLesson(true);
    } catch {
      setError(t("genError"));
    } finally {
      setGenerating(false);
    }
  }

  async function save(asTemplate: boolean) {
    if (!lastOps?.length || !activeSet || saving) return;
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("no user");
      // The ops DSL IS the saved lesson — replayable by any renderer. (The old
      // tldraw `snapshot` column stays null for new saves.)
      const { data, error: insErr } = await supabase
        .from("whiteboard_lessons")
        .insert({
          user_id: user.id,
          study_set_id: activeSet.id,
          document_id: source.kind === "doc" ? source.id : null,
          title: lessonTitle,
          prompt: prompt || null,
          ops: lastOps,
          is_template: asTemplate,
        })
        .select("id,title,is_template,study_set_id")
        .single();
      if (insErr) throw insErr;
      setSaved((prev) => [data as SavedLesson, ...prev]);
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 1800);
    } catch {
      setError(t("saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function openLesson(id: string) {
    const supabase = createClient();
    const { data } = await supabase
      .from("whiteboard_lessons")
      .select("title,ops")
      .eq("id", id)
      .maybeSingle();
    const ops = (data?.ops as DrawLessonResult["ops"]) ?? null;
    if (!ops?.length) {
      // Pre-figboard rows saved only a tldraw snapshot — nothing to replay here.
      setError(t("legacyLesson"));
      return;
    }
    setError(null);
    setLessonTitle(data?.title ?? null);
    setLastOps(ops);
    setCitations([]);
    setHasLesson(true);
  }

  function newLesson() {
    setHasLesson(false);
    setLessonTitle(null);
    setCitations([]);
    setLastOps(null);
    setSource({ kind: "none" });
    setPrompt("");
  }

  // Not signed in → say so, instead of a dead, empty board.
  if (loadState === "anon") {
    return (
      <StudioNotice
        icon={LogIn}
        title={t("signInTitle")}
        body={t("signInBody")}
        cta={t("signInCta")}
        href="/login"
      />
    );
  }
  // Signed in but no classeurs yet → point the user where to create one.
  if (loadState === "ready" && sets.length === 0) {
    return (
      <StudioNotice
        icon={FolderPlus}
        title={t("noBindersTitle")}
        body={t("noBindersBody")}
        cta={t("noBindersCta")}
        href="/materials"
      />
    );
  }

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] min-h-[540px] flex-col gap-4 lg:h-[calc(100dvh-4rem)]">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand text-white">
          <PenLine className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-[17px] font-semibold leading-tight">
            {lessonTitle || t("title")}
          </h1>
          <p className="truncate text-[12px] text-muted">
            {activeSet ? activeSet.name : t("subtitle")}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setReveal((v) => !v)}
            title={t("animate")}
            aria-pressed={reveal}
            className={cn(
              "grid h-9 w-9 place-items-center rounded-full border transition-colors",
              reveal
                ? "border-transparent bg-brand-soft text-brand"
                : "border-line bg-surface text-faint hover:text-ink"
            )}
          >
            <Wand2 className="h-4 w-4" />
          </button>
          <Button variant="secondary" size="sm" onClick={newLesson}>
            <Plus className="h-4 w-4" /> {t("newLesson")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => save(true)}
            disabled={!hasLesson || saving}
            title={t("saveTemplateHint")}
          >
            <BookmarkPlus className="h-4 w-4" /> {t("template")}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => save(false)}
            disabled={!hasLesson || saving}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : savedOk ? (
              <Check className="h-4 w-4" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {t("save")}
          </Button>
        </div>
      </div>

      {/* Body: board + rail */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        {/* Board — the handwritten Figboard (the only renderer; no tldraw).
            `reveal` toggles the write-on animation vs. showing it complete. */}
        <div className="relative min-h-[320px] flex-1 overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <FigboardErrorBoundary resetKey={lessonTitle}>
            <FigboardSurface
              key={`${lessonTitle}|${reveal}`}
              lesson={hasLesson ? { title: lessonTitle ?? "", ops: lastOps ?? [] } : null}
              externalCount={reveal ? null : Number.MAX_SAFE_INTEGER}
            />
          </FigboardErrorBoundary>
          {!hasLesson && !generating && (
            <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center p-6">
              <div className="max-w-sm rounded-card border border-line bg-surface/95 p-6 text-center shadow-pop backdrop-blur">
                <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-brand-soft text-brand">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <h2 className="text-[15px] font-semibold">{t("emptyTitle")}</h2>
                <p className="mt-1 text-[13px] text-muted">{t("emptyBody")}</p>
              </div>
            </div>
          )}
        </div>

        {/* Rail */}
        <div className="flex w-full shrink-0 flex-col gap-4 overflow-y-auto scrollbar-thin lg:w-[324px]">
          <ExerciseBench
            sets={sets}
            setId={setKey}
            onSetChange={switchSet}
            docs={docs}
            source={source}
            onSource={setSource}
            prompt={prompt}
            onPrompt={setPrompt}
            onGenerate={generate}
            generating={generating}
            error={error}
          />

          {/* Sources */}
          <div className="rounded-card border border-line bg-surface p-4 shadow-card">
            <h3 className="mb-2 text-[13px] font-semibold">{t("sources")}</h3>
            {citations.length === 0 ? (
              <p className="text-[12px] text-muted">{t("sourcesEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {citations.map((c, i) => (
                  <li
                    key={`${c.doc}-${c.page}-${i}`}
                    className="flex items-center gap-2 text-[12px] text-muted"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-faint" />
                    <span className="truncate">{c.doc}</span>
                    <span className="ml-auto shrink-0 text-faint">
                      {t("pageRef", { page: c.page })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Saved lessons + templates */}
          <div className="rounded-card border border-line bg-surface p-4 shadow-card">
            <h3 className="mb-2 text-[13px] font-semibold">{t("saved")}</h3>
            {saved.length === 0 ? (
              <p className="text-[12px] text-muted">{t("savedEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {saved.map((l) => (
                  <li key={l.id}>
                    <button
                      onClick={() => openLesson(l.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-ink transition-colors hover:bg-active"
                    >
                      <PenLine className="h-3.5 w-3.5 shrink-0 text-faint" />
                      <span className="truncate">{l.title || t("untitled")}</span>
                      {l.is_template && (
                        <span className="ml-auto shrink-0 rounded-full bg-mint px-2 py-0.5 text-[10px] font-medium text-emerald">
                          {t("templateBadge")}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A centered full-height notice (not signed in / no binders) — so the studio
 *  always explains itself instead of showing a dead, empty board. */
function StudioNotice({
  icon: Icon,
  title,
  body,
  cta,
  href,
}: {
  icon: typeof LogIn;
  title: string;
  body: string;
  cta: string;
  href: string;
}) {
  return (
    <div className="flex h-[calc(100dvh-8.5rem)] min-h-[420px] items-center justify-center lg:h-[calc(100dvh-4rem)]">
      <div className="max-w-sm rounded-card border border-line bg-surface p-8 text-center shadow-card">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-brand-soft text-brand">
          <Icon className="h-6 w-6" />
        </div>
        <h1 className="text-[17px] font-semibold">{title}</h1>
        <p className="mt-1.5 text-[13px] text-muted">{body}</p>
        <Link
          href={href}
          className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-medium text-white transition hover:brightness-110"
        >
          {cta}
        </Link>
      </div>
    </div>
  );
}
