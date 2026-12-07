import { describe, it, expect } from "vitest";
import { billsBetween, billsStartDate, billStatus, getRecurringInRange } from "@/lib/recurring";
import { periodKeysBetween } from "@/lib/periods";
import { generateId } from "@/lib/utils";
import { RecurringPayment, Transaction } from "@/types";

const bill = (over: Partial<RecurringPayment> = {}): RecurringPayment => ({
  id: "rent",
  name: "Rent",
  amount: 800,
  dayOfMonth: 1,
  category: "Needs",
  ...over,
});

describe("periodKeysBetween", () => {
  it("enumerates each month key in order (payday 1 = calendar months)", () => {
    expect(periodKeysBetween(new Date(2024, 0, 5), new Date(2024, 2, 20), 1)).toEqual([
      "2024-01",
      "2024-02",
      "2024-03",
    ]);
  });

  it("returns a single key when from and to share a period", () => {
    expect(periodKeysBetween(new Date(2024, 5, 2), new Date(2024, 5, 28), 1)).toEqual(["2024-06"]);
  });

  it("returns [] when from is after to", () => {
    expect(periodKeysBetween(new Date(2024, 5, 1), new Date(2024, 0, 1), 1)).toEqual([]);
  });
});

describe("getRecurringInRange", () => {
  it("yields one occurrence per month across a multi-month range", () => {
    const out = getRecurringInRange([bill()], new Date(2024, 0, 1), new Date(2024, 2, 31), 1);
    expect(out.map((t) => t.date)).toEqual(["2024-01-01", "2024-02-01", "2024-03-01"]);
  });

  it("clamps to the range, excluding occurrences outside it", () => {
    // Bill on the 20th; range Jan 10 – Feb 5 contains only Jan 20.
    const out = getRecurringInRange([bill({ dayOfMonth: 20 })], new Date(2024, 0, 10), new Date(2024, 1, 5), 1);
    expect(out.map((t) => t.date)).toEqual(["2024-01-20"]);
  });

  it("produces unique ids (de-duped)", () => {
    const out = getRecurringInRange([bill()], new Date(2024, 0, 1), new Date(2024, 11, 31), 1);
    expect(out).toHaveLength(12);
    expect(new Set(out.map((t) => t.id)).size).toBe(12);
  });

  it("returns nothing for an empty recurring list", () => {
    expect(getRecurringInRange([], new Date(2024, 0, 1), new Date(2024, 11, 31), 1)).toEqual([]);
  });
});

describe("when bills start counting", () => {
  const spent = (date: string): Transaction => ({
    id: date, date, description: "Lidl", amount: 10, type: "expense", currency: "EUR",
    category: "Needs", source: "statement", categorySource: "auto", excluded: false,
  });

  it("starts at the pay period of the first transaction", () => {
    // Payday 24: 10 March belongs to the period that started 24 February.
    expect(billsStartDate([spent("2026-04-02"), spent("2026-03-10")], 24, "2026-06-15")).toBe("2026-02-24");
  });

  it("starts at today's period when there are no transactions yet", () => {
    expect(billsStartDate([], 1, "2026-06-15")).toBe("2026-06-01");
  });

  it("never invents bills before that, and keeps their bill's id", () => {
    const out = billsBetween([bill({ dayOfMonth: 20 })], "2026-01-01", "2026-06-30", "2026-05-01", 1, "EUR");
    expect(out.map((t) => t.date)).toEqual(["2026-05-20", "2026-06-20"]);
    expect(out.every((t) => t.billId === "rent")).toBe(true);
    expect(billsBetween([bill()], "2026-01-01", "2026-03-31", "2026-05-01", 1, "EUR")).toEqual([]);
  });
});

describe("a bill that is also in the statement", () => {
  const fee = bill({ id: "plan", name: "Bank Premium plan", amount: 12.5, dayOfMonth: 15, category: "Wants" });
  const stmt = (over: Partial<Transaction> = {}): Transaction => ({
    id: "s1",
    date: "2026-05-15",
    description: "Premium plan fee",
    amount: 12.5,
    type: "expense",
    currency: "EUR",
    category: "Wants",
    source: "statement",
    categorySource: "auto",
    excluded: false,
    ...over,
  });
  const between = (statement: Transaction[]) =>
    billsBetween([fee], "2026-05-01", "2026-06-30", "2026-01-01", 1, "EUR", statement).map((t) => t.date);

  it("isn't counted again in the period the statement already shows it", () => {
    expect(between([stmt()])).toEqual(["2026-06-15"]);
  });

  it("matches a statement row a few days either side of the bill's day", () => {
    expect(between([stmt({ date: "2026-05-12" })])).toEqual(["2026-06-15"]);
    expect(between([stmt({ date: "2026-05-18" })])).toEqual(["2026-06-15"]);
    expect(between([stmt({ date: "2026-05-19" })])).toEqual(["2026-05-15", "2026-06-15"]);
  });

  it("still counts a bill paid from another bank", () => {
    // Same amount and day, but nothing in the name in common.
    expect(between([stmt({ description: "Corner Shop" })])).toEqual(["2026-05-15", "2026-06-15"]);
    // Same name, different amount.
    expect(between([stmt({ amount: 12.49 })])).toEqual(["2026-05-15", "2026-06-15"]);
  });

  it("ignores income, manual entries and rows the user left out", () => {
    expect(between([stmt({ type: "income" })])).toHaveLength(2);
    expect(between([stmt({ source: "manual" })])).toHaveLength(2);
    expect(between([stmt({ excluded: true })])).toHaveLength(2);
  });

  it("works as before when no statement rows are given", () => {
    expect(billsBetween([fee], "2026-05-01", "2026-06-30", "2026-01-01", 1, "EUR").map((t) => t.date)).toEqual(["2026-05-15", "2026-06-15"]);
  });
});

describe("billStatus", () => {
  it("is active inside its months, upcoming before and ended after", () => {
    const b = bill({ startMonth: "2026-03", endMonth: "2026-08" });
    expect(billStatus(b, "2026-02")).toBe("upcoming");
    expect(billStatus(b, "2026-03")).toBe("active");
    expect(billStatus(b, "2026-08")).toBe("active");
    expect(billStatus(b, "2026-09")).toBe("ended");
  });

  it("a bill with no months is always active", () => {
    expect(billStatus(bill(), "2030-01")).toBe("active");
  });
});

describe("month-end paydays", () => {
  it("keeps all 12 bills a year with payday 31 and a bill on the 30th", () => {
    const all = getRecurringInRange([bill({ dayOfMonth: 30 })], new Date(2026, 0, 1), new Date(2026, 11, 31), 31);
    const dates = all.map((t) => t.date).sort();
    expect(dates).toEqual([
      "2026-01-30", "2026-02-28", "2026-03-30", "2026-04-30", "2026-05-30", "2026-06-30",
      "2026-07-30", "2026-08-30", "2026-09-30", "2026-10-30", "2026-11-30", "2026-12-30",
    ]);
    expect(new Set(all.map((t) => t.id)).size).toBe(12);
  });

  it("keeps the id it always had for the usual one-a-period bill, as an alias", () => {
    const [jan] = getRecurringInRange([bill({ dayOfMonth: 5 })], new Date(2026, 0, 1), new Date(2026, 0, 31), 1);
    expect(jan.date).toBe("2026-01-05");
    // The recipe older saved category changes and leave-outs are keyed to.
    expect(jan.aliases).toEqual([generateId("recurring-rent-2026-01")]);
  });
});
