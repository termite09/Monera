import { describe, it, expect } from "vitest";
import {
  detectSubscriptions, firstStatementDay, isStopped, subscriptionCharges, groupByMerchant, hiddenSubscriptionNames, isRefund, periodComparison,
  periodCountsIn, withoutBills, withoutHidden, yearDataStart, yearOfPayPeriod, yearPeriodKeys, yearRange, yearTotals,
} from "@/lib/insights";
import { computeSafeToSpend, expectedSubscriptionCharges } from "@/lib/safeToSpend";
import { Transaction } from "@/types";

let seq = 0;
function tx(partial: Partial<Transaction> & { amount: number; type: Transaction["type"] }): Transaction {
  return {
    id: `t${seq++}`,
    date: "2026-06-10",
    description: "x",
    currency: "EUR",
    category: "Wants",
    source: "statement",
    categorySource: "auto",
    excluded: false,
    ...partial,
  };
}

const monthly = (description: string, amount: number, dates: string[], category: Transaction["category"] = "Wants") =>
  dates.map((date) => tx({ description, amount, date, type: "expense", category }));

describe("hidden subscriptions", () => {
  const subs = [{ name: "Netflix", amount: 12.99 }, { name: "Spotify", amount: 10.99 }, { name: "Gym", amount: 30 }];

  it("lists only names the user hid, matched as hiding matches them", () => {
    expect(hiddenSubscriptionNames(subs, ["SPOTIFY"])).toEqual(["Spotify"]);
    expect(hiddenSubscriptionNames(subs, [])).toEqual([]);
  });

  it("never lists a subscription left out because it's already a bill", () => {
    const all = [{ name: "Netflix", amount: 12.99 }, { name: "Spotify", amount: 10.99 }];
    const bills = [{ name: "Netflix plan", amount: 12.99 }];
    const listed = withoutBills(withoutHidden(all, []), bills);
    expect(listed.map((s) => s.name)).toEqual(["Spotify"]);
    // Nothing hidden by the user, so "Hidden" stays empty though Netflix isn't listed.
    expect(hiddenSubscriptionNames(all, [])).toEqual([]);
  });

  it("one hidden and later added as a bill isn't listed under Hidden (Show couldn't bring it back)", () => {
    const all = [{ name: "Netflix", amount: 12.99 }];
    expect(hiddenSubscriptionNames(all, ["Netflix"], [{ name: "Netflix plan", amount: 12.99 }])).toEqual([]);
    expect(hiddenSubscriptionNames(all, ["Netflix"], [])).toEqual(["Netflix"]);
  });
});

describe("which year a pay period counts in: the one most of its days fall in", () => {
  it("payday 31: 31 Dec – 30 Jan is January's, so the new year", () => {
    expect(yearOfPayPeriod("2027-01-15", 31)).toBe(2027);
    expect(yearOfPayPeriod("2026-12-30", 31)).toBe(2026);
    expect(yearOfPayPeriod("2026-12-31", 31)).toBe(2027);
  });

  it("payday 24: 24 Dec – 23 Jan is January's", () => {
    expect(periodCountsIn("2025-12", 24)).toBe("2026-01");
    expect(yearOfPayPeriod("2026-01-10", 24)).toBe(2026);
    expect(yearOfPayPeriod("2025-12-24", 24)).toBe(2026);
    expect(yearOfPayPeriod("2025-12-23", 24)).toBe(2025);
  });

  it("payday 15 or earlier: the month it starts in", () => {
    expect(periodCountsIn("2026-12", 15)).toBe("2026-12");
    expect(yearOfPayPeriod("2027-01-10", 15)).toBe(2026);
    expect(yearOfPayPeriod("2027-01-01", 1)).toBe(2027);
  });

  it("a year's 12 periods, January's first", () => {
    expect(yearPeriodKeys(2026, 24)[0]).toBe("2025-12");
    expect(yearPeriodKeys(2026, 24)[11]).toBe("2026-11");
    expect(yearPeriodKeys(2026, 1)[0]).toBe("2026-01");
    expect(yearRange(2026, 24)).toEqual({ from: "2025-12-24", to: "2026-12-23" });
  });

  it("payday 24: 1–23 January's spending counts in the new year's January bar", () => {
    const txs = [tx({ amount: 40, type: "expense", date: "2026-01-15" }), tx({ amount: 9, type: "expense", date: "2025-12-23" })];
    const totals = yearTotals(txs, 2026, 24);
    expect(totals[0].wants).toBe(40);
    expect(totals.reduce((s, t) => s + t.wants, 0)).toBe(40);
    expect(yearTotals(txs, 2025, 24)[11].wants).toBe(9);
  });

  it("payday 28: a period starting 28 Feb (mostly March) is March's bar", () => {
    const totals = yearTotals([tx({ amount: 25, type: "expense", date: "2026-03-10" })], 2026, 28);
    expect(totals[2].wants).toBe(25);
  });
});

describe("where the year's data starts", () => {
  it("says since when the statements start partway through the year", () => {
    expect(yearDataStart("2026-05-24", 2026, 1)).toBe("2026-05-24");
  });

  it("says nothing when the year is covered from its start, or for a year before the data", () => {
    expect(yearDataStart("2025-11-02", 2026, 1)).toBeNull();
    expect(yearDataStart("2026-01-01", 2026, 1)).toBeNull();
    expect(yearDataStart("2026-05-24", 2025, 1)).toBeNull();
    expect(yearDataStart(null, 2026, 1)).toBeNull();
  });

  it("follows the pay periods: payday 24 starts 2026 on 24 Dec 2025", () => {
    expect(yearDataStart("2025-12-31", 2026, 24)).toBe("2025-12-31");
    expect(yearDataStart("2025-12-20", 2026, 24)).toBeNull();
  });

  it("first statement day is the earliest statement row or covered day; bills don't count", () => {
    const txs = [tx({ amount: 1, type: "expense", date: "2026-03-05" }), tx({ amount: 1, type: "expense", date: "2026-01-01", source: "recurring" })];
    expect(firstStatementDay(txs, null)).toBe("2026-03-05");
    expect(firstStatementDay(txs, { from: "2026-03-01", to: "2026-06-15", gaps: [] })).toBe("2026-03-01");
    expect(firstStatementDay([], null)).toBeNull();
  });
});

describe("merchants net of refunds", () => {
  it("takes a place's refund off its own row, so a refunded order doesn't top the list", () => {
    const charges = [
      tx({ description: "Gadget Store", amount: 200, type: "expense", date: "2026-06-03" }),
      tx({ description: "Lidl", amount: 50, type: "expense" }),
    ];
    const refunds = [tx({ description: "Gadget Store", amount: 200, type: "income", date: "2026-06-05" })];
    const groups = groupByMerchant(charges, refunds);
    expect(groups.map((g) => [g.name, g.total, g.refunded, g.count])).toEqual([["Lidl", 50, 0, 1], ["Gadget Store", 0, 200, 1]]);
    // The refund is listed with the place, newest first.
    expect(groups[1].transactions.map((t) => t.type)).toEqual(["income", "expense"]);
  });

  it("partly refunded: what was kept", () => {
    const [g] = groupByMerchant(
      [tx({ description: "Zara", amount: 100, type: "expense" })],
      [tx({ description: "ZARA", amount: 30, type: "income" })]
    );
    expect(g.total).toBe(70);
    expect(g.refunded).toBe(30);
  });

  it("Revolut's refund format: the refund goes to the purchase it pays back, whatever its name", () => {
    // From the Revolut fixture: purchase and refund named differently, same day.
    const charges = [
      tx({ description: "www.skroutz.gr*Nea Ionia", amount: 249.9, type: "expense", date: "2026-11-02" }),
      tx({ description: "Lidl", amount: 50, type: "expense", date: "2026-11-03" }),
    ];
    const refunds = [tx({ description: "Refund from Skroutz", amount: 249.9, type: "income", date: "2026-11-02", refund: true })];
    const groups = groupByMerchant(charges, refunds);
    expect(groups.map((g) => [g.name, g.total, g.refunded])).toEqual([["Lidl", 50, 0], ["www.skroutz.gr*Nea Ionia", 0, 249.9]]);
  });

  it("a refund for last period's purchase isn't taken off an unrelated place this period", () => {
    const amazon = tx({ description: "Amazon", amount: 20, type: "expense", date: "2026-05-28" });
    const charges = [
      tx({ description: "Uber", amount: 20, type: "expense", date: "2026-06-02" }),
      tx({ description: "Lidl", amount: 60, type: "expense", date: "2026-06-03" }),
    ];
    const refunds = [tx({ description: "Refund from Amazon", amount: 20, type: "income", date: "2026-06-05", refund: true })];
    const groups = groupByMerchant(charges, refunds, [amazon, ...charges]);
    // It stays off the rows (the page shows it as money back).
    expect(groups.map((g) => [g.name, g.total, g.refunded])).toEqual([["Lidl", 60, 0], ["Uber", 20, 0]]);
  });

  it("pairs one to one: two €15 refunds pay back two €15 purchases", () => {
    const charges = [
      tx({ description: "Shop A", amount: 15, type: "expense", date: "2026-06-02" }),
      tx({ description: "Shop B", amount: 15, type: "expense", date: "2026-06-03" }),
    ];
    const refunds = [
      tx({ description: "Refund from A", amount: 15, type: "income", date: "2026-06-06", refund: true }),
      tx({ description: "Refund from B", amount: 15, type: "income", date: "2026-06-06", refund: true }),
    ];
    const groups = groupByMerchant(charges, refunds);
    expect(groups.map((g) => [g.total, g.refunded])).toEqual([[0, 15], [0, 15]]);
  });

  it("nets only within the same category, so rows add up to spending", () => {
    // A refund moved by hand to Needs isn't taken off a Wants purchase (spending doesn't either).
    const groups = groupByMerchant(
      [tx({ description: "Shop", amount: 40, type: "expense", category: "Wants" })],
      [tx({ description: "Refund from Shop", amount: 40, type: "income", category: "Needs", refund: true })]
    );
    expect(groups[0].total).toBe(40);
    expect(groups[0].refunded).toBe(0);
  });

  it("money in that isn't a statement refund (a friend paying back) only matches by name", () => {
    const groups = groupByMerchant(
      [tx({ description: "Taverna", amount: 60, type: "expense" })],
      [tx({ description: "Anna Smith", amount: 60, type: "income" })]
    );
    expect(groups[0].total).toBe(60);
  });

  it("ignores money back from a place with no charge this period", () => {
    const groups = groupByMerchant([tx({ description: "Lidl", amount: 50, type: "expense" })], [tx({ description: "Amazon", amount: 20, type: "income" })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].total).toBe(50);
  });

  it("a refund is income in Needs or Wants: not pay (Uncategorized), not a savings move, not left out", () => {
    expect(isRefund(tx({ amount: 1, type: "income", category: "Wants" }))).toBe(true);
    expect(isRefund(tx({ amount: 1, type: "income", category: "Needs" }))).toBe(true);
    expect(isRefund(tx({ amount: 1, type: "income", category: "Uncategorized" }))).toBe(false);
    expect(isRefund(tx({ amount: 1, type: "income", category: "Savings" }))).toBe(false);
    expect(isRefund(tx({ amount: 1, type: "income", category: "Wants", excluded: true }))).toBe(false);
    expect(isRefund(tx({ amount: 1, type: "expense", category: "Wants" }))).toBe(false);
  });
});

describe("periodComparison", () => {
  const base = {
    coverage: { from: "2026-03-01", to: "2026-06-15", gaps: [] },
    latestStatementDay: "2026-06-15",
    periodKey: "2026-06",
    paydayOfMonth: 1,
    today: "2026-06-15",
  };
  const rows = [tx({ amount: 1, type: "expense", date: "2026-03-05" })];

  it("compares when both periods are fully covered", () => {
    expect(periodComparison({ ...base, transactions: rows })).toEqual({ noStatement: false, canCompare: true });
  });

  it("not when last period is only partly imported", () => {
    const partial = { ...base, coverage: { from: "2026-05-10", to: "2026-06-15", gaps: [] }, transactions: [] };
    expect(periodComparison(partial).canCompare).toBe(false);
  });

  it("not when a gap touches either period", () => {
    const gap = { ...base, coverage: { ...base.coverage, gaps: [{ from: "2026-05-20", to: "2026-05-25" }] }, transactions: rows };
    expect(periodComparison(gap).canCompare).toBe(false);
  });

  it("the running period with no statement yet: noStatement, no comparison", () => {
    const r = periodComparison({ ...base, latestStatementDay: "2026-05-31", transactions: rows });
    expect(r).toEqual({ noStatement: true, canCompare: false });
  });

  it("a past period isn't flagged for having no statement after it", () => {
    const r = periodComparison({ ...base, periodKey: "2026-05", latestStatementDay: "2026-05-31", transactions: rows });
    expect(r.noStatement).toBe(false);
    expect(r.canCompare).toBe(true);
  });
});

describe("a subscription's category follows its latest charge", () => {
  const dates = ["2026-02-05", "2026-03-05", "2026-04-05", "2026-05-05"];

  it("Wants when the charges are Wants", () => {
    const [s] = detectSubscriptions(monthly("Spotify", 10.99, dates));
    expect(s.category).toBe("Wants");
  });

  it("Needs when the user moved the latest charge to Needs", () => {
    const txs = [...monthly("Gym", 30, dates), ...monthly("Gym", 30, ["2026-06-05"], "Needs")];
    const [s] = detectSubscriptions(txs);
    expect(s.key).toBe("gym");
    expect(s.category).toBe("Needs");
  });

  it("charges moved to Needs keep it current: not stopped, and listed with it", () => {
    const later = ["2026-06-05", "2026-07-05", "2026-08-05"];
    const txs = [...monthly("Gym", 30, dates), ...monthly("Gym", 30, later, "Needs"), ...monthly("Gym", 85, ["2026-07-20"], "Needs")];
    const [s] = detectSubscriptions(txs);
    expect(s).toMatchObject({ lastDate: "2026-08-05", amount: 30, total: 210, months: 7, category: "Needs" });
    expect(isStopped(s, "2026-08-10")).toBe(false);
    // The €85 kit purchase isn't one of its charges.
    expect(subscriptionCharges(s, txs).map((t) => t.date)).toEqual([...later].reverse().concat([...dates].reverse()));
  });

  it("Needs charges alone never make a subscription (rent stays out)", () => {
    expect(detectSubscriptions(monthly("Rent", 800, dates, "Needs"))).toEqual([]);
  });

  it("the expected charge before payday lands in that category (Wants when unknown)", () => {
    const today = new Date(2026, 5, 10);
    const charges = expectedSubscriptionCharges(
      [{ key: "gym", name: "Gym", amount: 30, total: 120, months: 4, firstDate: "2026-02-20", lastDate: "2026-05-20", everyMonths: 1, category: "Needs" }],
      today,
      "2026-06-30"
    ).map((c) => ({ ...c, category: "Needs" as const }));
    const result = computeSafeToSpend({
      transactions: [],
      periodKey: "2026-06",
      paydayOfMonth: 1,
      summary: { income: 1000, expenses: 0, savings: 0, remaining: 1000 } as never,
      now: today,
      expectedCharges: charges,
    });
    expect(result.billItems.find((b) => b.name === "Gym")?.category).toBe("Needs");

    const plain = computeSafeToSpend({
      transactions: [], periodKey: "2026-06", paydayOfMonth: 1,
      summary: { income: 1000, expenses: 0, savings: 0, remaining: 1000 } as never,
      now: today,
      expectedCharges: [{ name: "Gym", amount: 30, date: "2026-06-20", lastChargeDate: "2026-05-20" }],
    });
    expect(plain.billItems.find((b) => b.name === "Gym")?.category).toBe("Wants");
  });
});
