import OpenAI from "openai";

// The OpenAI client, used ONLY for embeddings (src/lib/rag/embeddings.ts).
// Every chat/completion call goes through the provider registry in
// src/lib/llm.ts instead — including Anthropic, via @ai-sdk/anthropic.
//
// Lazy singleton: the SDK constructor throws when no key is set, so we defer
// construction to first use (request time) rather than module import time, which
// keeps `next build` and route loading from crashing without keys.
let _openai: OpenAI | null = null;

export function openai(): OpenAI {
  return (_openai ??= new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    // openai-node defaults to a 10-MINUTE timeout. embeddings.ts sets
    // maxRetries:0 on the live path precisely so a dead quota doesn't burn a
    // student's seconds — but that only guards RETRIES, not one slow attempt.
    timeout: Number(process.env.OPENAI_TIMEOUT_MS) || 20_000,
  }));
}
