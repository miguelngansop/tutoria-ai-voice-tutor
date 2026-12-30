import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind classes with conditional logic, de-duplicating conflicts. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type TimeAgoT = (key: string, values?: Record<string, string | number>) => string;

/**
 * Relative "x minutes ago" formatting for activity feeds.
 * Pass a translator scoped to the "time" namespace (useTranslations("time")
 * or getTranslations("time")) plus the active locale for the date fallback.
 */
export function timeAgo(date: Date | string, t: TimeAgoT, locale?: string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = Date.now() - d.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return t("justNow");
  if (min < 60) return t("minAgo", { min });
  const hours = Math.round(min / 60);
  if (hours < 24) return t("hoursAgo", { hours });
  const days = Math.round(hours / 24);
  if (days < 7) return t("daysAgo", { days });
  return d.toLocaleDateString(locale, { month: "short", day: "numeric" });
}

export function initials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
