import { describe, it, expect } from "vitest";
import { billsByCategory, cardFigures, firstStatementDay, hasNoStatement, partialCoverage, periodBills, stillToSave } from "@/app/(auth)/dashboard/figures";
import type { PeriodSummary, Transaction } from "@/types";
import type { UpcomingBill } from "@/lib/safeToSpend";

const MAY = { from: "2026-05-01", to: "2026-05-31" };
const summary: PeriodSummary = { income: 2100, totalExpenses: 900, needs: 500, wants: 300, savings: 100, remaining: 1200 };

let seq = 0;
function tx(p: Partial<Transaction> & { amount: number; date: string }): Transaction {
  return { id: `t${seq++}`, description: "x", currency: "EUR", category: "Needs", source: "recurring", categorySource: "auto", excluded: false, type: "expense", ...p };
}

describe("firstStatementDay", () => {
  it("takes the oldest statement row or coverage start, ignoring bills", () => {
    const txs = [{ date: "2026-03-10", source: "statement" }, { date: "2026-01-01", source: "recurring" }];
    expect(firstStatementDay(txs, "2026-03-05")).toBe("2026-03-05");
    expect(firstStatementDay(txs, null)).toBe("2026-03-10");
    expect(firstStatementDay([], undefined)).toBeNull();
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

describe("periodBills", () => {
  it("lists an upcoming period's bills in date order, leaving out excluded ones and income", () => {
    const list = periodBills([
      tx({ amount: 50, date: "2026-05-25", description: "Phone" }),
      tx({ amount: 800, date: "2026-05-20", description: "Rent" }),
      tx({ amount: 9, date: "2026-05-21", excluded: true }),
      tx({ amount: 2000, date: "2026-05-01", type: "income" }),
      tx({ amount: 30, date: "2026-06-01" }),
    ], MAY);
    expect(list.map((b) => b.name)).toEqual(["Rent", "Phone"]);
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
