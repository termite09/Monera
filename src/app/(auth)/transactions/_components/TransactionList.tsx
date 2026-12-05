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
  isLoading, rows, total, empty, sort, onSort, showCategory, allSelected, onToggleAll,
  selectMode, selected, today, onDelete, onEdit, onCheck, onCategory, onLoadMore,
}: {
  isLoading: boolean;
  /** The rows on screen (a page of `total`). */
  rows: Transaction[];
  total: number;
  /** Why the list is empty: transactions failed to load, or nothing matches the search or filters. */
  empty: "load-error" | "search" | "filters";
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
  onLoadMore: () => void;
}) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-0">
        {isLoading ? (
          <div className="flex flex-col gap-2 p-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : total === 0 ? (
          empty === "load-error" ? (
            // The error above says why; "try adjusting your filters" would mislead.
            <p className="py-12 text-center text-muted-foreground text-sm">Nothing to show until your transactions load.</p>
          ) : (
            <div className="py-12 text-center">
              <p className="text-muted-foreground text-sm">No transactions found</p>
              <p className="text-muted-foreground text-xs mt-1">{empty === "search" ? "Try a different search" : "Try adjusting your filters"}</p>
            </div>
          )
        ) : (
          <>
            <div className="flex items-center gap-1.5 sm:gap-3 px-1.5 sm:px-2 py-2 border-b border-border bg-secondary/40 text-xs font-semibold uppercase sm:tracking-wider text-muted-foreground">
              <SortHeader field="date" sort={sort} onSort={onSort} className="w-12 sm:w-14 shrink-0" />
              <SortHeader field="description" sort={sort} onSort={onSort} className="flex-1 min-w-0 text-left" />
              <SortHeader field="category" sort={sort} onSort={onSort} className={cn("hidden sm:flex w-24 shrink-0", !showCategory && "invisible pointer-events-none")} />
              <SortHeader field="amount" sort={sort} onSort={onSort} className="w-18 sm:w-24 shrink-0 justify-end" />
              <label className="w-11 sm:w-12 min-h-11 -my-3 shrink-0 flex items-center justify-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleAll}
                  aria-label={`Select all ${total} transactions`}
                  className="size-4 cursor-pointer accent-primary"
                />
              </label>
            </div>
            <div className="divide-y divide-border">
              {rows.map((tx) => {
                // Only entries the user typed in can be edited or deleted, and not while ticking rows.
                const editable = !selectMode && tx.source === "manual";
                return (
                  <TransactionRow
                    key={tx.id}
                    transaction={tx}
                    today={today}
                    onDelete={editable ? onDelete : undefined}
                    onEdit={editable ? onEdit : undefined}
                    selectMode={selectMode}
                    checked={selected.has(tx.id)}
                    onCheck={onCheck}
                    onCategory={onCategory}
                    showCategory={showCategory}
                  />
                );
              })}
              <LoadMore remaining={total - rows.length} onClick={onLoadMore} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
