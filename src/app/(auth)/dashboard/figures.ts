import type { PeriodSummary, PeriodTiming } from "@/types";
import type { DateRange } from "@/lib/periods";
import type { UpcomingBill } from "@/lib/safeToSpend";

/**
 * No statement touches this period (running or past): a confident number would be
 * a guess. That's before the first statement, or after the latest one.
 * An upcoming period hasn't happened, so it has nothing to cover.
 */
export function hasNoStatement(timing: PeriodTiming, range: DateRange, firstImported: string | null, latestImported: string | null): boolean {
  if (timing === "future") return false;
  return latestImported === null || latestImported < range.from || (firstImported !== null && firstImported > range.to);
}

/**
 * The part of the period the statements cover, when it's less than the whole of it
 * (they start after it begins, or stop before it ends). Null when they cover it all,
 * or don't touch it at all.
 */
export function partialCoverage(range: DateRange, firstImported: string | null, latestImported: string | null): DateRange | null {
  if (firstImported === null || latestImported === null) return null;
  if (latestImported < range.from || firstImported > range.to) return null;
  const from = firstImported > range.from ? firstImported : range.from;
  const to = latestImported < range.to ? latestImported : range.to;
  return from === range.from && to === range.to ? null : { from, to };
}

type Bucket = "Needs" | "Wants" | "Savings";

/** The budget bucket a category counts in: Wants and anything not yet sorted count as Wants. */
export function bucketOf(category: string): Bucket {
  return category === "Needs" || category === "Savings" ? category : "Wants";
}

/** Bills still to come, by category (see bucketOf). */
export function billsByCategory(items: UpcomingBill[]): { Needs: number; Wants: number; Savings: number } {
  const due = { Needs: 0, Wants: 0, Savings: 0 };
  for (const b of items) {
    const cat = bucketOf(b.category);
    due[cat] = Math.round((due[cat] + b.amount) * 100) / 100;
  }
  return due;
}

/**
 * When each category's bills still due fall: the last date, and whether they all
 * fall on that one day (so a ring can say "due 11 Dec" or "due by 15 Dec").
 */
export function dueDatesByCategory(items: UpcomingBill[]): Partial<Record<Bucket, { last: string; oneDay: boolean }>> {
  const out: Partial<Record<Bucket, { last: string; oneDay: boolean }>> = {};
  for (const b of items) {
    const cat = bucketOf(b.category);
    const seen = out[cat];
    if (!seen) out[cat] = { last: b.date, oneDay: true };
    else out[cat] = { last: b.date > seen.last ? b.date : seen.last, oneDay: seen.oneDay && b.date === seen.last };
  }
  return out;
}

/**
 * The headline figure: what can be spent before payday. What's still to save is
 * kept apart, so spending the headline still saves what was planned, and the
 * per-day figure is simply the headline divided by the days left. Never below
 * zero because of savings; below zero only when spending or bills already went
 * past the pay. What past months carried over (already in `safe`) changes the
 * headline by exactly its own amount, whatever is kept for savings.
 */
export function spendable(safe: number, toSave: number, carried = 0): { amount: number; forSavings: number } {
  if (carried !== 0) {
    const without = spendable(Math.round((safe - carried) * 100) / 100, toSave);
    return { ...without, amount: Math.round((without.amount + carried) * 100) / 100 };
  }
  if (safe <= 0) return { amount: safe, forSavings: 0 };
  const forSavings = Math.min(toSave, safe);
  return { amount: Math.round((safe - forSavings) * 100) / 100, forSavings };
}

/**
 * What's still to save towards the period's Savings target. A savings transfer
 * still due is already held back as a bill, so it isn't counted again.
 */
export function stillToSave(savingsBudget: number, saved: number, savingsDue: number): number {
  return Math.max(0, Math.round((savingsBudget - saved - savingsDue) * 100) / 100);
}

/**
 * The Income, Spent and Saved figures, exactly as both the cards and their panels
 * show them. Null shows "—": nothing is known (no statement) or nothing has happened
 * yet (an upcoming period).
 */
export function cardFigures({ timing, noStatement, summary }: { timing: PeriodTiming; noStatement: boolean; summary: PeriodSummary }) {
  const unknown = noStatement || timing === "future";
  return {
    // A period that ended with no statement: its pay can't be known either.
    income: noStatement && timing === "past" ? null : summary.income,
    spent: unknown ? null : summary.totalExpenses - summary.savings,
    saved: unknown ? null : summary.savings,
  };
}
