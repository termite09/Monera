import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Bills still to come are striped, as they are on the budget circles: set aside, not spent yet. */
const STRIPES = "bg-[repeating-linear-gradient(90deg,var(--muted-foreground)_0_2px,transparent_2px_4px)]";

/**
 * Where all that's left goes: what's safe to spend, what the bills to come
 * need, and what's still to save. Nothing when it's all safe (a full bar says
 * nothing), or when there's less left than the bills need.
 */
export function SafeBar({ safe, bills, toSave }: { safe: number; bills: number; toSave: number }) {
  if (safe < 0 || bills + toSave <= 0) return null;
  const parts = [
    { label: "Safe", amount: safe, fill: "bg-foreground", figure: false },
    { label: "Bills", amount: bills, fill: STRIPES, figure: true },
    { label: "To save", amount: toSave, fill: "bg-cat-savings", figure: true },
  ].filter((p) => p.amount > 0);
  return (
    // Spans, as the card it sits in is a button.
    <span className="flex flex-col gap-2 my-2">
      <span className="flex gap-0.5 h-2.5" aria-hidden>
        {parts.map((p) => (
          <span key={p.label} className={cn("block min-w-1.5 first:rounded-l-full last:rounded-r-full", p.fill)} style={{ flex: `${p.amount} 1 0` }} />
        ))}
      </span>
      <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p) => (
          // What's safe is the big figure right above, so it isn't repeated.
          <span key={p.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className={cn("size-2.5 rounded-sm shrink-0", p.fill)} aria-hidden />
            {p.label}{p.figure && <span className="font-mono tabular-nums text-foreground">{formatCurrency(p.amount)}</span>}
          </span>
        ))}
      </span>
    </span>
  );
}
