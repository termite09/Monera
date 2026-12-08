import { describe, it, expect } from "vitest";
import { buildWeekdayData, regularCharges, weekdayHabit, weekdayTransactions, weekdayVerdict } from "@/lib/weekday";
import type { Transaction } from "@/types";

let seq = 0;
function tx(partial: Partial<Transaction> & { amount: number; date: string }): Transaction {
  return {
    id: `w${seq++}`,
    description: "x",
    currency: "EUR",
    type: "expense",
    category: "Wants",
    source: "statement",
    categorySource: "auto",
    excluded: false,
    ...partial,
  };
}

// June 2026, payday 1. 1 June 2026 is a Monday.
const today = new Date(2026, 5, 30, 12);
const bar = (txs: Transaction[], day: string) => buildWeekdayData(txs, "period", "2026-06", 1, today).find((p) => p.day === day)!;

describe("Spending by day", () => {
  it("shows spending minus refunds per weekday", () => {
    const txs = [
      tx({ amount: 40, date: "2026-06-01" }), // Mon
      tx({ amount: 15, date: "2026-06-08" }), // Mon
      tx({ amount: 10, date: "2026-06-08", type: "income", category: "Wants" }), // refund, Mon
    ];
    expect(bar(txs, "Mon")).toMatchObject({ spent: 55, refunded: 10, amount: 45 });
  });

  it("doesn't count money moved to savings, or taken back out, as spending", () => {
    const txs = [
      tx({ amount: 20, date: "2026-06-02" }), // Tue
      tx({ amount: 500, date: "2026-06-03", category: "Savings" }), // Wed: vault transfer
      tx({ amount: 100, date: "2026-06-03", type: "income", category: "Savings" }), // Wed: back from savings
    ];
    expect(bar(txs, "Wed")).toMatchObject({ spent: 0, refunded: 0, amount: 0 });
    expect(bar(txs, "Tue").isMax).toBe(true);
  });

  it("ignores pay and rows left out", () => {
    const txs = [
      tx({ amount: 2000, date: "2026-06-04", type: "income", category: "Uncategorized" }), // pay, Thu
      tx({ amount: 30, date: "2026-06-04", excluded: true }),
    ];
    expect(bar(txs, "Thu")).toMatchObject({ spent: 0, refunded: 0 });
  });

  it("lists the same rows behind a bar as it counts", () => {
    const shop = tx({ amount: 20, date: "2026-06-03" });
    const vault = tx({ amount: 500, date: "2026-06-03", category: "Savings" });
    const rows = weekdayTransactions([shop, vault], "period", "2026-06", 1, today, { day: "Wed", dateStr: null });
    expect(rows.map((r) => r.id)).toEqual([shop.id]);
  });
});

describe("Spending by day and regular bills", () => {
  it("leaves bills out: their weekday says nothing about spending habits", () => {
    const rent = tx({ amount: 800, date: "2026-06-01", source: "recurring", category: "Needs" }); // Mon
    const shop = tx({ amount: 30, date: "2026-06-02" }); // Tue
    expect(bar([rent, shop], "Mon").amount).toBe(0);
    expect(bar([rent, shop], "Tue").isMax).toBe(true);
  });
});

describe("Spending by day and charges on a fixed date", () => {
  it("leaves out a bill paid from the account and a subscription's charges", () => {
    const rent = tx({ amount: 800, date: "2026-06-02", description: "Transfer to Landlord Papas", category: "Needs" }); // Tue
    const netflix = tx({ amount: 12.99, date: "2026-06-03", description: "Netflix.com" }); // Wed
    const shop = tx({ amount: 30, date: "2026-06-05" }); // Fri
    const leaveOut = regularCharges([rent, netflix, shop], [{ name: "Rent Papas", amount: 800 }], [{ key: "netflix.com" }]);
    const data = buildWeekdayData([rent, netflix, shop], "period", "2026-06", 1, today, leaveOut);
    expect(data.find((p) => p.day === "Tue")!.amount).toBe(0);
    expect(data.find((p) => p.day === "Wed")!.amount).toBe(0);
    expect(data.find((p) => p.day === "Fri")!.isMax).toBe(true);
    expect(weekdayTransactions([rent, shop], "period", "2026-06", 1, today, { day: "Tue", dateStr: null }, leaveOut)).toEqual([]);
  });

  it("keeps a purchase that only costs the same as a bill", () => {
    const shoes = tx({ amount: 800, date: "2026-06-02", description: "Zara" });
    expect(regularCharges([shoes], [{ name: "Rent Papas", amount: 800 }], [])(shoes)).toBe(false);
  });
});

describe("when the chart can call a weekday a habit", () => {
  const june = { from: "2026-06-01", to: "2026-06-30" };
  // A small purchase every day of June, plus extra on Fridays.
  const everyDay = Array.from({ length: 30 }, (_, i) => tx({ amount: 10, date: `2026-06-${String(i + 1).padStart(2, "0")}` }));
  const fridays = ["05", "12", "19", "26"].map((d) => tx({ amount: 15, date: `2026-06-${d}` }));

  it("says so when each weekday was seen four times and the top day wins without its biggest charge", () => {
    const data = buildWeekdayData([...everyDay, ...fridays], "period", "2026-06", 1, today);
    expect(weekdayHabit(data, june)?.day).toBe("Fri");
  });

  it("not when one large payment makes the top day", () => {
    const transfer = tx({ amount: 900, date: "2026-06-02" }); // Tue
    const data = buildWeekdayData([...everyDay, ...fridays, transfer], "period", "2026-06", 1, today);
    expect(data.find((p) => p.isMax)!.day).toBe("Tue");
    expect(weekdayHabit(data, june)).toBeNull();
    // Says what drives the chart instead: that one payment, and when.
    expect(weekdayVerdict(data, june)).toMatchObject({ kind: "one-payment", point: { day: "Tue", largest: 900, largestDate: "2026-06-02" } });
  });

  it("not when the statements cover fewer than four of some weekday", () => {
    const data = buildWeekdayData([...everyDay, ...fridays], "period", "2026-06", 1, today);
    expect(weekdayHabit(data, { from: "2026-06-01", to: "2026-06-14" })).toBeNull();
    expect(weekdayVerdict(data, { from: "2026-06-01", to: "2026-06-14" })).toEqual({ kind: "too-few" });
    expect(weekdayHabit(data, null)).toBeNull();
  });

  it("names no top day when two days tie", () => {
    // Monday 2 × €25, Friday 1 × €50.
    const txs = [tx({ amount: 25, date: "2026-06-01" }), tx({ amount: 25, date: "2026-06-08" }), tx({ amount: 50, date: "2026-06-05" })];
    const data = buildWeekdayData(txs, "period", "2026-06", 1, today);
    expect(weekdayVerdict(data, june)).toEqual({ kind: "no-top-day" });
  });

  it("names no payment when the top day is on top by several small charges", () => {
    // Monday 2 × €25 (no charge more than half its bar), Tuesday €30.
    const txs = [tx({ amount: 25, date: "2026-06-01" }), tx({ amount: 25, date: "2026-06-08" }), tx({ amount: 30, date: "2026-06-02" })];
    const data = buildWeekdayData(txs, "period", "2026-06", 1, today);
    expect(weekdayVerdict(data, june)).toEqual({ kind: "no-top-day" });
    // Three charges, the biggest well under half the bar.
    const three = [20, 20, 25].map((amount, i) => tx({ amount, date: ["2026-06-01", "2026-06-08", "2026-06-15"][i] }));
    const data3 = buildWeekdayData([...three, tx({ amount: 50, date: "2026-06-02" })], "period", "2026-06", 1, today);
    expect(weekdayVerdict(data3, june)).toEqual({ kind: "no-top-day" });
  });

  it("never names a payment bigger than the bar, as a refund on the same day can make it", () => {
    // Friday: one €100 charge and a €60 refund, so the bar is €40. Other days €35.
    const txs = [
      tx({ amount: 100, date: "2026-06-05" }),
      tx({ amount: 60, date: "2026-06-05", type: "income", category: "Wants" }),
      ...["01", "02", "03", "04", "06", "07"].map((d) => tx({ amount: 35, date: `2026-06-${d}` })),
    ];
    const data = buildWeekdayData(txs, "period", "2026-06", 1, today);
    expect(data.find((p) => p.isMax)).toMatchObject({ day: "Fri", amount: 40, largest: 100 });
    const verdict = weekdayVerdict(data, june);
    expect(verdict?.kind).not.toBe("one-payment");
    expect(verdict).toEqual({ kind: "no-top-day" });
  });

  it("still names one payment that is more than half the bar", () => {
    // Monday €10 + €60, Tuesday €40.
    const txs = [tx({ amount: 10, date: "2026-06-01" }), tx({ amount: 60, date: "2026-06-08" }), tx({ amount: 40, date: "2026-06-02" })];
    const data = buildWeekdayData(txs, "period", "2026-06", 1, today);
    expect(weekdayVerdict(data, june)).toMatchObject({ kind: "one-payment", point: { day: "Mon", largest: 60 } });
  });
});
