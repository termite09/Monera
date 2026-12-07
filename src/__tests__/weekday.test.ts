import { describe, it, expect } from "vitest";
import { buildWeekdayData, weekdayTransactions } from "@/lib/weekday";
import type { Transaction } from "@/types";

let seq = 0;
function tx(partial: Partial<Transaction> & { amount: number; date: string }): Transaction {
  return {
    id: `w${seq++}`,
    description: "x",
    currency: "EUR",
    type: "expense",
    category: "Wants",
    source: "statement",
    categorySource: "auto",
    excluded: false,
    ...partial,
  };
}

// June 2026, payday 1. 1 June 2026 is a Monday.
const today = new Date(2026, 5, 30, 12);
const bar = (txs: Transaction[], day: string) => buildWeekdayData(txs, "period", "2026-06", 1, today).find((p) => p.day === day)!;

describe("Spending by day", () => {
  it("shows spending minus refunds per weekday", () => {
    const txs = [
      tx({ amount: 40, date: "2026-06-01" }), // Mon
      tx({ amount: 15, date: "2026-06-08" }), // Mon
      tx({ amount: 10, date: "2026-06-08", type: "income", category: "Wants" }), // refund, Mon
    ];
    expect(bar(txs, "Mon")).toMatchObject({ spent: 55, refunded: 10, amount: 45 });
  });

  it("doesn't count money moved to savings, or taken back out, as spending", () => {
    const txs = [
      tx({ amount: 20, date: "2026-06-02" }), // Tue
      tx({ amount: 500, date: "2026-06-03", category: "Savings" }), // Wed: vault transfer
      tx({ amount: 100, date: "2026-06-03", type: "income", category: "Savings" }), // Wed: back from savings
    ];
    expect(bar(txs, "Wed")).toMatchObject({ spent: 0, refunded: 0, amount: 0 });
    expect(bar(txs, "Tue").isMax).toBe(true);
  });

  it("ignores pay and rows left out", () => {
    const txs = [
      tx({ amount: 2000, date: "2026-06-04", type: "income", category: "Uncategorized" }), // pay, Thu
      tx({ amount: 30, date: "2026-06-04", excluded: true }),
    ];
    expect(bar(txs, "Thu")).toMatchObject({ spent: 0, refunded: 0 });
  });

  it("lists the same rows behind a bar as it counts", () => {
    const shop = tx({ amount: 20, date: "2026-06-03" });
    const vault = tx({ amount: 500, date: "2026-06-03", category: "Savings" });
    const rows = weekdayTransactions([shop, vault], "period", "2026-06", 1, today, { day: "Wed", dateStr: null });
    expect(rows.map((r) => r.id)).toEqual([shop.id]);
  });
});

describe("Spending by day and regular bills", () => {
  it("leaves bills out: their weekday says nothing about spending habits", () => {
    const rent = tx({ amount: 800, date: "2026-06-01", source: "recurring", category: "Needs" }); // Mon
    const shop = tx({ amount: 30, date: "2026-06-02" }); // Tue
    expect(bar([rent, shop], "Mon").amount).toBe(0);
    expect(bar([rent, shop], "Tue").isMax).toBe(true);
  });
});
