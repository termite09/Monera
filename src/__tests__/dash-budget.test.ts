import { describe, it, expect } from "vitest";
import { computeBudget } from "@/lib/budget";
import type { Settings, Transaction } from "@/types";

const base: Settings = {
  currency: "EUR", paydayOfMonth: 1, defaultBudgetRule: { needs: 50, wants: 30, savings: 20 }, monthlyBudgets: {},
  salaryKeywords: [], selfTransferKeywords: [], savingsVaultKeywords: [], recurringPayments: [],
};
let seq = 0;
const deposit = (amount: number, description: string): Transaction => ({
  id: `d${seq++}`, date: "2024-06-10", description, amount, type: "income", category: "Uncategorized",
  currency: "EUR", source: "statement", categorySource: "auto", excluded: false,
});

describe("payKnown: Safe to spend is only worked out from pay the user gave or confirmed", () => {
  it("is false with no pay entered and no keyword: the largest deposit is only a guess, offered to confirm", () => {
    const b = computeBudget([deposit(20, "From Maria")], base, "2024-06");
    expect(b.payKnown).toBe(false);
    expect(b.unconfirmedSalaryTx?.description).toBe("From Maria");
    // The figures themselves don't change.
    expect(b.summary.income).toBe(20);
  });
  it("is true once a deposit matches a saved pay keyword", () => {
    const b = computeBudget([deposit(2000, "Salary ACME")], { ...base, salaryKeywords: ["acme"] }, "2024-06");
    expect(b.payKnown).toBe(true);
    expect(b.unconfirmedSalaryTx).toBeNull();
  });
  it("is true whenever pay is entered, with or without a deposit", () => {
    expect(computeBudget([], { ...base, defaultIncome: 2000 }, "2024-06").payKnown).toBe(true);
    expect(computeBudget([deposit(20, "From Maria")], { ...base, monthlyBudgets: { "2024-06": { month: "2024-06", income: 1800 } } }, "2024-06").payKnown).toBe(true);
  });
  it("stays false after the guessed deposit is declined", () => {
    const d = deposit(20, "From Maria");
    const b = computeBudget([d], { ...base, notPayIds: [d.id] }, "2024-06");
    expect(b.payKnown).toBe(false);
    expect(b.unconfirmedSalaryTx).toBeNull();
  });
});
