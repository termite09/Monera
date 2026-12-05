import { describe, it, expect } from "vitest";
import { findPayCandidate } from "@/lib/budget";
import type { Transaction } from "@/types";

let seq = 0;
function tx(partial: Partial<Transaction> & { amount: number; date: string }): Transaction {
  return {
    id: `t${seq++}`,
    description: "x",
    currency: "EUR",
    type: "income",
    category: "Uncategorized",
    source: "statement",
    categorySource: "auto",
    excluded: false,
    ...partial,
  };
}

describe("findPayCandidate — the deposit setup offers as pay", () => {
  it("is null with no statement deposits", () => {
    expect(findPayCandidate([])).toBeNull();
    expect(findPayCandidate([tx({ amount: 40, date: "2026-06-03", type: "expense", category: "Wants" })])).toBeNull();
  });

  it("keeps pay that arrived early in view when a small transfer lands after payday", () => {
    // Payday is the 25th, but pay came on Friday the 23rd; a friend paid €20 on the 26th.
    const pay = tx({ amount: 2100, date: "2026-05-23", description: "Salary Northwind" });
    const friend = tx({ amount: 20, date: "2026-05-26", description: "Sam" });
    const spend = tx({ amount: 12, date: "2026-06-02", type: "expense", category: "Wants" });
    expect(findPayCandidate([pay, friend, spend])?.id).toBe(pay.id);
  });

  it("ignores refunds, entries typed by hand, regular bills and left-out rows", () => {
    const pay = tx({ amount: 1800, date: "2026-06-01" });
    const refund = tx({ amount: 2500, date: "2026-06-05", category: "Wants" });
    const manual = tx({ amount: 3000, date: "2026-06-06", source: "manual" });
    const bill = tx({ amount: 3000, date: "2026-06-07", source: "recurring" });
    const leftOut = tx({ amount: 4000, date: "2026-06-08", excluded: true });
    expect(findPayCandidate([pay, refund, manual, bill, leftOut])?.id).toBe(pay.id);
  });

  it("looks back about a month from the statement's last day, not further", () => {
    const oldBonus = tx({ amount: 5000, date: "2026-04-20" }); // 52 days before the end
    const pay = tx({ amount: 2000, date: "2026-06-01" });
    const last = tx({ amount: 9, date: "2026-06-11", type: "expense", category: "Wants" });
    expect(findPayCandidate([oldBonus, pay, last])?.id).toBe(pay.id);
  });
});
