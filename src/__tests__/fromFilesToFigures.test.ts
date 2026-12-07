import { describe, it, expect } from "vitest";
import { parseCSV } from "@/lib/parser";
import { mergeTransactions } from "@/lib/dedup";
import { filterInternalTransfers } from "@/lib/transfers";
import { billsBetween, billsStartDate } from "@/lib/recurring";
import { computeBudget } from "@/lib/budget";
import { periodTotalsForYear } from "@/lib/insights";
import { getPeriodRange } from "@/lib/periods";
import { expectedPayOf, inMainCurrency, userChangesApplier } from "@/lib/pipeline";
import { roundMoney } from "@/lib/utils";
import { DEFAULT_SETTINGS } from "@/config/constants";
import type { CategoryRule, Settings, Transaction } from "@/types";

/**
 * From statement files to the figures on screen, through the same chain the
 * app runs: parse, merge overlapping exports, drop internal moves, apply the
 * user's changes, keep the main currency, add bills, then total each pay
 * period. Made-up names and amounts, shaped like the cases real Revolut
 * exports produce. If any step changes, a figure here changes.
 *
 * Payday is the 25th, so the two pay periods are
 *   2026-03: 25 Mar – 24 Apr    2026-04: 25 Apr – 24 May (today is 10 May).
 */

const H = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
const csv = (...rows: string[]) => [H, ...rows].join("\n");

// Exported on 20 Apr.
const APRIL = csv(
  "Card Payment,Current,2026-03-26 10:00:00,2026-03-27 09:00:00,Corner Grocer,-60.00,0.00,EUR,COMPLETED,940.00",
  "Card Payment,Current,2026-04-02 20:00:00,2026-04-03 09:00:00,Bistro Nine,-35.00,0.00,EUR,COMPLETED,905.00",
  // The bank's own plan fee: a €0 row with the fee in the Fee column. Also set up as a bill.
  "Charge,Current,2026-04-08 03:00:00,2026-04-08 03:00:00,Premium plan fee,0.00,9.99,EUR,COMPLETED,895.01",
  // Money into a savings vault: Revolut writes it twice, once per side.
  "Transfer,Current,2026-04-09 08:00:00,2026-04-09 08:00:00,To EUR Savings for travel,-100.00,0.00,EUR,COMPLETED,795.01",
  "Transfer,Deposit,2026-04-09 08:00:00,2026-04-09 08:00:00,To EUR Savings for travel,100.00,0.00,EUR,COMPLETED,100.00",
  "Transfer,Current,2026-04-10 12:00:00,2026-04-10 12:00:00,Transfer from Nikos Petrou,20.00,0.00,EUR,COMPLETED,815.01",
  "Card Payment,Current,2026-04-12 18:00:00,2026-04-13 09:00:00,Book Nook,-12.00,0.00,USD,COMPLETED,40.00",
  // Not settled yet when exported.
  "Card Payment,Current,2026-04-18 15:00:00,,Shoe Shop,-80.00,0.00,EUR,PENDING,",
  "Topup,Current,2026-04-19 09:00:00,2026-04-19 09:00:00,Top-up by *1234,500.00,0.00,EUR,COMPLETED,1315.01",
);

// Exported on 10 May; overlaps the April export from 1 Apr.
const MAY = csv(
  "Card Payment,Current,2026-04-02 20:00:00,2026-04-03 09:00:00,Bistro Nine,-35.00,0.00,EUR,COMPLETED,905.00",
  // The pending Shoe Shop payment, settled under another name and for a little less.
  "Card Payment,Current,2026-04-18 15:00:00,2026-04-20 10:00:00,SHOESHOP LTD,-79.50,0.00,EUR,COMPLETED,1235.51",
  "Card Payment,Current,2026-05-02 11:00:00,2026-05-02 11:05:00,Gadget Store,-150.00,0.00,EUR,COMPLETED,1085.51",
  "Card Refund,Current,2026-05-03 09:00:00,2026-05-03 09:05:00,Gadget Store,150.00,0.00,EUR,COMPLETED,1235.51",
  // One payment listed twice in the same export, pending and settled, with different start times.
  "Card Payment,Current,2026-05-06 09:23:33,,Corner Grocer,-40.14,0.00,EUR,PENDING,",
  "Card Payment,Current,2026-05-06 02:00:00,2026-05-07 11:45:00,Corner Grocer,-40.14,0.00,EUR,COMPLETED,1195.37",
  // Money taken back out of a savings pocket: not income, and it's no longer saved.
  "Transfer,Current,2026-05-07 03:20:00,2026-05-07 03:20:00,Pocket Withdrawal,3.74,0.00,EUR,COMPLETED,1199.11",
  "Transfer,Deposit,2026-05-07 03:20:00,2026-05-07 03:20:00,Pocket Withdrawal,-3.74,0.00,EUR,COMPLETED,96.26",
  // Money moved into another currency: only one currency is counted.
  "Exchange,Current,2026-05-07 16:00:00,2026-05-07 16:00:00,Exchanged to GBP,-50.00,0.00,EUR,COMPLETED,1149.11",
  "Charge,Current,2026-05-08 03:00:00,2026-05-08 03:00:00,Premium plan fee,0.00,9.99,EUR,COMPLETED,1139.12",
  "Transfer,Current,2026-05-09 10:00:00,2026-05-09 10:00:00,To investment account,-200.00,0.00,EUR,COMPLETED,939.12",
  "Transfer,Current,2026-05-09 10:05:00,2026-05-09 10:05:00,To investment account,-50.00,0.00,EUR,COMPLETED,889.12",
  // The user's own money moving between their accounts, both ways: neither spending nor income.
  "Transfer,Current,2026-05-09 11:00:00,2026-05-09 11:00:00,Transfer to Alex Example at Other Bank,-300.00,0.00,EUR,COMPLETED,589.12",
  "Transfer,Current,2026-05-09 12:00:00,2026-05-09 12:00:00,Transfer from Alex Example at Other Bank,300.00,0.00,EUR,COMPLETED,889.12",
  // Money back out of the travel vault: the user's own savings, not income.
  "Transfer,Current,2026-05-09 13:00:00,2026-05-09 13:00:00,From EUR Savings for travel,30.00,0.00,EUR,COMPLETED,919.12",
);

// An iPhone export (random file name) of 1–10 May: every row is already in MAY.
const MAY_PHONE = csv(
  "Card Payment,Current,2026-05-02 11:00:00,2026-05-02 11:05:00,Gadget Store,-150.00,0.00,EUR,COMPLETED,1085.51",
  "Card Refund,Current,2026-05-03 09:00:00,2026-05-03 09:05:00,Gadget Store,150.00,0.00,EUR,COMPLETED,1235.51",
  "Card Payment,Current,2026-05-06 02:00:00,2026-05-07 11:45:00,Corner Grocer,-40.14,0.00,EUR,COMPLETED,1195.37",
);

const TODAY = "2026-05-10";
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  currency: "EUR",
  paydayOfMonth: 25,
  defaultIncome: 2000,
  monthlyBudgets: {},
  selfTransferKeywords: ["Other Bank"],
  recurringPayments: [
    { id: "home", name: "Home insurance", amount: 120, dayOfMonth: 5, category: "Needs" },
    { id: "plan", name: "Premium plan", amount: 9.99, dayOfMonth: 8, category: "Wants" },
  ],
  onboarded: true,
};
const rules: CategoryRule[] = [
  { keyword: "grocer", category: "Needs" },
  { keyword: "bistro", category: "Wants" },
  { keyword: "shoe", category: "Wants" },
  { keyword: "gadget", category: "Wants" },
  { keyword: "premium plan", category: "Wants" },
];

/** Runs the chain. `leaveOut` picks rows the user left out, as they would by ticking them. */
function run(files: string[], leaveOut: (t: Transaction) => boolean = () => false) {
  const parsed = files.map(parseCSV);
  const raw = mergeTransactions(parsed.flatMap((p) => p.transactions), [], parsed.flatMap((p) => p.cancelled ?? []));
  const apply = userChangesApplier({
    rules,
    overrides: {},
    excludedIds: raw.filter(leaveOut).map((t) => t.id),
    settings,
    expectedPay: expectedPayOf(settings),
  });
  const { currency, transactions, otherCurrency } = inMainCurrency(apply(filterInternalTransfers(raw, settings)), settings.currency);
  const start = billsStartDate(transactions, settings.paydayOfMonth, TODAY);
  const bills = (from: string, to: string) => apply(billsBetween(settings.recurringPayments, from, to, start, settings.paydayOfMonth, currency, transactions));

  /** What the dashboard shows for a pay period: income, spent (excluding savings) and saved. */
  const period = (key: string) => {
    const r = getPeriodRange(key, settings.paydayOfMonth);
    const { summary } = computeBudget([...transactions, ...bills(r.from, r.to)].filter((t) => t.date <= TODAY), settings, key);
    return { income: summary.income, spent: roundMoney(summary.totalExpenses - summary.savings), saved: summary.savings };
  };
  /** What the Year tab shows per pay period: spent and saved. */
  const year = () => {
    const y = { from: getPeriodRange("2026-01", settings.paydayOfMonth).from, to: getPeriodRange("2026-12", settings.paydayOfMonth).to };
    const totals = periodTotalsForYear([...transactions, ...bills(y.from, y.to)].filter((t) => t.date <= TODAY), 2026, settings.paydayOfMonth);
    return totals.map((t) => ({ spent: roundMoney(t.needs + t.wants), saved: t.savings }));
  };
  return { currency, otherCurrency, period, year };
}

// The user leaves out the second plan fee (the bill then counts in its place)
// and the €200 sent to their investment account.
const leftOut = (t: Transaction) =>
  (t.description === "Premium plan fee" && t.date === "2026-05-08") ||
  (t.description === "To investment account" && t.amount === 200);

describe("from statement files to the figures on screen", () => {
  const app = run([MAY_PHONE, MAY, APRIL], leftOut);

  it("25 Mar – 24 Apr: every payment once, bills added, the plan fee counted once", () => {
    // Spent: grocer 60 + bistro 35 (in both exports) + plan fee 9.99 (the bill isn't added on top)
    //        + shoes 79.50 (settled amount, renamed) + home insurance bill 120 = 304.49.
    // Saved: 100 into the travel vault (its Deposit-side row isn't counted again).
    // Income: expected pay 2000 + 20 from a friend. The €500 top-up isn't income.
    expect(app.period("2026-03")).toEqual({ income: 2020, spent: 304.49, saved: 100 });
  });

  it("25 Apr – 10 May: refunds net, stale pending copies drop, left-out rows don't count", () => {
    // Spent: gadget 150 − refund 150 = 0 + grocer 40.14 (listed twice, counted once)
    //        + home insurance 120 + plan bill 9.99 (the statement's fee row was left out) = 170.13.
    // Saved: 50 to the investment account (the €200 was left out) − 3.74 taken back
    // out of the pocket = 46.26.
    // Income: expected pay only. The pocket withdrawal, the €30 back from the vault and the
    // €300 between the user's own accounts are their own money, and the €50 exchanged to
    // GBP is neither income nor spending.
    expect(app.period("2026-04")).toEqual({ income: 2000, spent: 170.13, saved: 46.26 });
  });

  it("the Year tab shows the same figures as the dashboard", () => {
    const year = app.year();
    expect(year[2]).toEqual({ spent: 304.49, saved: 100 });
    expect(year[3]).toEqual({ spent: 170.13, saved: 46.26 });
    expect(year.filter((p, i) => i !== 2 && i !== 3 && (p.spent || p.saved))).toEqual([]);
  });

  it("counts only the main currency and says how many rows it left out", () => {
    expect(app.currency).toBe("EUR");
    expect(app.otherCurrency).toEqual({ count: 1, codes: ["USD"] });
  });

  it("gives the same figures whatever order the exports were added in", () => {
    const reordered = run([APRIL, MAY, MAY_PHONE], leftOut);
    expect(reordered.period("2026-03")).toEqual(app.period("2026-03"));
    expect(reordered.period("2026-04")).toEqual(app.period("2026-04"));
  });

  it("with nothing left out, the fee row and the €200 count again", () => {
    // The statement's 8 May fee replaces the bill (same 9.99), and the €200 is saved too.
    expect(run([MAY_PHONE, MAY, APRIL]).period("2026-04")).toEqual({ income: 2000, spent: 170.13, saved: 246.26 });
  });
});
