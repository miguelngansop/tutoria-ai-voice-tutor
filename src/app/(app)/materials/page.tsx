"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import Link from "next/link";
import {
  Upload,
  FileText,
  MoreHorizontal,
  RotateCcw,
  Sparkles,
  FolderPlus,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { PageHeader } from "@/components/layout/page-header";
import { cn, timeAgo } from "@/lib/utils";
import { documents, studySets, tintClass } from "@/lib/mock-data";
import { demoMode } from "@/lib/demo";
import type { TextSearchConfig } from "@/lib/rag/text-search";
import { createClient } from "@/lib/supabase/client";
import type { StudyDoc, DocStatus, SubjectKey, Tint, TitleRole } from "@/lib/types";
import { ActivateTitle } from "@/components/materials/activate-title";
import {
  ClasseurDialog,
  type NewClasseur,
} from "@/components/classeur/classeur-dialog";

type TabKey = "all" | "ready" | "indexing" | "failed";
type Classeur = {
  id: string;
  name: string;
  subject: SubjectKey;
  tint: Tint;
  /** "reader" when this account activated a printed copy rather than owning the title. */
  role: TitleRole;
  publisher: string | null;
};

const TAB_KEYS: TabKey[] = ["all", "ready", "indexing", "failed"];

const SAMPLE_SETS: Classeur[] = studySets.map((s) => ({
  id: s.id,
  name: s.name,
  subject: s.icon as SubjectKey,
  tint: s.tint,
  role: "owner",
  publisher: null,
}));

export default function MaterialsPage() {
  const t = useTranslations("materials");
  const time = useTranslations("time");
  const locale = useLocale();
  const [docs, setDocs] = useState<StudyDoc[]>(demoMode ? documents : []);
  const [sets, setSets] = useState<Classeur[]>(demoMode ? SAMPLE_SETS : []);
  const [targetSetId, setTargetSetId] = useState("");
  // Language of the FILES being uploaded. Defaults to French — this corpus is
  // French-first — and the user flips it per upload.
  const [uploadLang, setUploadLang] = useState<TextSearchConfig>("fr_unaccent");
  const [pickerOpen, setPickerOpen] = useState(false);
  // Bumped after an activation so the titles list refetches.
  const [reloadKey, setReloadKey] = useState(0);
  const [classeurOpen, setClasseurOpen] = useState(false);
  const [tab, setTab] = useState<TabKey>("all");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const setById = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  const targetSet = sets.find((s) => s.id === targetSetId) ?? sets[0];

  // Load the signed-in user's real documents (RLS-scoped) on mount.
  useEffect(() => {
    if (demoMode) return;
    const supabase = createClient();
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const [{ data: setRows }, { data: rows }, { data: chunkRows }] =
        await Promise.all([
          // RLS now returns BOTH the titles this account owns and the ones it
          // activated a copy of (title_access). user_id tells the two apart.
          supabase
            .from("study_sets")
            .select("id,name,color_tint,subject,user_id,publisher")
            .order("created_at", { ascending: true }),
          supabase
            .from("documents")
            .select("id,study_set_id,title,page_count,status,created_at")
            .order("created_at", { ascending: false }),
          supabase.from("chunks").select("document_id"),
        ]);
      const classeurs: Classeur[] = (setRows ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        subject: (s.subject as SubjectKey) ?? "default",
        tint: (s.color_tint as Tint) ?? "mint",
        role: s.user_id === user.id ? "owner" : "reader",
        publisher: s.publisher ?? null,
      }));
      setSets(classeurs);
      // Uploads only ever go into a title this account OWNS — never into a
      // publisher's title the reader merely activated.
      setTargetSetId((cur) => cur || classeurs.find((c) => c.role === "owner")?.id || "");
      const setName = new Map(classeurs.map((s) => [s.id, s.name]));
      const chunkCount = new Map<string, number>();
      (chunkRows ?? []).forEach((c) =>
        chunkCount.set(c.document_id, (chunkCount.get(c.document_id) ?? 0) + 1)
      );
      setDocs(
        (rows ?? []).map((d) => ({
          id: d.id,
          studySetId: d.study_set_id ?? "",
          studySetName: setName.get(d.study_set_id) ?? "My Materials",
          title: d.title,
          pages: d.page_count ?? 0,
          status: d.status as DocStatus,
          chunks: chunkCount.get(d.id) ?? 0,
          uploadedAt: d.created_at,
        }))
      );
    })();
  }, [reloadKey]);

  const counts = useMemo(() => {
    const processing = docs.filter((d) =>
      ["uploading", "parsing", "indexing"].includes(d.status)
    ).length;
    return {
      all: docs.length,
      ready: docs.filter((d) => d.status === "ready").length,
      indexing: processing,
      failed: docs.filter((d) => d.status === "failed").length,
    };
  }, [docs]);

  const visible = docs.filter((d) => {
    if (tab === "all") return true;
    if (tab === "indexing")
      return ["uploading", "parsing", "indexing"].includes(d.status);
    return d.status === tab;
  });

  // Real pipeline: upload to Storage → /api/documents/ingest (parse → chunk →
  // embed → index), polling the document's status for live transitions.
  async function ingest(files: FileList | null) {
    if (!files || files.length === 0) return;
    const supabase = createClient();
    for (const file of Array.from(files)) {
      let currentId = `up-${Date.now()}-${file.name}`;
      setDocs((prev) => [
        {
          id: currentId,
          studySetId: targetSetId,
          studySetName: targetSet?.name ?? "My Materials",
          title: file.name,
          pages: 0,
          status: "uploading" as DocStatus,
          chunks: 0,
          uploadedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      try {
        const fd = new FormData();
        fd.append("file", file);
        if (targetSetId) fd.append("studySetId", targetSetId);
        fd.append("language", uploadLang);
        const upRes = await fetch("/api/documents/upload", {
          method: "POST",
          body: fd,
        });
        const up = await upRes.json();
        if (!upRes.ok) throw new Error(up.error ?? "upload failed");
        const documentId: string = up.documentId;
        setDocs((prev) =>
          prev.map((d) =>
            d.id === currentId
              ? {
                  ...d,
                  id: documentId,
                  status: "parsing",
                  studySetId: up.studySet?.id ?? d.studySetId,
                  studySetName: up.studySet?.name ?? d.studySetName,
                }
              : d
          )
        );
        currentId = documentId;

        // Poll the row's real status while ingestion runs server-side.
        let stopped = false;
        const poll = setInterval(async () => {
          const { data } = await supabase
            .from("documents")
            .select("status,page_count")
            .eq("id", documentId)
            .maybeSingle();
          // If ingest already returned, ignore this stale read so it can't
          // regress the final "ready"/"failed" state.
          if (stopped || !data) return;
          setDocs((prev) =>
            prev.map((d) =>
              d.id === documentId
                ? {
                    ...d,
                    status: data.status as DocStatus,
                    pages: data.page_count ?? d.pages,
                  }
                : d
            )
          );
        }, 1500);

        const inRes = await fetch("/api/documents/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId }),
        });
        stopped = true;
        clearInterval(poll);
        const ing = await inRes.json();
        if (!inRes.ok) throw new Error(ing.error ?? "ingest failed");
        setDocs((prev) =>
          prev.map((d) =>
            d.id === documentId
              ? { ...d, status: "ready", chunks: ing.chunks ?? d.chunks }
              : d
          )
        );
      } catch (e) {
        console.error("ingest failed:", e);
        setDocs((prev) =>
          prev.map((d) =>
            d.id === currentId ? { ...d, status: "failed" } : d
          )
        );
      }
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Which language the FILE is written in — not the tutor's language.
                A French classeur can hold an English textbook, and the person
                uploading it knows which it is, so we ask instead of guessing. */}
            <div
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5 text-[13px] font-medium"
              role="group"
              aria-label={t("docLanguage")}
            >
              <span className="px-2 text-muted">{t("docLanguage")}</span>
              {(["fr_unaccent", "en_unaccent"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setUploadLang(lang)}
                  aria-pressed={uploadLang === lang}
                  className={cn(
                    "rounded-full px-2.5 py-1 transition",
                    uploadLang === lang
                      ? "bg-ink text-white"
                      : "text-muted hover:bg-surface-2"
                  )}
                >
                  {lang === "fr_unaccent" ? t("langFr") : t("langEn")}
                </button>
              ))}
            </div>
            <div className="relative">
              <button
                onClick={() => setPickerOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium hover:border-line-strong"
              >
                <span className="text-muted">{t("uploadTo")}</span>
                {targetSet ? (
                  <span className="inline-flex max-w-[180px] items-center gap-1.5">
                    <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-md", tintClass(targetSet.tint))}>
                      <SubjectIcon name={targetSet.subject} className="h-3 w-3 text-ink/70" />
                    </span>
                    <span className="truncate">{targetSet.name}</span>
                  </span>
                ) : (
                  "—"
                )}
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
              {pickerOpen && (
                <div className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
                  {sets.filter((s) => s.role === "owner").map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        setTargetSetId(s.id);
                        setPickerOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] hover:bg-surface-2"
                    >
                      <span className={cn("grid h-7 w-7 place-items-center rounded-lg", tintClass(s.tint))}>
                        <SubjectIcon name={s.subject} className="h-4 w-4 text-ink/70" />
                      </span>
                      <span className="flex-1 truncate font-medium">{s.name}</span>
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      setPickerOpen(false);
                      setClasseurOpen(true);
                    }}
                    className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl border-t border-line px-2.5 py-2 pt-2.5 text-left text-[13px] font-medium text-brand hover:bg-surface-2"
                  >
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-soft">
                      <FolderPlus className="h-4 w-4" />
                    </span>
                    {t("newClasseur")}
                  </button>
                </div>
              )}
            </div>
            <Button variant="primary" onClick={() => inputRef.current?.click()}>
              <Upload className="h-4 w-4" /> {t("uploadButton")}
            </Button>
            {/* The reader's way in. Re-fetches on success so the activated title
                shows up alongside owned ones without a reload. */}
            <ActivateTitle onActivated={() => setReloadKey((k) => k + 1)} />
          </div>
        }
      />

      {classeurOpen && (
        <ClasseurDialog
          onClose={() => setClasseurOpen(false)}
          onCreated={(c: NewClasseur) => {
            setSets((prev) => [...prev, { ...c, role: "owner" as const }]);
            setTargetSetId(c.id);
            setClasseurOpen(false);
          }}
        />
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          ingest(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed bg-surface px-6 py-10 text-center transition-colors",
          dragging
            ? "border-brand bg-brand-soft"
            : "border-line hover:border-line-strong"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          multiple
          hidden
          onChange={(e) => ingest(e.target.files)}
        />
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand text-white">
          <Upload className="h-5 w-5" />
        </div>
        <p className="text-[15px] font-medium">
          {t.rich("dropzoneTitle", {
            browse: (chunks) => (
              <span className="text-brand underline underline-offset-2">
                {chunks}
              </span>
            ),
          })}
        </p>
        <p className="text-[13px] text-muted">{t("dropzoneHint")}</p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {TAB_KEYS.map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              tab === key
                ? "bg-night text-on-night"
                : "text-muted hover:text-ink hover:bg-black/[0.04]"
            )}
          >
            {t(`tabs.${key}`)}
            <span
              className={cn(
                "rounded-full px-1.5 text-[11px]",
                tab === key ? "bg-white/20" : "bg-black/[0.06]"
              )}
            >
              {counts[key]}
            </span>
          </button>
        ))}
      </div>

      {/* Documents table */}
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:gap-4 border-b border-line px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-faint">
          <span>{t("colDocument")}</span>
          <span className="hidden w-28 sm:block">{t("colPages")}</span>
          <span className="hidden w-32 sm:block">{t("colStatus")}</span>
          <span className="hidden w-28 text-right sm:block">{t("colUploaded")}</span>
        </div>
        {visible.length === 0 && (
          <EmptyState
            icon={FileText}
            title={t("emptyTitle")}
            hint={t("emptyHint")}
          />
        )}
        {visible.map((d, i) => (
          <div
            key={d.id}
            className={cn(
              "grid grid-cols-[1fr_auto_auto] items-center gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:gap-4 px-5 py-3.5",
              i !== visible.length - 1 && "border-b border-line"
            )}
          >
            <Link
              href={`/materials/${d.id}`}
              className="group flex min-w-0 items-center gap-3"
            >
              <Avatar tint={tintClass(setById.get(d.studySetId)?.tint ?? "mint")}>
                <SubjectIcon
                  name={setById.get(d.studySetId)?.subject ?? "default"}
                  className="h-5 w-5 text-ink/70"
                />
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium group-hover:underline">
                  {d.title}
                </p>
                <p className="truncate text-[13px] text-muted">
                  {d.studySetName}
                  {setById.get(d.studySetId)?.publisher && (
                    <span className="text-faint">
                      {" · "}
                      {setById.get(d.studySetId)?.publisher}
                    </span>
                  )}
                  {setById.get(d.studySetId)?.role === "reader" && (
                    <span className="ml-1.5 inline-flex items-center rounded-full bg-brand-soft px-1.5 py-0.5 text-[11px] font-medium text-brand">
                      {t("readerBadge")}
                    </span>
                  )}
                  {d.chunks > 0 && (
                    <span className="text-faint">
                      {" · "}
                      {t("chunkCount", { count: d.chunks })}
                    </span>
                  )}
                </p>
                <div className="mt-1.5 sm:hidden">
                  <StatusBadge status={d.status} />
                </div>
              </div>
            </Link>
            <span className="hidden w-28 text-[14px] text-muted tabular-nums sm:block">
              {t("pagesShort", { count: d.pages })}
            </span>
            <div className="hidden w-32 sm:block">
              <StatusBadge status={d.status} />
            </div>
            <div className="flex w-auto items-center justify-end gap-1 sm:w-28">
              <span className="hidden text-[13px] text-muted sm:inline">
                {timeAgo(d.uploadedAt, time, locale)}
              </span>
              {d.status === "ready" ? (
                <Link
                  href={`/tutor?set=${d.studySetId}`}
                  className="ml-1 grid h-8 w-8 place-items-center rounded-full text-faint hover:bg-black/5 hover:text-ink"
                  title={t("tutorOnThis")}
                >
                  <Sparkles className="h-4 w-4" />
                </Link>
              ) : d.status === "failed" ? (
                <button
                  className="ml-1 grid h-8 w-8 place-items-center rounded-full text-faint hover:bg-black/5 hover:text-ink"
                  title={t("retry")}
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              ) : (
                <button className="ml-1 grid h-8 w-8 place-items-center rounded-full text-faint hover:bg-black/5">
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
