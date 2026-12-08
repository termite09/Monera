import type { PeriodBudget } from "@/types";
import { moneyText, parseMoney } from "./money";

type Split = PeriodBudget["budgetRule"];

/** A saved pay as the form shows it: none (or 0, which means "use your usual pay") is an empty field. */
export const incomeText = moneyText;

/**
 * One pay period's own pay and split, with only what was changed written onto
 * the latest saved copy: a field left alone keeps whatever is saved for it
 * (another device's change included), and a split never edited here is never
 * copied in, so Basics keeps applying to it. Pay left empty means "use your
 * usual pay", and a split of null follows Basics again. With nothing of its own left, the period is dropped, so it reads
 * "Same as Basics" again.
 */
export function applyPeriodChange(
  budgets: Record<string, PeriodBudget>,
  periodKey: string,
  change: { income?: string; split?: Split | null }
): Record<string, PeriodBudget> {
  const current = budgets[periodKey] as Partial<PeriodBudget> | undefined;
  const income = change.income !== undefined ? Math.max(0, parseMoney(change.income) || 0) : current?.income ?? 0;
  // A split of null goes back to following Basics.
  const budgetRule = change.split === null ? undefined : change.split ?? current?.budgetRule;
  const rest = { ...budgets };
  if (!(income > 0) && !budgetRule) {
    delete rest[periodKey];
    return rest;
  }
  // A period may be saved without a split of its own (budget.ts falls back to Basics').
  const { budgetRule: _old, ...kept } = current ?? {};
  rest[periodKey] = { ...kept, month: periodKey, income, ...(budgetRule && { budgetRule }) } as PeriodBudget;
  return rest;
}
