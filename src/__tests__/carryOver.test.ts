import { describe, it, expect } from "vitest";
import { carriedPeriod, carriedTotal, carryingOver, circlesWithCarried, periodsBefore, savedPercent } from "@/lib/carryOver";
import { coversWhole } from "@/lib/coverage";
import { computeSafeToSpend } from "@/lib/safeToSpend";
import { spendable } from "@/app/(auth)/dashboard/figures";
import { donutCenter } from "@/app/(auth)/dashboard/_components/BudgetDonut";
import type { Settings } from "@/types";

/** €2,000 pay split 50 / 30 / 20. */
const period = (key: string, needs: number, wants: number, savings: number, extra = 0) =>
  carriedPeriod(key, {
    summary: { income: 2000 + extra, totalExpenses: needs + wants + savings, needs, wants, savings, remaining: 2000 + extra - needs - wants - savings },
    budgetAllocations: { needs: 1000, wants: 600, savings: 400 },
  });
const OCT = period("2026-10", 1044, 967, 172);
const NOV = period("2026-11", 900, 500, 420);

describe("what a past period carries over", () => {
  it("is the money really left: what came in, minus what was spent and saved", () => {
    expect(OCT.carried).toBe(-183);
    expect(NOV.carried).toBe(180);
  });
  it("isn't a debt when savings money was spent instead: only what went past the money in is", () => {
    // €300 over the Wants budget, paid for by saving €300 less.
    expect(period("2026-10", 1000, 900, 100).carried).toBe(0);
  });
  it("counts extra money that came in", () => {
    expect(period("2026-10", 1000, 700, 400, 150).carried).toBe(50);
  });
  it("says how much of the savings target was saved, over it too, and nothing without one", () => {
    expect(savedPercent(OCT)).toBe(43);
    expect(savedPercent(NOV)).toBe(105);
    expect(savedPercent({ savings: { saved: 50, target: 0 } })).toBeNull();
  });
});

describe("the months together", () => {
  it("adds them up, to the cent", () => {
    expect(carriedTotal([NOV, OCT])).toBe(-3);
    expect(carriedTotal([{ ...OCT, carried: -0.1 }, { ...NOV, carried: 0.3 }])).toBe(0.2);
    expect(carriedTotal([])).toBe(0);
  });
  it("puts the money on Wants only, so it counts once: Needs and Savings stay this period's", () => {
    const now = { Needs: { spent: 50, allocated: 1000 }, Wants: { spent: 138, allocated: 600 }, Savings: { spent: 10, allocated: 400 } };
    expect(circlesWithCarried(now, carriedTotal([NOV, OCT]))).toEqual({
      Needs: { spent: 50, allocated: 1000 }, Wants: { spent: 138, allocated: 597 }, Savings: { spent: 10, allocated: 400 },
    });
  });
  it("lists the periods from the month picked, newest first, across the new year", () => {
    expect(periodsBefore("2027-01", "2026-11")).toEqual(["2026-12", "2026-11"]);
    expect(periodsBefore("2026-11", "2026-11")).toEqual([]);
  });
});

describe("Safe to spend while carrying over", () => {
  const base = {
    transactions: [], periodKey: "2026-06", paydayOfMonth: 1, now: new Date(2026, 5, 15),
    summary: { income: 2000, totalExpenses: 0, needs: 0, wants: 0, savings: 0, remaining: 2000 },
  };
  it("changes by exactly the amount carried, with the same savings kept apart", () => {
    const off = spendable(computeSafeToSpend(base).safe, 400);
    expect(off).toEqual({ amount: 1600, forSavings: 400 });
    for (const carried of [100, -111, -3000]) {
      const { safe } = computeSafeToSpend({ ...base, carriedOver: carried });
      expect(spendable(safe, 400, carried)).toEqual({ amount: 1600 + carried, forSavings: 400 });
    }
  });
});

describe("circles while carrying over", () => {
  it("Wants says how much over when past overspending leaves no budget at all", () => {
    const c = donutCenter({ category: "Wants", spent: 147, allocated: -1262, due: 104, carrying: true });
    expect(c.status).toBe("over");
    expect(c.display).toBe("€1,513.00");
    // Without carrying over, no budget is just no budget.
    expect(donutCenter({ category: "Wants", spent: 147, allocated: 0 }).status).toBeNull();
  });
  it("Needs reads the same ticked or not", () => {
    const needs = { category: "Needs" as const, spent: 800, allocated: 1000, due: 50 };
    expect(donutCenter({ ...needs, carrying: true })).toEqual(donutCenter(needs));
    expect(donutCenter({ ...needs, carrying: true })).toMatchObject({ display: "€150.00", caption: "left" });
  });
});

describe("the setting", () => {
  const s = {} as Settings;
  it("remembers the month while it's off", () => {
    const on = carryingOver(carryingOver(s, { on: true }), { from: "2026-08" });
    expect(on.carriedOver).toEqual({ on: true, from: "2026-08" });
    expect(carryingOver(on, { on: false }).carriedOver).toEqual({ on: false, from: "2026-08" });
  });
});

describe("coversWhole", () => {
  const range = { from: "2026-05-01", to: "2026-05-31" };
  it("needs every day covered, with nothing missing inside", () => {
    expect(coversWhole(range, "2026-05-01", "2026-05-31", [])).toBe(true);
    expect(coversWhole(range, "2026-05-02", "2026-06-10", [])).toBe(false);
    expect(coversWhole(range, "2026-04-01", "2026-05-30", [])).toBe(false);
    expect(coversWhole(range, null, null, [])).toBe(false);
    expect(coversWhole(range, "2026-04-01", "2026-06-10", [{ from: "2026-05-31", to: "2026-06-02" }])).toBe(false);
    expect(coversWhole(range, "2026-04-01", "2026-06-10", [{ from: "2026-06-01", to: "2026-06-02" }])).toBe(true);
  });
});
