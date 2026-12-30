import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Reusable empty/zero state — icon + title + hint + optional action. */
export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-2 text-faint">
        <Icon className="h-6 w-6" strokeWidth={1.75} />
      </div>
      <div>
        <p className="text-[15px] font-medium">{title}</p>
        {hint && <p className="mt-1 max-w-xs text-[13px] text-muted">{hint}</p>}
      </div>
      {action}
    </div>
  );
}
