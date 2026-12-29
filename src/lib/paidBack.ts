import type { Transaction } from "@/types";
import { parseDateStr, toDateStr } from "@/lib/periods";
import { roundMoney } from "@/lib/utils";

/** People mostly send their share within a few days of the purchase it's for. */
export const PAID_BACK_DAYS = 7;

const daysBefore = (date: string, days: number) => {
  const d = parseDateStr(date);
  d.setDate(d.getDate() - days);
  return toDateStr(d);
};

/**
 * Which payments from people are taken for their share of something: those with
 * a purchase at least as big in the week up to them. A bigger one, or one with
 * nothing to be a share of, is more likely a gift, and calling it paid back
 * would make spending look lower than it was. Each purchase is paid back up to
 * what it cost, so shares of a dinner count until they cover it.
 */
export function paidBackIds(payments: Transaction[], spending: Transaction[]): Set<string> {
  const byDay = new Map<string, { tx: Transaction; left: number }[]>();
  for (const tx of spending) {
    if (tx.type !== "expense" || tx.excluded || tx.category === "Savings") continue;
    const day = byDay.get(tx.date);
    if (day) day.push({ tx, left: tx.amount });
    else byDay.set(tx.date, [{ tx, left: tx.amount }]);
  }
  const ids = new Set<string>();
  for (const p of [...payments].sort((a, b) => a.date.localeCompare(b.date))) {
    if (p.excluded) continue;
    // The nearest day first: a share is usually sent soon after.
    for (let back = 0; back <= PAID_BACK_DAYS; back++) {
      const bought = byDay.get(daysBefore(p.date, back))?.find((b) => b.tx.currency === p.currency && b.left >= p.amount);
      if (!bought) continue;
      bought.left = roundMoney(bought.left - p.amount);
      ids.add(p.id);
      break;
    }
  }
  return ids;
}
