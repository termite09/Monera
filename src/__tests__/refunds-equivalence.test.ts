import { describe, it, expect } from "vitest";
import { pairRefunds, refundedPurchase } from "@/lib/refunds";
import { sameChargeName } from "@/lib/chargeNames";
import type { Category, Transaction } from "@/types";

// The pairing as it was before purchases were grouped by amount: every refund
// filtered and re-sorted the whole purchase list. The grouped version must give
// exactly the same pairs.
const DAY_MS = 86_400_000;
function oldRefundedPurchase(refund: Transaction, purchases: Transaction[]): Transaction | undefined {
  const refundTime = Date.parse(refund.date);
  const candidates = purchases
    .filter((p) => !p.excluded && p.amount === refund.amount && p.currency === refund.currency && p.date <= refund.date && refundTime - Date.parse(p.date) <= 90 * DAY_MS)
    .sort((a, b) => b.date.localeCompare(a.date));
  return candidates.find((p) => sameChargeName(p.description, refund.description)) ?? candidates[0];
}
function oldPairRefunds(refunds: Transaction[], purchases: Transaction[], allowed: (r: Transaction, p: Transaction) => boolean = () => true) {
  const pairs = new Map<string, Transaction>();
  const used = new Set<string>();
  for (const r of [...refunds].sort((a, b) => a.date.localeCompare(b.date))) {
    const p = oldRefundedPurchase(r, purchases.filter((c) => !used.has(c.id) && allowed(r, c)));
    if (!p) continue;
    used.add(p.id);
    pairs.set(r.id, p);
  }
  return pairs;
}

// Small deterministic PRNG so failures can be reproduced from the seed.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHOPS = ["Amazon", "Lidl", "Uber", "Zara", "Netflix.com", "www.shop.example*Nicosia", "Φούρνοι Ζορπάς", "Acme Ltd", "Card payment", "Bolt"];
// Refund names: the shop's own name, a renamed shop, or nothing distinctive.
const REFUND_NAMES = ["Refund from Amazon", "Refund", "Refund from Shop", "AMAZON EU", "Uber BV", "ζορπάς", "Zara Online", "Money back", "Refund from Lidl", "Acme Insurance Ltd", "Bolt Food"];
const CATEGORIES: Category[] = ["Needs", "Wants", "Savings", "Uncategorized"];

function randomData(seed: number) {
  const r = rng(seed);
  const pickOf = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  // Few amounts and few days, so ties, same-day rows and several refunds per
  // amount are common.
  const amounts = [5, 9.99, 15, 15, 20, 42.5, 100];
  const date = () => {
    const d = new Date(Date.UTC(2026, 0, 1) + Math.floor(r() * 200) * DAY_MS).toISOString().slice(0, 10);
    const roll = r();
    if (roll < 0.05) return `${d}T${String(Math.floor(r() * 24)).padStart(2, "0")}:15:00`;
    if (roll < 0.06) return "not a date";
    return d;
  };
  const base = { type: "expense" as const, source: "statement" as const, categorySource: "auto" as const };
  const purchases: Transaction[] = Array.from({ length: 40 + Math.floor(r() * 80) }, (_, i) => ({
    ...base, id: `p${i}`, date: date(), description: pickOf(SHOPS), amount: pickOf(amounts),
    currency: r() < 0.8 ? "EUR" : pickOf(["GBP", "USD"]), category: pickOf(CATEGORIES), excluded: r() < 0.1,
  }));
  const refunds: Transaction[] = Array.from({ length: 10 + Math.floor(r() * 40) }, (_, i) => ({
    ...base, type: "income", refund: true, id: `r${i}`, date: date(), description: pickOf(REFUND_NAMES),
    amount: r() < 0.02 ? NaN : pickOf(amounts), currency: r() < 0.8 ? "EUR" : pickOf(["GBP", "USD"]),
    category: pickOf(CATEGORIES), excluded: r() < 0.1,
  }));
  return { purchases, refunds };
}

const ids = (m: Map<string, Transaction>) => [...m].map(([r, p]) => [r, p.id]);

describe("refund pairing, grouped by amount", () => {
  it("pairs exactly as the old full scan did, on 500 random statements", () => {
    let paired = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const { purchases, refunds } = randomData(seed);
      const sameCategory = (rf: Transaction, p: Transaction) => p.category === rf.category;
      const expected = oldPairRefunds(refunds, purchases);
      expect(ids(pairRefunds(refunds, purchases)), `seed ${seed}`).toEqual(ids(expected));
      expect(ids(pairRefunds(refunds, purchases, sameCategory)), `seed ${seed} (same category)`).toEqual(ids(oldPairRefunds(refunds, purchases, sameCategory)));
      for (const rf of refunds) expect(refundedPurchase(rf, purchases), `seed ${seed} ${rf.id}`).toBe(oldRefundedPurchase(rf, purchases));
      paired += expected.size;
    }
    // The random data really does exercise pairing.
    expect(paired).toBeGreaterThan(2000);
  });
});
