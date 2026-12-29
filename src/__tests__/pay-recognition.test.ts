import { describe, it, expect, vi } from "vitest";
import { withEarlyPay, isPay, isDeclinedPay } from "@/lib/earlyPay";
import { applyCategorizationRules } from "@/lib/categorizer";
import { computeBudget, suggestedPayday } from "@/lib/budget";
import { filterInternalTransfers, keywordPattern } from "@/lib/transfers";
import { userChangesApplier } from "@/lib/pipeline";
import { mapLimit } from "@/hooks/useTransactions";
import { DEFAULT_SETTINGS } from "@/config/constants";
import type { Settings, Transaction } from "@/types";

let seq = 0;
function tx(partial: Partial<Transaction> & { amount: number; date: string }): Transaction {
  return {
    id: `p${seq++}`,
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

// Payday the 25th; 25 May 2026 is a Monday, so a top-up on Friday 22 May sits in the early-pay window.
const topUp = () => tx({ id: "topup", amount: 1500, date: "2026-05-22", description: "Transfer from Main Bank", aliases: ["topup-old"] });

describe("a deposit the user said isn't pay", () => {
  it("is never moved into the next period as early pay", () => {
    const [kept] = withEarlyPay([topUp()], { paydayOfMonth: 25, salaryKeywords: [], expectedPay: 2000, notPayIds: ["topup"] });
    expect(kept.countsFrom).toBeUndefined();
    // Without the "No" it would have moved, as before.
    const [moved] = withEarlyPay([topUp()], { paydayOfMonth: 25, salaryKeywords: [], expectedPay: 2000 });
    expect(moved.countsFrom).toBe("2026-05-25");
  });

  it("is recognised under an id it had in another export", () => {
    expect(isDeclinedPay(topUp(), new Set(["topup-old"]))).toBe(true);
    const [kept] = withEarlyPay([topUp()], { paydayOfMonth: 25, salaryKeywords: [], expectedPay: 2000, notPayIds: ["topup-old"] });
    expect(kept.countsFrom).toBeUndefined();
  });

  it("can be sorted by rules and count as money back, like other money in", () => {
    const rules = [{ keyword: "main bank", category: "Needs" as const }];
    const [ruled] = applyCategorizationRules([topUp()], rules, {}, { expectedPay: 2000, notPayIds: ["topup"] });
    expect(ruled.category).toBe("Needs");
    const trip = tx({ id: "trip", amount: 3000, date: "2026-05-21", description: "Trip", type: "expense" });
    const [repaid] = applyCategorizationRules([topUp(), trip], [], {}, { expectedPay: 2000, repaymentsReduceSpending: true, notPayIds: ["topup"] });
    expect(repaid.category).toBe("Wants");
    // Not declined: still kept as pay.
    const [pay] = applyCategorizationRules([topUp()], [], {}, { expectedPay: 2000, repaymentsReduceSpending: true });
    expect(pay.category).toBe("Uncategorized");
  });

  it("counts as extra income, not on top of the typed pay twice, through the whole chain", () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, paydayOfMonth: 25, defaultIncome: 2000, salaryKeywords: [], notPayIds: ["topup"] };
    const apply = userChangesApplier({ rules: [], overrides: {}, excludedIds: [], settings, expectedPay: 2000 });
    const txs = apply([topUp()]);
    // Stays in the period it landed in (the one starting 25 April), as other income.
    const april = computeBudget(txs, settings, "2026-04");
    expect(april.additionalIncome).toBe(1500);
    expect(april.salaryFromStatement).toBe(false);
    const may = computeBudget(txs, settings, "2026-05");
    expect(may.summary.income).toBe(2000);
  });
});

describe("isPay — the rule early pay shares", () => {
  const pay = tx({ amount: 2100, date: "2026-05-22", description: "ACME 05/2026 SALARY" });
  it("uses keywords when there are some, else size", () => {
    const none = new Set<string>();
    expect(isPay(pay, { salaryKeywords: ["acme salary"] }, none)).toBe(true);
    expect(isPay(pay, { salaryKeywords: ["northwind"], expectedPay: 2000 }, none)).toBe(false);
    expect(isPay(pay, { expectedPay: 2000 }, none)).toBe(true);
    expect(isPay(pay, { expectedPay: 5000 }, none)).toBe(false);
    expect(isPay(pay, {}, none)).toBe(false);
    expect(isPay(pay, { salaryKeywords: ["acme salary"] }, new Set([pay.id]))).toBe(false);
  });
});

describe("savings keywords match whole words", () => {
  const categoryOf = (description: string, savingsKeywords: string[]) =>
    applyCategorizationRules([tx({ amount: 20, date: "2026-05-01", type: "expense", description })], [], {}, { savingsKeywords })[0].category;

  it("doesn't turn a shop whose name starts with the keyword into Savings", () => {
    expect(categoryOf("Savemart", ["save"])).toBe("Wants");
    expect(categoryOf("Save for holiday", ["save"])).toBe("Savings");
  });

  it("keeps the default and saved keywords of whole words working", () => {
    for (const d of ["To EUR Savings", "To EUR  Savings Vault", "Savings for Car", "To investment account", "To •Investment Account•"]) {
      expect(categoryOf(d, DEFAULT_SETTINGS.savingsVaultKeywords)).toBe("Savings");
    }
    expect(categoryOf("Pocket: Holiday", ["pocket: holiday"])).toBe("Savings");
    expect(categoryOf("Ελληνικό ταμιευτήριο", ["ταμιευτήριο"])).toBe("Savings");
  });

  it("matches a keyword of several words across any run of spaces, here and when dropping mirrors", () => {
    expect(keywordPattern(["eur savings"])?.test("To EUR   Savings")).toBe(true);
    const mirror = tx({ amount: 50, date: "2026-05-01", description: "From EUR  Savings" });
    expect(filterInternalTransfers([mirror], { savingsVaultKeywords: ["eur savings"] })).toEqual([]);
  });
});

describe("suggestedPayday — offering a different payday in setup", () => {
  it("says nothing when pay came a few days early or late, across a month's end", () => {
    expect(suggestedPayday("2026-06-30", 1)).toBeNull(); // last working day before the 1st
    expect(suggestedPayday("2026-07-31", 1)).toBeNull();
    expect(suggestedPayday("2026-02-27", 1)).toBeNull(); // Friday before Sunday 1 March
    expect(suggestedPayday("2026-07-01", 31)).toBeNull(); // payday 31 June → 30th, a day late
    expect(suggestedPayday("2026-06-30", 31)).toBeNull(); // June has no 31st
    expect(suggestedPayday("2026-01-02", 31)).toBeNull(); // over the year's end
    expect(suggestedPayday("2026-05-22", 25)).toBeNull();
    expect(suggestedPayday("2026-05-28", 25)).toBeNull();
  });

  it("offers the day pay arrived when it's far from the payday given", () => {
    expect(suggestedPayday("2026-06-15", 1)).toBe(15);
    expect(suggestedPayday("2026-06-29", 25)).toBe(29);
    expect(suggestedPayday("2026-06-19", 25)).toBe(19);
    expect(suggestedPayday("2026-06-05", 1)).toBe(5);
  });
});

describe("mapLimit — statement downloads a few at a time", () => {
  it("never runs more than the limit at once and keeps the order", async () => {
    let running = 0;
    let most = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 5, async (n, i) => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 12 - n));
      running--;
      return n * 10 + i;
    });
    expect(most).toBe(5);
    expect(out).toEqual([10, 21, 32, 43, 54, 65, 76, 87, 98, 109, 120, 131]);
  });

  it("handles no items and passes failures on", async () => {
    expect(await mapLimit([], 5, async () => 1)).toEqual([]);
    const fn = vi.fn(async (n: number) => {
      if (n === 2) throw new Error("download failed");
      return n;
    });
    await expect(mapLimit([1, 2, 3], 2, fn)).rejects.toThrow("download failed");
  });
});
