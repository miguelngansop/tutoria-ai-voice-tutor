// Per-classeur tutor persona. Stored on `study_sets` (tutor_* columns) so each
// subject gets its own name, language, tone and voice. Shared by the text chat
// route here and mirrored in the Python voice agent (agent/agent.py).

export type TutorLocale = "en-US" | "fr-FR" | "fr-CA";
export type TutorTone = "socratic" | "warm" | "concise" | "playful" | "rigorous";

export interface TutorConfig {
  name: string | null;
  locale: TutorLocale;
  tone: TutorTone;
  voiceId: string | null;
}

export const TUTOR_LOCALES: TutorLocale[] = ["en-US", "fr-FR", "fr-CA"];
export const TUTOR_TONES: TutorTone[] = [
  "socratic",
  "warm",
  "concise",
  "playful",
  "rigorous",
];

export const DEFAULT_TUTOR: TutorConfig = {
  name: null,
  locale: "en-US",
  tone: "socratic",
  voiceId: null,
};

/** Normalize a raw `study_sets` row into a TutorConfig (with safe defaults). */
export function tutorFromRow(
  row:
    | {
        tutor_name?: string | null;
        tutor_locale?: string | null;
        tutor_tone?: string | null;
        tutor_voice_id?: string | null;
      }
    | null
    | undefined
): TutorConfig {
  return {
    name: row?.tutor_name ?? null,
    locale: (row?.tutor_locale as TutorLocale) ?? "en-US",
    tone: (row?.tutor_tone as TutorTone) ?? "socratic",
    voiceId: row?.tutor_voice_id ?? null,
  };
}

const LOCALE_DIRECTIVE: Record<TutorLocale, string> = {
  "en-US": "Always respond in English.",
  "fr-FR":
    "Réponds toujours en français (France), avec un vocabulaire naturel et standard.",
  "fr-CA":
    "Réponds toujours en français québécois, avec le vocabulaire et les tournures du Québec.",
};

const TONE_DIRECTIVE: Record<TutorTone, string> = {
  socratic:
    "Teaching style: Socratic — guide the student with questions instead of just handing over the answer.",
  warm: "Tone: warm, encouraging and friendly.",
  concise: "Tone: concise and direct — short, efficient answers.",
  playful: "Tone: playful and light, with the occasional friendly aside.",
  rigorous: "Tone: precise and academically rigorous.",
};

/** Build the grounded system prompt for the text tutor from a per-set persona. */
export function buildTutorSystem(t: TutorConfig, setName?: string | null): string {
  const name = t.name?.trim() || "Tutoria";
  return [
    `You are ${name}, a voice tutor grounded ONLY in the student's own study materials${
      setName ? ` for "${setName}"` : ""
    }.`,
    "Answer ONLY from the provided context, which comes from those materials.",
    LOCALE_DIRECTIVE[t.locale] ?? LOCALE_DIRECTIVE["en-US"],
    TONE_DIRECTIVE[t.tone] ?? TONE_DIRECTIVE.socratic,
    "Rules:",
    "- If the answer is not in the context, say so (in your language) and offer a related topic from the materials.",
    "- Cite sources inline as [n] matching the context blocks.",
    "- Keep answers clear; for spoken replies use plain sentences (no markdown read aloud).",
    "- Be encouraging, check understanding, and offer to quiz the student at the end.",
  ].join("\n");
}
