"use client";

import { useState } from "react";
import { logout } from "@/lib/auth";
import { useTranslations } from "next-intl";
import { Check, Sparkles, ShieldCheck, Moon, Globe, LogOut } from "lucide-react";
import { SectionTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { demoUser } from "@/lib/mock-data";

const VOICES = [
  { id: "aria", key: "voiceAria" },
  { id: "sol", key: "voiceSol" },
  { id: "max", key: "voiceMax" },
  { id: "noor", key: "voiceNoor" },
] as const;
const PERSONAS = [
  { id: "socratic", key: "personaSocratic" },
  { id: "direct", key: "personaDirect" },
  { id: "encouraging", key: "personaEncouraging" },
] as const;
const MODELS = ["Claude Sonnet 4.6", "Claude Opus 4.8"];

export default function SettingsPage() {
  const [voice, setVoice] = useState<string>(VOICES[0].id);
  const [persona, setPersona] = useState<string>(PERSONAS[0].id);
  const [model, setModel] = useState(MODELS[0]);
  const [grounded, setGrounded] = useState(true);
  const t = useTranslations("settings");
  const c = useTranslations("common");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      {/* Profile */}
      <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <SectionTitle>{t("profile")}</SectionTitle>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("fullName")}>
            <input
              defaultValue={demoUser.name}
              className="h-10 rounded-xl border border-line bg-surface px-3 text-[14px] outline-none focus:border-brand"
            />
          </Field>
          <Field label={t("email")}>
            <input
              defaultValue={demoUser.email}
              className="h-10 rounded-xl border border-line bg-surface-2 px-3 text-[14px] text-muted outline-none"
              readOnly
            />
          </Field>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
          <p className="text-[13px] text-muted">{t("logoutHint")}</p>
          <Button variant="secondary" onClick={() => logout()}>
            <LogOut className="h-4 w-4" /> {c("logout")}
          </Button>
        </div>
      </section>

      {/* Appearance */}
      <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <SectionTitle>{t("appearance")}</SectionTitle>
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-line bg-surface-2 p-4">
          <div className="flex items-start gap-3">
            <Moon className="mt-0.5 h-5 w-5 text-brand" />
            <div>
              <p className="text-[14px] font-medium">{t("darkMode")}</p>
              <p className="text-[12px] text-muted">{t("darkModeHint")}</p>
            </div>
          </div>
          <ThemeToggle className="h-9 w-9 border border-line" />
        </div>
        <div className="mt-3 flex items-center justify-between rounded-2xl border border-line bg-surface-2 p-4">
          <div className="flex items-start gap-3">
            <Globe className="mt-0.5 h-5 w-5 text-brand" />
            <div>
              <p className="text-[14px] font-medium">{c("language")}</p>
              <p className="text-[12px] text-muted">{t("languageHint")}</p>
            </div>
          </div>
          <LanguageSwitcher />
        </div>
      </section>

      {/* Tutor */}
      <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand" />
          <SectionTitle>{t("voiceStyleTitle")}</SectionTitle>
        </div>

        <div className="mt-4 flex flex-col gap-5">
          <Field label={t("tutorVoice")}>
            <div className="flex flex-wrap gap-2">
              {VOICES.map((v) => (
                <button
                  key={v.id}
                  onClick={() => setVoice(v.id)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                    voice === v.id
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-line text-muted hover:text-ink"
                  )}
                >
                  {t(v.key)}
                </button>
              ))}
            </div>
          </Field>

          <Field label={t("persona")}>
            <div className="flex w-full flex-wrap gap-1 rounded-xl border border-line p-0.5 sm:w-fit sm:flex-nowrap sm:gap-0">
              {PERSONAS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPersona(p.id)}
                  className={cn(
                    "flex-1 rounded-lg px-4 py-1.5 text-[13px] font-medium transition-colors sm:flex-initial",
                    persona === p.id ? "bg-night text-on-night" : "text-muted hover:text-ink"
                  )}
                >
                  {t(p.key)}
                </button>
              ))}
            </div>
          </Field>

          <Field label={t("model")}>
            <div className="flex w-full flex-wrap gap-1 rounded-xl border border-line p-0.5 sm:w-fit sm:flex-nowrap sm:gap-0">
              {MODELS.map((m) => (
                <button
                  key={m}
                  onClick={() => setModel(m)}
                  className={cn(
                    "flex-1 rounded-lg px-4 py-1.5 text-[13px] font-medium transition-colors sm:flex-initial",
                    model === m ? "bg-night text-on-night" : "text-muted hover:text-ink"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </Field>

          {/* Grounding toggle */}
          <div className="flex items-center justify-between rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald" />
              <div>
                <p className="text-[14px] font-medium">{t("groundedTitle")}</p>
                <p className="text-[12px] text-muted">{t("groundedHint")}</p>
              </div>
            </div>
            <button
              onClick={() => setGrounded((g) => !g)}
              className={cn(
                "relative h-6 w-11 shrink-0 rounded-full transition-colors",
                grounded ? "bg-emerald" : "bg-line-strong"
              )}
            >
              <span
                className={cn(
                  "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all",
                  grounded ? "left-[22px]" : "left-0.5"
                )}
              />
            </button>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <Button variant="primary">
            <Check className="h-4 w-4" /> {t("save")}
          </Button>
        </div>
      </section>

      {/* Plan */}
      <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <SectionTitle>{t("plan")}</SectionTitle>
        {/* V1: usage is billed to the PUBLISHER of each title; the reader pays
            nothing here. No meter, no upsell — just the fact. */}
        <p className="mt-3 text-[14px] text-muted">{t("planV1")}</p>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] font-medium text-muted">{label}</span>
      {children}
    </div>
  );
}
