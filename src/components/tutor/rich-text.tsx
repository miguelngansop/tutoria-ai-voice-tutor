"use client";

import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Citation } from "@/lib/types";

/**
 * The tutor answers in light Markdown — **bold**, *italic*, `code`, bullet /
 * numbered lists — with inline citation markers like [2]. We render that to
 * styled React nodes (never dangerouslySetInnerHTML, so it's XSS-safe by
 * construction) instead of dumping raw "**asterisks**" into the bubble.
 *
 * Scope is deliberately the subset the model emits; it is not a full CommonMark
 * parser. Anything unrecognized falls through as plain text.
 */

type InlineKind = "bold" | "italic" | "code" | "cite";

// Tried in priority order: code wins over bold wins over italic wins over cite
// at the same position, so `**x**` never gets mis-read as two italics, etc.
const INLINE: { kind: InlineKind; re: RegExp }[] = [
  { kind: "code", re: /`([^`]+)`/ },
  { kind: "bold", re: /\*\*([^*]+?)\*\*|__([^_]+?)__/ },
  { kind: "italic", re: /\*([^*]+?)\*|_([^_]+?)_/ },
  { kind: "cite", re: /\[(\d{1,3})\]/ },
];

function renderInline(
  text: string,
  citations: Citation[] | undefined,
  keyPrefix: string
): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let n = 0;

  while (rest.length) {
    let best: { idx: number; len: number; kind: InlineKind; value: string } | null =
      null;
    for (const { kind, re } of INLINE) {
      const m = re.exec(rest);
      if (!m) continue;
      if (best && m.index >= best.idx) continue;
      best = { idx: m.index, len: m[0].length, kind, value: m[1] ?? m[2] ?? "" };
      if (m.index === 0) break; // earliest possible — higher priority already won
    }

    if (!best) {
      out.push(rest);
      break;
    }
    if (best.idx > 0) out.push(rest.slice(0, best.idx));

    const key = `${keyPrefix}-${n++}`;
    if (best.kind === "bold") {
      out.push(
        <strong key={key} className="font-semibold text-ink">
          {renderInline(best.value, citations, key)}
        </strong>
      );
    } else if (best.kind === "italic") {
      out.push(
        <em key={key}>{renderInline(best.value, citations, key)}</em>
      );
    } else if (best.kind === "code") {
      out.push(
        <code
          key={key}
          className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.85em]"
        >
          {best.value}
        </code>
      );
    } else {
      const num = Number(best.value);
      const c = citations?.[num - 1];
      out.push(
        <sup
          key={key}
          title={c ? `${c.doc} · p.${c.page}` : undefined}
          className="ml-0.5 inline-flex -translate-y-0.5 items-center rounded-full bg-emerald/15 px-1.5 align-baseline text-[0.72em] font-semibold leading-none text-emerald ring-1 ring-emerald/25"
        >
          {num}
        </sup>
      );
    }
    rest = rest.slice(best.idx + best.len);
  }

  return out;
}

export function RichText({
  text,
  citations,
  className,
}: {
  text: string;
  citations?: Citation[];
  className?: string;
}) {
  const blocks = text.trim().split(/\n{2,}/);

  return (
    <div className={cn("space-y-2.5", className)}>
      {blocks.map((block, bi) => {
        const lines = block.split("\n").filter((l) => l.trim().length > 0);
        if (lines.length === 0) return null;

        const isBullet = lines.every((l) => /^\s*[-*]\s+/.test(l));
        const isNumber = lines.every((l) => /^\s*\d+\.\s+/.test(l));

        if (isBullet) {
          return (
            <ul key={bi} className="ml-0.5 space-y-1.5">
              {lines.map((l, li) => (
                <li key={li} className="flex gap-2.5">
                  <span className="mt-[0.5em] h-1 w-1 shrink-0 rounded-full bg-emerald" />
                  <span className="flex-1 leading-relaxed">
                    {renderInline(l.replace(/^\s*[-*]\s+/, ""), citations, `b${bi}-${li}`)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        if (isNumber) {
          return (
            <ol key={bi} className="ml-0.5 space-y-1.5">
              {lines.map((l, li) => {
                const num = l.match(/^\s*(\d+)\./)?.[1] ?? String(li + 1);
                return (
                  <li key={li} className="flex gap-2.5">
                    <span className="shrink-0 font-semibold tabular-nums text-emerald">
                      {num}.
                    </span>
                    <span className="flex-1 leading-relaxed">
                      {renderInline(l.replace(/^\s*\d+\.\s+/, ""), citations, `n${bi}-${li}`)}
                    </span>
                  </li>
                );
              })}
            </ol>
          );
        }

        const heading = lines.length === 1 ? lines[0].match(/^(#{1,3})\s+(.*)$/) : null;
        if (heading) {
          return (
            <p key={bi} className="font-semibold text-ink">
              {renderInline(heading[2], citations, `h${bi}`)}
            </p>
          );
        }

        return (
          <p key={bi} className="leading-relaxed">
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {renderInline(l, citations, `p${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
