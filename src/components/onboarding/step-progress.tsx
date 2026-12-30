/** Thin top progress bar for the onboarding flow. */
export function StepProgress({
  index,
  total,
  label,
}: {
  index: number;
  total: number;
  label: string;
}) {
  const pct = ((index + 1) / total) * 100;
  return (
    <div
      className="h-1 w-full bg-active"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={index + 1}
      aria-valuetext={label}
    >
      <div
        className="h-full rounded-r-full bg-brand transition-[width] duration-500 ease-out motion-reduce:transition-none"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
