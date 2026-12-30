"use client";

import { useTranslations } from "next-intl";

/** Skeleton shown while an app route segment loads. */
export default function Loading() {
  const t = useTranslations("common");
  return (
    <div className="flex flex-col gap-7" aria-busy="true" aria-label={t("loading")}>
      <div className="flex flex-col gap-2">
        <div className="skeleton h-7 w-52 rounded-lg" />
        <div className="skeleton h-4 w-80 rounded" />
      </div>
      <div className="skeleton h-12 w-full rounded-full" />
      <div className="flex gap-4 overflow-hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton h-44 w-[260px] shrink-0 rounded-[var(--radius-card)]" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="skeleton h-56 rounded-[var(--radius-card)] lg:col-span-2" />
        <div className="skeleton h-56 rounded-[var(--radius-card)]" />
      </div>
    </div>
  );
}
