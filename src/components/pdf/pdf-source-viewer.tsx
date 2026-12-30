"use client";

import { useEffect, useMemo, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import { X, Loader2, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";

// Worker is copied to /public at build time (same-origin, no CDN).
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

const norm = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function PdfSourceViewer({
  documentId,
  page,
  docTitle,
  onClose,
}: {
  documentId: string;
  page: number;
  docTitle: string;
  onClose: () => void;
}) {
  const t = useTranslations("materials");
  const [excerpts, setExcerpts] = useState<string[]>([]);
  const [numPages, setNumPages] = useState(0);
  const [current, setCurrent] = useState(page);

  const fileUrl = useMemo(
    () => `/api/documents/pdf?id=${encodeURIComponent(documentId)}`,
    [documentId]
  );

  // The text of the source chunk(s) on this page — used both to highlight in
  // the PDF and to show as a readable excerpt.
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase
        .from("chunks")
        .select("content")
        .eq("document_id", documentId)
        .eq("page", page);
      setExcerpts((data ?? []).map((c) => c.content as string));
    })();
  }, [documentId, page]);

  const needle = useMemo(() => norm(excerpts.join("  ")), [excerpts]);

  // Highlight any text fragment that is part of the source chunk(s).
  const textRenderer = useMemo(
    () =>
      ({ str }: { str: string }) => {
        const s = norm(str);
        return s.length > 3 && needle.includes(s)
          ? `<mark class="pdf-src-hl">${escapeHtml(str)}</mark>`
          : escapeHtml(str);
      },
    [needle]
  );

  // Highlighting only applies on the source page.
  const renderer = current === page ? textRenderer : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-brand" />
            <span className="truncate text-[14px] font-medium">{docTitle}</span>
            <span className="shrink-0 text-[12px] text-faint">
              · {t("pageRef", { page: current })}
            </span>
          </div>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-black/5 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* PDF page */}
          <div className="scrollbar-thin flex flex-1 justify-center overflow-auto bg-surface-2 p-4">
            <Document
              file={fileUrl}
              onLoadSuccess={({ numPages }) => setNumPages(numPages)}
              loading={
                <div className="grid place-items-center py-20 text-muted">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              }
              error={
                <div className="grid place-items-center py-20 text-center text-[13px] text-danger">
                  {t("pdfError")}
                </div>
              }
            >
              <Page
                pageNumber={Math.min(current, numPages || current)}
                width={520}
                customTextRenderer={renderer}
                renderAnnotationLayer={false}
              />
            </Document>
          </div>

          {/* Source excerpt rail */}
          <div className="scrollbar-thin flex max-h-[40vh] flex-col gap-2 overflow-auto border-t border-line p-4 md:max-h-none md:w-72 md:border-l md:border-t-0">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-faint">
              {t("sourceExcerpt")}
            </p>
            {excerpts.length === 0 ? (
              <p className="text-[13px] text-muted">{t("sourceExcerptEmpty")}</p>
            ) : (
              excerpts.map((ex, i) => (
                <p
                  key={i}
                  className="rounded-xl bg-brand-soft/60 px-3 py-2 text-[13px] leading-relaxed text-ink"
                >
                  {ex}
                </p>
              ))
            )}
            {numPages > 1 && (
              <div className="mt-auto flex items-center justify-between pt-2">
                <button
                  onClick={() => setCurrent((p) => Math.max(1, p - 1))}
                  disabled={current <= 1}
                  className="grid h-8 w-8 place-items-center rounded-full border border-line text-muted hover:bg-surface-2 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-[12px] text-muted">
                  {current} / {numPages}
                </span>
                <button
                  onClick={() => setCurrent((p) => Math.min(numPages, p + 1))}
                  disabled={current >= numPages}
                  className="grid h-8 w-8 place-items-center rounded-full border border-line text-muted hover:bg-surface-2 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
