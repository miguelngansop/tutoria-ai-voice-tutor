import type { ReactNode } from "react";
import { cn, initials } from "@/lib/utils";

/** Rounded-square tile holding a subject icon (or initials fallback). */
export function Avatar({
  name,
  children,
  className,
  tint = "bg-surface-2",
}: {
  name?: string;
  children?: ReactNode;
  className?: string;
  tint?: string;
}) {
  return (
    <div
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line text-[14px] font-semibold text-ink",
        tint,
        className
      )}
    >
      {children ?? (name ? initials(name) : "?")}
    </div>
  );
}
