// Domain model for Tutoria. Mirrors the Supabase schema in supabase/migrations.

export type Tint = "cream" | "lavender" | "pink" | "mint" | "sky" | "peach";

export type SubjectKey =
  | "biology"
  | "calculus"
  | "history"
  | "cs"
  | "chemistry"
  | "default";

export type DocStatus = "uploading" | "parsing" | "indexing" | "ready" | "failed";

/** How the signed-in user relates to a title: they own it (student classeur, or
 *  the publisher's own account), or they activated a printed copy of it. */
export type TitleRole = "owner" | "reader";

export interface StudySet {
  id: string;
  name: string;
  tint: Tint;
  docCount: number;
  indexedPct: number; // 0-100, share of chunks indexed
  icon: SubjectKey;
  updatedAt: string;
  // ---- publishing identity (null on a student's own classeur) ----
  publisher?: string | null;
  isbn?: string | null;
  edition?: string | null;
  role?: TitleRole;
}

export interface StudyDoc {
  id: string;
  studySetId: string;
  studySetName: string;
  title: string;
  pages: number;
  status: DocStatus;
  chunks: number;
  uploadedAt: string;
  outline?: string[];
}

export interface TutorSession {
  id: string;
  studySetId: string;
  studySetName: string;
  tint: Tint;
  title: string;
  durationMin: number;
  startedAt: string;
  screenShared: boolean;
}

export type QuestionType = "mcq" | "short";

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  options?: string[];
  answerIndex?: number; // for mcq
  answer?: string; // for short
  explanation: string;
  sourceDoc: string;
  sourceDocId?: string;
  sourcePage: number;
}

export interface Quiz {
  id: string;
  studySetId: string;
  studySetName: string;
  tint: Tint;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  questions: QuizQuestion[];
  lastScore?: number; // 0-100
  createdAt: string;
}

export interface Citation {
  doc: string;
  page: number;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
}

export interface Deck {
  id: string;
  studySetId: string;
  studySetName: string;
  tint: Tint;
  title: string;
  cards: Flashcard[];
}

export interface ChatTurn {
  id: string;
  role: "tutor" | "student";
  text: string;
  citations?: Citation[];
}
