"use client";

import { useState } from "react";
import { Settings2, Check, X, Loader2, Languages } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import {
  type TutorConfig,
  type TutorLocale,
  type TutorTone,
  TUTOR_TONES,
} from "@/lib/tutor";

const LOCALES: TutorLocale[] = ["en-US", "fr-FR", "fr-CA"];
const LOCALE_LABEL: Record<TutorLocale, string> = {
  "en-US": "langEn",
  "fr-FR": "langFrFR",
  "fr-CA": "langFrCA",
};
const TONE_LABEL: Record<TutorTone, string> = {
  socratic: "toneSocratic",
  warm: "toneWarm",
  concise: "toneConcise",
  playful: "tonePlayful",
  rigorous: "toneRigorous",
};

/**
 * Per-classeur tutor editor. Saves the persona (name, language, tone) onto the
 * study_sets row; the next voice/text session adopts it. RLS keeps writes to the
 * user's own sets.
 */
export function TutorConfigDialog({
  set,
  onClose,
  onSaved,
}: {
  set: { id: string; name: string; tutor: TutorConfig };
  onClose: () => void;
  onSaved: (t: TutorConfig) => void;
}) {
  const t = useTranslations("tutor");
  const [name, setName] = useState(set.tutor.name ?? "");
  const [locale, setLocale] = useState<TutorLocale>(set.tutor.locale);
  const [tone, setTone] = useState<TutorTone>(set.tutor.tone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function save() {
    setSaving(true);
    setError(false);
    const supabase = createClient();
    const { error: err } = await supabase
      .from("study_sets")
      .update({
        tutor_name: name.trim() || null,
        tutor_locale: locale,
        tutor_tone: tone,
      })
      .eq("id", set.id);
    setSaving(false);
    if (err) {
      setError(true);
      return;
    }
    onSaved({
      name: name.trim() || null,
      locale,
      tone,
      voiceId: set.tutor.voiceId,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-surface p-6 shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-soft text-brand">
              <Settings2 className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-[15px] font-semibold">{t("configureTutor")}</p>
              <p className="text-[12px] text-muted">
                {t("tutorDialogFor", { set: set.name })}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            title={t("cancel")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">
              {t("tutorNameLabel")}
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tutoria"
              className="h-10 rounded-xl border border-line bg-surface-2 px-3.5 text-[14px] outline-none focus:border-brand"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
              <Languages className="h-3.5 w-3.5" /> {t("tutorLanguageLabel")}
            </span>
            <div className="grid grid-cols-3 gap-2">
              {LOCALES.map((loc) => (
                <button
                  key={loc}
                  onClick={() => setLocale(loc)}
                  className={cn(
                    "flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[12px] font-medium transition-colors",
                    locale === loc
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-line bg-surface-2 text-muted hover:text-ink"
                  )}
                >
                  {locale === loc && <Check className="h-3 w-3 shrink-0" />}
                  {t(LOCALE_LABEL[loc])}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">
              {t("tutorToneLabel")}
            </span>
            <div className="flex flex-wrap gap-2">
              {TUTOR_TONES.map((tn) => (
                <button
                  key={tn}
                  onClick={() => setTone(tn)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                    tone === tn
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-line bg-surface-2 text-muted hover:text-ink"
                  )}
                >
                  {t(TONE_LABEL[tn])}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <p className="mt-4 text-[12px] text-danger">{t("tutorSaveError")}</p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant="brand" onClick={save} disabled={saving}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            {t("save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
