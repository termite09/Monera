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

/** Whether the user typed the amount into a pay period themselves (see enteredByHand). */
export type AddedByHand = (periodKey: string, amount: number) => boolean;

/**
 * What a pay period starts with. Everything left since carrying over began adds
 * up, so an overspend goes on being carried until it's made up for. A period
 * whose figures aren't complete adds nothing: a guess could say there's more to
 * spend than there is. Nothing is carried into a period that hasn't started.
 *
 * Where the user typed the amount in themselves, it isn't carried too (`byHand`):
 * their entry already counts, and reaches later periods through what that one
 * leaves. Checked every time, so deleting the entry brings the amount back.
 */
export function carriedInto(
  periodKey: string, currentKey: string, setting: Settings["carryOver"], leftOf: LeftOf, addedByHand: AddedByHand
): { amount: number; byHand: boolean } {
  let amount = 0;
  let byHand = false;
  if (!setting?.on || !setting.from || periodKey > currentKey) return { amount, byHand };
  for (let key = setting.from; key <= periodKey; key = addMonths(key, 1)) {
    amount = roundMoney(amount + (leftOf(addMonths(key, -1)) ?? 0));
    byHand = addedByHand(key, amount);
    if (byHand) amount = 0;
  }
  return { amount, byHand };
}

/**
 * An amount typed in by hand is often rounded, so one this close counts as the
 * same. Closer still for small amounts, or any coffee would match a €4 overspend.
 */
const closeTo = (amount: number) => Math.min(1, amount * 0.05);

/**
 * Whether the user already entered last period's amount themselves in this
 * range: a typed-in expense for an overspend, or money in for what was left.
 */
export function enteredByHand(transactions: Transaction[], range: DateRange, left: number): boolean {
  if (left === 0) return false;
  const amount = Math.abs(left);
  const type = left < 0 ? "expense" : "income";
  return transactions.some((t) =>
    t.source === "manual" && !t.excluded && t.type === type && inRange(t.date, range) && Math.abs(t.amount - amount) <= closeTo(amount)
  );
}
