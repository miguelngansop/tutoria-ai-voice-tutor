import {
  Dna,
  Sigma,
  Landmark,
  Code,
  FlaskConical,
  BookOpen,
  type LucideIcon,
} from "lucide-react";
import type { SubjectKey } from "@/lib/types";
import { cn } from "@/lib/utils";

// One consistent monoline family (lucide, 1.75 stroke) — replaces the old emoji glyphs.
const MAP: Record<SubjectKey, LucideIcon> = {
  biology: Dna,
  calculus: Sigma,
  history: Landmark,
  cs: Code,
  chemistry: FlaskConical,
  default: BookOpen,
};

export function SubjectIcon({
  name,
  className,
}: {
  name: SubjectKey;
  className?: string;
}) {
  const Icon = MAP[name] ?? BookOpen;
  return <Icon strokeWidth={1.75} className={cn("h-5 w-5", className)} />;
}
