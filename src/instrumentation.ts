// Next.js instrumentation hook (auto-loaded at server startup). Wires the
// Langfuse OpenTelemetry span processor so Vercel-AI-SDK `experimental_telemetry`
// spans — and our manual @langfuse/tracing observations — export to Langfuse.
//
// Robustness: EVERYTHING here is dynamically imported and guarded to the Node
// runtime + present keys, all wrapped in try/catch, so it can never break the
// edge runtime, the build, or a keys-less setup. Langfuse tracing is purely
// additive on top of the always-on local observability (src/lib/observability).

import type { LangfuseSpanProcessor } from "@langfuse/otel";

let processor: LangfuseSpanProcessor | undefined;

/** The active Langfuse span processor (for force-flushing before a serverless
 *  function freezes). undefined when Langfuse isn't configured. */
export function getLangfuseSpanProcessor(): LangfuseSpanProcessor | undefined {
  return processor;
}

export async function register(): Promise<void> {
  // OTel node SDK only runs on the Node runtime; no-op on edge / without keys.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.LANGFUSE_PUBLIC_KEY || !process.env.LANGFUSE_SECRET_KEY) return;
  try {
    const { LangfuseSpanProcessor } = await import("@langfuse/otel");
    const { NodeTracerProvider } = await import("@opentelemetry/sdk-trace-node");
    processor = new LangfuseSpanProcessor({
      baseUrl: process.env.LANGFUSE_BASE_URL || process.env.LANGFUSE_HOST,
    });
    new NodeTracerProvider({ spanProcessors: [processor] }).register();
    console.log(
      "[langfuse] OTel tracing → " + (process.env.LANGFUSE_BASE_URL || process.env.LANGFUSE_HOST)
    );
  } catch (e) {
    console.warn("[langfuse] tracer setup failed (Langfuse tracing disabled):", e);
  }
}
