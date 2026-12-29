import type { Settings } from "@/types";
import type { Budget } from "@/lib/budget";
import { addMonths } from "@/lib/periods";
import { roundMoney } from "@/lib/utils";

/**
 * Carrying over: the money really left, or overspent, in past pay periods (what
 * came in, minus what was spent and saved), added to this one while the box on
 * the dashboard is ticked. Real money, not budgets: spending what was meant for
 * savings isn't a debt. Worked out from the figures every time and never saved,
 * so a late statement corrects it by itself.
 */

/** One past pay period's part in what's carried over. */
export interface CarriedPeriod {
  periodKey: string;
  savings: { saved: number; target: number };
  /** What came in minus what went out, as "Left this period" says; below zero when overspent. */
  carried: number;
}

/** What a finished pay period carries over. */
export function carriedPeriod(periodKey: string, { summary, budgetAllocations }: Pick<Budget, "summary" | "budgetAllocations">): CarriedPeriod {
  return {
    periodKey,
    savings: { saved: summary.savings, target: budgetAllocations.savings },
    carried: summary.remaining,
  };
}

/** How much of the period's savings target was saved, in whole percent; null with no target. */
export function savedPercent({ savings }: Pick<CarriedPeriod, "savings">): number | null {
  return savings.target > 0 ? Math.round((savings.saved / savings.target) * 100) : null;
}

/** Added to Safe to spend: every period's part together. */
export function carriedTotal(periods: CarriedPeriod[]): number {
  return roundMoney(periods.reduce((s, p) => s + p.carried, 0));
}

/** The pay periods from `from` up to the one before `currentKey`, newest first. */
export function periodsBefore(currentKey: string, from: string): string[] {
  const keys: string[] = [];
  // Capped so a bad saved month can't spin.
  for (let key = addMonths(currentKey, -1); key >= from && keys.length < 600; key = addMonths(key, -1)) keys.push(key);
  return keys;
}

/**
 * The circles' figures while carrying over. The money carried goes on the Wants
 * budget, the flexible one, so what's left there moves with Safe to spend. Needs
 * and Savings stay this period's own: past ones are already in what's carried,
 * and adding them again would count them twice.
 */
export function circlesWithCarried<T extends Record<"Wants", { spent: number; allocated: number }>>(now: T, carried: number): T {
  return { ...now, Wants: { ...now.Wants, allocated: roundMoney(now.Wants.allocated + carried) } };
}

/** The setting ticked or unticked, or from another month; the month is kept while it's off. */
export function carryingOver(s: Settings, change: { on?: boolean; from?: string }): Settings {
  return { ...s, carriedOver: { on: false, ...s.carriedOver, ...change } };
}
