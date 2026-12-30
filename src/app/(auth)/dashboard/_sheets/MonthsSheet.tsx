import { useState } from "react";
import { LoadMore } from "@/components/ui/LoadMore";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { CarryOver } from "@/hooks/useCarryOver";
import { CarryOverSince } from "../_components/CarryOverSince";
import { savedPercent } from "@/lib/carryOver";
import { formatCurrency, getPeriodLabel, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

const PAGE = 6;

/** An amount carried over: green with a plus when there was money left, red when it was overspent. */
function Carried({ amount, className }: { amount: number; className?: string }) {
  return (
    <span className={cn("font-mono tabular-nums whitespace-nowrap", amount < 0 ? "text-status-over" : "text-status-ok", className)}>
      {amount < 0 ? "−" : "+"}{formatCurrency(Math.abs(amount))}
    </span>
  );
}

/** Month by month: what each past pay period carries over, and what was saved in it. */
export function MonthsSheet({ carry, paydayOfMonth, today, onFrom }: { carry: CarryOver; paydayOfMonth: number; today: string; onFrom: (periodKey: string) => void }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <SheetHeader className="shrink-0 mb-1">
        <SheetTitle>Month by month</SheetTitle>
      </SheetHeader>
      {/* On wider screens it's on the card, beside the box. */}
      <CarryOverSince carry={carry} paydayOfMonth={paydayOfMonth} today={today} onFrom={onFrom} label="Carry over since" className="sm:hidden shrink-0 mb-2 text-sm" />
      <div className="shrink-0 mb-3 flex items-baseline justify-between gap-3 text-base font-semibold">
        <span>Carried over in all</span>
        <Carried amount={carry.total} />
      </div>
      <div className="flex-1 overflow-y-auto min-h-0">
        <ul className="divide-y divide-border border-y border-border">
          {carry.periods.slice(0, shown).map((p) => {
            const percent = savedPercent(p);
            return (
              <li key={p.periodKey} className="py-3">
                <p className="text-sm font-medium text-foreground">{getPeriodLabel(p.periodKey, paydayOfMonth, today)}</p>
                <dl className="mt-1.5 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">{p.carried < 0 ? "Overspent" : "Left"}</dt>
                    <dd><Carried amount={p.carried} className="font-medium" /></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Saved</dt>
                    <dd className="text-foreground">
                      <span className="font-mono tabular-nums font-medium">{formatCurrency(p.savings.saved)}</span>
                      {percent !== null && <span className="block text-xs text-muted-foreground">{percent}% of <span className="font-mono tabular-nums">{formatCurrency(p.savings.target)}</span> target</span>}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
        <LoadMore remaining={carry.periods.length - shown} onClick={() => setShown((n) => n + PAGE)} />
        {carry.periods.length === 0 && <p className="py-4 text-sm text-muted-foreground">Nothing to carry over since this month.</p>}
      </div>
      {carry.skipped > 0 && (
        <p className="shrink-0 pt-2 text-xs text-muted-foreground">{plural(carry.skipped, "month")} not counted: a statement or pay is missing.</p>
      )}
    </>
  );
}
