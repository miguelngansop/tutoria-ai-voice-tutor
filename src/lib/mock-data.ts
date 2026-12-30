import type {
  StudySet,
  StudyDoc,
  TutorSession,
  Quiz,
  ChatTurn,
  Deck,
} from "./types";

// ---- Demo user -------------------------------------------------------------
export const demoUser = {
  name: "Alex Martin",
  email: "alex@example.com",
  streak: 5,
  xp: 1240,
  level: 4,
  xpToNext: 260, // xp remaining to reach level 5
};

// ---- Study sets (subjects) -------------------------------------------------
export const studySets: StudySet[] = [
  { id: "bio", name: "Biology — Cell & Molecular", tint: "mint", docCount: 2, indexedPct: 100, icon: "biology", updatedAt: "2026-06-17T18:10:00Z" },
  { id: "calc", name: "Calculus II", tint: "lavender", docCount: 2, indexedPct: 82, icon: "calculus", updatedAt: "2026-06-18T08:30:00Z" },
  { id: "hist", name: "Modern History 1870–1945", tint: "cream", docCount: 1, indexedPct: 100, icon: "history", updatedAt: "2026-06-16T12:00:00Z" },
  { id: "cs", name: "Algorithms & Data Structures", tint: "sky", docCount: 2, indexedPct: 64, icon: "cs", updatedAt: "2026-06-18T09:05:00Z" },
  { id: "chem", name: "Organic Chemistry", tint: "pink", docCount: 1, indexedPct: 100, icon: "chemistry", updatedAt: "2026-06-15T16:45:00Z" },
];

// ---- Documents -------------------------------------------------------------
export const documents: StudyDoc[] = [
  { id: "d1", studySetId: "bio", studySetName: "Biology — Cell & Molecular", title: "Lecture 04 — The Cell Membrane.pdf", pages: 32, status: "ready", chunks: 184, uploadedAt: "2026-06-17T18:05:00Z", outline: ["Phospholipid bilayer", "Membrane proteins", "Transport mechanisms", "Osmosis & tonicity"] },
  { id: "d2", studySetId: "bio", studySetName: "Biology — Cell & Molecular", title: "Textbook Ch.7 — Cellular Respiration.pdf", pages: 58, status: "ready", chunks: 341, uploadedAt: "2026-06-17T17:40:00Z", outline: ["Glycolysis", "Krebs cycle", "Electron transport chain", "ATP yield"] },
  { id: "d3", studySetId: "calc", studySetName: "Calculus II", title: "Series & Convergence — notes.pdf", pages: 21, status: "ready", chunks: 132, uploadedAt: "2026-06-18T08:20:00Z", outline: ["Geometric series", "Ratio test", "Taylor series"] },
  { id: "d4", studySetId: "calc", studySetName: "Calculus II", title: "Integration Techniques.pdf", pages: 40, status: "indexing", chunks: 96, uploadedAt: "2026-06-18T09:25:00Z" },
  { id: "d5", studySetId: "cs", studySetName: "Algorithms & Data Structures", title: "Dynamic Programming — slides.pdf", pages: 64, status: "parsing", chunks: 0, uploadedAt: "2026-06-18T09:31:00Z" },
  { id: "d6", studySetId: "cs", studySetName: "Algorithms & Data Structures", title: "Graph Algorithms.pdf", pages: 47, status: "ready", chunks: 268, uploadedAt: "2026-06-18T08:55:00Z", outline: ["BFS / DFS", "Dijkstra", "Topological sort", "Minimum spanning trees"] },
  { id: "d7", studySetId: "hist", studySetName: "Modern History 1870–1945", title: "WWI — Causes & Consequences.pdf", pages: 38, status: "ready", chunks: 210, uploadedAt: "2026-06-16T11:50:00Z", outline: ["Alliance system", "Trench warfare", "Treaty of Versailles"] },
  { id: "d8", studySetId: "chem", studySetName: "Organic Chemistry", title: "Reaction Mechanisms — SN1/SN2.pdf", pages: 26, status: "failed", chunks: 0, uploadedAt: "2026-06-15T16:40:00Z" },
];

// ---- Tutor sessions --------------------------------------------------------
export const sessions: TutorSession[] = [
  { id: "s1", studySetId: "bio", studySetName: "Biology — Cell & Molecular", tint: "mint", title: "Walked through the electron transport chain", durationMin: 24, startedAt: "2026-06-18T07:30:00Z", screenShared: true },
  { id: "s2", studySetId: "calc", studySetName: "Calculus II", tint: "lavender", title: "Convergence tests — ratio vs root", durationMin: 18, startedAt: "2026-06-17T20:10:00Z", screenShared: false },
  { id: "s3", studySetId: "cs", studySetName: "Algorithms & Data Structures", tint: "sky", title: "Reviewed Dijkstra on a shared diagram", durationMin: 31, startedAt: "2026-06-17T14:05:00Z", screenShared: true },
  { id: "s4", studySetId: "hist", studySetName: "Modern History 1870–1945", tint: "cream", title: "Causes of WWI — alliance system", durationMin: 12, startedAt: "2026-06-16T19:20:00Z", screenShared: false },
];

// ---- Quizzes ---------------------------------------------------------------
export const quizzes: Quiz[] = [
  {
    id: "q1",
    studySetId: "bio",
    studySetName: "Biology — Cell & Molecular",
    tint: "mint",
    title: "Cellular Respiration — checkpoint",
    difficulty: "medium",
    lastScore: 80,
    createdAt: "2026-06-17T18:30:00Z",
    questions: [
      { id: "q1a", type: "mcq", prompt: "Where does glycolysis occur in the cell?", options: ["Mitochondrial matrix", "Cytoplasm", "Inner mitochondrial membrane", "Nucleus"], answerIndex: 1, explanation: "Glycolysis is anaerobic and takes place in the cytoplasm, before pyruvate enters the mitochondrion.", sourceDoc: "Textbook Ch.7 — Cellular Respiration.pdf", sourcePage: 12 },
      { id: "q1b", type: "mcq", prompt: "Net ATP yield from one glucose molecule via glycolysis (substrate-level)?", options: ["2 ATP", "4 ATP", "36 ATP", "0 ATP"], answerIndex: 0, explanation: "Glycolysis produces 4 ATP but consumes 2, for a net of 2 ATP.", sourceDoc: "Textbook Ch.7 — Cellular Respiration.pdf", sourcePage: 15 },
      { id: "q1c", type: "short", prompt: "In one sentence, what is the role of the electron transport chain?", answer: "It uses electrons from NADH/FADH2 to pump protons and drive ATP synthase, producing most of the cell's ATP.", explanation: "The ETC builds the proton gradient across the inner membrane that powers oxidative phosphorylation.", sourceDoc: "Lecture 04 — The Cell Membrane.pdf", sourcePage: 28 },
    ],
  },
  {
    id: "q2",
    studySetId: "calc",
    studySetName: "Calculus II",
    tint: "lavender",
    title: "Series convergence — quick check",
    difficulty: "hard",
    lastScore: 60,
    createdAt: "2026-06-18T08:40:00Z",
    questions: [
      { id: "q2a", type: "mcq", prompt: "The ratio test is inconclusive when the limit L equals:", options: ["0", "1", "∞", "−1"], answerIndex: 1, explanation: "When L = 1 the ratio test gives no information; another test is required.", sourceDoc: "Series & Convergence — notes.pdf", sourcePage: 9 },
      { id: "q2b", type: "short", prompt: "State the condition for a geometric series to converge.", answer: "It converges iff the absolute value of the common ratio r is less than 1.", explanation: "For |r| < 1 the partial sums approach a/(1−r); otherwise the series diverges.", sourceDoc: "Series & Convergence — notes.pdf", sourcePage: 4 },
    ],
  },
  {
    id: "q3",
    studySetId: "hist",
    studySetName: "Modern History 1870–1945",
    tint: "cream",
    title: "WWI causes — flashcheck",
    difficulty: "easy",
    createdAt: "2026-06-16T12:10:00Z",
    questions: [
      { id: "q3a", type: "mcq", prompt: "Which event is widely seen as the immediate trigger of WWI?", options: ["The sinking of the Lusitania", "The assassination of Archduke Franz Ferdinand", "The Treaty of Versailles", "The Russian Revolution"], answerIndex: 1, explanation: "Franz Ferdinand's assassination in Sarajevo (June 1914) set off the July Crisis.", sourceDoc: "WWI — Causes & Consequences.pdf", sourcePage: 3 },
    ],
  },
];

// ---- Flashcard decks -------------------------------------------------------
export const decks: Deck[] = [
  {
    id: "dk1",
    studySetId: "bio",
    studySetName: "Biology — Cell & Molecular",
    tint: "mint",
    title: "Cellular Respiration — key terms",
    cards: [
      { id: "f1", front: "Where does glycolysis take place?", back: "In the cytoplasm — it's the anaerobic first stage, before pyruvate enters the mitochondrion." },
      { id: "f2", front: "What is the net ATP yield of glycolysis?", back: "2 ATP (4 produced − 2 consumed) via substrate-level phosphorylation." },
      { id: "f3", front: "Role of the electron transport chain?", back: "It pumps protons using electrons from NADH/FADH₂ to build the gradient that drives ATP synthase." },
      { id: "f4", front: "Final electron acceptor in aerobic respiration?", back: "Oxygen — it combines with electrons and protons to form water." },
    ],
  },
  {
    id: "dk2",
    studySetId: "calc",
    studySetName: "Calculus II",
    tint: "lavender",
    title: "Series convergence",
    cards: [
      { id: "f5", front: "When is the ratio test inconclusive?", back: "When the limit L = 1; you must use another test." },
      { id: "f6", front: "Condition for a geometric series to converge?", back: "|r| < 1, where r is the common ratio; it sums to a/(1−r)." },
      { id: "f7", front: "What does a p-series ∑1/nᵖ require to converge?", back: "p > 1." },
    ],
  },
  {
    id: "dk3",
    studySetId: "hist",
    studySetName: "Modern History 1870–1945",
    tint: "cream",
    title: "WWI essentials",
    cards: [
      { id: "f8", front: "Immediate trigger of WWI?", back: "The assassination of Archduke Franz Ferdinand in Sarajevo, June 1914." },
      { id: "f9", front: "What was the alliance system?", back: "Two opposing blocs — Triple Alliance vs Triple Entente — that turned a local crisis into a continental war." },
    ],
  },
];

// ---- A sample grounded conversation (text RAG preview on /tutor) -----------
export const sampleConversation: ChatTurn[] = [
  { id: "c1", role: "student", text: "Can you explain how the electron transport chain actually makes ATP?" },
  {
    id: "c2",
    role: "tutor",
    text: "Sure. Electrons from NADH and FADH₂ pass down a chain of protein complexes in the inner mitochondrial membrane. As they move, the complexes pump protons into the intermembrane space, building a gradient. Those protons then flow back through ATP synthase, and that flow is what physically spins the enzyme to make ATP — a process called chemiosmosis.",
    citations: [
      { doc: "Textbook Ch.7 — Cellular Respiration.pdf", page: 41 },
      { doc: "Lecture 04 — The Cell Membrane.pdf", page: 28 },
    ],
  },
  { id: "c3", role: "student", text: "So oxygen — where does it come in?" },
  {
    id: "c4",
    role: "tutor",
    text: "Oxygen is the final electron acceptor at the very end of the chain. It grabs the spent electrons and combines with protons to form water. Without oxygen waiting at the end, the whole chain backs up and ATP production stalls — that's why this part is called aerobic respiration.",
    citations: [{ doc: "Textbook Ch.7 — Cellular Respiration.pdf", page: 44 }],
  },
];

export function tintClass(tint: string): string {
  const map: Record<string, string> = {
    cream: "bg-cream",
    lavender: "bg-lavender",
    pink: "bg-pink",
    mint: "bg-mint",
    sky: "bg-sky",
    peach: "bg-peach",
  };
  return map[tint] ?? "bg-surface-2";
}
