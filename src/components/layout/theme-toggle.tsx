"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Sun, Moon } from "lucide-react";
import { cn } from "@/lib/utils";

const isDark = () => document.documentElement.classList.contains("dark");

function onThemeChange(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** Theme is persisted in a cookie and applied server-side (see app/layout.tsx). */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations("common");
  const dark = useSyncExternalStore(onThemeChange, isDark, () => false);

  function toggle() {
    const next = !isDark();
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `theme=${next ? "dark" : "light"};path=/;max-age=31536000;samesite=lax`;
  }

  return (
    <button
      onClick={toggle}
      aria-label={t("toggleTheme")}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/10",
        className
      )}
    >
      {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}
