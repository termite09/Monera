import { describe, it, expect } from "vitest";
import { pairRefunds, refundedPurchase } from "@/lib/refunds";
import { userChangesApplier } from "@/lib/pipeline";
import { groupByMerchant } from "@/lib/insights";
import type { Transaction, CategoryRule } from "@/types";

let seq = 0;
const tx = (p: Partial<Transaction> & { amount: number; date: string; description: string }): Transaction => ({
  id: `r${seq++}`, type: "expense", currency: "EUR", category: "Uncategorized", source: "statement", categorySource: "auto", excluded: false, ...p,
});
const refund = (p: Partial<Transaction> & { amount: number; date: string; description: string }) => tx({ type: "income", refund: true, ...p });

const apply = (txs: Transaction[], rules: CategoryRule[] = [], excludedIds: string[] = []) =>
  userChangesApplier({
    rules, overrides: {}, excludedIds,
    settings: { savingsVaultKeywords: [], repaymentsReduceSpending: false, salaryKeywords: [], paydayOfMonth: 1, notPayIds: [] },
    expectedPay: 0,
  })(txs);

describe("one refund-pairing rule", () => {
  it("prefers a purchase sharing a word with the refund over a later one of the same amount", () => {
    const amazon = tx({ description: "Amazon", amount: 20, date: "2026-06-02" });
    const lidl = tx({ description: "Lidl", amount: 20, date: "2026-06-03" });
    expect(refundedPurchase(refund({ description: "Refund from Amazon", amount: 20, date: "2026-06-05" }), [amazon, lidl])).toBe(amazon);
  });

  it("skips a purchase the user left out", () => {
    const uber = tx({ description: "Uber", amount: 20, date: "2026-06-02" });
    const cash = tx({ description: "Cash to Bob", amount: 20, date: "2026-06-03", excluded: true });
    expect(refundedPurchase(refund({ description: "Refund", amount: 20, date: "2026-06-05" }), [uber, cash])).toBe(uber);
  });

  it("pays each purchase back once, oldest refund first", () => {
    const a = tx({ description: "Shop", amount: 15, date: "2026-06-01" });
    const b = tx({ description: "Shop", amount: 15, date: "2026-06-02" });
    const r1 = refund({ description: "Refund", amount: 15, date: "2026-06-03" });
    const r2 = refund({ description: "Refund", amount: 15, date: "2026-06-04" });
    const pairs = pairRefunds([r2, r1], [a, b]);
    expect(pairs.get(r1.id)).toBe(b);
    expect(pairs.get(r2.id)).toBe(a);
  });

  it("the categorizer and Insights agree: Amazon's refund is Wants and nets Amazon, not Lidl (rule lidl → Needs)", () => {
    const amazon = tx({ description: "Amazon", amount: 20, date: "2026-06-02" });
    const lidl = tx({ description: "Lidl", amount: 20, date: "2026-06-03" });
    const back = refund({ description: "Refund from Amazon", amount: 20, date: "2026-06-05" });
    const out = apply([amazon, lidl, back], [{ keyword: "lidl", category: "Needs" }]);
    const byId = new Map(out.map((t) => [t.id, t]));
    expect(byId.get(back.id)?.category).toBe("Wants");

    const charges = out.filter((t) => t.type === "expense");
    const groups = groupByMerchant(charges, out.filter((t) => t.refund));
    const total = (name: string) => groups.find((g) => g.name.toLowerCase().includes(name))?.total;
    expect(total("amazon")).toBe(0);
    expect(total("lidl")).toBe(20);
  });

  it("a refund for a left-out purchase goes to the one that still counts, on both sides", () => {
    const uber = tx({ description: "Uber", amount: 20, date: "2026-06-02" });
    const cash = tx({ description: "Cash to Bob", amount: 20, date: "2026-06-03" });
    const back = refund({ description: "Refund", amount: 20, date: "2026-06-05" });
    const out = apply([uber, cash, back], [], [cash.id]);
    const counted = out.filter((t) => !t.excluded);
    const groups = groupByMerchant(counted.filter((t) => t.type === "expense"), counted.filter((t) => t.refund), out.filter((t) => t.type === "expense"));
    expect(groups.find((g) => g.name.toLowerCase().includes("uber"))?.total).toBe(0);
  });
});
