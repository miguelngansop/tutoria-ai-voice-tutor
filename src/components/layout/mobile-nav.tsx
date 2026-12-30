"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Library,
  AudioLines,
  PenLine,
  ListChecks,
  TrendingUp,
  GraduationCap,
  Search,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const MOBILE_NAV = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/materials", key: "materials", icon: Library },
  { href: "/tutor", key: "tutor", icon: AudioLines },
  { href: "/whiteboard", key: "whiteboard", icon: PenLine },
  { href: "/quizzes", key: "quizzes", icon: ListChecks },
  { href: "/progress", key: "progress", icon: TrendingUp },
] as const;

export function MobileTopBar() {
  const t = useTranslations("common");
  return (
    <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 lg:hidden">
      <Link href="/dashboard" className="flex items-center gap-2">
        <div className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white">
          <GraduationCap className="h-4 w-4" />
        </div>
        <span className="text-[15px] font-semibold tracking-[-0.02em]">tutoria</span>
      </Link>
      <div className="flex items-center gap-1">
        <button
          onClick={() => window.dispatchEvent(new Event("tutoria:cmdk"))}
          aria-label={t("search")}
          className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-black/5"
        >
          <Search className="h-[18px] w-[18px]" />
        </button>
        <ThemeToggle />
      </div>
    </header>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      {MOBILE_NAV.map(({ href, key, icon: Icon }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
              active ? "text-ink" : "text-faint"
            )}
          >
            <Icon className={cn("h-[20px] w-[20px]", active && "text-brand")} />
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}
