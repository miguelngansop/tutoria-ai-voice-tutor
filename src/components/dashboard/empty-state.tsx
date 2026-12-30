import Link from "next/link";
import {
  FolderPlus,
  Upload,
  Sparkles,
  ArrowRight,
  GraduationCap,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

export async function EmptyDashboard() {
  const t = await getTranslations("emptyState");
  const STEPS = [
    {
      id: "subject",
      icon: FolderPlus,
      tint: "bg-mint",
      title: t("step1Title"),
      body: t("step1Body"),
    },
    {
      id: "upload",
      icon: Upload,
      tint: "bg-lavender",
      title: t("step2Title"),
      body: t("step2Body"),
    },
    {
      id: "session",
      icon: Sparkles,
      tint: "bg-cream",
      title: t("step3Title"),
      body: t("step3Body"),
    },
  ];
  return (
    <div className="flex flex-col items-center py-10 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-brand text-white">
        <GraduationCap className="h-8 w-8" />
      </div>
      <h1 className="mt-5 text-[26px] font-semibold tracking-[-0.02em]">
        {t("title")}
      </h1>
      <p className="mt-2 max-w-md text-[15px] text-muted">
        {t("description")}
      </p>

      <div className="mt-9 grid w-full max-w-3xl gap-4 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <div
            key={s.id}
            className="relative rounded-[var(--radius-card)] border border-line bg-surface p-5 text-left"
          >
            <span className="absolute right-4 top-4 text-[13px] font-semibold text-faint">
              {i + 1}
            </span>
            <div className={`grid h-11 w-11 place-items-center rounded-xl ${s.tint}`}>
              <s.icon className="h-5 w-5 text-ink/70" />
            </div>
            <h3 className="mt-4 text-[15px] font-semibold">{s.title}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{s.body}</p>
          </div>
        ))}
      </div>

      {/* Dropzone CTA */}
      <Link
        href="/materials"
        className="group mt-6 flex w-full max-w-3xl flex-col items-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed border-line bg-surface px-6 py-9 transition-colors hover:border-line-strong"
      >
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand text-white transition-transform group-hover:scale-105">
          <Upload className="h-5 w-5" />
        </div>
        <p className="text-[15px] font-medium">{t("dropzoneTitle")}</p>
        <p className="text-[13px] text-muted">{t("dropzoneHint")}</p>
      </Link>

      <Link href="/materials" className="mt-6">
        <Button variant="primary" size="lg">
          {t("cta")} <ArrowRight className="h-4 w-4" />
        </Button>
      </Link>
    </div>
  );
}
