import type { Transaction } from "@/types";
import { sameChargeName } from "@/lib/chargeNames";

const REFUND_LOOKBACK_DAYS = 90;
const DAY_MS = 86_400_000;

/**
 * The purchase a refund pays back: a purchase of the same amount and currency
 * on or before the refund, within 90 days, that still counts (a left-out
 * purchase can't take a refund). One whose name shares a word with the refund
 * ("Refund from Amazon" / "Amazon") comes first; otherwise the latest. Names
 * alone can't decide, since shops name refunds differently
 * ("www.shop.example*City" / "Refund from Shop").
 * The one rule for pairing, used by the categorizer, Insights and warnings.
 */
export function refundedPurchase(refund: Transaction, purchases: Transaction[]): Transaction | undefined {
  const refundTime = Date.parse(refund.date);
  const candidates = purchases
    .filter((p) => !p.excluded && p.amount === refund.amount && p.currency === refund.currency && p.date <= refund.date && refundTime - Date.parse(p.date) <= REFUND_LOOKBACK_DAYS * DAY_MS)
    .sort((a, b) => b.date.localeCompare(a.date));
  return candidates.find((p) => sameChargeName(p.description, refund.description)) ?? candidates[0];
}

/**
 * Every refund's purchase (by refund id), each purchase paid back once: refunds
 * are taken oldest first, so two €15 refunds go to two €15 purchases.
 * `allowed` narrows which purchases a refund may take (Insights keeps to the
 * refund's own category).
 */
export function pairRefunds(
  refunds: Transaction[],
  purchases: Transaction[],
  allowed: (refund: Transaction, purchase: Transaction) => boolean = () => true
): Map<string, Transaction> {
  const pairs = new Map<string, Transaction>();
  const used = new Set<string>();
  for (const r of [...refunds].sort((a, b) => a.date.localeCompare(b.date))) {
    const p = refundedPurchase(r, purchases.filter((c) => !used.has(c.id) && allowed(r, c)));
    if (!p) continue;
    used.add(p.id);
    pairs.set(r.id, p);
  }
  return pairs;
}

/**
 * For rows about to be left out: the other half of each refund pair that would
 * still count. Leaving out a refunded purchase alone makes spending look lower
 * (the refund is still taken off); leaving out the refund alone makes it look
 * higher. Halves being left out together, or already left out, aren't returned.
 */
export function partnersStillCounted(leavingOut: Transaction[], all: Transaction[]): Transaction[] {
  const leaving = new Set(leavingOut.map((t) => t.id));
  const purchases = all.filter((t) => t.type === "expense");
  const counted = (t: Transaction | undefined): t is Transaction => !!t && !t.excluded && !leaving.has(t.id);
  // Each refund is paired once, up front, rather than again for every row being
  // left out: leaving out a whole year at once stays quick.
  const refundsOf = new Map<string, Transaction[]>();
  const purchaseOf = new Map<string, Transaction | undefined>();
  // The same pairing as the figures (pairRefunds, counted refunds only), so a
  // warning always names the row the refund is really taken off.
  const countedRefunds = all.filter((r) => r.refund && !r.excluded);
  const pairs = pairRefunds(countedRefunds, purchases);
  for (const r of countedRefunds) {
    const p = pairs.get(r.id);
    purchaseOf.set(r.id, p);
    if (p) refundsOf.set(p.id, [...(refundsOf.get(p.id) ?? []), r]);
  }
  const partners = new Map<string, Transaction>();
  for (const t of leavingOut) {
    if (t.refund) {
      const purchase = purchaseOf.has(t.id) ? purchaseOf.get(t.id) : refundedPurchase(t, purchases);
      if (counted(purchase)) partners.set(purchase.id, purchase);
    } else if (t.type === "expense") {
      for (const r of refundsOf.get(t.id) ?? []) if (counted(r)) partners.set(r.id, r);
    }
  }
  return [...partners.values()];
}
