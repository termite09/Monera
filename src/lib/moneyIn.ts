import type { Category, Transaction } from "@/types";
import { isPay, type PayRule } from "@/lib/earlyPay";

/**
 * What money coming in is:
 *  - pay sets the budgets;
 *  - paid back (a friend's share of a dinner) comes off spending;
 *  - extra (a gift, something sold) is added on top, and no budget changes.
 * "income" is a deposit that could still be pay, while pay can't be told apart.
 */
export type MoneyInKind = "pay" | "paid-back" | "extra" | "income";

export const MONEY_IN_LABEL: Record<MoneyInKind, string> = { pay: "Pay", "paid-back": "Paid back", extra: "Extra", income: "Income" };

/** The category each choice is saved as, like any other category the user picks. Paid back comes off Wants. */
export const MONEY_IN_CATEGORY: Record<"paid-back" | "extra", Category> = { "paid-back": "Wants", extra: "Uncategorized" };

/** Money from people that came off spending: neither a shop's refund nor money moved out of savings. */
export function isPaidBack(tx: Transaction): boolean {
  return tx.type === "income" && !tx.refund && !tx.savingsMove && (tx.category === "Needs" || tx.category === "Wants");
}

export function moneyInKind(tx: Transaction, rule: PayRule): MoneyInKind {
  if (isPaidBack(tx)) return "paid-back";
  if (isPay(tx, rule, new Set(rule.notPayIds ?? []))) return "pay";
  const payTold = (rule.salaryKeywords ?? []).some((k) => k.trim() !== "") || (rule.expectedPay ?? 0) > 0;
  return payTold ? "extra" : "income";
}

/** Whether the user can say if it was paid back or extra: money in that isn't pay, a refund or their own savings. */
export function canChooseMoneyIn(tx: Transaction, rule: PayRule): boolean {
  return tx.type === "income" && !tx.refund && !tx.savingsMove && tx.category !== "Savings" && moneyInKind(tx, rule) !== "pay";
}
