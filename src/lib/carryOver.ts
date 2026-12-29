import type { Settings, Transaction } from "@/types";
import { addMonths, inRange, type DateRange } from "@/lib/periods";
import { roundMoney } from "@/lib/utils";

/**
 * Carrying over: each pay period starts with what was left, or overspent, in
 * the last one. The amount is worked out from the figures every time and never
 * saved as a transaction, so a late statement corrects it by itself. It isn't
 * income or spending: budgets, Insights and yearly totals don't change.
 */

/** What an ended pay period left (below zero: overspent), or null when its statements or its pay aren't all known. */
export type LeftOf = (periodKey: string) => number | null;

/**
 * What a pay period starts with. Everything left since carrying over began adds
 * up, so an overspend goes on being carried until it's made up for. A period
 * whose figures aren't complete adds nothing: a guess could say there's more to
 * spend than there is. Nothing is carried into a period that hasn't started.
 */
export function carriedInto(periodKey: string, currentKey: string, setting: Settings["carryOver"], leftOf: LeftOf): number {
  if (!setting?.on || !setting.from || periodKey < setting.from || periodKey > currentKey) return 0;
  let carried = 0;
  for (let key = setting.from; key <= periodKey; key = addMonths(key, 1)) carried += leftOf(addMonths(key, -1)) ?? 0;
  return roundMoney(carried);
}

/** An amount typed in by hand is often rounded, so one this close counts as the same. */
const BY_HAND_WITHIN = 1;

/**
 * Whether the user already entered last period's amount themselves in this
 * range: a typed-in expense for an overspend, or money in for what was left.
 */
export function enteredByHand(transactions: Transaction[], range: DateRange, left: number): boolean {
  if (left === 0) return false;
  const type = left < 0 ? "expense" : "income";
  return transactions.some((t) =>
    t.source === "manual" && !t.excluded && t.type === type && inRange(t.date, range) && Math.abs(t.amount - Math.abs(left)) < BY_HAND_WITHIN
  );
}
