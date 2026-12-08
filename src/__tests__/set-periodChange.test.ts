import { describe, it, expect } from "vitest";
import { applyPeriodChange, incomeText } from "@/app/(auth)/settings/_components/periodChange";
import type { PeriodBudget } from "@/types";

const split = { needs: 60, wants: 20, savings: 20 };

describe("applyPeriodChange", () => {
  it("changing only the pay doesn't copy Basics' split into the period", () => {
    const next = applyPeriodChange({}, "2026-06", { income: "2500" });
    expect(next["2026-06"]).toEqual({ month: "2026-06", income: 2500 });
    expect("budgetRule" in next["2026-06"]).toBe(false);
  });

  it("changing only the split keeps the pay saved for the period (another device's included)", () => {
    const budgets: Record<string, PeriodBudget> = { "2026-06": { month: "2026-06", income: 3000, budgetRule: { needs: 50, wants: 30, savings: 20 } } };
    const next = applyPeriodChange(budgets, "2026-06", { split });
    expect(next["2026-06"]).toEqual({ month: "2026-06", income: 3000, budgetRule: split });
  });

  it("changing only the pay keeps a split already saved for the period", () => {
    const budgets: Record<string, PeriodBudget> = { "2026-06": { month: "2026-06", income: 3000, budgetRule: split } };
    expect(applyPeriodChange(budgets, "2026-06", { income: "2800" })["2026-06"]).toEqual({ month: "2026-06", income: 2800, budgetRule: split });
  });

  it("an emptied pay with no split of its own drops the period, so Basics applies again", () => {
    const budgets = { "2026-06": { month: "2026-06", income: 2500 } as PeriodBudget };
    expect(applyPeriodChange(budgets, "2026-06", { income: "" })).toEqual({});
  });

  it("an emptied pay is stored as 0 (use your usual pay) when the period keeps its own split", () => {
    const budgets: Record<string, PeriodBudget> = { "2026-06": { month: "2026-06", income: 2500, budgetRule: split } };
    expect(applyPeriodChange(budgets, "2026-06", { income: "" })["2026-06"]).toEqual({ month: "2026-06", income: 0, budgetRule: split });
  });

  it("leaves other periods alone", () => {
    const other: PeriodBudget = { month: "2026-05", income: 100, budgetRule: split };
    expect(applyPeriodChange({ "2026-05": other }, "2026-06", { income: "2500" })["2026-05"]).toBe(other);
  });

  it("a split of null follows Basics again, keeping the period's own pay", () => {
    const budgets: Record<string, PeriodBudget> = { "2026-06": { month: "2026-06", income: 2500, budgetRule: split } };
    expect(applyPeriodChange(budgets, "2026-06", { split: null })["2026-06"]).toEqual({ month: "2026-06", income: 2500 });
    expect(applyPeriodChange({ "2026-06": { month: "2026-06", income: 0, budgetRule: split } }, "2026-06", { split: null })).toEqual({});
  });

  it("reads a pay typed with a comma", () => {
    expect(applyPeriodChange({}, "2026-06", { income: "2500,50" })["2026-06"].income).toBe(2500.5);
  });

  it("a negative pay counts as none", () => {
    expect(applyPeriodChange({}, "2026-06", { income: "-5" })).toEqual({});
  });
});

describe("incomeText", () => {
  it("shows no pay, or 0, as an empty field", () => {
    expect(incomeText(undefined)).toBe("");
    expect(incomeText(0)).toBe("");
    expect(incomeText(2500)).toBe("2500.00");
    expect(incomeText(2327.8)).toBe("2327.80");
  });
});
