import { SafeToSpend, billKind } from "@/lib/safeToSpend";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatCurrency, formatShortDate } from "@/lib/format";

interface Props {
  safeInfo: SafeToSpend;
  /** What's still to save towards this period's Savings target (0 when met). */
  toSave?: number;
}

export function SafeToSpendSheet({ safeInfo, toSave = 0 }: Props) {
  return (
    <>
      <SheetHeader className="shrink-0 mb-0.5">
        <SheetTitle>Safe to spend</SheetTitle>
      </SheetHeader>
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col gap-2">
        <div className="bg-secondary/50 rounded-xl px-6 py-5 flex flex-col gap-2 font-mono text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Income</span>
            <span className="text-foreground">{formatCurrency(safeInfo.income)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Spent so far</span>
            <span className="text-foreground">− {formatCurrency(safeInfo.spentSoFar)}</span>
          </div>
          {safeInfo.savedSoFar > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Saved so far</span>
              <span className="text-foreground">− {formatCurrency(safeInfo.savedSoFar)}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Bills still due</span>
            <span className="text-foreground">− {formatCurrency(safeInfo.billsDue)}</span>
          </div>
          <div className="border-t border-border pt-2 flex items-center justify-between font-semibold">
            <span>Safe to spend</span>
            <span className={safeInfo.safe >= 0 ? "text-foreground" : "text-destructive"}>
              {formatCurrency(safeInfo.safe)}
            </span>
          </div>
        </div>
        {/* The Savings target is a goal, not money held back: say so, so the two figures don't seem to disagree. */}
        {toSave > 0 && safeInfo.safe > 0 && (
          <p className="text-xs text-muted-foreground px-1">
            Includes the {formatCurrency(Math.min(toSave, safeInfo.safe))} you still planned to save this period.
          </p>
        )}

        {safeInfo.billItems.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1.5 px-1">Bills still due</p>
            <div className="rounded-xl border border-border divide-y divide-border">
              {safeInfo.billItems.map((b, i) => (
                <div key={`${b.date}-${b.name}-${i}`} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{b.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatShortDate(b.date)} · {billKind(b)}
                    </p>
                  </div>
                  <span className="text-sm tabular-nums font-mono text-foreground shrink-0">
                    {/* Estimated, as the Upcoming bills card marks it. */}
                    {b.estimated && <><span aria-hidden>~</span><span className="sr-only">about </span></>}
                    {formatCurrency(b.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Your pay, minus your spending so far, what you&apos;ve saved, and the bills still to come before payday.
        </p>
      </div>
    </>
  );
}
