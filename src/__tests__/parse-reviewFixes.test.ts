import { describe, it, expect } from "vitest";
import { parseCSV } from "@/lib/parser";
import { parseStatementDate, detectDateOrder } from "@/lib/parser/dates";
import { parseMoney } from "@/lib/parser/csv";
import { getRecurringInRange, getRecurringTransactions, billOccurrenceId } from "@/lib/recurring";
import { isLeftOut, nextExcludedIds } from "@/lib/dedup";
import { applyCategorizationRules } from "@/lib/categorizer";
import { netExpenseByCategory } from "@/lib/finance";
import { generateId } from "@/lib/utils";
import type { RecurringPayment } from "@/types";

const H = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
const revolut = (...rows: string[]) => [H, ...rows].join("\n");

describe("dates other banks write", () => {
  it("reads unpadded days and months, dots and two-digit years", () => {
    expect(parseStatementDate("5/6/2024")).toBe("2024-06-05");
    expect(parseStatementDate("05.06.2024")).toBe("2024-06-05");
    expect(parseStatementDate("5.6.24")).toBe("2024-06-05");
    expect(parseStatementDate("05-06-24 14:02")).toBe("2024-06-05");
    expect(parseStatementDate("2024/6/5")).toBe("2024-06-05");
    expect(parseStatementDate("6/30/24")).toBe("2024-06-30");
    expect(parseStatementDate("6/5/2024", "month-first")).toBe("2024-06-05");
  });

  it("reads every date it read before exactly the same", () => {
    expect(parseStatementDate("2024-06-10 14:02:11")).toBe("2024-06-10");
    expect(parseStatementDate("10/06/2024")).toBe("2024-06-10");
    expect(parseStatementDate("10-06-2024")).toBe("2024-06-10");
    expect(parseStatementDate("06/30/2024")).toBe("2024-06-30");
    expect(parseStatementDate("06-30-2024")).toBeNull();
    expect(parseStatementDate("06/05/2024", "month-first")).toBe("2024-06-05");
  });

  it("never takes part of a four-digit year for a two-digit one, nor reads impossible dates", () => {
    expect(parseStatementDate("10/06/20245")).toBeNull();
    expect(parseStatementDate("31.02.2024")).toBeNull();
    expect(parseStatementDate("2024/13/01")).toBeNull();
  });

  it("decides the date order from unpadded dates too", () => {
    expect(detectDateOrder(["6/5/2024", "6/30/2024"])).toBe("month-first");
    expect(detectDateOrder(["30.6.2024"])).toBe("day-first");
  });
});

describe("amounts written the accountants' way", () => {
  it("reads brackets and a trailing minus as negative", () => {
    expect(parseMoney("(12.50)")).toBe(-12.5);
    expect(parseMoney("12.50-")).toBe(-12.5);
    expect(parseMoney("(1.234,56)")).toBe(-1234.56);
    expect(parseMoney("€ 12.50")).toBe(12.5);
    expect(parseMoney("-12.50")).toBe(-12.5);
    expect(parseMoney("-")).toBeNaN();
  });
});

describe("other banks' files", () => {
  it("counts rows it can't read as skipped, and ignores blank ones", () => {
    const parsed = parseCSV([
      "Date,Description,Amount",
      "05/06/2024,Coffee,-3.50",
      "yesterday,Bakery,-2.00",
      "06/06/2024,Shop,lots",
      ",,",
      "07/06/2024,Nothing,0.00",
    ].join("\n"));
    expect(parsed.transactions.map((t) => t.description)).toEqual(["Coffee"]);
    expect(parsed.errors).toHaveLength(2);
  });

  it("keeps the ids rows had before when newly readable rows join them", () => {
    const before = parseCSV(["Date,Description,Amount", "05/06/2024,Coffee,-3.50"].join("\n")).transactions;
    const after = parseCSV(["Date,Description,Amount", "5/6/2024,Coffee,-3.50", "05/06/2024,Coffee,-3.50"].join("\n")).transactions;
    expect(after).toHaveLength(2);
    expect(after[1].id).toBe(before[0].id);
    expect(after[0].id).not.toBe(before[0].id);
  });

  it("reads a bracketed amount as spending but keeps the id it had", () => {
    const [tx] = parseCSV(["Date,Description,Amount", "05/06/2024,Coffee,(3.50)"].join("\n")).transactions;
    expect(tx).toMatchObject({ type: "expense", amount: 3.5 });
    expect(tx.id).toBe(generateId("2024-06-05|Coffee|3.5|EUR"));
  });
});

describe("statement balances", () => {
  const rows = [
    "Card Payment,Current,2026-04-01 10:00:00,2026-04-01 10:00:05,Grocer,-10.00,0.00,EUR,COMPLETED,90.00",
    "Card Payment,Current,2026-04-02 09:00:00,2026-04-03 08:00:00,Bistro,-20.00,0.00,EUR,COMPLETED,70.00",
    // Started before the bistro, settled after it.
    "Card Payment,Current,2026-04-02 08:00:00,2026-04-03 09:30:00,Bakery,-5.00,0.00,EUR,COMPLETED,65.00",
  ];
  const expected = { currency: "EUR", from: "2026-04-01", to: "2026-04-03", openingBalance: 100, closingBalance: 65 };

  it("come from the first and last rows to settle", () => {
    expect(parseCSV(revolut(...rows)).coverage).toEqual([expected]);
  });

  it("don't depend on the order rows are listed in", () => {
    expect(parseCSV(revolut(...[...rows].reverse())).coverage).toEqual([expected]);
    expect(parseCSV(revolut(rows[0], rows[2], rows[1])).coverage).toEqual([expected]);
  });

  it("keep file order for rows settled at the same moment", () => {
    const same = [
      "Transfer,Current,2026-04-01 10:00:00,2026-04-01 10:00:00,A,-10.00,0.00,EUR,COMPLETED,90.00",
      "Transfer,Current,2026-04-01 10:00:00,2026-04-01 10:00:00,B,-10.00,0.00,EUR,COMPLETED,80.00",
    ];
    expect(parseCSV(revolut(...same)).coverage).toEqual([{ currency: "EUR", from: "2026-04-01", to: "2026-04-01", openingBalance: 100, closingBalance: 80 }]);
  });
});

describe("money back out of a savings vault", () => {
  const rows = [
    "Transfer,Current,2026-11-01 07:00:00,2026-11-01 07:00:00,To EUR Trip,-100.00,0.00,EUR,COMPLETED,400.00",
    "Transfer,Savings,2026-11-01 07:00:00,2026-11-01 07:00:00,To EUR Trip,100.00,0.00,EUR,COMPLETED,100.00",
    "Card Payment,Current,2026-11-03 12:00:00,2026-11-03 12:00:05,Grocer,-30.00,0.00,EUR,COMPLETED,370.00",
    "Transfer,Current,2026-11-05 10:00:00,2026-11-05 10:00:00,From EUR Trip,60.00,0.00,EUR,COMPLETED,430.00",
    "Transfer,Savings,2026-11-05 10:00:00,2026-11-05 10:00:00,From EUR Trip,-60.00,0.00,EUR,COMPLETED,40.00",
  ];
  const txs = parseCSV(revolut(...rows)).transactions;

  it("is kept once, on the main account, as Savings coming back", () => {
    const back = txs.filter((t) => t.description === "From EUR Trip");
    expect(back).toEqual([expect.objectContaining({
      id: generateId("2026-11-05|From EUR Trip|60|EUR"), type: "income", amount: 60, category: "Savings", savingsMove: true,
      matchKey: "2026-11-05 10:00:00|Current|EUR|in",
    })]);
  });

  it("takes what was saved down, never below zero, and is never pay", () => {
    const categorized = applyCategorizationRules(txs, [], {}, { expectedPay: 50, salaryKeywords: ["trip"], repaymentsReduceSpending: true });
    expect(netExpenseByCategory(categorized)).toMatchObject({ Savings: 40, Wants: 30, Uncategorized: 0 });
    const onlyBack = applyCategorizationRules(txs.filter((t) => t.type === "income"), [], {});
    expect(netExpenseByCategory(onlyBack).Savings).toBe(0);
  });

  it("can still be moved by the user", () => {
    const back = txs.find((t) => t.description === "From EUR Trip")!;
    const [moved] = applyCategorizationRules([back], [], { [back.id]: "Wants" });
    expect(moved.category).toBe("Wants");
  });

  it("doesn't change any other row's id", () => {
    const without = parseCSV(revolut(...rows.slice(0, 3))).transactions;
    expect(txs.filter((t) => t.description !== "From EUR Trip").map((t) => t.id)).toEqual(without.map((t) => t.id));
  });

  it("never takes an id from a row that already had it", () => {
    // An unpaired row with the same date, name and amount, listed after the withdrawal.
    const clash = [
      "Transfer,Current,2026-11-05 10:00:00,2026-11-05 10:00:00,From EUR Trip,60.00,0.00,EUR,COMPLETED,430.00",
      "Transfer,Savings,2026-11-05 10:00:00,2026-11-05 10:00:00,From EUR Trip,-60.00,0.00,EUR,COMPLETED,40.00",
      "Transfer,Current,2026-11-05 18:00:00,2026-11-05 18:00:00,From EUR Trip,60.00,0.00,EUR,COMPLETED,490.00",
    ];
    const before = parseCSV(revolut(clash[2])).transactions;
    const after = parseCSV(revolut(...clash)).transactions;
    expect(after.find((t) => t.matchKey?.startsWith("2026-11-05 18:00:00"))!.id).toBe(before[0].id);
  });
});

describe("bill occurrence ids", () => {
  const bill: RecurringPayment = { id: "rent", name: "Rent", amount: 500, dayOfMonth: 5, category: "Needs" };
  const june5 = (payday: number) =>
    getRecurringInRange([bill], new Date(2026, 5, 1), new Date(2026, 5, 30), payday).find((t) => t.date === "2026-06-05")!;

  it("stay with the same day when payday changes", () => {
    expect(june5(30).id).toBe(june5(1).id);
    expect(june5(1).id).toBe(billOccurrenceId("rent", "2026-06-05"));
  });

  it("keep the id they had before as an alias, so older choices still apply", () => {
    const [jun] = getRecurringTransactions([bill], "2026-06", 1);
    const legacy = generateId("recurring-rent-2026-06");
    expect(jun.aliases).toEqual([legacy]);
    // A leave-out saved as a plain id, from before whole-payment marks, and one saved with a mark.
    expect(isLeftOut(jun, new Set([legacy]))).toBe(true);
    expect(isLeftOut(jun, new Set(nextExcludedIds([], new Set([legacy]), true)))).toBe(true);
    // A category move saved under the old id.
    expect(applyCategorizationRules([jun], [], { [legacy]: "Wants" })[0].category).toBe("Wants");
  });

  it("a choice saved under the new id is not left on another day", () => {
    const left = new Set(nextExcludedIds([], new Set([june5(1).id]), true));
    const july = getRecurringInRange([bill], new Date(2026, 6, 1), new Date(2026, 6, 31), 30).find((t) => t.date === "2026-07-05")!;
    expect(isLeftOut(june5(30), left)).toBe(true);
    expect(isLeftOut(july, left)).toBe(false);
  });

  it("still need every copy listed for a statement row left out by plain id", () => {
    const tx = { ...june5(1), source: "statement" as const, aliases: ["other-copy"] };
    expect(isLeftOut(tx, new Set([tx.id]))).toBe(false);
  });
});
