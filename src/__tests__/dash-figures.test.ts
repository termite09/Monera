import { describe, it, expect } from "vitest";
import { billsByCategory, cardFigures, dueDatesByCategory, hasNoStatement, partialCoverage, spendable, stillToSave } from "@/app/(auth)/dashboard/figures";
import type { PeriodSummary } from "@/types";
import type { UpcomingBill } from "@/lib/safeToSpend";
import { firstStatementDay } from "@/lib/insights";

const MAY = { from: "2026-05-01", to: "2026-05-31" };
const summary: PeriodSummary = { income: 2100, totalExpenses: 900, needs: 500, wants: 300, savings: 100, remaining: 1200 };

describe("firstStatementDay (the one copy, in lib/insights)", () => {
  it("takes the oldest statement row or coverage start, ignoring bills", () => {
    const txs = [{ date: "2026-03-10", source: "statement" }, { date: "2026-01-01", source: "recurring" }];
    expect(firstStatementDay(txs, { from: "2026-03-05", to: "2026-03-31", gaps: [] })).toBe("2026-03-05");
    expect(firstStatementDay(txs, null)).toBe("2026-03-10");
    expect(firstStatementDay([], null)).toBeNull();
  });
});

describe("hasNoStatement", () => {
  it("is true before the first statement and after the latest one", () => {
    expect(hasNoStatement("past", MAY, "2026-06-02", "2026-06-30")).toBe(true);
    expect(hasNoStatement("past", MAY, "2026-01-01", "2026-04-30")).toBe(true);
    expect(hasNoStatement("current", MAY, null, null)).toBe(true);
  });
  it("is false when any statement touches the period, and for upcoming periods", () => {
    expect(hasNoStatement("past", MAY, "2026-05-20", "2026-06-30")).toBe(false);
    expect(hasNoStatement("past", MAY, "2026-01-01", "2026-05-01")).toBe(false);
    expect(hasNoStatement("future", MAY, null, null)).toBe(false);
  });
});

describe("partialCoverage", () => {
  it("names the covered days when statements start late or stop early", () => {
    expect(partialCoverage(MAY, "2026-05-05", "2026-07-01")).toEqual({ from: "2026-05-05", to: "2026-05-31" });
    expect(partialCoverage(MAY, "2026-01-01", "2026-05-23")).toEqual({ from: "2026-05-01", to: "2026-05-23" });
    expect(partialCoverage(MAY, "2026-05-05", "2026-05-23")).toEqual({ from: "2026-05-05", to: "2026-05-23" });
  });
  it("is null when the whole period is covered, or none of it", () => {
    expect(partialCoverage(MAY, "2026-05-01", "2026-05-31")).toBeNull();
    expect(partialCoverage(MAY, "2026-06-01", "2026-06-30")).toBeNull();
    expect(partialCoverage(MAY, null, null)).toBeNull();
  });
});

describe("billsByCategory", () => {
  it("sorts bills into the three circles, unsorted ones into Wants", () => {
    const bill = (category: UpcomingBill["category"], amount: number): UpcomingBill => ({ name: "b", amount, date: "2026-05-20", source: "recurring", category });
    expect(billsByCategory([bill("Needs", 800), bill("Uncategorized", 10.1), bill("Wants", 0.2), bill("Savings", 200)]))
      .toEqual({ Needs: 800, Wants: 10.3, Savings: 200 });
  });
});

describe("spendable", () => {
  it("keeps what's still to save apart from the headline", () => {
    expect(spendable(982.13, 270)).toEqual({ amount: 712.13, forSavings: 270 });
    expect(spendable(982.13, 0)).toEqual({ amount: 982.13, forSavings: 0 });
  });
  it("never goes below zero because of savings", () => {
    expect(spendable(100, 270)).toEqual({ amount: 0, forSavings: 100 });
  });
  it("stays negative when spending or bills already went past the pay", () => {
    expect(spendable(-50, 270)).toEqual({ amount: -50, forSavings: 0 });
  });
});

describe("stillToSave", () => {
  it("doesn't count a savings transfer still due twice", () => {
    expect(stillToSave(200, 0, 200)).toBe(0);
    expect(stillToSave(270, 0, 0)).toBe(270);
    expect(stillToSave(300, 50, 100)).toBe(150);
    expect(stillToSave(100, 150, 0)).toBe(0);
  });
});

describe("cardFigures", () => {
  it("shows every figure in the running period with a statement", () => {
    expect(cardFigures({ timing: "current", noStatement: false, summary })).toEqual({ income: 2100, spent: 800, saved: 100 });
  });
  it("keeps expected pay but dashes spending when the running period has no statement", () => {
    expect(cardFigures({ timing: "current", noStatement: true, summary })).toEqual({ income: 2100, spent: null, saved: null });
  });
  it("dashes everything in a past period with no statement", () => {
    expect(cardFigures({ timing: "past", noStatement: true, summary })).toEqual({ income: null, spent: null, saved: null });
  });
  it("dashes spending and saving in a period that hasn't started", () => {
    expect(cardFigures({ timing: "future", noStatement: false, summary })).toEqual({ income: 2100, spent: null, saved: null });
  });
});

describe("dueDatesByCategory", () => {
  const bill = (category: UpcomingBill["category"], date: string): UpcomingBill => ({ name: "b", amount: 10, date, source: "recurring", category });
  it("gives each category its last due date, and whether they all fall that day", () => {
    const due = dueDatesByCategory([bill("Savings", "2026-05-11"), bill("Fun" as UpcomingBill["category"], "2026-05-15"), bill("Wants", "2026-05-11"), bill("Savings", "2026-05-11")]);
    expect(due).toEqual({ Savings: { last: "2026-05-11", oneDay: true }, Wants: { last: "2026-05-15", oneDay: false } });
  });
});

describe("bucketOf", () => {
  it("Needs and Savings stay; Wants and anything not yet sorted count as Wants", async () => {
    const { bucketOf } = await import("@/app/(auth)/dashboard/figures");
    expect(["Needs", "Savings", "Wants", "Uncategorized"].map(bucketOf)).toEqual(["Needs", "Savings", "Wants", "Wants"]);
  });
});
