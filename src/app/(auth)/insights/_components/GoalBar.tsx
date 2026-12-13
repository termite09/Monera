import { cn } from "@/lib/utils";

/**
 * How far a goal is towards its target: a gold bar. With `label` it is read
 * out as a percentage; without, it only shows what nearby text already says.
 */
export function GoalBar({ percent, label, className }: { percent: number; label?: string; className?: string }) {
  return (
    <span
      {...(label
        ? { role: "progressbar", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent }
        : { "aria-hidden": true })}
      className={cn("block h-2 w-full rounded-full bg-secondary overflow-hidden", className)}
    >
      <span className="block h-full rounded-full bg-cat-savings" style={{ width: `${percent}%` }} />
    </span>
  );
}
