import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { LoadMore } from "@/components/ui/LoadMore";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Transaction } from "@/types";
import { SortHeader } from "./SortHeader";
import { TransactionRow } from "./TransactionRow";
import type { SortDir, SortField } from "../listState";

/** The list card: loading rows, the empty state, or the sortable header and rows. */
export function TransactionList({
  isLoading, rows, total, empty, scope, place, elsewhere, onSearchAllDates, sort, onSort, showCategory, allSelected, onToggleAll,
  selectMode, selected, today, onDelete, onEdit, onCheck, onCategory, moneyInOf, onMoneyIn, goalOf, onGoal, onLoadMore,
}: {
  isLoading: boolean;
  /** The rows on screen (a page of `total`). */
  rows: Transaction[];
  total: number;
  /**
   * Why the list is empty: transactions failed to load, nothing matches the
   * search or filters, or nothing at all is dated in the range.
   */
  empty: "load-error" | "search" | "filters" | "no-data";
  /** The dates the list covers, e.g. "24 May – 23 Jun": a search looks only there. */
  scope: string;
  /** The list or category on screen ("Spending", "Needs"), for saying where a search found nothing. */
  place: string;
  /** Matches for the search in another category or list, and a way to show them. */
  elsewhere?: { count: number; where: string; show: () => void };
  /** Widens a search to every date; absent when there's nothing to widen to. */
  onSearchAllDates?: () => void;
  sort: { field: SortField; dir: SortDir };
  onSort: (field: SortField) => void;
  showCategory: boolean;
  allSelected: boolean;
  onToggleAll: () => void;
  selectMode: boolean;
  selected: Set<string>;
  today: string;
  onDelete: (id: string) => void | Promise<void>;
  onEdit: (id: string) => void;
  onCheck: (id: string, range?: boolean) => void;
  onCategory: (tx: Transaction) => void;
  /** What a payment in is, and whether that can be changed; undefined for rows it doesn't apply to. */
  moneyInOf?: (tx: Transaction) => { label: string; canChange: boolean } | undefined;
  onMoneyIn?: (tx: Transaction) => void;
  /** A savings row's goal name (null for none); undefined for rows that can't be in a goal. */
  goalOf?: (tx: Transaction) => string | null | undefined;
  onGoal?: (tx: Transaction) => void;
  onLoadMore: () => void;
}) {
  return (
    // Clipped, not hidden: overflow-hidden would stop the column header sticking.
    <Card className="overflow-clip">
      <CardContent className="p-0">
        {isLoading ? (
          // Shaped like the rows: tick, date, name, category, amount.
          <div className="divide-y divide-border">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-center gap-1.5 sm:gap-3 py-3 px-1.5 sm:px-2" aria-hidden>
                <div className="w-8 sm:w-7 shrink-0"><Skeleton className="size-4" /></div>
                <div className="w-12 sm:w-14 shrink-0"><Skeleton className="h-3.5 w-10" /></div>
                <div className="flex-1 min-w-0 md:max-w-md lg:max-w-lg"><Skeleton className={cn("h-3.5", ["w-1/2", "w-1/3", "w-2/3", "w-2/5"][i % 4])} /></div>
                <div className="hidden sm:block w-28 shrink-0"><Skeleton className="h-3.5 w-16" /></div>
                <div className="ml-auto w-20 sm:w-24 shrink-0 flex justify-end"><Skeleton className="h-3.5 w-16" /></div>
              </div>
            ))}
          </div>
        ) : total === 0 ? (
          empty === "load-error" ? (
            // The error above says why; "try adjusting your filters" would mislead.
            <p className="py-12 text-center text-muted-foreground text-sm">Nothing to show until your transactions load.</p>
          ) : empty === "no-data" ? (
            <div className="py-12 text-center">
              <p className="text-muted-foreground text-sm">Nothing in {scope} yet</p>
              <Link href="/upload" className="inline-flex min-h-11 items-center text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
                Add a statement
              </Link>
            </div>
          ) : empty === "search" && elsewhere ? (
            // The filters hide the matches, not the dates: say where they are.
            <div className="py-12 text-center">
              <p className="text-muted-foreground text-sm">No matches in {place}</p>
              <button type="button" onClick={elsewhere.show} className="min-h-11 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
                Show {elsewhere.count} in {elsewhere.where}
              </button>
            </div>
          ) : empty === "search" ? (
            <div className="py-12 text-center">
              <p className="text-muted-foreground text-sm">No matches in {scope}</p>
              {onSearchAllDates && (
                <button type="button" onClick={onSearchAllDates} className="min-h-11 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
                  Search all dates
                </button>
              )}
            </div>
          ) : (
            <div className="py-12 text-center">
              <p className="text-muted-foreground text-sm">No transactions found</p>
              <p className="text-muted-foreground text-xs mt-1">Try another category or list</p>
            </div>
          )
        ) : (
          <>
            <div role="table" aria-label="Transactions" aria-rowcount={total + 1}>
            {/* Stays in view under the top bar while the list scrolls: the labels, the sort and "select all". */}
            <div role="row" aria-rowindex={1} className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex items-center gap-1.5 sm:gap-3 px-1.5 sm:px-2 py-2 border-b border-border bg-card text-xs font-semibold uppercase sm:tracking-wider text-muted-foreground">
              <label role="columnheader" className="tap-area max-sm:after:inset-x-[-6px]! max-sm:after:inset-y-[-14px]! w-8 sm:w-7 shrink-0 flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleAll}
                  aria-label={`Select all ${total} transactions`}
                  className="relative z-[1] size-4 cursor-pointer accent-primary"
                />
              </label>
              <SortHeader field="date" sort={sort} onSort={onSort} className="w-12 sm:w-14 shrink-0" />
              <SortHeader field="description" sort={sort} onSort={onSort} className="flex-1 min-w-0 md:max-w-md lg:max-w-lg text-left" />
              <SortHeader field="category" sort={sort} onSort={onSort} className={cn("hidden sm:flex w-28 shrink-0", !showCategory && "invisible pointer-events-none")} />
              <SortHeader field="amount" sort={sort} onSort={onSort} className="ml-auto w-20 sm:w-24 shrink-0 justify-end" />
            </div>
            <div className="divide-y divide-border">
              {rows.map((tx, i) => {
                // Only entries the user typed in can be edited or deleted, and not while ticking rows.
                const editable = !selectMode && tx.source === "manual";
                const moneyIn = moneyInOf?.(tx);
                return (
                  <TransactionRow
                    key={tx.id}
                    rowIndex={i + 2}
                    transaction={tx}
                    today={today}
                    onDelete={editable ? onDelete : undefined}
                    onEdit={editable ? onEdit : undefined}
                    selectMode={selectMode}
                    checked={selected.has(tx.id)}
                    onCheck={onCheck}
                    onCategory={onCategory}
                    moneyIn={moneyIn?.label}
                    onMoneyIn={moneyIn?.canChange ? onMoneyIn : undefined}
                    goalName={goalOf?.(tx)}
                    onGoal={onGoal}
                    showCategory={showCategory}
                    // Sorted by date, each day's date shows once, on its first row.
                    showDate={sort.field !== "date" || i === 0 || rows[i - 1].date !== tx.date}
                    endsDay={sort.field === "date" && i < rows.length - 1 && rows[i + 1].date !== tx.date}
                  />
                );
              })}
            </div>
            </div>
            <LoadMore remaining={total - rows.length} onClick={onLoadMore} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
