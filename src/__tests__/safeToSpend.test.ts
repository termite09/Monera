import { describe, it, expect } from "vitest";
import { computeSafeToSpend, dailyAllowance, nextPayday, type ExpectedCharge } from "@/lib/safeToSpend";
import { Transaction, PeriodSummary } from "@/types";


let seq = 0;
function tx(partial: Partial<Transaction> & { amount: number; type: Transaction["type"]; date: string }): Transaction {
  return {
    id: `t${seq++}`,
    description: "x",
    currency: "EUR",
    category: "Wants",
    source: "statement",
    categorySource: "auto",
    excluded: false,
    ...partial,
  };
}

function summaryWith(income: number): PeriodSummary {
  return { income, totalExpenses: 0, needs: 0, wants: 0, savings: 0, remaining: 0 };
}

// Payday 1 → "2024-06" runs Jun 1 – Jun 30. "now" sits mid-period.
const NOW = new Date("2024-06-15T12:00:00");

function safe(transactions: Transaction[], summary: PeriodSummary, now = NOW, expectedCharges: ExpectedCharge[] = []) {
  return computeSafeToSpend({ transactions, periodKey: "2024-06", paydayOfMonth: 1, summary, now, expectedCharges });
}

describe("computeSafeToSpend", () => {
  it("sums income minus spend, savings, and upcoming payments (with refund netting)", () => {
    const txs = [
      tx({ amount: 100, type: "expense", category: "Needs", date: "2024-06-05" }),
      tx({ amount: 200, type: "expense", category: "Wants", date: "2024-06-10" }),
      tx({ amount: 30, type: "income", category: "Wants", date: "2024-06-12" }), // refund → Wants nets to 170
      tx({ amount: 80, type: "expense", category: "Savings", date: "2024-06-08" }),
      tx({ amount: 50, type: "expense", category: "Needs", date: "2024-06-25", description: "Netflix" }), // upcoming bill
    ];
    const r = safe(txs, summaryWith(2000), NOW);

    expect(r.applicable).toBe(true);
    expect(r.spentSoFar).toBe(270); // 100 + (200 − 30)
    expect(r.savedSoFar).toBe(80);
    expect(r.billsDue).toBe(50);
    expect(r.billItems).toEqual([{ name: "Netflix", amount: 50, date: "2024-06-25", source: "statement", category: "Needs" }]);
    expect(r.safe).toBe(1600); // 2000 − 270 − 80 − 50
    expect(r.daysLeft).toBeGreaterThan(0);
  });

  it("takes off money saved and savings transfers still due, but holds nothing back for a target", () => {
    const txs = [
      tx({ amount: 80, type: "expense", category: "Savings", date: "2024-06-08" }), // saved so far
      tx({ amount: 100, type: "expense", category: "Savings", date: "2024-06-25", source: "recurring" }), // scheduled
    ];
    const r = safe(txs, summaryWith(2000), NOW);
    expect(r.safe).toBe(1820); // 2000 − 80 saved − 100 due
  });

  it("holds back detected subscriptions due before payday, but not twice", () => {
    const txs = [tx({ amount: 12.99, type: "expense", category: "Wants", date: "2024-06-20", description: "Netflix", source: "recurring" })];
    const r = safe(txs, summaryWith(2000), NOW, [
      { name: "Spotify", amount: 10.99, date: "2024-06-22", lastChargeDate: "2024-05-22" },
      { name: "Netflix", amount: 12.99, date: "2024-06-20", lastChargeDate: "2024-05-20" }, // already a bill
      { name: "Gym", amount: 30, date: "2024-07-03", lastChargeDate: "2024-06-03" }, // after payday
    ]);
    expect(r.billsDue).toBe(23.98);
    expect(r.billItems.map((b) => b.name)).toEqual(["Netflix", "Spotify"]);
    expect(r.billItems.find((b) => b.name === "Spotify")?.estimated).toBe(true);
  });

  it("knows a bill and a detected subscription are the same charge when the names differ", () => {
    // Bill "Netflix plan" vs the statement's "NETFLIX.COM": same price, a shared word.
    const txs = [tx({ amount: 12.99, type: "expense", category: "Wants", date: "2024-06-20", description: "Netflix plan", source: "recurring" })];
    const r = safe(txs, summaryWith(2000), NOW, [
      { name: "NETFLIX.COM", amount: 12.99, date: "2024-06-20", lastChargeDate: "2024-05-20" },
      { name: "Spotify Premium", amount: 12.99, date: "2024-06-22", lastChargeDate: "2024-05-22" }, // same price, different service
      { name: "Netflix", amount: 15.99, date: "2024-06-25", lastChargeDate: "2024-05-25" }, // shares a word, different price
    ]);
    expect(r.billItems.map((b) => b.name)).toEqual(["Netflix plan", "Spotify Premium", "Netflix"]);
    expect(r.billsDue).toBe(41.97);
  });

  it("is not applicable for a period that doesn't contain today", () => {
    const r = safe([], summaryWith(2000), new Date("2024-08-15T12:00:00"));
    expect(r.applicable).toBe(false);
    expect(r.reason).toBe("not-current-period");
  });

  it("is not applicable when there is no income", () => {
    const r = safe([], summaryWith(0), NOW);
    expect(r.applicable).toBe(false);
    expect(r.reason).toBe("no-income");
  });

  it("excludes future spend from spentSoFar and counts it as payments due", () => {
    const txs = [
      tx({ amount: 40, type: "expense", category: "Wants", date: "2024-06-14" }), // incurred
      tx({ amount: 60, type: "expense", category: "Wants", date: "2024-06-20", description: "Gym" }), // upcoming
    ];
    const r = safe(txs, summaryWith(1000), NOW);
    expect(r.spentSoFar).toBe(40);
    expect(r.billsDue).toBe(60);
    expect(r.safe).toBe(900); // 1000 − 40 − 0 − 60
  });
});

describe("dailyAllowance", () => {
  it("spreads what is safe across the days left, rounding down to the cent", () => {
    expect(dailyAllowance(420.63, 15)).toBe(28.04);
  });

  it("returns null when there is nothing to spread", () => {
    expect(dailyAllowance(0, 10)).toBeNull();
    expect(dailyAllowance(-20, 10)).toBeNull();
    expect(dailyAllowance(100, 0)).toBeNull();
  });
});

describe("nextPayday", () => {
  it("is the day after the period ends", () => {
    const d = nextPayday("2026-09", 24);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 10, 24]);
  });

  it("rolls over the year for a December period", () => {
    const d = nextPayday("2026-12", 1);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2027, 1, 1]);
  });
});
