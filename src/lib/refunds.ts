import type { Transaction } from "@/types";

const REFUND_LOOKBACK_DAYS = 90;
const DAY_MS = 86_400_000;

/**
 * The purchase a refund pays back: the latest purchase of the same amount on
 * or before the refund, within 90 days. Descriptions aren't compared, since
 * shops name refunds differently ("www.shop.example*City" / "Refund from Shop").
 * The one rule for pairing, used for a refund's category and for warnings.
 */
export function refundedPurchase(refund: Transaction, purchases: Transaction[]): Transaction | undefined {
  const refundTime = Date.parse(refund.date);
  return purchases
    .filter((p) => p.amount === refund.amount && p.date <= refund.date && refundTime - Date.parse(p.date) <= REFUND_LOOKBACK_DAYS * DAY_MS)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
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
  for (const r of all) {
    if (!r.refund) continue;
    const p = refundedPurchase(r, purchases);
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
