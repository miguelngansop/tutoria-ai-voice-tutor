"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles, AudioLines, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  hasCompletedOnboarding,
  hasWelcomedBack,
  markWelcomedBack,
  track,
} from "@/lib/onboarding";

const SPOTLIGHT_MS = 2500;

/**
 * Dashboard "Quiet Landing" welcome-back strip.
 *
 * Shows EXACTLY ONCE — on the first dashboard visit after the user *completed*
 * the wizard (not skipped) — then self-suppresses forever. It confirms a state
 * the wizard never named ("your tutor already knows your material") and points
 * at one real next action, hardened with a one-shot spotlight ring on the first
 * StudySetCard's Tutor affordance. No scrim, no modal, no DOM measurement.
 *
 * Gating reads two localStorage signals, client-only. SSR renders nothing.
 */
export function WelcomeBack({
  firstName,
  firstSubject,
}: {
  firstName: string;
  firstSubject: string;
}) {
  const t = useTranslations("activation");
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [announce, setAnnounce] = useState("");

  const sectionRef = useRef<HTMLElement>(null);
  const decided = useRef(false); // gate evaluated once per lifetime (StrictMode-safe)
  const willShow = useRef(false);
  const shownRef = useRef(false); // guard track() against the StrictMode double-mount

  useEffect(() => {
    // Evaluate the gate once: completed wizard + not yet welcomed.
    if (!decided.current) {
      decided.current = true;
      willShow.current = hasCompletedOnboarding() && !hasWelcomedBack();
      if (willShow.current) markWelcomedBack(); // pose the one-shot flag immediately
    }
    if (!willShow.current) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Client-only gating: localStorage can't be read during render without an
    // SSR/hydration mismatch, so the show decision lands here, post-mount.
    setReduced(reduce);
    setVisible(true);

    if (!shownRef.current) {
      shownRef.current = true;
      track("orientation_shown");
    }

    // Announce on a LATER tick so the (already-mounted, empty) live region's
    // content changes and is actually read out, not inserted pre-filled.
    const announceId = window.setTimeout(() => {
      setAnnounce(
        `${t("welcomeBack.titleNoName")} ${t("welcomeBack.spotlight", {
          subject: firstSubject,
        })}`
      );
    }, 0);

    // Spotlight ring on the first StudySetCard — skipped entirely under
    // reduced-motion. The null guard is defensive, not a designed
    // "empty dashboard" state (that branch never mounts this).
    let ringId: number | undefined;
    const card = reduce
      ? null
      : document.querySelector<HTMLElement>("[data-studyset-card]");
    const onCardClick = () =>
      track("orientation_cta", { target: "spotlit_card" });
    if (card) {
      card.setAttribute("data-spotlight", "on");
      card.addEventListener("click", onCardClick);
      ringId = window.setTimeout(() => {
        card.removeAttribute("data-spotlight");
        card.removeEventListener("click", onCardClick);
      }, SPOTLIGHT_MS);
    }

    return () => {
      clearTimeout(announceId);
      if (ringId) clearTimeout(ringId);
      if (card) {
        card.removeAttribute("data-spotlight");
        card.removeEventListener("click", onCardClick);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;

  const title = firstName.trim()
    ? t("welcomeBack.title", { name: firstName })
    : t("welcomeBack.titleNoName");

  function dismiss() {
    track("orientation_dismissed");
    setVisible(false);
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby="welcome-back-title"
      onKeyDown={(e) => {
        // Scoped Escape: onKeyDown only fires when focus is inside the section,
        // so it never swallows the global command-palette Escape.
        if (e.key === "Escape") dismiss();
      }}
      className={cn(
        "flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5",
        !reduced && "animate-fade-up"
      )}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink/70">
        <Sparkles className="h-[18px] w-[18px]" />
      </span>

      <div className="min-w-0 flex-1">
        <p id="welcome-back-title" className="text-[14px] font-medium">
          {title}
        </p>
        <p className="mt-0.5 text-[13px] text-muted">{t("welcomeBack.body")}</p>
      </div>

      <div className="flex items-center gap-2">
        <Link
          href="/tutor"
          onClick={() => track("orientation_cta", { target: "session" })}
          className="flex-1 sm:flex-none"
        >
          <Button variant="primary" className="w-full">
            <AudioLines className="h-4 w-4" /> {t("welcomeBack.cta")}
          </Button>
        </Link>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t("welcomeBack.dismissLabel")}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>

      {/* Persistent, dedicated live region — populated a tick after mount. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announce}
      </div>
    </section>
  );
}
