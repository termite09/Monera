import { Transaction } from "@/types";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SheetTotal } from "./SheetTotal";
import { formatCurrency, formatDate, cleanDescription } from "@/lib/format";
import { roundMoney } from "@/lib/utils";

interface Props {
  /** Saved this period, as the Saved card shows it; null when no statement covers the period yet. */
  total: number | null;
  /** Spoken in place of the dash. */
  noneLabel?: string;
  periodSavingsTxs: Transaction[];
  onSettings: () => void;
}

export function SavingsSheet({ total, noneLabel, periodSavingsTxs, onSettings }: Props) {
  // Money taken back out of savings is taken off what was saved. Saved never goes
  // below zero, so when more came out than went in, say where the rest went.
  const moved = periodSavingsTxs.reduce((s, tx) => s + (tx.type === "income" ? -tx.amount : tx.amount), 0);
  const overdrawn = roundMoney(-moved);
  return (
    <>
      <SheetHeader className="shrink-0 mb-0.5">
        <SheetTitle>Savings this period</SheetTitle>
      </SheetHeader>
      <SheetTotal amount={total} noneLabel={noneLabel} />
      <p className="shrink-0 text-xs text-muted-foreground mb-2">
        Money moved to savings or investments, and any bill you marked as Savings.
      </p>
      <div className="flex-1 overflow-y-auto min-h-0 divide-y divide-border">
        {periodSavingsTxs.length === 0 ? (
          <p className="text-sm text-muted-foreground py-3 text-center">No savings transactions this period.</p>
        ) : periodSavingsTxs.map((tx) => (
          <div key={tx.id} className="flex items-center gap-3 py-1.5">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground wrap-break-word">{cleanDescription(tx.description)}</p>
              <p className="text-xs text-muted-foreground">{formatDate(tx.date)}{tx.type === "income" && " · Taken out of savings"}</p>
            </div>
            <span className="text-sm font-medium text-foreground tabular-nums font-mono shrink-0">
              {/* As in every panel: money out unsigned, money back in with "+"; the label says it left savings. */}
              {tx.type === "income" && "+"}{formatCurrency(tx.amount)}
            </span>
          </div>
        ))}
      </div>
      {total !== null && overdrawn > 0 && (
        <p className="shrink-0 text-xs text-muted-foreground pt-1.5">
          <span className="font-mono tabular-nums">{formatCurrency(overdrawn)}</span> more came out than went in; it isn&apos;t counted as income.
        </p>
      )}
      <button type="button"
        onClick={onSettings}
        className="tap-area shrink-0 mt-1.5 pt-1.5 border-t border-border text-left text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded"
      >
        Change your Savings budget in Settings →
      </button>
    </>
  );
}
