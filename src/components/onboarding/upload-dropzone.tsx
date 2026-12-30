"use client";

import { useEffect, useRef, useState } from "react";
import {
  UploadCloud,
  Check,
  Loader2,
  AlertCircle,
  RotateCcw,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { SAMPLE_DOC } from "@/lib/onboarding";

export interface ReadyDoc {
  title: string;
  pages: number;
  chunks: number;
  seconds: number;
}

type Status =
  | "idle"
  | "uploading"
  | "parsing"
  | "chunking"
  | "indexing"
  | "ready"
  | "failed";

const STAGES: { status: Status; key: string }[] = [
  { status: "uploading", key: "stageUpload" },
  { status: "parsing", key: "stageParse" },
  { status: "chunking", key: "stageChunk" },
  { status: "indexing", key: "stageIndex" },
];

/**
 * Premium upload dropzone with a live ingestion pipeline.
 * In demo mode it replays parse → chunk → index timings; wiring it to
 * `lib/rag/ingest.ts` is the production step. Reusable on /materials too.
 */
export function UploadDropzone({
  sample = false,
  onReady,
}: {
  sample?: boolean;
  onReady: (doc: ReadyDoc) => void;
}) {
  const t = useTranslations("onboarding");
  // When `sample` is set the pipeline starts immediately (initial state below);
  // UploadStep remounts this component via `key` so sample is known at mount.
  const [status, setStatus] = useState<Status>(sample ? "uploading" : "idle");
  const [doc, setDoc] = useState<ReadyDoc | null>(sample ? SAMPLE_DOC : null);
  const [dragging, setDragging] = useState(false);
  const [errorKey, setErrorKey] = useState<"failed" | "wrongType">("failed");
  const inputRef = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  function clearTimers() {
    timers.current.forEach((id) => clearTimeout(id));
    timers.current = [];
  }

  // Stage transitions only — all setState happens in async timer callbacks.
  function schedule(meta: ReadyDoc) {
    clearTimers();
    const at = (fn: () => void, ms: number) =>
      timers.current.push(window.setTimeout(fn, ms));
    at(() => setStatus("parsing"), 800);
    at(() => setStatus("chunking"), 1700);
    at(() => setStatus("indexing"), 2500);
    at(() => {
      setStatus("ready");
      onReady(meta);
    }, 3600);
  }

  function run(meta: ReadyDoc) {
    setDoc(meta);
    setStatus("uploading");
    schedule(meta);
  }

  function handleFile(file: File) {
    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setErrorKey("wrongType");
      setStatus("failed");
      return;
    }
    const pages = Math.min(240, Math.max(8, Math.round(file.size / 45000)));
    run({ title: file.name, pages, chunks: pages * 6, seconds: 8 });
  }

  // Sample fast-path: kick off the example pipeline on mount (timers only).
  useEffect(() => {
    if (sample) schedule(SAMPLE_DOC);
    return () => clearTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Failed ----
  if (status === "failed") {
    return (
      <div className="rounded-[var(--radius-card)] border border-danger/30 bg-danger/[0.04] p-6 text-center">
        <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-danger/10 text-danger">
          <AlertCircle className="h-5 w-5" />
        </div>
        <p className="mt-3 text-[14px] font-medium text-ink">
          {t(`upload.${errorKey}`)}
        </p>
        <button
          onClick={() => setStatus("idle")}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-[13px] font-medium transition-colors hover:bg-surface-2"
        >
          <RotateCcw className="h-4 w-4" /> {t("upload.retry")}
        </button>
      </div>
    );
  }

  // ---- Pipeline (uploading → ready) ----
  if (status !== "idle") {
    const order = STAGES.map((s) => s.status);
    const current = status === "ready" ? STAGES.length : order.indexOf(status);
    const doneCount = status === "ready" ? STAGES.length : current;
    const pct = (doneCount / STAGES.length) * 100;

    return (
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-6">
        <p className="truncate text-[14px] font-medium" title={doc?.title}>
          {doc?.title}
        </p>

        <ul className="mt-4 flex flex-col gap-3" aria-live="polite">
          {STAGES.map((stage, i) => {
            const done = i < current;
            const active = i === current && status !== "ready";
            return (
              <li key={stage.key} className="flex items-center gap-3">
                <span
                  className={cn(
                    "grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-colors",
                    done
                      ? "border-transparent bg-emerald text-white"
                      : active
                        ? "border-amber/40 text-amber"
                        : "border-line text-faint"
                  )}
                >
                  {done ? (
                    <Check className="h-4 w-4" />
                  ) : active ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  )}
                </span>
                <span
                  className={cn(
                    "text-[14px]",
                    done || active ? "text-ink" : "text-faint"
                  )}
                >
                  {t(`upload.${stage.key}`)}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-active">
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-700 ease-out motion-reduce:transition-none"
            style={{ width: `${pct}%` }}
          />
        </div>

        {status === "ready" && doc && (
          <div className="mt-4 flex items-center gap-2 text-[13px] font-medium text-emerald animate-fade-up">
            <Check className="h-4 w-4" />
            {t("upload.ready")}
            <span className="nums ml-auto text-muted">
              {t("upload.readyMetric", {
                pages: doc.pages,
                chunks: doc.chunks,
                seconds: doc.seconds,
              })}
            </span>
          </div>
        )}
      </div>
    );
  }

  // ---- Idle dropzone ----
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handleFile(f);
        }}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed px-6 py-12 text-center transition-colors",
          dragging
            ? "border-brand bg-brand-soft"
            : "border-line-strong bg-surface-2 hover:border-brand/50 hover:bg-brand-soft/50"
        )}
      >
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-surface text-ink/70 shadow-sm">
          <UploadCloud className="h-6 w-6" />
        </span>
        <span className="text-[14px] text-muted">
          {t("upload.drop")}{" "}
          <span className="font-medium text-brand underline underline-offset-2">
            {t("upload.browse")}
          </span>
        </span>
      </button>
    </>
  );
}
