import type { PeriodSummary, PeriodTiming, Transaction } from "@/types";
import type { DateRange } from "@/lib/periods";
import type { UpcomingBill } from "@/lib/safeToSpend";

/** The first day any statement covers: its oldest row, or where the coverage starts. Null with no statements. */
export function firstStatementDay(transactions: { date: string; source: string }[], coverageFrom: string | null | undefined): string | null {
  let first: string | null = coverageFrom ?? null;
  for (const t of transactions) if (t.source === "statement" && (first === null || t.date < first)) first = t.date;
  return first;
}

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

/** Bills still to come, by category. Wants and anything not yet sorted count as Wants. */
export function billsByCategory(items: UpcomingBill[]): { Needs: number; Wants: number; Savings: number } {
  const due = { Needs: 0, Wants: 0, Savings: 0 };
  for (const b of items) {
    const cat = b.category === "Needs" || b.category === "Savings" ? b.category : "Wants";
    due[cat] = Math.round((due[cat] + b.amount) * 100) / 100;
  }
  return due;
}

/** The known bills of a period that hasn't started: its dated, generated or typed-in charges. */
export function periodBills(transactions: Transaction[], range: DateRange): UpcomingBill[] {
  return transactions
    .filter((tx) => !tx.excluded && tx.type === "expense" && tx.date >= range.from && tx.date <= range.to)
    .map((tx) => ({ name: tx.description, amount: tx.amount, date: tx.date, source: tx.source, category: tx.category }))
    .sort((a, b) => a.date.localeCompare(b.date));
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
