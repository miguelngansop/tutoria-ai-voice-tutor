// One wrapper for a unit of work (a board draw, a chat answer) that gives BOTH:
//   • the local dashboard grouping (withTrace → AsyncLocalStorage), and
//   • a named Langfuse parent observation, so the AI-SDK generations + manual
//     generations created inside NEST under one trace (span hierarchy).
// The trace name / userId / sessionId / input are set as Langfuse OTel attributes
// on the active span so they land at TRACE level in Langfuse. Best-effort.

import { startActiveObservation, LangfuseOtelSpanAttributes } from "@langfuse/tracing";
import { trace as otelTrace } from "@opentelemetry/api";
import { withTrace, captureIO } from "./telemetry";

export function observedTrace<T>(
  name: string,
  fn: () => Promise<T>,
  meta?: { userId?: string; sessionId?: string; input?: unknown }
): Promise<T> {
  const run = () => withTrace(name, fn, meta);
  try {
    return startActiveObservation(
      name,
      () => {
        try {
          const span = otelTrace.getActiveSpan();
          if (span) {
            span.setAttribute(LangfuseOtelSpanAttributes.TRACE_NAME, name);
            if (meta?.userId) span.setAttribute(LangfuseOtelSpanAttributes.TRACE_USER_ID, meta.userId);
            if (meta?.sessionId) span.setAttribute(LangfuseOtelSpanAttributes.TRACE_SESSION_ID, meta.sessionId);
            // Trace input is student content — honour the OBS_CAPTURE_IO privacy knob.
            if (meta?.input !== undefined && captureIO())
              span.setAttribute(LangfuseOtelSpanAttributes.TRACE_INPUT, JSON.stringify(meta.input));
          }
        } catch {
          /* attribute-set is best-effort */
        }
        return run();
      },
      { asType: "span" }
    ) as Promise<T>;
  } catch {
    // If Langfuse tracing isn't wired (no keys / setup failed), still run the
    // work with the local trace grouping.
    return run();
  }
}
