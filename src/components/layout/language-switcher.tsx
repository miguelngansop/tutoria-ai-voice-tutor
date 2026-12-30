"use client";

import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";

const LOCALES = [
  { code: "en", label: "EN" },
  { code: "fr", label: "FR" },
];

function saveLocale(code: string) {
  document.cookie = `locale=${code};path=/;max-age=31536000;samesite=lax`;
  window.location.reload();
}

/** Sets the `locale` cookie and reloads — the server config picks it up. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();

  function set(code: string) {
    if (code !== locale) saveLocale(code);
  }

  return (
    <div className={cn("flex rounded-full border border-line p-0.5", className)}>
      {LOCALES.map((l) => (
        <button
          key={l.code}
          onClick={() => set(l.code)}
          className={cn(
            "rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors",
            locale === l.code
              ? "bg-night text-on-night"
              : "text-muted hover:text-ink"
          )}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
