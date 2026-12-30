"use client";

// The "bench": choose the classeur, attach what to explain (an indexed document,
// or a photo/PDF of the exercise — also reachable by typing "/"), add an optional
// ask, and fire the generation. Mirrors the tool-call mental model: the source +
// prompt become one draw_lesson call grounded in the classeur.

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  FileText,
  ImageUp,
  Paperclip,
  X,
  Sparkles,
  Loader2,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Tint } from "@/lib/types";
import type { TutorConfig } from "@/lib/tutor";

export interface StudioSet {
  id: string;
  name: string;
  tint: Tint;
  tutor: TutorConfig;
}

export interface StudioDoc {
  id: string;
  studySetId: string;
  title: string;
}

/** The single thing the board will explain (one source at a time). */
export type Source =
  | { kind: "none" }
  | { kind: "doc"; id: string; title: string }
  | { kind: "media"; name: string; dataUrl: string; isImage: boolean };

const MAX_MEDIA_MB = 20;

export function ExerciseBench({
  sets,
  setId,
  onSetChange,
  docs,
  source,
  onSource,
  prompt,
  onPrompt,
  onGenerate,
  generating,
  error,
}: {
  sets: StudioSet[];
  setId: string;
  onSetChange: (id: string) => void;
  docs: StudioDoc[];
  source: Source;
  onSource: (s: Source) => void;
  prompt: string;
  onPrompt: (v: string) => void;
  onGenerate: () => void;
  generating: boolean;
  error: string | null;
}) {
  const t = useTranslations("whiteboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickFile = (file: File | undefined) => {
    setMenuOpen(false);
    if (!file) return;
    if (file.size > MAX_MEDIA_MB * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () =>
      onSource({
        kind: "media",
        name: file.name,
        dataUrl: String(reader.result),
        isImage: file.type.startsWith("image/"),
      });
    reader.readAsDataURL(file);
  };

  // Typing "/" in the empty prompt opens the attach menu (the slash affordance).
  const onPromptChange = (v: string) => {
    if (v === "/") {
      setMenuOpen(true);
      return;
    }
    onPrompt(v);
  };

  const canGenerate = !generating && (source.kind !== "none" || prompt.trim().length > 0);

  return (
    <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-brand" />
        <h2 className="text-[14px] font-semibold">{t("explainOnBoard")}</h2>
      </div>

      {/* Classeur picker */}
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium uppercase tracking-wide text-faint">
          {t("classeur")}
        </span>
        <div className="relative">
          <select
            value={setId}
            onChange={(e) => onSetChange(e.target.value)}
            className="w-full appearance-none rounded-xl border border-line bg-surface-2 px-3 py-2 pr-9 text-[13px] font-medium text-ink outline-none transition-colors hover:border-line-strong"
          >
            {sets.length === 0 && <option value="">—</option>}
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
        </div>
      </label>

      {/* Attached source */}
      <div className="relative flex flex-col gap-1.5">
        {source.kind === "none" ? (
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-2 px-3 py-2.5 text-[13px] text-muted transition-colors hover:border-brand hover:text-ink"
          >
            <Paperclip className="h-4 w-4" />
            <span className="flex-1 text-left">{t("attachSource")}</span>
            <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-faint">/</kbd>
          </button>
        ) : (
          <SourcePill source={source} onClear={() => onSource({ kind: "none" })} clearLabel={t("removeSource")} />
        )}

        {menuOpen && (
          <AttachMenu
            docs={docs}
            onPickDoc={(d) => {
              onSource({ kind: "doc", id: d.id, title: d.title });
              setMenuOpen(false);
            }}
            onUpload={() => fileRef.current?.click()}
            onClose={() => setMenuOpen(false)}
            labels={{
              documents: t("documentsHeader"),
              upload: t("uploadMedia"),
              empty: t("noReadyDocs"),
            }}
          />
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0])}
        />
      </div>

      {/* The ask */}
      <textarea
        value={prompt}
        onChange={(e) => onPromptChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canGenerate) onGenerate();
        }}
        rows={3}
        placeholder={t("promptPlaceholder")}
        className="scrollbar-thin resize-none rounded-xl border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink outline-none transition-colors placeholder:text-faint focus:border-line-strong"
      />

      {error && <p className="text-[12px] text-danger">{error}</p>}

      <Button variant="brand" onClick={onGenerate} disabled={!canGenerate} className="w-full">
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
  );
}

function SourcePill({
  source,
  onClear,
  clearLabel,
}: {
  source: Extract<Source, { kind: "doc" | "media" }>;
  onClear: () => void;
  clearLabel: string;
}) {
  const isImage = source.kind === "media" && source.isImage;
  const label = source.kind === "doc" ? source.title : source.name;
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-brand-soft px-3 py-2">
      {source.kind === "media" && isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={source.dataUrl} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
      ) : (
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-surface text-brand">
          {source.kind === "doc" ? <FileText className="h-4 w-4" /> : <ImageUp className="h-4 w-4" />}
        </span>
      )}
      <span className="flex-1 truncate text-[13px] font-medium text-ink">{label}</span>
      <button
        onClick={onClear}
        title={clearLabel}
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted hover:bg-black/5 hover:text-ink"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function AttachMenu({
  docs,
  onPickDoc,
  onUpload,
  onClose,
  labels,
}: {
  docs: StudioDoc[];
  onPickDoc: (d: StudioDoc) => void;
  onUpload: () => void;
  onClose: () => void;
  labels: { documents: string; upload: string; empty: string };
}) {
  return (
    <>
      {/* click-away */}
      <div className="fixed inset-0 z-10" onClick={onClose} />
      <div className="absolute left-0 right-0 top-full z-20 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-pop scrollbar-thin">
        <button
          onClick={onUpload}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-ink hover:bg-active"
        >
          <ImageUp className="h-4 w-4 text-brand" /> {labels.upload}
        </button>
        <div className="my-1 h-px bg-line" />
        <p className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide text-faint">
          {labels.documents}
        </p>
        {docs.length === 0 ? (
          <p className="px-2.5 py-2 text-[12px] text-muted">{labels.empty}</p>
        ) : (
          docs.map((d) => (
            <button
              key={d.id}
              onClick={() => onPickDoc(d)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink hover:bg-active"
            >
              <FileText className="h-4 w-4 shrink-0 text-faint" />
              <span className="truncate">{d.title}</span>
            </button>
          ))
        )}
      </div>
    </>
  );
}
