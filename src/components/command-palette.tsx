"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  AudioLines,
  Upload,
  ListChecks,
  Layers,
  TrendingUp,
  FileText,
  BookOpen,
  CornerDownLeft,
  LogOut,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { studySets, documents, quizzes } from "@/lib/mock-data";
import { logout } from "@/lib/auth";

type Item = {
  id: string;
  label: string;
  hint: string;
  icon: React.ElementType;
  href: string;
  group: string;
};

function buildItems(t: ReturnType<typeof useTranslations>): Item[] {
  const actions: Item[] = [
    { id: "a-tutor", label: t("actionTutor"), hint: t("hintAction"), icon: AudioLines, href: "/tutor", group: t("groupActions") },
    { id: "a-upload", label: t("actionUpload"), hint: t("hintAction"), icon: Upload, href: "/materials", group: t("groupActions") },
    { id: "a-quiz", label: t("actionQuiz"), hint: t("hintAction"), icon: ListChecks, href: "/quizzes", group: t("groupActions") },
    { id: "a-cards", label: t("actionCards"), hint: t("hintAction"), icon: Layers, href: "/flashcards", group: t("groupActions") },
    { id: "a-progress", label: t("actionProgress"), hint: t("hintAction"), icon: TrendingUp, href: "/progress", group: t("groupActions") },
    { id: "a-logout", label: t("actionLogout"), hint: t("hintAction"), icon: LogOut, href: "/login", group: t("groupActions") },
  ];
  const subjects: Item[] = studySets.map((s) => ({
    id: `s-${s.id}`,
    label: t("subjectLabel", { name: s.name }),
    hint: t("hintSubject"),
    icon: BookOpen,
    href: `/tutor?set=${s.id}`,
    group: t("groupSubjects"),
  }));
  const docs: Item[] = documents.map((d) => ({
    id: `d-${d.id}`,
    label: d.title,
    hint: d.studySetName,
    icon: FileText,
    href: `/materials/${d.id}`,
    group: t("groupDocuments"),
  }));
  const qz: Item[] = quizzes.map((q) => ({
    id: `q-${q.id}`,
    label: q.title,
    hint: t("hintQuiz"),
    icon: ListChecks,
    href: `/quizzes/${q.id}`,
    group: t("groupQuizzes"),
  }));
  return [...actions, ...subjects, ...docs, ...qz];
}

export function CommandPalette() {
  const t = useTranslations("command");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => buildItems(t), [t]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    function reset() {
      setQuery("");
      setActive(0);
    }
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        reset();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    function onOpen() {
      reset();
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("tutoria:cmdk", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("tutoria:cmdk", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  function go(href: string) {
    setOpen(false);
    if (href === "/login") {
      // The only "/login" entry is Log out — sign out instead of navigating.
      void logout();
      return;
    }
    router.push(href);
  }

  function onListKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      go(results[active].href);
    }
  }

  if (!open) return null;

  // Group results preserving order.
  const groups = results.reduce<Record<string, Item[]>>((acc, it) => {
    (acc[it.group] ??= []).push(it);
    return acc;
  }, {});
  let flatIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-[12vh] backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-pop"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onListKey}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-[18px] w-[18px] text-faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
            placeholder={t("searchPlaceholder")}
            className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-faint"
          />
          <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-faint">esc</kbd>
        </div>

        <div className="scrollbar-thin max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 && (
            <p className="px-3 py-8 text-center text-[13px] text-muted">{t("noMatches")}</p>
          )}
          {Object.entries(groups).map(([group, list]) => (
            <div key={group} className="mb-1">
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-faint">
                {group}
              </p>
              {list.map((it) => {
                flatIndex++;
                const idx = flatIndex;
                return (
                  <button
                    key={it.id}
                    onMouseEnter={() => setActive(idx)}
                    onClick={() => go(it.href)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left",
                      active === idx ? "bg-active" : "hover:bg-surface-2"
                    )}
                  >
                    <it.icon className="h-[18px] w-[18px] shrink-0 text-muted" />
                    <span className="flex-1 truncate text-[14px] font-medium">{it.label}</span>
                    <span className="truncate text-[12px] text-faint">{it.hint}</span>
                    {active === idx && (
                      <CornerDownLeft className="h-3.5 w-3.5 text-faint" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
