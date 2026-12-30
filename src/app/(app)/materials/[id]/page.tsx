import { getTranslations, getLocale } from "next-intl/server";
import Link from "next/link";
import {
  ChevronLeft,
  AudioLines,
  ListChecks,
  FileText,
  Layers,
  Hash,
  Clock,
  AlignLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { SectionTitle } from "@/components/ui/card";
import { DocActions } from "@/components/materials/doc-actions";
import { documents, studySets, tintClass } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/server";
import { demoMode } from "@/lib/demo";
import { timeAgo } from "@/lib/utils";
import type { DocStatus, Tint } from "@/lib/types";

type SectionRef = { title: string; page: number };

async function loadDocument(id: string) {
  const supabase = await createClient();
  // RLS scopes this to the signed-in owner; a foreign/missing id returns null.
  const { data: doc } = await supabase
    .from("documents")
    .select("id,title,status,page_count,study_set_id,created_at")
    .eq("id", id)
    .maybeSingle();
  if (!doc) return null;

  const [{ data: set }, { count: chunkCount }, { data: secRows }] =
    await Promise.all([
      doc.study_set_id
        ? supabase
            .from("study_sets")
            .select("name,color_tint,publisher,isbn,edition")
            .eq("id", doc.study_set_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("chunks")
        .select("*", { count: "exact", head: true })
        .eq("document_id", id),
      supabase
        .from("chunks")
        .select("section,page")
        .eq("document_id", id)
        .order("page", { ascending: true }),
    ]);

  // Distinct chunk sections, in page order, become the document outline.
  const seen = new Set<string>();
  const outline: SectionRef[] = [];
  for (const r of secRows ?? []) {
    if (r.section && !seen.has(r.section)) {
      seen.add(r.section);
      outline.push({ title: r.section, page: r.page ?? 1 });
    }
  }

  return { doc, set, chunkCount, outline };
}

function sampleDocument(id: string): Awaited<ReturnType<typeof loadDocument>> {
  const d = documents.find((x) => x.id === id);
  if (!d) return null;
  const set = studySets.find((x) => x.id === d.studySetId);
  return {
    doc: {
      id: d.id,
      title: d.title,
      status: d.status,
      page_count: d.pages,
      study_set_id: d.studySetId,
      created_at: d.uploadedAt,
    },
    set: set
      ? { name: set.name, color_tint: set.tint, publisher: null, isbn: null, edition: null }
      : null,
    chunkCount: d.chunks,
    outline: (d.outline ?? []).map((title, i, all) => ({
      title,
      page: 1 + Math.floor((i * d.pages) / all.length),
    })),
  };
}

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const t = await getTranslations("materials");
  const time = await getTranslations("time");
  const locale = await getLocale();
  const { id } = await params;

  const loaded = demoMode ? sampleDocument(id) : await loadDocument(id);

  if (!loaded) {
    return (
      <div className="flex flex-col gap-6">
        <Link
          href="/materials"
          className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" /> {t("title")}
        </Link>
        <div className="rounded-[var(--radius-card)] border border-dashed border-line bg-surface-2 px-5 py-12 text-center">
          <p className="text-[14px] font-medium">{t("notFoundTitle")}</p>
          <p className="mt-1 text-[13px] text-muted">{t("notFoundHint")}</p>
        </div>
      </div>
    );
  }

  const { doc, set, chunkCount, outline } = loaded;
  const status = doc.status as DocStatus;
  const ready = status === "ready";
  const tint = (set?.color_tint as Tint) ?? "mint";
  const setName = set?.name ?? "My Materials";

  const stats = [
    { icon: Layers, label: t("statPages"), value: doc.page_count || "—" },
    { icon: Hash, label: t("statChunks"), value: chunkCount ?? "—" },
    { icon: AlignLeft, label: t("statSections"), value: outline.length || "—" },
    {
      icon: Clock,
      label: t("statUploaded"),
      value: timeAgo(doc.created_at, time, locale),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/materials"
        className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
      >
        <ChevronLeft className="h-4 w-4" /> {t("title")}
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Avatar tint={tintClass(tint)} className="h-12 w-12">
            <SubjectIcon name="default" className="h-6 w-6 text-ink/75" />
          </Avatar>
          <div>
            <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">
              {doc.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${tintClass(
                  tint
                )}`}
              >
                <SubjectIcon name="default" className="h-3.5 w-3.5" />
                {setName}
              </span>
              {/* The publishing identity is what makes this "the official
                  assistant of this ouvrage" rather than "an AI that read a PDF". */}
              {set?.publisher && (
                <span className="text-[12px] text-muted">
                  {t("publishedBy", { publisher: set.publisher })}
                </span>
              )}
              {set?.edition && (
                <span className="text-[12px] text-muted">{set.edition}</span>
              )}
              {set?.isbn && (
                <span className="font-mono text-[11.5px] text-faint">ISBN {set.isbn}</span>
              )}
              <StatusBadge status={status} />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {ready && (
            <>
              <Link href={`/tutor?set=${doc.study_set_id ?? ""}`}>
                <Button variant="primary">
                  <AudioLines className="h-4 w-4" /> {t("tutorOnThis")}
                </Button>
              </Link>
              <Link href={`/quizzes?set=${doc.study_set_id ?? ""}`}>
                <Button variant="secondary">
                  <ListChecks className="h-4 w-4" /> {t("quizMe")}
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-surface p-4">
            <s.icon className="h-4 w-4 text-faint" />
            <p className="mt-2 text-[20px] font-semibold leading-none">{s.value}</p>
            <p className="mt-1 text-[12px] text-muted">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Body */}
      {ready ? (
        <section className="flex flex-col gap-3">
          <SectionTitle>{t("outlineTitle")}</SectionTitle>
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
            {outline.map((sec, i) => (
              <div
                key={sec.title}
                className={`flex items-center gap-4 px-5 py-3.5 ${
                  i !== outline.length - 1 ? "border-b border-line" : ""
                }`}
              >
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-[12px] font-semibold text-brand">
                  {i + 1}
                </div>
                <span className="flex-1 text-[14px] font-medium">{sec.title}</span>
                <span className="inline-flex items-center gap-1 text-[12px] text-muted">
                  <FileText className="h-3.5 w-3.5" />{" "}
                  {t("pageRef", { page: sec.page })}
                </span>
              </div>
            ))}
            {outline.length === 0 && (
              <p className="px-5 py-8 text-center text-[13px] text-muted">
                {t("outlineUnavailable")}
              </p>
            )}
          </div>
        </section>
      ) : (
        <div className="rounded-[var(--radius-card)] border border-dashed border-line bg-surface-2 px-5 py-10 text-center">
          <p className="text-[14px] font-medium">{t("processingTitle")}</p>
          <p className="mt-1 text-[13px] text-muted">{t("processingHint")}</p>
        </div>
      )}

      {/* Manage */}
      <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-line bg-surface px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[14px] font-medium">{t("manageTitle")}</p>
          <p className="text-[12px] text-muted">{t("manageHint")}</p>
        </div>
        <DocActions docId={doc.id} />
      </div>
    </div>
  );
}
