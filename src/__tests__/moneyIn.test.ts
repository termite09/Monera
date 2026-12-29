import { describe, it, expect } from "vitest";
import { computeBudget } from "@/lib/budget";
import { applyCategorizationRules } from "@/lib/categorizer";
import { paidBackBeyond } from "@/lib/finance";
import { canChooseMoneyIn, moneyInKind } from "@/lib/moneyIn";
import type { Settings, Transaction } from "@/types";

/**
 * Money in is one of three things: pay (sets the budgets), paid back (comes off
 * spending) or extra (added on top; the budgets don't change).
 */
const settings: Settings = {
  currency: "EUR", paydayOfMonth: 1, defaultIncome: 2000, defaultBudgetRule: { needs: 50, wants: 30, savings: 20 }, monthlyBudgets: {},
  salaryKeywords: ["acme"], selfTransferKeywords: [], savingsVaultKeywords: [], recurringPayments: [], repaymentsReduceSpending: true,
};
let seq = 0;
const tx = (description: string, amount: number, t: Partial<Transaction> = {}): Transaction => ({
  id: `m${seq++}`, date: "2026-06-10", description, amount: Math.abs(amount), type: amount < 0 ? "expense" : "income", currency: "EUR",
  category: "Uncategorized", source: "statement", categorySource: "auto", excluded: false, ...t,
});
const pay = () => tx("Salary ACME", 2000);
const sort = (txs: Transaction[], overrides: Record<string, Transaction["category"]> = {}, s = settings) =>
  applyCategorizationRules(txs, [], overrides, { repaymentsReduceSpending: s.repaymentsReduceSpending, salaryKeywords: s.salaryKeywords, expectedPay: s.defaultIncome });
const budget = (txs: Transaction[], overrides = {}, s = settings) => computeBudget(sort(txs, overrides, s), s, "2026-06");

describe("budgets are split from pay only", () => {
  it("extra money raises the income, not the budgets", () => {
    const gift = tx("Transfer from Maria", 100);
    const b = budget([pay(), gift], { [gift.id]: "Uncategorized" });
    expect(b.summary.income).toBe(2100);
    expect(b.additionalIncome).toBe(100);
    expect(b.budgetAllocations).toEqual({ needs: 1000, wants: 600, savings: 400 });
  });
  it("several employers all count as pay", () => {
    const b = budget([pay(), tx("ACME bonus", 500)]);
    expect(b.budgetAllocations.needs).toBe(1250);
  });
  it("uses the pay the user expects until it arrives", () => {
    expect(budget([]).budgetAllocations).toEqual({ needs: 1000, wants: 600, savings: 400 });
  });
});

describe("money paid back", () => {
  it("a shared dinner costs only the user's own part", () => {
    const b = budget([pay(), tx("Trattoria Roma", -40), tx("Transfer from Nikos", 10), tx("Transfer from Maria", 20)]);
    expect(b.summary.wants).toBe(10);
    expect(b.summary.income).toBe(2000);
    expect(b.summary.remaining).toBe(1990);
  });
  it("beyond what was spent becomes extra instead of disappearing", () => {
    // Marked paid back by the user: it's more than anything they bought.
    const back = tx("Transfer from Nikos", 100);
    const b = budget([pay(), tx("Cafe", -30), back], { [back.id]: "Wants" });
    expect(b.summary.wants).toBe(0);
    expect(b.additionalIncome).toBe(70);
    expect(b.paidBackExtra).toBe(70);
    expect(b.summary.remaining).toBe(2070);
    expect(b.budgetAllocations.wants).toBe(600);
  });
  it("a shop's refund alone never becomes extra: only money from people does", () => {
    const refund = tx("Refund from Shop", 50, { refund: true, category: "Wants" });
    expect(paidBackBeyond([tx("Cafe", -30, { category: "Wants" }), refund])).toBe(0);
    expect(paidBackBeyond([refund, tx("Transfer from Nikos", 20, { category: "Wants" })])).toBe(20);
  });
  it("one left out doesn't count", () => {
    expect(paidBackBeyond([tx("Transfer from Nikos", 20, { category: "Wants", excluded: true })])).toBe(0);
  });
});

describe("which payments are taken for paid back", () => {
  const kinds = (txs: Transaction[]) => sort(txs).filter((t) => t.type === "income").map((t) => (t.category === "Wants" ? "paid back" : "extra"));
  const buy = (amount: number, date: string, t: Partial<Transaction> = {}) => tx("Shop", -amount, { date, ...t });
  const from = (amount: number, date: string, t: Partial<Transaction> = {}) => tx("Transfer from Nikos", amount, { date, ...t });

  it("one with a purchase at least as big in the week before", () => {
    expect(kinds([buy(40, "2026-06-03"), from(10, "2026-06-10")])).toEqual(["paid back"]);
    expect(kinds([buy(40, "2026-06-10"), from(40, "2026-06-10")])).toEqual(["paid back"]);
  });
  it("not one bigger than any single purchase, though more was spent in all", () => {
    expect(kinds([buy(66.18, "2026-06-10"), buy(60, "2026-06-09"), from(100, "2026-06-10")])).toEqual(["extra"]);
  });
  it("not one that came before the purchase, or long after it", () => {
    expect(kinds([buy(40, "2026-06-11"), from(10, "2026-06-10")])).toEqual(["extra"]);
    expect(kinds([buy(40, "2026-06-02"), from(10, "2026-06-10")])).toEqual(["extra"]);
  });
  it("a purchase is paid back once at most: the shares can't add up to more than it cost", () => {
    expect(kinds([buy(40, "2026-06-09"), from(30, "2026-06-10"), from(30, "2026-06-10")])).toEqual(["paid back", "extra"]);
  });
  it("counts across the start of a month", () => {
    expect(kinds([buy(40, "2026-05-29"), from(20, "2026-06-02")])).toEqual(["paid back"]);
  });
  it("looks past savings, left-out purchases and other currencies", () => {
    expect(kinds([buy(40, "2026-06-09", { savingsMove: true }), from(10, "2026-06-10")])).toEqual(["extra"]);
    expect(kinds([buy(40, "2026-06-09", { excluded: true }), from(10, "2026-06-10")])).toEqual(["extra"]);
    expect(kinds([buy(40, "2026-06-09", { currency: "GBP" }), from(10, "2026-06-10")])).toEqual(["extra"]);
  });
  it("one left out uses up none of a purchase", () => {
    expect(kinds([buy(40, "2026-06-09"), from(40, "2026-06-09", { excluded: true }), from(40, "2026-06-10")])[1]).toBe("paid back");
  });
});

describe("what a payment in is, and whether it can be changed", () => {
  const rule = { salaryKeywords: ["acme"], expectedPay: 2000 };
  it("tells pay, paid back and extra apart", () => {
    expect(moneyInKind(tx("Salary ACME", 2000), rule)).toBe("pay");
    expect(moneyInKind(tx("Transfer from Nikos", 10, { category: "Wants" }), rule)).toBe("paid-back");
    expect(moneyInKind(tx("Transfer from Nikos", 10), rule)).toBe("extra");
  });
  it("doesn't call a deposit extra while pay isn't known: it could be the pay", () => {
    expect(moneyInKind(tx("Payment from Someone", 1800), {})).toBe("income");
  });
  it("offers the choice for money from people only", () => {
    expect(canChooseMoneyIn(tx("Transfer from Nikos", 10), rule)).toBe(true);
    expect(canChooseMoneyIn(tx("Salary ACME", 2000), rule)).toBe(false);
    expect(canChooseMoneyIn(tx("Refund from Shop", 10, { refund: true, category: "Wants" }), rule)).toBe(false);
    expect(canChooseMoneyIn(tx("From vault", 10, { savingsMove: true, category: "Savings" }), rule)).toBe(false);
    expect(canChooseMoneyIn(tx("Lidl", -10), rule)).toBe(false);
  });
  it("a choice wins over the setting, both ways", () => {
    const t = tx("Transfer from Nikos", 10);
    expect(sort([t], { [t.id]: "Uncategorized" })[0].category).toBe("Uncategorized");
    expect(sort([t], { [t.id]: "Wants" }, { ...settings, repaymentsReduceSpending: false })[0].category).toBe("Wants");
  });
});
