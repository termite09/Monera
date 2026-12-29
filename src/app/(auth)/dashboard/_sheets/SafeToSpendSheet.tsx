import { SafeToSpend, billKind } from "@/lib/safeToSpend";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { Approx } from "./SheetTotal";

/**
 * Why nothing was carried over although it's on: the last pay period's figures
 * aren't complete, or the user typed the amount in themselves.
 */
export type CarryNote = "missing" | "by-hand" | null;

interface Props {
  safeInfo: SafeToSpend;
  /** The headline and what's kept apart for savings, as the Safe to spend card shows them. */
  spend: { amount: number; forSavings: number };
  /** The pay isn't in a statement yet: income is what the user said to expect. */
  incomeEstimated?: boolean;
  carryNote?: CarryNote;
}

export function SafeToSpendSheet({ safeInfo, spend, incomeEstimated = false, carryNote = null }: Props) {
  return (
    <>
      <SheetHeader className="shrink-0 mb-0.5">
        <SheetTitle>Safe to spend</SheetTitle>
      </SheetHeader>
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col gap-2">
        <div className="bg-secondary/50 rounded-xl px-6 py-5 flex flex-col gap-2 font-mono text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Income</span>
            <span className="text-foreground">{incomeEstimated && <Approx />}{formatCurrency(safeInfo.income)}</span>
          </div>
          {safeInfo.carriedOver !== 0 && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Carried over</span>
              <span className="text-foreground">{safeInfo.carriedOver < 0 ? "−" : "+"} {formatCurrency(Math.abs(safeInfo.carriedOver))}</span>
            </div>
          )}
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
          {/* What's still to save is kept apart, so spending the total still saves what was planned. */}
          {spend.forSavings > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Kept for savings</span>
              <span className="text-foreground">− {formatCurrency(spend.forSavings)}</span>
            </div>
          )}
          <div className="border-t border-border pt-2 flex items-center justify-between font-semibold">
            <span>Safe to spend</span>
            <span className={spend.amount >= 0 ? "text-foreground" : "text-destructive"}>
              {spend.amount < 0 ? "−" : ""}{formatCurrency(Math.abs(spend.amount))}
            </span>
          </div>
        </div>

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
                    {b.estimated && <Approx />}
                    {formatCurrency(b.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Your pay{safeInfo.carriedOver > 0 ? " and what the last pay period left" : ""}, minus {safeInfo.carriedOver < 0 ? "what the last pay period overspent, " : ""}your spending so far, what you&apos;ve saved, the bills still to come before payday, and what&apos;s still to save.
        </p>
        {carryNote && (
          <p className="text-xs text-muted-foreground">
            {carryNote === "missing"
              ? "The last pay period isn't carried over, because its statement or pay is missing."
              : "You added the last pay period's amount yourself, so it isn't carried over too. Delete your entry to carry it over instead."}
          </p>
        )}
      </div>
    </>
  );
}
