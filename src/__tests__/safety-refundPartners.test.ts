import { describe, it, expect } from "vitest";
import type { Transaction } from "@/types";
import { partnersStillCounted } from "@/lib/refunds";
import { applyCategorizationRules } from "@/lib/categorizer";

const tx = (id: string, date: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id, date, description, amount, type: "expense", currency: "EUR", category: "Uncategorized",
  source: "statement", categorySource: "auto", excluded: false, ...extra,
});
const refund = (id: string, date: string, description: string, amount: number, extra: Partial<Transaction> = {}) =>
  tx(id, date, description, amount, { type: "income", refund: true, ...extra });

describe("refund warnings follow the figures' pairing", () => {
  it("names the purchase each refund is really taken off", () => {
    const a = tx("a", "2026-06-02", "Shop", 15);
    const b = tx("b", "2026-06-03", "Shop", 15);
    const r1 = refund("r1", "2026-06-05", "Card refund", 15);
    const r2 = refund("r2", "2026-06-06", "Card refund", 15);
    const all = [a, b, r1, r2];
    // r1 (oldest) takes the latest purchase b; r2 takes a.
    expect(partnersStillCounted([a], all).map((t) => t.id)).toEqual(["r2"]);
    expect(partnersStillCounted([r2], all).map((t) => t.id)).toEqual(["a"]);
    expect(partnersStillCounted([b], all).map((t) => t.id)).toEqual(["r1"]);
  });
});

describe("a left-out refund doesn't use up a purchase", () => {
  it("leaves the purchase for the refund that counts", () => {
    const rules = [{ keyword: "lidl", category: "Needs" as const }];
    const out = applyCategorizationRules([
      tx("p1", "2026-06-02", "Lidl", 20),
      refund("r-out", "2026-06-03", "Card refund", 20, { excluded: true }),
      refund("r-in", "2026-06-05", "Card refund", 20),
    ], rules, {});
    expect(out.find((t) => t.id === "r-in")?.category).toBe("Needs");
  });
});
