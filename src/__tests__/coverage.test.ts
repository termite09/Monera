import { describe, it, expect } from "vitest";
import { latestStatementDay, statementCoverage, statementDates } from "@/lib/coverage";
import { parseCSV } from "@/lib/parser";
import type { StatementCoverage } from "@/types";

const range = (from: string, to: string, openingBalance: number, closingBalance: number): StatementCoverage =>
  ({ currency: "EUR", from, to, openingBalance, closingBalance });

describe("what the statements cover", () => {
  it("overlapping statements leave no gap", () => {
    expect(statementCoverage([range("2026-08-01", "2026-09-12", 156.66, 193.14), range("2026-09-01", "2026-10-04", 921.97, 115.28)], "EUR"))
      .toEqual({ from: "2026-08-01", to: "2026-10-04", gaps: [] });
  });

  it("days between statements aren't a gap when the balance didn't change across them", () => {
    expect(statementCoverage([range("2026-09-01", "2026-09-12", 100, 50), range("2026-09-20", "2026-09-30", 50, 10)], "EUR")!.gaps).toEqual([]);
  });

  it("reports the days in between when money moved there", () => {
    expect(statementCoverage([range("2026-09-01", "2026-09-13", 100, 50), range("2026-09-20", "2026-09-30", 80, 10)], "EUR")!.gaps)
      .toEqual([{ from: "2026-09-14", to: "2026-09-19" }]);
  });

  it("on consecutive days, names both days, since the missing payments settled on one of them", () => {
    expect(statementCoverage([range("2026-09-01", "2026-09-13", 100, 50), range("2026-09-14", "2026-09-30", 80, 10)], "EUR")!.gaps)
      .toEqual([{ from: "2026-09-13", to: "2026-09-14" }]);
  });

  it("only looks at the currency asked for", () => {
    expect(statementCoverage([range("2026-09-01", "2026-09-13", 1, 1)], "GBP")).toBeNull();
  });
});

describe("reading coverage from a Revolut export", () => {
  it("uses every settled row of the main account, top-ups and fees included", () => {
    const { coverage } = parseCSV([
      "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance",
      "Topup,Current,2026-10-14 14:37:40,2026-10-14 14:37:42,Top-up by *0747,100.00,0.00,EUR,COMPLETED,122.70",
      "Charge,Current,2026-10-15 04:27:46,2026-10-15 04:27:46,Metal plan fee,0.00,18.99,EUR,COMPLETED,103.71",
      "Card Payment,Current,2026-10-14 09:43:40,2026-10-15 11:10:58,Sklavenitis,-5.25,0.00,EUR,COMPLETED,98.46",
      "Card Payment,Current,2026-11-07 13:08:38,,Wolt,-15.34,0.00,EUR,PENDING,",
      "Interest,Deposit,2026-10-15 04:24:07,2026-10-15 04:24:07,Net Interest Paid,0.03,0.00,EUR,COMPLETED,553.71",
    ].join("\n"));
    expect(coverage).toEqual([{ currency: "EUR", from: "2026-10-14", to: "2026-10-15", openingBalance: 22.7, closingBalance: 98.46 }]);
  });
});

describe("the dates one statement covers", () => {
  it("uses the main currency's settled dates", () => {
    const usd: StatementCoverage = { currency: "USD", from: "2026-01-01", to: "2026-12-01", openingBalance: 0, closingBalance: 0 };
    expect(statementDates({ coverage: [usd, range("2026-11-01", "2026-11-29", 0, 0)], first: "2026-10-30", last: "2026-11-29" }, "EUR"))
      .toEqual({ from: "2026-11-01", to: "2026-11-29" });
  });

  it("falls back to its transactions' dates when it has no balance column", () => {
    expect(statementDates({ coverage: [], first: "2026-03-02", last: "2026-03-30" }, "EUR")).toEqual({ from: "2026-03-02", to: "2026-03-30" });
  });

  it("knows nothing about an empty statement", () => {
    expect(statementDates({ coverage: [], first: null, last: null }, "EUR")).toBeNull();
    expect(statementDates(undefined, "EUR")).toBeNull();
  });
});

describe("the last day the statements cover", () => {
  const tx = (date: string, source: "statement" | "manual" | "recurring" = "statement") => ({ date, source });

  it("is the later of the newest statement row and the coverage end", () => {
    expect(latestStatementDay([tx("2026-11-27"), tx("2026-11-29")], { from: "2026-01-01", to: "2026-11-28", gaps: [] })).toBe("2026-11-29");
    expect(latestStatementDay([tx("2026-11-27")], { from: "2026-01-01", to: "2026-11-29", gaps: [] })).toBe("2026-11-29");
  });

  it("ignores bills and entries typed in by hand, which can be dated in the future", () => {
    expect(latestStatementDay([tx("2026-11-20"), tx("2026-12-15", "recurring"), tx("2026-12-01", "manual")], null)).toBe("2026-11-20");
  });

  it("is null with no statements", () => {
    expect(latestStatementDay([], null)).toBeNull();
  });
});
