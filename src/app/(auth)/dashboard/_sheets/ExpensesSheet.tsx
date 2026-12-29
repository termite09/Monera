import { Transaction, Category, PeriodSummary } from "@/types";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SheetTotal } from "./SheetTotal";
import { formatCurrency, formatDate, cleanDescription } from "@/lib/format";
import { getCategorySwatchClass } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { isPaidBack } from "@/lib/moneyIn";
import { ChevronRight } from "lucide-react";

interface Props {
  summary: PeriodSummary;
  /** The Spent card's figure; null when no statement covers the period yet. */
  total: number | null;
  /** Spoken in place of the dash. */
  noneLabel?: string;
  uncategorizedExpense: number;
  periodExpenseTxs: Transaction[];
  expandedCat: "Needs" | "Wants" | null;
  setExpandedCat: (cat: "Needs" | "Wants" | null) => void;
  /** Opens Transactions filtered to unsorted items. */
  onSort: () => void;
  /** This period's Needs and Wants budgets, to explain each circle. */
  budget: { Needs: number; Wants: number };
  /** Bills still to come before payday: the circles count them, so this says so. */
  due: { Needs: number; Wants: number };
  /** The period hasn't started: its bills are due this period, not "before payday". */
  upcoming?: boolean;
}

export function ExpensesSheet({ summary, total, noneLabel, uncategorizedExpense, periodExpenseTxs, expandedCat, setExpandedCat, onSort, budget, due, upcoming = false }: Props) {
  // Not-yet-sorted spending counts as Wants (the flexible budget), as it does on
  // the dashboard circle — so the numbers match wherever you look.
  const categories: { key: "Needs" | "Wants"; amount: number; includes: Category[] }[] = [
    { key: "Needs", amount: summary.needs, includes: ["Needs"] },
    { key: "Wants", amount: summary.wants + uncategorizedExpense, includes: ["Wants", "Uncategorized"] },
  ];

  return (
    <>
      <SheetHeader className="shrink-0 mb-0.5">
        <SheetTitle>Spent this period</SheetTitle>
      </SheetHeader>
      <SheetTotal amount={total} noneLabel={noneLabel} />
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col gap-0.5 pb-1">
        {categories.map((cat) => {
          const isOpen = expandedCat === cat.key;
          const catTxs = periodExpenseTxs.filter((tx) => cat.includes.includes(tx.category));
          return (
            <div key={cat.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setExpandedCat(isOpen ? null : cat.key)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-secondary transition-colors text-left w-full"
              >
                <span className={cn("size-2.5 rounded-sm shrink-0", getCategorySwatchClass(cat.key))} aria-hidden />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium">{cat.key}</span>
                  {budget[cat.key] > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      of <span className="font-mono tabular-nums">{formatCurrency(budget[cat.key])}</span> budget
                    </span>
                  )}
                  {due[cat.key] > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      <span className="font-mono tabular-nums">{formatCurrency(due[cat.key])}</span> {upcoming ? "due this period" : "more due before payday"}
                    </span>
                  )}
                </span>
                {/* With no statement for the period, nothing spent is known: a dash, like the total. */}
                <span className="text-sm tabular-nums font-mono text-foreground mr-1">{total === null ? "—" : formatCurrency(cat.amount)}</span>
                <ChevronRight size={14} className={cn("text-muted-foreground shrink-0 transition-transform duration-200", isOpen && "rotate-90")} aria-hidden />
              </button>
              {isOpen && (
                <div className="mx-3 mb-1 rounded-xl border border-border overflow-hidden">
                  {catTxs.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-2 px-4">No transactions</p>
                  ) : (
                    <div className="divide-y divide-border">
                      {catTxs.map((tx) => (
                        <div key={tx.id} className="flex items-center gap-3 px-4 py-2">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-foreground wrap-break-word">{cleanDescription(tx.description)}</p>
                            <p className="text-xs text-muted-foreground">
                              {formatDate(tx.date)}{tx.type === "income" ? (isPaidBack(tx) ? " · Paid back" : " · Refund") : tx.category === "Uncategorized" && " · Uncategorized"}
                            </p>
                          </div>
                          <span className="text-sm tabular-nums font-mono text-foreground shrink-0">
                            {tx.type === "income" && "+"}{formatCurrency(tx.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="shrink-0 text-xs text-muted-foreground pt-2 border-t border-border">
        {uncategorizedExpense > 0 && (
          <>
            <span className="font-mono tabular-nums">{formatCurrency(uncategorizedExpense)}</span>{" "}uncategorized ·{" "}
            <button type="button" onClick={onSort} className="tap-area underline underline-offset-2 hover:text-foreground rounded-sm">Categorize</button>{" · "}
          </>
        )}
        Savings not included
      </p>
    </>
  );
}
