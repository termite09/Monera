import { Transaction } from "@/types";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SheetTotal } from "./SheetTotal";
import { formatCurrency, formatDate, cleanDescription } from "@/lib/format";

interface Props {
  /** The period's income, as the Income card shows it; null when a period that ended has no statement. */
  total: number | null;
  /** Pay the user told us to expect (Basics, or a Period override). */
  salaryBasis: number;
  /** True when the pay deposit was found in the statement (it replaces salaryBasis). */
  salaryFromStatement: boolean;
  salaryTxIds: string[];
  configuredIncome: number;
  periodIncomeTxs: Transaction[];
  /** What friends paid back beyond what was spent: part of the total. */
  paidBackExtra?: number;
  onManage: () => void;
  /** Opens the Settings tab where the pay was entered. */
  onSettings: (tab: "basics" | "period") => void;
}

export function IncomeSheet({ total, salaryBasis, salaryFromStatement, salaryTxIds, configuredIncome, periodIncomeTxs, paidBackExtra = 0, onManage, onSettings }: Props) {
  // Refunds and money paid back are tagged to a spending category; they reduce
  // that spending rather than adding to income, so they're not listed here.
  const deposits = periodIncomeTxs.filter((t) => t.category === "Uncategorized");
  const hasRefunds = deposits.length < periodIncomeTxs.length;
  const payIds = new Set(salaryTxIds);
  // Not for a period that ended with no statement: nothing is known about it.
  const payEntered = total !== null && !salaryFromStatement && salaryBasis > 0;

  return (
    <>
      <SheetHeader className="shrink-0 mb-1">
        <SheetTitle>Income this period</SheetTitle>
      </SheetHeader>
      <SheetTotal amount={total} />
      <div className="flex-1 overflow-y-auto min-h-0">
        {/* The pay entered in Settings: for many it goes to another bank, so it's never in a statement. */}
        {payEntered && (
          <div className="flex items-center gap-3 py-1.5 border-b border-border mb-0.5">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground">Pay</p>
              <p className="text-xs text-muted-foreground">
                From{" "}
                <button
                  type="button"
                  onClick={() => onSettings(configuredIncome > 0 ? "period" : "basics")}
                  className="tap-area underline underline-offset-2 hover:text-foreground rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  Settings → {configuredIncome > 0 ? "Period" : "Basics"}
                </button>
              </p>
            </div>
            <span className="text-sm font-medium text-foreground tabular-nums font-mono shrink-0">
              {formatCurrency(salaryBasis)}
            </span>
          </div>
        )}
        {deposits.length === 0 ? !payEntered && (
          <p className="text-sm text-muted-foreground py-2 text-center">
            {total === null ? "No statement covers this pay period." : "No money in from your statement this period yet."}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {deposits.map((tx) => (
              <li key={tx.id} className="flex items-center gap-3 py-1.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground wrap-break-word">{cleanDescription(tx.description)}</p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">{formatDate(tx.date)}{tx.countsFrom && <> · counts from payday</>}</span>
                    {payIds.has(tx.id) && (
                      <span className="text-xs font-medium bg-secondary text-foreground px-1.5 py-0.5 rounded-full">Pay</span>
                    )}
                  </div>
                </div>
                <span className="text-sm font-medium text-foreground tabular-nums font-mono shrink-0">
                  +{formatCurrency(tx.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {paidBackExtra > 0 && (
          <div className="flex items-center gap-3 py-1.5 border-t border-border">
            <p className="flex-1 min-w-0 text-sm text-foreground">Paid back beyond what you spent</p>
            <span className="text-sm font-medium text-foreground tabular-nums font-mono shrink-0">+{formatCurrency(paidBackExtra)}</span>
          </div>
        )}
      </div>
      <div className="shrink-0 mt-1.5 pt-1.5 border-t border-border flex items-center gap-3">
        <p className="text-xs text-muted-foreground flex-1">
          {salaryFromStatement && salaryBasis > 0
            ? "Your pay arrived, so it's used instead of the amount you entered."
            : "Transactions you've left out don't appear here."}
          {hasRefunds && " Refunds and money paid back come off your spending instead."}
        </p>
        <button type="button" onClick={onManage} className="tap-area text-xs text-primary hover:underline shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded">
          Manage →
        </button>
      </div>
    </>
  );
}
