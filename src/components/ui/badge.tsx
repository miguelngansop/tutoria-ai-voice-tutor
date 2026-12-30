"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { DocStatus } from "@/lib/types";

const STATUS: Record<DocStatus, { dot: string; text: string }> = {
  uploading: { dot: "bg-faint", text: "text-muted" },
  parsing: { dot: "bg-amber", text: "text-amber" },
  indexing: { dot: "bg-amber", text: "text-amber" },
  ready: { dot: "bg-emerald", text: "text-emerald" },
  failed: { dot: "bg-danger", text: "text-danger" },
};

export function StatusBadge({ status }: { status: DocStatus }) {
  const t = useTranslations("docStatus");
  const s = STATUS[status];
  const pulse = status === "parsing" || status === "indexing" || status === "uploading";
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
      <span className={cn("h-2 w-2 rounded-full", s.dot, pulse && "animate-pulse")} />
      <span className={s.text}>{t(status)}</span>
    </span>
  );
}

export function Badge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-surface-2 border border-line px-2.5 py-0.5 text-xs font-medium text-muted",
        className
      )}
    >
      {children}
    </span>
  );
}

const DIFFICULTY: Record<string, string> = {
  easy: "bg-mint text-emerald border-transparent",
  medium: "bg-cream text-amber border-transparent",
  hard: "bg-pink text-danger border-transparent",
};

export function DifficultyBadge({ level }: { level: "easy" | "medium" | "hard" }) {
  const t = useTranslations("quizzes");
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize border",
        DIFFICULTY[level]
      )}
    >
      {t(level)}
    </span>
  );
}
