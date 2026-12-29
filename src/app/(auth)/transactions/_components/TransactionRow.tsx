"use client";

import { memo, useState, useRef, useEffect } from "react";
import { Repeat, Loader2, Pencil, ChevronDown, Target } from "lucide-react";
import { Transaction } from "@/types";
import { formatCurrency, formatShortDate, cleanDescription } from "@/lib/format";
import { getCategoryTextClass, getCategorySwatchClass } from "@/lib/categories";
import { cn } from "@/lib/utils";

interface TransactionRowProps {
  transaction: Transaction;
  /** Its place in the whole list (the header is 1), as only a page of rows is on screen. */
  rowIndex?: number;
  /** Today as "YYYY-MM-DD" — later rows are upcoming. */
  today: string;
  onDelete?: (id: string) => void | Promise<void>;
  onEdit?: (id: string) => void;
  selectMode?: boolean;
  checked?: boolean;
  /** `range` is true for shift-click, to select everything since the last pick. */
  onCheck?: (id: string, range?: boolean) => void;
  /** Opens the "Move to…" choice for this one transaction. */
  onCategory?: (tx: Transaction) => void;
  /** What money in is ("Paid back"), shown in place of a category; absent for refunds and savings. */
  moneyIn?: string;
  /** Opens the choice of what money in was; absent where there's nothing to choose (pay). */
  onMoneyIn?: (tx: Transaction) => void;
  showCategory?: boolean;
  /**
   * False on later rows of the same day (when sorted by date): the date is then
   * kept for screen readers only, so the column reads as days, not repeats.
   */
  showDate?: boolean;
  /** The last row of its day (when sorted by date): a slightly stronger line below marks where the next day starts. */
  endsDay?: boolean;
  /**
   * For savings: the goal it's in (null for none), shown under the name with a
   * way to change it. Undefined for rows that can't be in a goal.
   */
  goalName?: string | null;
  /** Opens the goal choice for this transfer. */
  onGoal?: (tx: Transaction) => void;
}

/**
 * One transaction in the list. Memoised: ticking one row's checkbox re-renders
 * that row only, as long as the parent passes stable callbacks.
 */
export const TransactionRow = memo(function TransactionRow({
  transaction,
  rowIndex,
  today,
  onDelete,
  onEdit,
  selectMode = false,
  checked = false,
  onCheck,
  onCategory,
  moneyIn,
  onMoneyIn,
  showCategory = true,
  showDate = true,
  endsDay = false,
  goalName,
  onGoal,
}: TransactionRowProps) {
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const autoHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (autoHideRef.current) clearTimeout(autoHideRef.current); }, []);

  const tx = transaction;
  const isIncome = tx.type === "income";
  const isRecurring = tx.source === "recurring";
  const excluded = tx.excluded;
  // The year is only worth the space when it isn't this year.
  const year = tx.date.slice(0, 4) === today.slice(0, 4) ? null : tx.date.slice(0, 4);
  // Future-dated rows (bills still to come) are listed but don't count yet.
  const isUpcoming = tx.date > today;

  const stop = (e: React.MouseEvent) => e.stopPropagation();
  const name = cleanDescription(tx.description);
  // Money in says what it is. A refund shows a category instead (read-only: it follows its purchase).
  const category = isIncome ? (
    !moneyIn ? <CategoryLabel tx={tx} />
    : onMoneyIn && !excluded && !selectMode ? (
      <button
        type="button"
        onClick={(e) => { stop(e); onMoneyIn(tx); }}
        aria-label={`${name} counts as: ${moneyIn}. Change`}
        className="tap-area -mx-1 -my-0.5 px-1 py-0.5 rounded-md hover:bg-secondary transition-colors inline-flex items-center gap-0.5 text-xs font-medium text-foreground whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {moneyIn}
        <ChevronDown size={11} className="text-muted-foreground" aria-hidden />
      </button>
    ) : <span className="text-xs text-muted-foreground">{moneyIn}</span>
  ) : onCategory && !excluded && !selectMode ? (
    <button
      type="button"
      onClick={(e) => { stop(e); onCategory(tx); }}
      aria-label={`Category of ${name}: ${tx.category}. Change`}
      className="tap-area -mx-1 -my-0.5 px-1 py-0.5 rounded-md hover:bg-secondary transition-colors inline-flex items-center gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CategoryLabel tx={tx} />
      <ChevronDown size={11} className="text-muted-foreground" aria-hidden />
    </button>
  ) : (
    <CategoryLabel tx={tx} />
  );

  return (
    <div
      className={cn(
        // One line per row; cells line up on the text baseline.
        "flex w-full items-baseline gap-1.5 sm:gap-3 py-2.5 px-1.5 sm:px-2 transition-colors",
        // Only rows that act on a click (while ticking) tint on hover.
        excluded ? "opacity-50 bg-muted/30" : selectMode && "cursor-pointer hover:bg-secondary/30",
        // Ticked: a tint and an accent down the left edge, so a few ticks stand out in a long list.
        // The list's dividers are bottom borders: this one darkens to separate the days.
        endsDay && "border-b-foreground/20!",
        checked && "bg-primary/10 shadow-[inset_2px_0_0_var(--color-primary)]"
      )}
      // Mouse convenience in select mode; the checkbox is the keyboard route.
      role="row"
      aria-rowindex={rowIndex}
      onClick={selectMode ? (e) => onCheck?.(tx.id, e.shiftKey) : undefined}
    >
      {/* Selection — first, as in most lists, so the amount is the right-hand edge */}
      <label role="cell" className="tap-area max-sm:after:inset-x-[-6px]! self-start shrink-0 w-8 sm:w-7 h-5 flex items-center cursor-pointer" onClick={stop}>
        {/* The box sits above the label's widened tap area, so a click on it reaches it directly. */}
        {onCheck && (
          <input
            type="checkbox"
            checked={checked}
            onChange={() => { /* handled in onClick so shift-click works */ }}
            onClick={(e) => onCheck(tx.id, e.shiftKey)}
            aria-label={`Select ${name}, ${isIncome ? "+" : "−"}${formatCurrency(tx.amount)}`}
            className="relative z-[1] size-4 cursor-pointer accent-primary rounded-sm"
          />
        )}
      </label>

      {/* Date — day and month; the year below only when it isn't this year. On later
          rows of the same day it's there for screen readers only (the cell keeps its width). */}
      <div role="cell" className={cn("shrink-0 w-12 sm:w-14 flex flex-col text-[13px] leading-5 text-muted-foreground tabular-nums", !showDate && "[&>span]:sr-only")}>
        <span>{formatShortDate(tx.date)}</span>
        {year && <span className="text-xs">{year}</span>}
      </div>

      {/* Description, then notes and, for your own entries, edit/delete. Capped from
          tablet up, so the name and its category stay close. */}
      {/* On phones a tag drops under a long name rather than squeezing it. */}
      <div role="cell" className="flex-1 min-w-0 md:max-w-md lg:max-w-lg flex flex-col gap-0.5">
        <span className={cn("flex flex-wrap sm:flex-nowrap items-baseline gap-x-1.5 gap-y-0.5 text-sm leading-5 min-w-0", isUpcoming ? "text-muted-foreground" : "text-foreground")}>
          {/* The bill icon sits inside the name, so on a narrow phone they wrap together. */}
          <span className={cn("min-w-0 wrap-break-word sm:truncate", excluded && "line-through")} title={name}>
            {isRecurring && (
              <Repeat size={12} className="inline-block align-[-1px] mr-1.5 text-muted-foreground" role="img" aria-label="Regular bill" />
            )}
            {name}
          </span>
          {/* Bills still to come: listed, not spent yet. */}
          {isUpcoming && <StatusTag title="Not spent yet, so not in Spent">Upcoming</StatusTag>}
          {/* Not settled when exported: the amount can still change, and a newer statement replaces it. */}
          {tx.pending && <StatusTag title="Not settled yet when exported: the amount can still change">Pending</StatusTag>}
        </span>
        {showCategory && category && <div className={cn("sm:hidden flex", isUpcoming && "opacity-60")}>{category}</div>}
        {/* Savings: the goal it's in, or a way to add it to one. */}
        {goalName !== undefined && onGoal && !excluded && !selectMode && (
          <button
            type="button"
            onClick={(e) => { stop(e); onGoal(tx); }}
            aria-label={goalName ? `Goal of ${name}: ${goalName}. Change` : `Add ${name} to a goal`}
            className={cn(
              "tap-area self-start -mx-1 px-1 rounded-md inline-flex items-center gap-1 text-xs hover:bg-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              goalName ? "text-foreground" : "text-primary"
            )}
          >
            <Target size={12} className="shrink-0 text-cat-savings" aria-hidden />
            {goalName ?? "Add to goal"}
            <ChevronDown size={11} className="text-muted-foreground" aria-hidden />
          </button>
        )}
        {/* Pay that came a few days early is counted in the pay period it's for. */}
        {tx.countsFrom && <span className="text-xs text-muted-foreground">Counts from payday, {formatShortDate(tx.countsFrom)}</span>}
        {tx.notes && <span className="text-xs text-muted-foreground wrap-break-word">{tx.notes}</span>}
        {tx.source === "manual" && (
          <span className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2" onClick={stop}>
            Added by you
            {onEdit && !confirmDelete && (
              <button type="button" onClick={() => onEdit(tx.id)} aria-label={`Edit ${name}`} className="tap-area underline underline-offset-2 hover:text-foreground">
                Edit
              </button>
            )}
            {onDelete && (confirmDelete ? (
              <>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  aria-label={`Confirm delete ${name}`}
                  onClick={async () => {
                    if (deleting) return;
                    setDeleting(true);
                    try {
                      await onDelete(tx.id);
                    } catch {
                      // Handled upstream; reset UI so the row doesn't stay spinning.
                    } finally {
                      setDeleting(false);
                      setConfirmDelete(false);
                    }
                  }}
                  disabled={deleting}
                  className="tap-area inline-flex items-center gap-1 font-medium text-destructive underline underline-offset-2 disabled:cursor-wait"
                >
                  {deleting && <Loader2 size={12} className="animate-spin" aria-hidden />}
                  Delete
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="tap-area underline underline-offset-2 hover:text-foreground">
                  Keep
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(true);
                  // Auto-dismiss after a few seconds if not confirmed — fallback for mobile
                  if (autoHideRef.current) clearTimeout(autoHideRef.current);
                  autoHideRef.current = setTimeout(() => setConfirmDelete(false), 5000);
                }}
                aria-label={`Delete ${name}`}
                className="tap-area underline underline-offset-2 hover:text-foreground"
              >
                Delete
              </button>
            ))}
          </span>
        )}
      </div>

      {/* Category — a fixed, left-aligned column right after the name, so every swatch
          lines up (under the name on phones). Always rendered (invisible when hidden) to keep the columns stable. */}
      <div role="cell" className={cn("hidden sm:flex self-start shrink-0 w-28 h-5 items-center", isUpcoming && "opacity-60", !showCategory && "invisible pointer-events-none")}>
        {category}
      </div>

      {/* Amount — last, right-aligned at the row's edge, so the column edge is straight.
          Bills still to come are muted: not spent yet. */}
      <span
        role="cell"
        className={cn(
          "ml-auto shrink-0 w-20 sm:w-24 text-[13px] sm:text-sm leading-5 tabular-nums text-right whitespace-nowrap",
          excluded ? "line-through text-muted-foreground" : isUpcoming ? "text-muted-foreground" : "text-foreground"
        )}
      >
        {isIncome ? "+" : "−"}{formatCurrency(tx.amount)}
      </span>
    </div>
  );
});

/** A small word after the name ("Pending", "Upcoming") that keeps the row one line high. */
function StatusTag({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <span title={title} className="shrink-0 rounded px-1.5 text-[11px] leading-4 font-medium text-muted-foreground bg-secondary">
      {children}
    </span>
  );
}

function CategoryLabel({ tx }: { tx: Transaction }) {
  return (
    <span className={cn("text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5", getCategoryTextClass(tx.category))}>
      <span className={cn("size-2 rounded-sm shrink-0", getCategorySwatchClass(tx.category))} aria-hidden />
      {tx.category}
      {tx.categorySource === "override" && (
        <Pencil size={10} className="shrink-0 text-muted-foreground" aria-label="Set by you — rules won't change it" role="img" />
      )}
    </span>
  );
}
