import { describe, it, expect } from "vitest";
import { withEarlyPay, periodDate } from "@/lib/earlyPay";
import { computeBudget } from "@/lib/budget";
import { DEFAULT_SETTINGS } from "@/config/constants";
import type { Settings, Transaction } from "@/types";

let seq = 0;
function tx(partial: Partial<Transaction> & { amount: number; date: string }): Transaction {
  return {
    id: `e${seq++}`,
    description: "x",
    currency: "EUR",
    type: "income",
    category: "Uncategorized",
    source: "statement",
    categorySource: "auto",
    excluded: false,
    ...partial,
  };
}

// Payday the 25th. 25 May 2026 is a Monday, so pay came on Friday 22 May.
const opts = { paydayOfMonth: 25, salaryKeywords: ["northwind"], expectedPay: 0 };

describe("pay that arrives before payday", () => {
  it("counts from the payday it's for when it matches a pay keyword", () => {
    const [pay] = withEarlyPay([tx({ amount: 2100, date: "2026-05-22", description: "Salary NORTHWIND" })], opts);
    expect(pay.countsFrom).toBe("2026-05-25");
    expect(periodDate(pay)).toBe("2026-05-25");
  });

  it("counts from payday when it's at least half the expected pay, with no keyword", () => {
    const [pay] = withEarlyPay([tx({ amount: 1900, date: "2026-05-23" })], { paydayOfMonth: 25, salaryKeywords: [], expectedPay: 2000 });
    expect(pay.countsFrom).toBe("2026-05-25");
  });

  it("leaves other money alone: small transfers, deposits long before payday, typed-in entries, refunds", () => {
    const rows = withEarlyPay(
      [
        tx({ amount: 20, date: "2026-05-23", description: "Sam" }),
        tx({ amount: 2100, date: "2026-05-10", description: "Salary NORTHWIND" }),
        tx({ amount: 2100, date: "2026-05-23", description: "Salary NORTHWIND", source: "manual" }),
        tx({ amount: 2100, date: "2026-05-23", description: "Northwind refund", category: "Wants" }),
      ],
      opts
    );
    expect(rows.map((r) => r.countsFrom)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("with pay keywords set, leaves a large deposit that doesn't match them where it is", () => {
    // A tax refund just before payday: big, but not pay.
    const [refund] = withEarlyPay([tx({ amount: 1500, date: "2026-05-22", description: "Tax office" })], { ...opts, expectedPay: 2500 });
    expect(refund.countsFrom).toBeUndefined();
  });

  it("moves nothing when pay can't be told apart (no keywords, no expected pay)", () => {
    const [pay] = withEarlyPay([tx({ amount: 2100, date: "2026-05-23" })], { paydayOfMonth: 25, salaryKeywords: [], expectedPay: 0 });
    expect(pay.countsFrom).toBeUndefined();
  });

  it("pays for the new period, not the one ending", () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, paydayOfMonth: 25, salaryKeywords: ["northwind"], defaultIncome: 0 };
    const txs = withEarlyPay(
      [
        tx({ amount: 2100, date: "2026-04-25", description: "Salary NORTHWIND" }), // April's pay, on payday
        tx({ amount: 2100, date: "2026-05-22", description: "Salary NORTHWIND" }), // May's pay, early (Friday)
      ],
      opts
    );
    // Without this, 25 Apr – 24 May would hold both pays (4,200) and 25 May – 24 Jun none.
    expect(computeBudget(txs, settings, "2026-04").summary.income).toBe(2100);
    expect(computeBudget(txs, settings, "2026-05").summary.income).toBe(2100);
  });
});

describe("the keyword saved for confirmed pay", () => {
  it("drops parts that change every month, so it still matches next month", async () => {
    const { payKeywordFor, matchesPayKeyword } = await import("@/lib/earlyPay");
    const keyword = payKeywordFor("Salary NORTHWIND REF 20260523");
    expect(keyword).toBe("salary northwind ref");
    expect(matchesPayKeyword({ description: "Salary NORTHWIND REF 20260623" }, [keyword])).toBe(true);
  });

  it("keeps a plain description as it is, in lower case", async () => {
    const { payKeywordFor } = await import("@/lib/earlyPay");
    expect(payKeywordFor("Salary ACME Ltd")).toBe("salary acme ltd");
  });
});

describe("a pay keyword that would be too broad", () => {
  it("keeps the whole description when only generic words would be left", async () => {
    const { payKeywordFor } = await import("@/lib/earlyPay");
    expect(payKeywordFor("Transfer from 44213378")).toBe("transfer from 44213378");
  });
});

describe("pay keywords with a reference in the middle", () => {
  it("still match next month when the changing part sits between the words", async () => {
    const { payKeywordFor, matchesPayKeyword } = await import("@/lib/earlyPay");
    const keyword = payKeywordFor("ACME 05/2026 SALARY");
    expect(keyword).toBe("acme salary");
    expect(matchesPayKeyword({ description: "ACME 06/2026 SALARY" }, [keyword])).toBe(true);
  });

  it("drop month names too", async () => {
    const { payKeywordFor, matchesPayKeyword } = await import("@/lib/earlyPay");
    const keyword = payKeywordFor("Salary May Northwind");
    expect(keyword).toBe("salary northwind");
    expect(matchesPayKeyword({ description: "Salary June Northwind" }, [keyword])).toBe(true);
  });

  it("don't match when the words come in another order or one is missing", async () => {
    const { matchesPayKeyword } = await import("@/lib/earlyPay");
    expect(matchesPayKeyword({ description: "Salary refund ACME" }, ["acme salary"])).toBe(false);
    expect(matchesPayKeyword({ description: "ACME store" }, ["acme salary"])).toBe(false);
  });
});
