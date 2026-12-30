"use client";

// DEV-ONLY observability dashboard: live LLM cost, latency and errors from the
// in-memory event ring (see src/lib/observability/telemetry.ts). Polls the read
// API every few seconds. Returns null in production. Visit /observability.
//
// This is the zero-config local view; when LANGFUSE_* is set, the same events
// also stream to Langfuse for the full product-grade tooling (sessions, evals).

import { useEffect, useState } from "react";

interface Summary {
  totalCostUsd: number;
  totalCalls: number;
  errorRate: number;
  uncostedCalls: number;
  byModel: { model: string; provider: string; calls: number; costUsd: number; errors: number }[];
  byOp: { op: string; calls: number; costUsd: number; avgLatencyMs: number }[];
  latencyMs: { p50: number; p95: number };
  windowStart: number | null;
}
interface Ev {
  id: string;
  ts: number;
  op: string;
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number;
  priced: boolean;
  ok: boolean;
  error?: string;
  traceName?: string;
  system?: string;
  input?: string;
  output?: string;
}

const usd = (n: number) => `$${n < 0.01 && n > 0 ? n.toFixed(5) : n.toFixed(4)}`;
const ms = (n: number) => `${Math.round(n)} ms`;

const WINDOWS: { label: string; ms: number | null }[] = [
  { label: "All", ms: null },
  { label: "1h", ms: 3_600_000 },
  { label: "15m", ms: 900_000 },
];

export default function ObservabilityPage() {
  const [data, setData] = useState<{ summary: Summary; recent: Ev[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [win, setWin] = useState<number | null>(null);
  const [live, setLive] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const qs = win ? `?since=${Date.now() - win}` : "";
        const res = await fetch(`/api/observability${qs}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!cancelled) {
          setData(json);
          setErr(null);
        }
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      }
    };
    void tick();
    const id = live ? setInterval(tick, 3000) : undefined;
    return () => {
      cancelled = true;
      if (id) clearInterval(id);
    };
  }, [win, live]);

  // Dev-only (hooks run first to satisfy rules-of-hooks). NODE_ENV is inlined at
  // build, so in production this renders nothing (the API route also 404s).
  if (process.env.NODE_ENV === "production") return null;

  const s = data?.summary;

  return (
    <div style={{ minHeight: "100vh", background: "#0b0d10", color: "#e6e8eb", fontFamily: "ui-sans-serif, system-ui" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 24px 64px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Observability</h1>
          <span style={{ fontSize: 12, color: "#8b94a0" }}>LLM cost · latency · errors (dev, live process)</span>
          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            {WINDOWS.map((w) => (
              <button
                key={w.label}
                onClick={() => setWin(w.ms)}
                style={chip(win === w.ms)}
              >
                {w.label}
              </button>
            ))}
            <button onClick={() => setLive((v) => !v)} style={chip(live)}>
              {live ? "● live" : "paused"}
            </button>
          </div>
        </div>

        {err && (
          <div style={{ background: "#3a1d1d", border: "1px solid #6b2b2b", padding: 12, borderRadius: 10, marginBottom: 16, fontSize: 13 }}>
            Failed to load: {err}
          </div>
        )}

        {s && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 22 }}>
              <Stat label="Total cost" value={usd(s.totalCostUsd)} accent="#5eead4" />
              <Stat label="Calls" value={String(s.totalCalls)} />
              <Stat label="Error rate" value={`${(s.errorRate * 100).toFixed(1)}%`} accent={s.errorRate > 0 ? "#fca5a5" : undefined} />
              <Stat label="Latency p50 / p95" value={`${ms(s.latencyMs.p50)} / ${ms(s.latencyMs.p95)}`} />
              {s.uncostedCalls > 0 && <Stat label="Uncosted calls" value={String(s.uncostedCalls)} accent="#fcd34d" />}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, marginBottom: 22 }}>
              <Panel title="Cost by model">
                <Table
                  head={["Model", "Calls", "Errors", "Cost"]}
                  rows={s.byModel.map((m) => [`${m.provider} · ${m.model}`, String(m.calls), m.errors ? String(m.errors) : "—", usd(m.costUsd)])}
                />
              </Panel>
              <Panel title="Cost by operation">
                <Table
                  head={["Op", "Calls", "Avg latency", "Cost"]}
                  rows={s.byOp.map((o) => [o.op, String(o.calls), ms(o.avgLatencyMs), usd(o.costUsd)])}
                />
              </Panel>
            </div>

            <Panel title={`Recent calls (${data?.recent.length ?? 0}) — click a row for prompt & response`}>
              <RecentCalls rows={data?.recent ?? []} />
            </Panel>
          </>
        )}

        {!s && !err && <p style={{ color: "#8b94a0" }}>Loading…</p>}
      </div>
    </div>
  );
}

function chip(active: boolean): React.CSSProperties {
  return {
    fontSize: 12,
    padding: "5px 10px",
    borderRadius: 999,
    border: `1px solid ${active ? "#2dd4bf" : "#2a2f36"}`,
    background: active ? "#0f2b28" : "#141821",
    color: active ? "#5eead4" : "#c2c8d0",
    cursor: "pointer",
  };
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div style={{ background: "#141821", border: "1px solid #232830", borderRadius: 12, padding: "14px 16px" }}>
      <div style={{ fontSize: 12, color: "#8b94a0", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: accent ?? "#e6e8eb" }}>{value}</div>
    </div>
  );
}

function RecentCalls({ rows }: { rows: Ev[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (rows.length === 0) return <div style={{ color: "#6b7280", padding: "14px 10px", fontSize: 12.5 }}>No calls yet.</div>;
  return (
    <div style={{ fontSize: 12.5 }}>
      <div style={{ display: "grid", gridTemplateColumns: "78px 90px 120px 150px 90px 70px 78px 1fr", gap: 8, padding: "8px 10px", color: "#8b94a0", borderBottom: "1px solid #232830" }}>
        {["Time", "Trace", "Op", "Model", "In→Out", "Latency", "Cost", "Status"].map((h) => (
          <span key={h} style={{ whiteSpace: "nowrap" }}>{h}</span>
        ))}
      </div>
      {rows.map((e) => {
        const hasIO = !!(e.system || e.input || e.output);
        const isOpen = open === e.id;
        return (
          <div key={e.id} style={{ borderBottom: "1px solid #1c2129" }}>
            <div
              onClick={() => hasIO && setOpen(isOpen ? null : e.id)}
              style={{
                display: "grid",
                gridTemplateColumns: "78px 90px 120px 150px 90px 70px 78px 1fr",
                gap: 8,
                padding: "7px 10px",
                cursor: hasIO ? "pointer" : "default",
                color: e.ok ? "#d5dae1" : "#fca5a5",
                background: isOpen ? "#0f1620" : "transparent",
                fontVariantNumeric: "tabular-nums",
                whiteSpace: "nowrap",
              }}
            >
              <span>{new Date(e.ts).toLocaleTimeString()}</span>
              <span style={{ color: "#8b94a0", overflow: "hidden", textOverflow: "ellipsis" }}>{e.traceName ?? "—"}</span>
              <span>{hasIO ? (isOpen ? "▾ " : "▸ ") : ""}{e.op}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{e.model}</span>
              <span>{`${e.inputTokens ?? "?"}→${e.outputTokens ?? "?"}`}</span>
              <span>{ms(e.latencyMs)}</span>
              <span>{e.priced ? usd(e.costUsd) : "—"}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{e.ok ? "ok" : `✕ ${e.error ?? "error"}`}</span>
            </div>
            {isOpen && (
              <div style={{ padding: "6px 12px 14px", background: "#0f1620" }}>
                {e.system && <IoBlock label="System" text={e.system} />}
                {e.input && <IoBlock label="Prompt" text={e.input} />}
                {e.output && <IoBlock label="Response" text={e.output} accent="#5eead4" />}
                {!e.system && !e.input && !e.output && (
                  <div style={{ color: "#6b7280", fontSize: 12 }}>No I/O captured (OBS_CAPTURE_IO=0?).</div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function IoBlock({ label, text, accent }: { label: string; text: string; accent?: string }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 11, color: accent ?? "#8b94a0", marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</div>
      <pre
        style={{
          margin: 0,
          maxHeight: 280,
          overflow: "auto",
          background: "#0b0d10",
          border: "1px solid #232830",
          borderRadius: 8,
          padding: "10px 12px",
          fontSize: 12,
          lineHeight: 1.5,
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          color: "#c9cfd7",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        }}
      >
        {text}
      </pre>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "#141821", border: "1px solid #232830", borderRadius: 12, overflow: "hidden" }}>
      <div style={{ fontSize: 13, fontWeight: 600, padding: "12px 16px", borderBottom: "1px solid #232830" }}>{title}</div>
      <div style={{ padding: "6px 8px", overflowX: "auto" }}>{children}</div>
    </div>
  );
}

function Table({ head, rows, errorRows }: { head: string[]; rows: string[][]; errorRows?: boolean[] }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i} style={{ textAlign: i === 0 ? "left" : "right", color: "#8b94a0", fontWeight: 500, padding: "8px 10px", whiteSpace: "nowrap" }}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={head.length} style={{ color: "#6b7280", padding: "14px 10px" }}>
              No data yet.
            </td>
          </tr>
        ) : (
          rows.map((r, ri) => (
            <tr key={ri} style={{ borderTop: "1px solid #1c2129", color: errorRows?.[ri] ? "#fca5a5" : "#d5dae1" }}>
              {r.map((c, ci) => (
                <td key={ci} style={{ textAlign: ci === 0 ? "left" : "right", padding: "7px 10px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                  {c}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
