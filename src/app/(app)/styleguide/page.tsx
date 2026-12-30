import { PageHeader } from "@/components/layout/page-header";
import { SectionTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge, DifficultyBadge } from "@/components/ui/badge";
import { SubjectIcon } from "@/components/icons/subject-icon";
import type { SubjectKey, DocStatus } from "@/lib/types";

export const metadata = { title: "Styleguide" };

const COLORS = [
  { name: "canvas", cls: "bg-canvas" },
  { name: "surface", cls: "bg-surface" },
  { name: "surface-2", cls: "bg-surface-2" },
  { name: "ink", cls: "bg-ink" },
  { name: "muted", cls: "bg-muted" },
  { name: "line", cls: "bg-line" },
  { name: "brand", cls: "bg-brand" },
  { name: "emerald", cls: "bg-emerald" },
  { name: "amber", cls: "bg-amber" },
  { name: "danger", cls: "bg-danger" },
];
const TINTS = ["cream", "lavender", "pink", "mint", "sky", "peach"];
const SUBJECTS: SubjectKey[] = ["biology", "calculus", "history", "cs", "chemistry", "default"];
const STATUSES: DocStatus[] = ["uploading", "parsing", "indexing", "ready", "failed"];

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>{title}</SectionTitle>
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        {children}
      </div>
    </section>
  );
}

export default function StyleguidePage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Styleguide"
        subtitle="The single source of truth for Tutoria's design tokens and primitives."
      />

      <Block title="Color tokens">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {COLORS.map((c) => (
            <div key={c.name} className="flex flex-col gap-1.5">
              <div className={`h-14 rounded-xl border border-line ${c.cls}`} />
              <span className="text-[12px] text-muted">{c.name}</span>
            </div>
          ))}
        </div>
        <p className="mb-2 mt-6 text-[12px] font-medium uppercase tracking-wider text-faint">
          Pastel tints
        </p>
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-6">
          {TINTS.map((t) => (
            <div key={t} className="flex flex-col gap-1.5">
              <div className={`h-12 rounded-xl border border-black/[0.04] bg-${t}`} />
              <span className="text-[12px] text-muted">{t}</span>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Typography">
        <div className="flex flex-col gap-3">
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Display / 26 — semibold</h1>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Section title / 17 — semibold</h2>
          <p className="text-[15px] text-ink">Body / 15 — regular. The quick brown fox jumps over the lazy dog.</p>
          <p className="text-[13px] text-muted">Caption / 13 — muted. Supporting copy and metadata.</p>
          <p className="nums text-[15px]">Tabular numerals: 1,240 · 38 ms · 82% · p.44</p>
        </div>
      </Block>

      <Block title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Primary</Button>
          <Button variant="brand">Brand</Button>
          <Button variant="emerald">Emerald</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="primary" size="sm">Small</Button>
          <Button variant="primary" size="lg">Large</Button>
        </div>
      </Block>

      <Block title="Badges & status">
        <div className="flex flex-wrap items-center gap-3">
          {STATUSES.map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
          <DifficultyBadge level="easy" />
          <DifficultyBadge level="medium" />
          <DifficultyBadge level="hard" />
          <Badge>Neutral</Badge>
        </div>
      </Block>

      <Block title="Subject icons">
        <div className="flex flex-wrap gap-4">
          {SUBJECTS.map((s) => (
            <div key={s} className="flex flex-col items-center gap-1.5">
              <div className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface-2 text-ink/75">
                <SubjectIcon name={s} className="h-[22px] w-[22px]" />
              </div>
              <span className="text-[12px] text-muted">{s}</span>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Elevation">
        <div className="flex flex-wrap gap-6">
          <div className="grid h-20 w-40 place-items-center rounded-2xl border border-line bg-surface text-[13px] text-muted">
            flat (border)
          </div>
          <div className="grid h-20 w-40 place-items-center rounded-2xl bg-surface text-[13px] text-muted shadow-card">
            shadow-card
          </div>
          <div className="grid h-20 w-40 place-items-center rounded-2xl bg-surface text-[13px] text-muted shadow-pop">
            shadow-pop
          </div>
        </div>
      </Block>
    </div>
  );
}
