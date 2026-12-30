# Tutoria

**An AI voice tutor that answers from a book, out loud, and cites the printed page.**

A publisher (or a student) imports a book as a PDF. The reader types the code printed in their copy, asks a question by voice, and gets an answer drawn from that book, with the page to turn to. The tutor can also write on a handwritten board, look at a shared screen, and turn a chapter into a quiz.

[![CI](https://github.com/miguelngansop/tutoria-ai-voice-tutor/actions/workflows/ci.yml/badge.svg)](https://github.com/miguelngansop/tutoria-ai-voice-tutor/actions/workflows/ci.yml)

![The handwritten board writing a lesson by itself](docs/screenshots/board.gif)

| Voice tutor | Quiz with sources |
| --- | --- |
| ![Voice tutor](docs/screenshots/tutor.png) | ![Corrected quiz](docs/screenshots/quiz.png) |
| **A book and its outline** | **Landing page** |
| ![Document page](docs/screenshots/document.png) | ![Landing page](docs/screenshots/landing.png) |

*Screenshots taken in demo mode. The figures on the landing page are illustrative.*

## Try it without any key

Requires Node 22 or later.

```bash
git clone https://github.com/miguelngansop/tutoria-ai-voice-tutor.git
cd tutoria-ai-voice-tutor
npm install
npm run dev        # http://localhost:3000
```

With no `.env.local`, the app starts in **demo mode**: no sign-in, sample data, nothing saved. You can open every screen and take a quiz. Voice, import and generation need the keys listed below. The board shown above is at `/figboard-preview` (development only).

## What it does

- **Voice conversation** that can be interrupted, with a live transcript and the sources used.
- **Handwritten board** that writes itself while the tutor talks: titles, formulas, diagrams, sketches.
- **Screen sharing**: the current frame is attached to each spoken question, so the tutor can read the exercise on screen.
- **Quizzes** generated from the book, corrected, with a link back to the source page.
- **Activation codes**: one short code per book, printed next to the ISBN, gives a reader access to the publisher's title.
- **English and French**, light and dark themes.

## How it works

```mermaid
flowchart LR
  B[Browser<br/>mic, screen, board] <-->|audio, video| L[LiveKit room]
  L <--> A[Voice worker, Python<br/>Deepgram, LLM, ElevenLabs]
  B --> N[Next.js app<br/>pages and API routes]
  A -->|search, draw| N
  N --> R[Retrieval pipeline]
  R --> S[(Supabase<br/>Postgres, pgvector)]
  R --> E[OpenAI embeddings<br/>Cohere rerank]
  N --> M[LLM provider<br/>Claude, DeepSeek or Ollama]
```

The voice worker never touches the database. It calls the app over an internal route, so retrieval exists in one place only.

### Retrieval (`src/lib/rag`)

**Indexing**

1. LlamaParse turns the PDF into text, page by page.
2. The text is split at headings into windows of about 500 tokens, with overlap.
3. Each chunk is embedded with its document title and section, so it still makes sense alone.
4. Optionally, hypothetical questions are generated for each chunk (HyPE). This is off by default (`withHype` on the ingest route).

**Answering**

1. The spoken question is rewritten, broadened and split into sub-questions.
2. Each one runs a hybrid search in Postgres: vectors, full text and HyPE questions, merged with reciprocal rank fusion.
3. Cohere reranks the candidates and the best six go to the model with their page numbers.

When a stage fails, the search result says which one. The tutor can then tell "the book does not cover this" apart from "I could not search the book just now".

### Decisions worth reading

- **LangGraph for indexing only.** It is the one AI task here with several phases and several possible endings. The rule "once a book is readable, a later failure cannot mark it as failed" is a missing edge in the graph, and a test checks it. See [ADR 001](docs/adr-001-langchain-langgraph-scope.md).
- **Board content is validated at run time.** The model writes the lesson as a list of drawing operations. Each is checked with zod and invalid ones are dropped, instead of crashing a live session.
- **One door to the models.** `src/lib/llm.ts` picks the provider from one setting and records latency and cost for every call.
- **Access rules live in the database.** Row-level security is on for every table.

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Supabase (Auth, Postgres with pgvector, Storage), Vercel AI SDK, LangGraph, LiveKit Agents (Python), Deepgram, ElevenLabs, Langfuse, tldraw, Vitest.

## Full setup

1. **Settings**: `cp .env.example .env.local`, then fill in the keys. Each block says what it switches on.
2. **Database**: create a Supabase project, then apply the migrations. They also create the private storage bucket.

   ```bash
   supabase link --project-ref YOUR-PROJECT
   supabase db push
   ```

3. **App**: `npm run dev`
4. **Voice worker**: see [agent/README.md](agent/README.md). It needs a host that stays on; serverless platforms cannot hold a voice session.

## Tests

```bash
npm run lint
npm test
npm run build
```

The 40 tests cover the board format, the indexing graph, search language settings and activation codes. The voice worker and the screens have no automated tests yet.

## Current limits

- Dashboard, Flashcards, Progress and Settings always show sample data, even when signed in.
- Short written quiz answers are graded by keyword overlap, not by meaning.
- Reading a shared screen, an image or a PDF attachment needs Claude; the other providers are text only here.
- Importing a document needs a LlamaParse key; there is no local fallback.

## About this repository

This is the public edition of a private project, published as a snapshot, so the history starts here. The look of the handwritten board is inspired by Studdy.

Built by [Miguel Ngansop](https://github.com/miguelngansop).

## License

All rights reserved. The code is published to be read and evaluated; see [LICENSE](LICENSE).
