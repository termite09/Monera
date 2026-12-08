import type { Transaction } from "@/types";
import { chargeNameMatcher } from "@/lib/chargeNames";

const REFUND_LOOKBACK_DAYS = 90;
const DAY_MS = 86_400_000;

/** A purchase that could take a refund, with its date parsed once. */
interface Candidate {
  tx: Transaction;
  time: number;
}

/**
 * Purchases that can take a refund (not left out), grouped by amount and then
 * currency, each group newest first. The sort is stable, so ties keep the
 * order they came in.
 */
function groupPurchases(purchases: Transaction[]): Map<number, Map<string, Candidate[]>> {
  const groups = new Map<number, Map<string, Candidate[]>>();
  for (const tx of purchases) {
    if (tx.excluded) continue;
    let byCurrency = groups.get(tx.amount);
    if (!byCurrency) groups.set(tx.amount, (byCurrency = new Map()));
    const group = byCurrency.get(tx.currency);
    const candidate = { tx, time: Date.parse(tx.date) };
    if (group) group.push(candidate);
    else byCurrency.set(tx.currency, [candidate]);
  }
  for (const byCurrency of groups.values())
    for (const group of byCurrency.values()) group.sort((a, b) => b.tx.date.localeCompare(a.tx.date));
  return groups;
}

/** The refund's purchase among its group (see refundedPurchase), skipping any `skip` rules out. */
function pick(refund: Transaction, groups: Map<number, Map<string, Candidate[]>>, skip: (p: Transaction) => boolean): Transaction | undefined {
  // NaN never equals itself, so a NaN amount never matches (Map keys would).
  if (Number.isNaN(refund.amount)) return undefined;
  const group = groups.get(refund.amount)?.get(refund.currency);
  if (!group) return undefined;
  const refundTime = Date.parse(refund.date);
  let named: ((other: string) => boolean) | undefined;
  let latest: Transaction | undefined;
  for (const { tx, time } of group) {
    if (tx.date > refund.date || !(refundTime - time <= REFUND_LOOKBACK_DAYS * DAY_MS) || skip(tx)) continue;
    latest ??= tx;
    named ??= chargeNameMatcher(refund.description);
    if (named(tx.description)) return tx;
  }
  return latest;
}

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
  return pick(refund, groupPurchases(purchases), () => false);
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
  // Grouped once, so each refund looks only at purchases of its own amount.
  const groups = groupPurchases(purchases);
  for (const r of [...refunds].sort((a, b) => a.date.localeCompare(b.date))) {
    const p = pick(r, groups, (c) => used.has(c.id) || !allowed(r, c));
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
  // For refunds already left out (not paired above): grouped once, when first needed.
  let groups: ReturnType<typeof groupPurchases> | undefined;
  for (const t of leavingOut) {
    if (t.refund) {
      const purchase = purchaseOf.has(t.id) ? purchaseOf.get(t.id) : pick(t, (groups ??= groupPurchases(purchases)), () => false);
      if (counted(purchase)) partners.set(purchase.id, purchase);
    } else if (t.type === "expense") {
      for (const r of refundsOf.get(t.id) ?? []) if (counted(r)) partners.set(r.id, r);
    }
  }
  return [...partners.values()];
}
