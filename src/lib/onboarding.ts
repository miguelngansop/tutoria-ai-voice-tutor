// Client-side onboarding state + constants. Persistence
// and telemetry. In production these flags live on the Supabase `profiles`
// row; here we persist to localStorage so the whole flow works in demo mode.

import type { SubjectKey, Tint } from "@/lib/types";

export type OnboardingStep =
  | "welcome"
  | "goal"
  | "subject"
  | "upload"
  | "ask"
  | "done";

/** Ordered steps — drives the progress bar and back/next navigation. */
export const STEPS: OnboardingStep[] = [
  "welcome",
  "goal",
  "subject",
  "upload",
  "ask",
  "done",
];

export type Goal = "exam" | "understand" | "daily" | "curious";

export interface SubjectDraft {
  name: string;
  tint: Tint;
  icon: SubjectKey;
}

/** Tint swatches offered in the subject picker (the 6 design-system pastels). */
export const TINTS: Tint[] = [
  "mint",
  "lavender",
  "sky",
  "cream",
  "pink",
  "peach",
];

/** Subject icons offered in the picker (maps to SubjectIcon). */
export const SUBJECT_ICONS: SubjectKey[] = [
  "biology",
  "calculus",
  "history",
  "cs",
  "chemistry",
  "default",
];

/** The example document loaded by the "try with a sample" fast-path. */
export const SAMPLE_DOC = {
  title: "Textbook Ch.7 — Cellular Respiration.pdf",
  pages: 58,
  chunks: 341,
  seconds: 8,
};

/** Grounded citations shown alongside the first answer (ETC → ATP). */
export const SAMPLE_CITATIONS = [
  { page: 41 },
  { page: 28 },
];

// ---- Persistence -----------------------------------------------------------

const STATE_KEY = "tutoria.onboarding";
const DONE_KEY = "tutoria.onboarded";
export const COMPLETED_KEY = "tutoria.onboardingCompleted";
export const WELCOMED_KEY = "tutoria.welcomedBack";

export interface OnboardingState {
  step?: OnboardingStep;
  goal?: Goal;
  subject?: SubjectDraft;
}

export function loadState(): OnboardingState {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY) || "{}") as OnboardingState;
  } catch {
    return {};
  }
}

/** Merge-persist progress so a returning user resumes at the exact step. */
export function saveState(patch: OnboardingState) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STATE_KEY, JSON.stringify({ ...loadState(), ...patch }));
}

/** Mark the flow finished and clear the in-progress draft. `completed` is false
 *  for skip-outs: they finish the wizard (we don't re-show it) but imported
 *  nothing, so the dashboard activation banner must NOT greet them as if their
 *  tutor already knows their material. */
export function markOnboarded(completed = true) {
  if (typeof window === "undefined") return;
  localStorage.setItem(DONE_KEY, "1");
  if (completed) localStorage.setItem(COMPLETED_KEY, "1");
  localStorage.removeItem(STATE_KEY);
}

export function isOnboarded(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(DONE_KEY) === "1";
}

/** True only when the wizard was genuinely completed (reached "done"), not skipped. */
export function hasCompletedOnboarding(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(COMPLETED_KEY) === "1";
}

/** One-shot flag: has the dashboard welcome-back banner already been shown once? */
export function hasWelcomedBack(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(WELCOMED_KEY) === "1";
}

export function markWelcomedBack() {
  if (typeof window === "undefined") return;
  localStorage.setItem(WELCOMED_KEY, "1");
}

// ---- Telemetry -----------------------------------------

/**
 * Activation funnel events. A real build would POST these; here we dispatch a
 * DOM event (observable in devtools / future listeners) and debug-log in dev.
 */
export function track(event: string, payload?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("tutoria:telemetry", { detail: { event, payload } })
  );
  if (process.env.NODE_ENV !== "production") {
    console.debug("[telemetry]", event, payload ?? "");
  }
}
