import { describe, it, expect } from "vitest";
import { billsStillToCome, computeSafeToSpend, dailyAllowance, expectedSubscriptionCharges, upcomingBills } from "@/lib/safeToSpend";
import type { PeriodSummary, Transaction } from "@/types";

let seq = 0;
function tx(p: Partial<Transaction> & { amount: number; date: string }): Transaction {
  return { id: `t${seq++}`, description: "x", currency: "EUR", category: "Needs", source: "recurring", categorySource: "auto", excluded: false, type: "expense", ...p };
}
const summary = (income: number): PeriodSummary => ({ income, totalExpenses: 0, needs: 0, wants: 0, savings: 0, remaining: 0 });
const JUNE = { from: "2026-06-01", to: "2026-06-30" };
const NOW = new Date(2026, 5, 15);

describe("upcomingBills", () => {
  it("lists bills after today and expected subscriptions no bill stands for", () => {
    const r = upcomingBills([
      tx({ amount: 800, date: "2026-06-20", description: "Rent" }),
      tx({ amount: 50, date: "2026-06-10", description: "Past" }),
      tx({ amount: 9, date: "2026-06-25", excluded: true }),
    ], JUNE, "2026-06-15", [
      { name: "Netflix", amount: 12.99, date: "2026-06-22", lastChargeDate: "2026-05-22" },
      { name: "Rent", amount: 800, date: "2026-06-21", lastChargeDate: "2026-05-21" },
    ]);
    expect(r.billItems.map((b) => b.name)).toEqual(["Rent", "Netflix"]);
    expect(r.billsDue).toBe(812.99);
  });
});

describe("computeSafeToSpend with no pay known", () => {
  it("still returns the bills still due, so they're listed", () => {
    const r = computeSafeToSpend({
      transactions: [tx({ amount: 900, date: "2026-06-20", description: "Rent" })],
      periodKey: "2026-06", paydayOfMonth: 1, summary: summary(0), now: NOW,
    });
    expect(r.applicable).toBe(false);
    expect(r.reason).toBe("no-income");
    expect(r.billItems.map((b) => b.name)).toEqual(["Rent"]);
    expect(r.billsDue).toBe(900);
  });
  it("holds nothing back outside the running period", () => {
    const r = computeSafeToSpend({
      transactions: [tx({ amount: 900, date: "2026-07-20" })],
      periodKey: "2026-07", paydayOfMonth: 1, summary: summary(2000), now: NOW,
    });
    expect(r.reason).toBe("not-current-period");
    expect(r.billItems).toEqual([]);
  });
});

describe("computeSafeToSpend when pay is only a guess", () => {
  it("shows no figure from a small unconfirmed deposit, but keeps the bills", () => {
    const r = computeSafeToSpend({
      transactions: [tx({ amount: 900, date: "2026-06-20", description: "Rent" })],
      periodKey: "2026-06", paydayOfMonth: 1, summary: summary(20), now: NOW, payKnown: false,
    });
    expect(r.applicable).toBe(false);
    expect(r.reason).toBe("no-income");
    expect(r.billsDue).toBe(900);
  });
});

describe("dailyAllowance", () => {
  it("never gives less than a cent a day", () => {
    expect(dailyAllowance(0.05, 9)).toBeNull();
    expect(dailyAllowance(0.09, 9)).toBe(0.01);
    expect(dailyAllowance(982.13, 9)).toBe(109.12);
  });
});

describe("billsStillToCome: one definition for every screen", () => {
  const sub = (name: string, amount: number, lastDate: string) => ({ key: name.toLowerCase(), name, amount, total: amount, months: 3, firstDate: "2026-01-01", lastDate, everyMonths: 1 as const });
  const JULY = { from: "2026-07-01", to: "2026-07-31" };
  it("for a period that hasn't started, lists all its bills and expected subscription charges", () => {
    const r = billsStillToCome([tx({ amount: 800, date: "2026-07-20", description: "Rent" })], [sub("Gym", 69, "2026-06-03"), sub("Netflix", 15.99, "2026-06-11")], JULY, "2026-06-15");
    expect(r.billItems.map((b) => `${b.name} ${b.date}${b.estimated ? " ~" : ""}`)).toEqual(["Gym 2026-07-03 ~", "Netflix 2026-07-11 ~", "Rent 2026-07-20"]);
    expect(r.billsDue).toBe(884.99);
  });
  it("in the running period, counts only what comes after today", () => {
    const r = billsStillToCome([tx({ amount: 800, date: "2026-06-20" }), tx({ amount: 50, date: "2026-06-10" })], [sub("Gym", 69, "2026-05-03")], JUNE, "2026-06-15");
    expect(r.billsDue).toBe(800);
  });
  it("matches what Safe to spend holds back", () => {
    const txs = [tx({ amount: 800, date: "2026-06-20", description: "Rent" })];
    const subs = [sub("Netflix", 15.99, "2026-05-22")];
    const safe = computeSafeToSpend({
      transactions: txs, periodKey: "2026-06", paydayOfMonth: 1, summary: summary(2000), now: NOW,
      expectedCharges: expectedSubscriptionCharges(subs, NOW, JUNE.to),
    });
    expect(billsStillToCome(txs, subs, JUNE, "2026-06-15")).toEqual({ billsDue: safe.billsDue, billItems: safe.billItems });
  });
  it("is empty once the period is over", () => {
    expect(billsStillToCome([tx({ amount: 800, date: "2026-05-20" })], [], { from: "2026-05-01", to: "2026-05-31" }, "2026-06-15").billItems).toEqual([]);
  });
});
