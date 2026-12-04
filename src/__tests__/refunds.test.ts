import { describe, it, expect } from "vitest";
import { refundedPurchase, partnersStillCounted } from "@/lib/refunds";
import type { Transaction } from "@/types";

let seq = 0;
const tx = (p: Partial<Transaction> & { amount: number; date: string; description: string }): Transaction => ({
  id: `t${seq++}`, type: "expense", currency: "EUR", category: "Wants", source: "statement", categorySource: "auto", excluded: false, ...p,
});
const refund = (p: Partial<Transaction> & { amount: number; date: string; description: string }) => tx({ type: "income", refund: true, ...p });

describe("refundedPurchase", () => {
  const older = tx({ description: "Gadget Store", amount: 150, date: "2026-04-01" });
  const latest = tx({ description: "Gadget Store", amount: 150, date: "2026-05-02" });
  const other = tx({ description: "Book Nook", amount: 12, date: "2026-05-02" });

  it("is the latest purchase of the same amount on or before the refund", () => {
    expect(refundedPurchase(refund({ description: "Refund", amount: 150, date: "2026-05-03" }), [older, latest, other])).toBe(latest);
  });

  it("ignores purchases after the refund, or more than 90 days before it", () => {
    expect(refundedPurchase(refund({ description: "Refund", amount: 150, date: "2026-03-30" }), [older, latest])).toBeUndefined();
    expect(refundedPurchase(refund({ description: "Refund", amount: 150, date: "2026-08-15" }), [older, latest])).toBeUndefined();
  });
});

describe("partnersStillCounted", () => {
  const purchase = tx({ description: "www.shop.example*City", amount: 249.9, date: "2026-11-02" });
  const back = refund({ description: "Refund from Shop", amount: 249.9, date: "2026-11-02" });
  const unrelated = tx({ description: "Corner Grocer", amount: 40, date: "2026-11-02" });
  const all = [purchase, back, unrelated];

  it("leaving out a purchase finds its refund that still counts", () => {
    expect(partnersStillCounted([purchase], all)).toEqual([back]);
  });

  it("leaving out a refund finds the purchase that still counts", () => {
    expect(partnersStillCounted([back], all)).toEqual([purchase]);
  });

  it("finds nothing when both are being left out, the partner is already left out, or there's no refund", () => {
    expect(partnersStillCounted([purchase, back], all)).toEqual([]);
    expect(partnersStillCounted([purchase], [purchase, { ...back, excluded: true }, unrelated])).toEqual([]);
    expect(partnersStillCounted([unrelated], all)).toEqual([]);
  });
});
