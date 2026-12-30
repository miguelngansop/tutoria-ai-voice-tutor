"use client";

import { useState } from "react";
import { FolderPlus, Check, X, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { tintClass } from "@/lib/mock-data";
import { SubjectIcon } from "@/components/icons/subject-icon";
import { TINTS, SUBJECT_ICONS } from "@/lib/onboarding";
import type { SubjectKey, Tint } from "@/lib/types";

export interface NewClasseur {
  id: string;
  name: string;
  subject: SubjectKey;
  tint: Tint;
  /** Publishing identity — null on a personal binder, set on an éditeur's title. */
  publisher: string | null;
}

/**
 * Create a classeur (study set): name + discipline (icon) + color. Inserts into
 * study_sets via the browser client (RLS keeps it to the user's own rows).
 */
export function ClasseurDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (c: NewClasseur) => void;
}) {
  const t = useTranslations("materials");
  const [name, setName] = useState("");
  const [subject, setSubject] = useState<SubjectKey>("default");
  const [tint, setTint] = useState<Tint>("mint");
  // Publishing identity. Empty on a personal binder; filled in for an éditeur's
  // title — that is what turns a "classeur" into an ouvrage in the UI.
  const [publisher, setPublisher] = useState("");
  const [isbn, setIsbn] = useState("");
  const [edition, setEdition] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function create() {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(false);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      setError(true);
      return;
    }
    const { data, error: err } = await supabase
      .from("study_sets")
      .insert({
        user_id: user.id,
        name: trimmed,
        subject,
        color_tint: tint,
        publisher: publisher.trim() || null,
        isbn: isbn.trim() || null,
        edition: edition.trim() || null,
      })
      .select("id,name,subject,color_tint,publisher")
      .single();
    setSaving(false);
    if (err || !data) {
      setError(true);
      return;
    }
    onCreated({
      id: data.id,
      name: data.name,
      subject: (data.subject as SubjectKey) ?? "default",
      tint: (data.color_tint as Tint) ?? "mint",
      publisher: data.publisher ?? null,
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
              <FolderPlus className="h-4 w-4" />
            </span>
            <p className="text-[15px] font-semibold">{t("classeurCreate")}</p>
          </div>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            title={t("classeurCancel")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">
              {t("classeurNameLabel")}
            </span>
            <input
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && create()}
              placeholder={t("classeurNamePlaceholder")}
              className="h-10 rounded-xl border border-line bg-surface-2 px-3.5 text-[14px] outline-none focus:border-brand"
            />
          </label>

          <fieldset className="flex flex-col gap-2.5 rounded-xl border border-line p-3.5">
            <legend className="px-1 text-[12px] font-medium text-muted">
              {t("publishingSection")}
            </legend>
            <p className="-mt-1 text-[12px] text-faint">{t("publishingHint")}</p>
            <input
              value={publisher}
              onChange={(e) => setPublisher(e.target.value)}
              placeholder={t("publisherPlaceholder")}
              aria-label={t("publisherLabel")}
              className="h-9 rounded-lg border border-line bg-surface-2 px-3 text-[13px] outline-none focus:border-brand"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={isbn}
                onChange={(e) => setIsbn(e.target.value)}
                placeholder={t("isbnPlaceholder")}
                aria-label={t("isbnLabel")}
                className="h-9 rounded-lg border border-line bg-surface-2 px-3 font-mono text-[13px] outline-none focus:border-brand"
              />
              <input
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                placeholder={t("editionPlaceholder")}
                aria-label={t("editionLabel")}
                className="h-9 rounded-lg border border-line bg-surface-2 px-3 text-[13px] outline-none focus:border-brand"
              />
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">
              {t("classeurDiscipline")}
            </span>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_ICONS.map((s) => (
                <button
                  key={s}
                  onClick={() => setSubject(s)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                    subject === s
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-line bg-surface-2 text-muted hover:text-ink"
                  )}
                >
                  <SubjectIcon name={s} className="h-3.5 w-3.5" /> {t(`disc_${s}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">
              {t("classeurColor")}
            </span>
            <div className="flex flex-wrap gap-2">
              {TINTS.map((tn) => (
                <button
                  key={tn}
                  onClick={() => setTint(tn)}
                  title={tn}
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-full ring-2 ring-offset-2 ring-offset-surface transition",
                    tintClass(tn),
                    tint === tn ? "ring-brand" : "ring-transparent hover:ring-line-strong"
                  )}
                >
                  {tint === tn && <Check className="h-3.5 w-3.5 text-ink/70" />}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <p className="mt-4 text-[12px] text-danger">{t("classeurError")}</p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("classeurCancel")}
          </Button>
          <Button variant="brand" onClick={create} disabled={saving || !name.trim()}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            {t("classeurCreateButton")}
          </Button>
        </div>
      </div>
    </div>
  );
}
