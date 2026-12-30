"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Sparkles,
  RefreshCw,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { PageHeader } from "@/components/layout/page-header";
import { decks, studySets, tintClass } from "@/lib/mock-data";

export default function FlashcardsPage() {
  const t = useTranslations("flashcards");
  const [deckId, setDeckId] = useState(decks[0].id);
  const deck = decks.find((d) => d.id === deckId)!;

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [done, setDone] = useState(false);

  const card = deck.cards[index];
  const total = deck.cards.length;

  function pickDeck(id: string) {
    setDeckId(id);
    setIndex(0);
    setFlipped(false);
    setKnown(0);
    setDone(false);
  }

  function next(gotIt: boolean) {
    if (gotIt) setKnown((k) => k + 1);
    if (index + 1 >= total) {
      setDone(true);
    } else {
      setIndex((i) => i + 1);
      setFlipped(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button variant="brand">
            <Sparkles className="h-4 w-4" /> {t("generateDeck")}
          </Button>
        }
      />

      {/* Deck picker */}
      <div className="flex flex-wrap gap-2">
        {decks.map((d) => (
          <button
            key={d.id}
            onClick={() => pickDeck(d.id)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-colors",
              d.id === deckId
                ? "border-transparent bg-night text-on-night"
                : "border-line bg-surface text-muted hover:text-ink"
            )}
          >
            <span className={cn("grid h-5 w-5 place-items-center rounded-md", tintClass(d.tint))}>
              <SubjectIcon
                name={studySets.find((s) => s.id === d.studySetId)?.icon ?? "default"}
                className="h-3.5 w-3.5 text-ink/70"
              />
            </span>
            {d.title}
            <span className={cn("text-[11px]", d.id === deckId ? "text-on-night/60" : "text-faint")}>
              {d.cards.length}
            </span>
          </button>
        ))}
      </div>

      {/* Review area */}
      <div className="mx-auto w-full max-w-xl">
        {done ? (
          <div className="flex flex-col items-center rounded-[var(--radius-card)] border border-line bg-surface p-10 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-full bg-mint text-emerald">
              <Trophy className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-[20px] font-semibold">{t("deckComplete")}</h2>
            <p className="mt-1 text-[14px] text-muted">
              {t("summary", { known, total, deck: deck.title })}
            </p>
            <div className="mt-5 flex gap-2">
              <Button variant="secondary" onClick={() => pickDeck(deck.id)}>
                <RefreshCw className="h-4 w-4" /> {t("reviewAgain")}
              </Button>
              <Link href={`/tutor?set=${deck.studySetId}`}>
                <Button variant="primary">{t("askTutor")}</Button>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between text-[13px] text-muted">
              <span className="font-medium text-ink">{deck.title}</span>
              <span>{index + 1} / {total}</span>
            </div>
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: `${((index + 1) / total) * 100}%` }}
              />
            </div>

            {/* Flip card */}
            <div className="[perspective:1400px]">
              <button
                onClick={() => setFlipped((f) => !f)}
                className={cn(
                  "relative grid h-72 w-full place-items-center transition-transform duration-500 [transform-style:preserve-3d]",
                  flipped && "[transform:rotateY(180deg)]"
                )}
              >
                {/* Front */}
                <div className={cn("absolute inset-0 grid place-items-center rounded-[var(--radius-card)] border border-line bg-surface p-8 [backface-visibility:hidden]", tintClass(deck.tint))}>
                  <div className="text-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ink/40">{t("question")}</span>
                    <p className="mt-3 text-[20px] font-medium leading-snug text-ink">{card.front}</p>
                    <p className="mt-5 inline-flex items-center gap-1.5 text-[12px] text-ink/50">
                      <RotateCw className="h-3.5 w-3.5" /> {t("tapToFlip")}
                    </p>
                  </div>
                </div>
                {/* Back */}
                <div className="absolute inset-0 grid place-items-center rounded-[var(--radius-card)] border border-line bg-surface p-8 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <div className="text-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald">{t("answer")}</span>
                    <p className="mt-3 text-[17px] leading-relaxed text-ink">{card.back}</p>
                  </div>
                </div>
              </button>
            </div>

            {/* Controls */}
            <div className="mt-5 flex items-center justify-between">
              <Button
                variant="ghost"
                onClick={() => {
                  setIndex((i) => Math.max(0, i - 1));
                  setFlipped(false);
                }}
                disabled={index === 0}
              >
                <ChevronLeft className="h-4 w-4" /> {t("prev")}
              </Button>

              {flipped ? (
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => next(false)}>
                    <X className="h-4 w-4 text-danger" /> {t("again")}
                  </Button>
                  <Button variant="emerald" onClick={() => next(true)}>
                    <Check className="h-4 w-4" /> {t("gotIt")}
                  </Button>
                </div>
              ) : (
                <Button variant="primary" onClick={() => setFlipped(true)}>
                  <RotateCw className="h-4 w-4" /> {t("flip")}
                </Button>
              )}

              <Button
                variant="ghost"
                onClick={() => {
                  if (index + 1 < total) {
                    setIndex((i) => i + 1);
                    setFlipped(false);
                  }
                }}
                disabled={index + 1 >= total}
              >
                {t("next")} <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
