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
  needs: { spent: number; budget: number };
  savings: { saved: number; target: number };
  /** What came in minus what went out, as "Left this period" says; below zero when overspent. */
  carried: number;
}

/** What a finished pay period carries over. */
export function carriedPeriod(periodKey: string, { summary, budgetAllocations }: Pick<Budget, "summary" | "budgetAllocations">): CarriedPeriod {
  return {
    periodKey,
    needs: { spent: summary.needs, budget: budgetAllocations.needs },
    savings: { saved: summary.savings, target: budgetAllocations.savings },
    carried: summary.remaining,
  };
}

/** How much of the period's savings target was saved, in whole percent; null with no target. */
export function savedPercent({ savings }: Pick<CarriedPeriod, "savings">): number | null {
  return savings.target > 0 ? Math.round((savings.saved / savings.target) * 100) : null;
}

export interface CarriedTotals {
  /** Added to Safe to spend: every period's part together. */
  carried: number;
  needs: { spent: number; budget: number };
}

export function carriedTotals(periods: CarriedPeriod[]): CarriedTotals {
  const sum = (of: (p: CarriedPeriod) => number) => roundMoney(periods.reduce((s, p) => s + of(p), 0));
  return {
    carried: sum((p) => p.carried),
    needs: { spent: sum((p) => p.needs.spent), budget: sum((p) => p.needs.budget) },
  };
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
 * is its total since the month picked. Savings stays this period's own.
 */
export function circlesWithCarried<T extends Record<"Needs" | "Wants" | "Savings", { spent: number; allocated: number }>>(now: T, past: CarriedTotals): T {
  return {
    ...now,
    Needs: { ...now.Needs, spent: roundMoney(now.Needs.spent + past.needs.spent), allocated: roundMoney(now.Needs.allocated + past.needs.budget) },
    Wants: { ...now.Wants, allocated: roundMoney(now.Wants.allocated + past.carried) },
  };
}

/** The setting ticked or unticked, or from another month; the month is kept while it's off. */
export function carryingOver(s: Settings, change: { on?: boolean; from?: string }): Settings {
  return { ...s, carriedOver: { on: false, ...s.carriedOver, ...change } };
}
