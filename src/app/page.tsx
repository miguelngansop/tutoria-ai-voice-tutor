"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  GraduationCap,
  FileText,
  AudioLines,
  ScreenShare,
  ListChecks,
  Layers,
  ArrowRight,
  Check,
  Sparkles,
  Minus,
  Plus,
  LayoutDashboard,
  Library,
  TrendingUp,
  Search,
  Flame,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MicOrb } from "@/components/tutor/mic-orb";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { ProgressRing } from "@/components/ui/progress-ring";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Reveal } from "@/components/landing/reveal";
import { Pipeline } from "@/components/landing/pipeline";
import { HeroVideo } from "@/components/landing/hero-video";
import { studySets, tintClass, demoUser } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

export default function Landing() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-canvas text-ink">
      {/* Subtle dot-grid backdrop behind the hero — fades out below the fold. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, var(--color-line-strong) 1px, transparent 0)",
          backgroundSize: "24px 24px",
          maskImage: "radial-gradient(115% 100% at 50% 0%, #000 45%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(115% 100% at 50% 0%, #000 45%, transparent 100%)",
        }}
      />
      <SiteNav />
      <Hero />
      <ProductPreview />
      <Reveal><SocialProof /></Reveal>
      <Pipeline />
      <Reveal><Surfaces /></Reveal>
      <Reveal><Pricing /></Reveal>
      <Reveal><Faq /></Reveal>
      <Reveal><FinalCta /></Reveal>
      <SiteFooter />
    </div>
  );
}

/* ── 1. Nav ─────────────────────────────────────────────────────────────── */
function SiteNav() {
  const t = useTranslations("landing");
  const c = useTranslations("common");
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-xl bg-brand text-white">
            <GraduationCap className="h-[18px] w-[18px]" />
          </div>
          <span className="text-[17px] font-semibold tracking-[-0.02em]">tutoria</span>
        </Link>
        <nav className="hidden items-center gap-7 text-[14px] text-muted md:flex">
          <a href="#how" className="hover:text-ink">{t("navHow")}</a>
          <a href="#surfaces" className="hover:text-ink">{t("navFeatures")}</a>
          <a href="#pricing" className="hover:text-ink">{t("navPricing")}</a>
          <a href="#faq" className="hover:text-ink">{t("navFaq")}</a>
        </nav>
        <div className="flex items-center gap-2.5">
          <LanguageSwitcher />
          <Link href="/login" className="hidden text-[14px] font-medium text-muted hover:text-ink sm:block">
            {c("logIn")}
          </Link>
          <Link href="/dashboard">
            <Button variant="primary" size="sm">{c("getStarted")}</Button>
          </Link>
        </div>
      </div>
    </header>
  );
}

/* ── 2. Hero ────────────────────────────────────────────────────────────── */
function Hero() {
  const t = useTranslations("landing");
  const chips = [
    { icon: AudioLines, label: t("chipVoice") },
    { icon: ScreenShare, label: t("chipScreen") },
    { icon: ListChecks, label: t("chipQuiz") },
    { icon: Layers, label: t("chipCards") },
  ];
  return (
    <section className="relative isolate mx-auto grid max-w-[1180px] items-center gap-12 px-6 py-16 lg:grid-cols-2 lg:py-24">
      <HeroVideo />
      <div className="animate-fade-up">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-medium text-muted">
          <Sparkles className="h-3.5 w-3.5 text-emerald" /> {t("heroBadge")}
        </span>
        <h1 className="mt-5 text-[44px] font-normal leading-[1.04] tracking-[-0.03em] sm:text-[60px]">
          {t("heroTitleA")}
          <br />
          {t("heroTitleB")} <span className="text-brand">{t("heroTitleAccent")}</span>
        </h1>
        <p className="mt-5 max-w-md text-[17px] leading-relaxed text-muted">{t("heroSub")}</p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link href="/dashboard">
            <Button variant="primary" size="lg">
              {t("ctaPrimary")} <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <a href="#how">
            <Button variant="secondary" size="lg">{t("ctaSecondary")}</Button>
          </a>
        </div>
        <p className="mt-4 text-[13px] text-faint">{t("noCard")}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {chips.map((ch) => (
            <span key={ch.label} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] font-medium text-muted">
              <ch.icon className="h-3.5 w-3.5 text-brand" /> {ch.label}
            </span>
          ))}
        </div>
      </div>

      {/* mic-orb product mock */}
      <div className="relative">
        <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-mint/60 to-lavender/60 blur-2xl" />
        <div className="rounded-[var(--radius-card)] border border-line bg-surface p-6 shadow-float">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full bg-mint px-2.5 py-1 text-[12px] font-medium text-emerald">
              <span className="h-2 w-2 rounded-full bg-emerald animate-ts-pulse" /> Live · 38 ms
            </span>
            <span className="text-[12px] text-faint">{t("mockChapter")}</span>
          </div>
          <div className="grid place-items-center py-6">
            <MicOrb state="speaking" />
          </div>
          <div className="rounded-2xl border border-line bg-surface-2 p-3 text-[13px] leading-relaxed text-ink">
            “{t("mockQuote")}”
            <div className="mt-2 flex gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
                <FileText className="h-3 w-3" /> p.214
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── 3. Product preview — a faithful, scaled render of the real /dashboard
      (same components, same mock data) inside a browser frame. ───────────── */
const PREVIEW_NAV = [
  { key: "dashboard", icon: LayoutDashboard },
  { key: "materials", icon: Library },
  { key: "tutor", icon: AudioLines },
  { key: "quizzes", icon: ListChecks },
  { key: "flashcards", icon: Layers },
  { key: "progress", icon: TrendingUp },
] as const;

function ProductPreview() {
  const t = useTranslations("landing");
  const s = useTranslations("studySet");
  const nav = useTranslations("nav");
  const d = useTranslations("dashboard");
  const c = useTranslations("common");
  const sets = studySets.slice(0, 4);
  const firstName = demoUser.name.split(" ")[0].replace(/-.*/, "");

  return (
    <section className="mx-auto max-w-[1180px] px-6 pb-8">
      <div className="relative">
        <div className="absolute inset-x-10 -top-6 -z-10 h-40 rounded-[3rem] bg-gradient-to-br from-mint/50 to-sky/50 blur-3xl" />
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-float">
          {/* browser chrome */}
          <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="ml-3 rounded-md bg-surface px-3 py-1 text-[11px] text-faint">tutoria/dashboard</span>
          </div>

          <div className="flex">
            {/* sidebar — faithful to components/layout/sidebar.tsx */}
            <aside className="hidden w-[236px] shrink-0 flex-col border-r border-line bg-surface p-3 md:flex">
              <div className="flex items-center gap-2 px-1.5 pb-3">
                <div className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <span className="text-[14px] font-semibold tracking-[-0.02em]">tutoria</span>
                <span className="rounded-full bg-mint px-1.5 py-0.5 text-[10px] font-medium text-emerald">beta</span>
              </div>
              <div className="mb-2 flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-[12px] text-faint">
                <Search className="h-3.5 w-3.5" />
                <span className="flex-1 text-left">{nav("search")}</span>
                <kbd className="rounded border border-line px-1 py-px text-[10px]">⌘K</kbd>
              </div>
              <nav className="flex flex-col gap-0.5">
                {PREVIEW_NAV.map(({ key, icon: Icon }, i) => (
                  <div
                    key={key}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium",
                      i === 0 ? "bg-active text-ink" : "text-muted"
                    )}
                  >
                    <Icon className={cn("h-[17px] w-[17px]", i === 0 ? "text-ink" : "text-faint")} />
                    {nav(key)}
                  </div>
                ))}
              </nav>
              {/* user / plan card */}
              <div className="mt-auto overflow-hidden rounded-xl bg-gradient-to-br from-brand to-[#16271e] p-3 text-white">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[12px] font-medium">{demoUser.name}</p>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold">
                    <Flame className="h-2.5 w-2.5 text-amber" strokeWidth={2} /> {demoUser.streak}
                  </span>
                </div>
                {/* No sessions meter, no plan: in V1 the publisher is billed per
                    usage and nobody pays inside the app — the preview must not
                    show a paywall the product does not have. */}
                <p className="mt-2 truncate text-[10px] text-white/60">{demoUser.email}</p>
              </div>
            </aside>

            {/* main */}
            <div className="min-w-0 flex-1 p-5">
              {/* header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-[18px] font-semibold tracking-[-0.02em]">{d("welcome", { name: firstName })}</h3>
                  <p className="mt-0.5 text-[12.5px] text-muted">{d("subtitle")}</p>
                </div>
                <div className="hidden items-center gap-2 sm:flex">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-ink">
                    <Upload className="h-3.5 w-3.5" /> {c("uploadMaterial")}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-night px-3 py-1.5 text-[12px] font-medium text-on-night">
                    <Sparkles className="h-3.5 w-3.5" /> {c("startSession")}
                  </span>
                </div>
              </div>

              {/* continue studying */}
              <div className="mt-5 flex items-center justify-between">
                <span className="text-[13px] font-semibold tracking-[-0.01em]">{d("continueStudying")}</span>
                <span className="flex items-center gap-1 text-[12px] font-medium text-muted">
                  {d("viewAll")} <ArrowRight className="h-3 w-3" />
                </span>
              </div>
              <div className="scrollbar-none mt-3 flex gap-3 overflow-x-auto pb-1">
                {sets.map((set, i) => (
                  <div
                    key={set.id}
                    style={{ animationDelay: `${i * 90}ms` }}
                    className={cn(
                      "animate-row-in flex w-[228px] shrink-0 flex-col justify-between rounded-2xl border border-black/[0.04] p-4",
                      tintClass(set.tint)
                    )}
                  >
                    <div className="flex items-start justify-between">
                      <div className="grid h-10 w-10 place-items-center rounded-xl bg-surface/80 text-ink/70 shadow-sm">
                        <SubjectIcon name={set.icon} className="h-5 w-5" />
                      </div>
                      <ProgressRing value={set.indexedPct} size={40} stroke={4} />
                    </div>
                    <div className="mt-4">
                      <h4 className="truncate text-[13.5px] font-semibold leading-snug tracking-[-0.01em]">{set.name}</h4>
                      <p className="mt-1 flex items-center gap-1.5 text-[12px] text-ink/55">
                        <FileText className="h-3 w-3" />
                        {s("docCount", { count: set.docCount })}
                        {set.indexedPct < 100 && <span className="text-amber"> {s("indexing")}</span>}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center gap-1.5">
                      <span className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-night px-2.5 py-1.5 text-[12px] font-medium text-on-night">
                        <AudioLines className="h-3 w-3" /> {s("tutor")}
                      </span>
                      <span className="inline-flex items-center justify-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1.5 text-[12px] font-medium text-ink">
                        <ListChecks className="h-3 w-3" /> {s("quiz")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="mt-4 text-center text-[13px] text-muted">{t("previewCaption")}</p>
    </section>
  );
}

/* ── 4. Social proof / trust ────────────────────────────────────────────── */
function SocialProof() {
  const t = useTranslations("landing");
  const stats = [
    { v: t("stat1Value"), l: t("stat1Label") },
    { v: t("stat2Value"), l: t("stat2Label") },
    { v: t("stat3Value"), l: t("stat3Label") },
    { v: t("stat4Value"), l: t("stat4Label") },
  ];
  const trust = [t("trust1"), t("trust2"), t("trust3"), t("trust4")];
  return (
    <section className="border-y border-line bg-surface-2">
      <div className="mx-auto max-w-[1180px] px-6 py-14 text-center">
        <h2 className="text-[24px] font-normal tracking-[-0.025em]">{t("socialTitle")}</h2>
        <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.l}>
              <div className="nums text-[36px] font-semibold leading-none tracking-[-0.03em] sm:text-[44px]">
                {s.v}
              </div>
              <div className="mt-2 text-[13px] text-muted">{s.l}</div>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-muted">
          {trust.map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald" /> {s}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 5. Pipeline (interactive stepper + live console) lives in
      components/landing/pipeline.tsx ─────────────────────────────────────── */

/* ── 6. Surfaces ────────────────────────────────────────────────────────── */
function Surfaces() {
  const t = useTranslations("landing");
  const cards = [
    { icon: AudioLines, tint: "bg-mint", title: t("s1Title"), desc: t("s1Desc") },
    { icon: ScreenShare, tint: "bg-sky", title: t("s2Title"), desc: t("s2Desc") },
    { icon: ListChecks, tint: "bg-cream", title: t("s3Title"), desc: t("s3Desc") },
    { icon: Layers, tint: "bg-lavender", title: t("s4Title"), desc: t("s4Desc") },
  ];
  return (
    <section id="surfaces" className="border-y border-line bg-surface-2">
      <div className="mx-auto max-w-[1180px] px-6 py-20">
        <div className="mx-auto max-w-xl text-center">
          <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand">{t("surfacesEyebrow")}</span>
          <h2 className="mt-3 text-[32px] font-normal tracking-[-0.025em] sm:text-[38px]">{t("surfacesTitle")}</h2>
          <p className="mt-3 text-[16px] text-muted">{t("surfacesSub")}</p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((cd) => (
            <div key={cd.title} className="rounded-[var(--radius-card)] border border-line bg-surface p-5 transition-transform duration-200 ease-out hover:-translate-y-1 hover:shadow-ring motion-reduce:hover:translate-y-0">
              <div className={cn("grid h-11 w-11 place-items-center rounded-xl", cd.tint)}>
                <cd.icon className="h-5 w-5 text-ink/70" />
              </div>
              <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.01em]">{cd.title}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">{cd.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 7. Pricing ─────────────────────────────────────────────────────────── */
function Pricing() {
  const t = useTranslations("landing");
  const tiers = [
    { name: t("tierFreeName"), price: t("tierFreePrice"), tag: t("tierFreeTag"), alloc: t("tierFreeAlloc"), cta: t("tierFreeCta"), popular: false, features: [t("tierFreeFeat1"), t("tierFreeFeat2"), t("tierFreeFeat3")] },
    { name: t("tierStudentName"), price: t("tierStudentPrice"), tag: t("tierStudentTag"), alloc: t("tierStudentAlloc"), cta: t("tierStudentCta"), popular: true, features: [t("tierStudentFeat1"), t("tierStudentFeat2"), t("tierStudentFeat3")] },
    { name: t("tierProName"), price: t("tierProPrice"), tag: t("tierProTag"), alloc: t("tierProAlloc"), cta: t("tierProCta"), popular: false, features: [t("tierProFeat1"), t("tierProFeat2"), t("tierProFeat3")] },
  ];
  return (
    <section id="pricing" className="mx-auto max-w-[1180px] px-6 py-20">
      <div className="mx-auto max-w-xl text-center">
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand">{t("pricingEyebrow")}</span>
        <h2 className="mt-3 text-[32px] font-normal tracking-[-0.025em] sm:text-[38px]">{t("pricingTitle")}</h2>
        <p className="mt-3 text-[16px] text-muted">{t("pricingSub")}</p>
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-3">
        {tiers.map((tier) => (
          <div
            key={tier.name}
            className={cn(
              "relative flex flex-col rounded-[var(--radius-card)] border bg-surface p-6",
              tier.popular ? "border-brand shadow-pop" : "border-line"
            )}
          >
            {tier.popular && (
              <span className="absolute -top-3 left-6 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {t("popular")}
              </span>
            )}
            <p className="text-[15px] font-semibold">{tier.name}</p>
            <p className="mt-1 text-[13px] text-muted">{tier.tag}</p>
            {/* Un engagement, pas un montant mensuel : le modèle se cale sur le
                tirage et le catalogue, qui se négocient titre par titre. */}
            <div className="mt-4">
              <span className="text-[26px] font-semibold tracking-[-0.02em]">{tier.price}</span>
            </div>
            <p className="mt-3 text-[13px] text-muted">{tier.alloc}</p>
            <ul className="mt-5 flex flex-col gap-2.5 border-t border-line pt-5">
              {tier.features.map((f) => (
                <li key={f} className="flex items-center gap-2 text-[13px] text-ink/80">
                  <Check className="h-4 w-4 shrink-0 text-emerald" /> {f}
                </li>
              ))}
            </ul>
            <Link href="/dashboard" className="mt-auto pt-6">
              <Button variant={tier.popular ? "primary" : "secondary"} className="w-full">
                {tier.cta}
              </Button>
            </Link>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-muted">
        {[t("priceNote1"), t("priceNote2"), t("priceNote3")].map((n) => (
          <span key={n} className="inline-flex items-center gap-1.5">
            <Check className="h-3.5 w-3.5 text-emerald" /> {n}
          </span>
        ))}
      </div>
    </section>
  );
}

/* ── 8. FAQ ─────────────────────────────────────────────────────────────── */
function Faq() {
  const t = useTranslations("landing");
  const items = [
    { q: t("faqQ1"), a: t("faqA1") },
    { q: t("faqQ2"), a: t("faqA2") },
    { q: t("faqQ3"), a: t("faqA3") },
    { q: t("faqQ4"), a: t("faqA4") },
    { q: t("faqQ5"), a: t("faqA5") },
    { q: t("faqQ6"), a: t("faqA6") },
  ];
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="border-t border-line bg-surface-2">
      <div className="mx-auto max-w-[760px] px-6 py-20">
        <div className="text-center">
          <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand">{t("faqEyebrow")}</span>
          <h2 className="mt-3 text-[32px] font-normal tracking-[-0.025em] sm:text-[38px]">{t("faqTitle")}</h2>
          <p className="mt-3 text-[16px] text-muted">{t("faqSub")}</p>
        </div>
        <div className="mt-10 flex flex-col gap-2.5">
          {items.map((it, i) => {
            const isOpen = open === i;
            return (
              <div key={it.q} className="overflow-hidden rounded-2xl border border-line bg-surface">
                <button
                  onClick={() => setOpen(isOpen ? null : i)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <span className="text-[15px] font-medium">{it.q}</span>
                  {isOpen ? (
                    <Minus className="h-4 w-4 shrink-0 text-muted" />
                  ) : (
                    <Plus className="h-4 w-4 shrink-0 text-muted" />
                  )}
                </button>
                {isOpen && (
                  <p className="px-5 pb-4 text-[14px] leading-relaxed text-muted">{it.a}</p>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-6 text-center text-[13px] text-faint">{t("faqNote")}</p>
      </div>
    </section>
  );
}

/* ── 9. Final CTA ───────────────────────────────────────────────────────── */
function FinalCta() {
  const t = useTranslations("landing");
  return (
    <section className="mx-auto max-w-[1180px] px-6 py-20">
      <div className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand to-[#16271e] px-8 py-14 text-center text-white">
        <h2 className="mx-auto max-w-xl text-[32px] font-normal leading-tight tracking-[-0.025em] sm:text-[38px]">
          {t("finalTitle")}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-[15px] text-white/70">{t("finalSub")}</p>
        <Link href="/dashboard" className="mt-7 inline-block">
          <button className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-brand transition hover:bg-white/90">
            {t("finalCta")} <ArrowRight className="h-4 w-4" />
          </button>
        </Link>
      </div>
    </section>
  );
}

/* ── 10. Footer ─────────────────────────────────────────────────────────── */
function SiteFooter() {
  const t = useTranslations("landing");
  const c = useTranslations("common");
  const cols = [
    { head: t("footerProduct"), links: [t("navFeatures"), t("navPricing"), t("navFaq"), c("getStarted")] },
    { head: t("footerSurfaces"), links: [t("chipVoice"), t("chipScreen"), t("chipQuiz"), t("chipCards")] },
    { head: t("footerCompany"), links: ["About", "Blog", "Changelog"] },
    { head: t("footerLegal"), links: ["Privacy", "Terms"] },
  ];
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-[1180px] gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-1">
          <div className="flex items-center gap-2">
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white">
              <GraduationCap className="h-4 w-4" />
            </div>
            <span className="text-[15px] font-semibold">tutoria</span>
          </div>
          <p className="mt-3 max-w-[200px] text-[13px] text-muted">{t("footerTagline")}</p>
          <div className="mt-4">
            <LanguageSwitcher />
          </div>
        </div>
        {cols.map((col) => (
          <div key={col.head}>
            <p className="text-[13px] font-semibold">{col.head}</p>
            <ul className="mt-3 flex flex-col gap-2 text-[13px] text-muted">
              {col.links.map((l) => (
                <li key={l}>
                  <a href="#" className="hover:text-ink">{l}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto max-w-[1180px] px-6 py-5 text-[12px] text-faint">{t("footerRights")}</div>
      </div>
    </footer>
  );
}
