"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Library,
  AudioLines,
  PenLine,
  ListChecks,
  Layers,
  TrendingUp,
  Settings,
  Upload,
  Sparkles,
  GraduationCap,
  Search,
  Flame,
  LogOut,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { logout } from "@/lib/auth";
import { demoUser } from "@/lib/mock-data";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const NAV = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/materials", key: "materials", icon: Library },
  { href: "/tutor", key: "tutor", icon: AudioLines },
  { href: "/whiteboard", key: "whiteboard", icon: PenLine },
  { href: "/quizzes", key: "quizzes", icon: ListChecks },
  { href: "/flashcards", key: "flashcards", icon: Layers },
  { href: "/progress", key: "progress", icon: TrendingUp },
] as const;

export function Sidebar() {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const c = useTranslations("common");
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  return (
    <aside className="hidden w-[264px] shrink-0 flex-col gap-1 border-r border-line bg-surface px-3 py-4 lg:flex">
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-2 pb-4">
        <div className="grid h-8 w-8 place-items-center rounded-xl bg-brand text-white">
          <GraduationCap className="h-[18px] w-[18px]" />
        </div>
        <span className="text-[17px] font-semibold tracking-[-0.02em]">tutoria</span>
        <span className="rounded-full bg-mint px-2 py-0.5 text-[11px] font-medium text-emerald">
          beta
        </span>
        <ThemeToggle className="ml-auto" />
      </div>

      {/* Command palette trigger */}
      <button
        onClick={() => window.dispatchEvent(new Event("tutoria:cmdk"))}
        className="mb-2 flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2 text-[13px] text-muted transition-colors hover:border-line-strong"
      >
        <Search className="h-4 w-4 text-faint" />
        <span className="flex-1 text-left">{t("search")}</span>
        <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-faint">⌘K</kbd>
      </button>

      {/* Primary nav */}
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ href, key, icon: Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium transition-colors",
                active
                  ? "bg-active text-ink"
                  : "text-muted hover:bg-black/[0.04] hover:text-ink"
              )}
            >
              <Icon
                className={cn(
                  "h-[18px] w-[18px]",
                  active ? "text-ink" : "text-faint group-hover:text-ink"
                )}
              />
              {t(key)}
            </Link>
          );
        })}
      </nav>

      <div className="my-3 h-px bg-line" />

      <Link
        href="/settings"
        className={cn(
          "flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium transition-colors",
          isActive("/settings")
            ? "bg-active text-ink"
            : "text-muted hover:bg-black/[0.04] hover:text-ink"
        )}
      >
        <Settings className="h-[18px] w-[18px] text-faint" />
        {t("settings")}
      </Link>

      {/* Quick actions */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link
          href="/tutor"
          className="flex flex-col gap-2 rounded-2xl border border-line bg-surface-2 p-3 transition-colors hover:border-line-strong"
        >
          <div className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="text-[13px] font-medium leading-tight">{t("newSession")}</span>
        </Link>
        <Link
          href="/materials"
          className="flex flex-col gap-2 rounded-2xl border border-line bg-surface-2 p-3 transition-colors hover:border-line-strong"
        >
          <div className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-white">
            <Upload className="h-4 w-4" />
          </div>
          <span className="text-[13px] font-medium leading-tight">{t("upload")}</span>
        </Link>
      </div>

      {/* User / plan card + sign out */}
      <div className="mt-auto flex flex-col gap-1.5">
        <UserCard />
        <button
          onClick={() => logout()}
          className="flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium text-muted transition-colors hover:bg-danger/[0.08] hover:text-danger"
        >
          <LogOut className="h-[18px] w-[18px]" />
          {c("logout")}
        </button>
      </div>
    </aside>
  );
}

/** Identity + streak only. The sessions counter, plan label and "upgrade"
 *  button that used to live here were a consumer paywall; in V1 the PUBLISHER
 *  is billed per usage and nobody pays inside the app, so a reader must never
 *  see a meter or an upsell. */
function UserCard() {
  const t = useTranslations("common");
  return (
    <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-brand to-[#16271e] p-4 text-white">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[13px] font-medium">{demoUser.name}</p>
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/12 px-2 py-0.5 text-[11px] font-semibold"
          title={t("streak", { days: demoUser.streak })}
        >
          <Flame className="h-3 w-3 text-amber" strokeWidth={2} />
          {demoUser.streak}
        </span>
      </div>
      <p className="mt-2 truncate text-[11px] text-white/60">{demoUser.email}</p>
    </div>
  );
}
