import { describe, it, expect } from "vitest";
import { carriedInto as carry, carryQuestion, enteredByHand, type AddedByHand, type LeftOf } from "@/lib/carryOver";
import { coversWhole } from "@/lib/coverage";
import { computeSafeToSpend } from "@/lib/safeToSpend";
import type { Settings, Transaction } from "@/types";

const left = (by: Record<string, number | null>) => (key: string) => by[key] ?? null;
const NOW = "2026-06";
const carriedInto = (key: string, now: string, setting: Settings["carryOver"], l: LeftOf, byHand: AddedByHand = () => false) => carry(key, now, setting, l, byHand).amount;

describe("carriedInto", () => {
  it("brings in what the last period left, or overspent", () => {
    expect(carriedInto(NOW, NOW, { on: true, from: NOW }, left({ "2026-05": -228 }))).toBe(-228);
    expect(carriedInto(NOW, NOW, { on: true, from: NOW }, left({ "2026-05": 120.5 }))).toBe(120.5);
  });
  it("is nothing when never asked, off, or missing where it starts", () => {
    const l = left({ "2026-05": -228 });
    expect(carriedInto(NOW, NOW, undefined, l)).toBe(0);
    expect(carriedInto(NOW, NOW, { on: false, from: NOW }, l)).toBe(0);
    expect(carriedInto(NOW, NOW, { on: true }, l)).toBe(0);
  });
  it("adds up from period to period, to the cent", () => {
    const l = left({ "2026-03": -100.1, "2026-04": 30.2, "2026-05": -0.2 });
    const on = { on: true, from: "2026-04" };
    expect(carriedInto("2026-04", NOW, on, l)).toBe(-100.1);
    expect(carriedInto("2026-05", NOW, on, l)).toBe(-69.9);
    expect(carriedInto(NOW, NOW, on, l)).toBe(-70.1);
  });
  it("leaves periods before it was switched on, and ones not started, alone", () => {
    const l = left({ "2026-03": -50, "2026-04": -50, "2026-05": -50, "2026-06": 900 });
    expect(carriedInto("2026-05", NOW, { on: true, from: NOW }, l)).toBe(0);
    expect(carriedInto("2026-07", NOW, { on: true, from: NOW }, l)).toBe(0);
  });
  it("passes the amount through a period whose figures aren't complete", () => {
    expect(carriedInto(NOW, NOW, { on: true, from: "2026-05" }, left({ "2026-04": -80, "2026-05": null }))).toBe(-80);
  });
  it("isn't carried where it was typed in by hand, and comes back once that entry is deleted", () => {
    const on = { on: true, from: NOW };
    const l = left({ "2026-05": -228 });
    expect(carry(NOW, NOW, on, l, () => true)).toMatchObject({ amount: 0, byHand: true });
    expect(carry(NOW, NOW, on, l, () => false)).toMatchObject({ amount: -228, byHand: false });
  });
  it("compares the entry with the whole amount carried, and later periods go on from what's left", () => {
    // May left −50 on top of −100 from April; the user typed −150 into June, so June's own −170 holds it.
    const l = left({ "2026-04": -100, "2026-05": -50, "2026-06": -170 });
    const byHand: AddedByHand = (key, amount) => key === "2026-06" && amount === -150;
    const on = { on: true, from: "2026-05" };
    expect(carriedInto("2026-05", "2026-07", on, l, byHand)).toBe(-100);
    expect(carriedInto("2026-06", "2026-07", on, l, byHand)).toBe(0);
    expect(carriedInto("2026-07", "2026-07", on, l, byHand)).toBe(-170);
  });
  it("an overspend the user covered isn't taken off, and stays covered later", () => {
    const l = left({ "2026-05": -150, "2026-06": 30 });
    const on = { on: true, from: NOW, overspent: { [NOW]: "covered" as const } };
    expect(carry(NOW, "2026-07", on, l, () => false)).toMatchObject({ amount: 0, over: -150 });
    expect(carriedInto("2026-07", "2026-07", on, l)).toBe(30);
  });
  it("takes an overspend off until the user says they covered it", () => {
    const l = left({ "2026-05": -150 });
    expect(carry(NOW, NOW, { on: true, from: NOW }, l, () => false)).toMatchObject({ amount: -150, over: -150 });
    expect(carriedInto(NOW, NOW, { on: true, from: NOW, overspent: { [NOW]: "take-off" } }, l)).toBe(-150);
  });
  it("money carried from before makes up for an overspend first, so there's nothing to ask", () => {
    const l = left({ "2026-04": 200, "2026-05": -150 });
    expect(carry(NOW, NOW, { on: true, from: "2026-05" }, l, () => false)).toMatchObject({ amount: 50, over: 0 });
  });
  it("says nothing was overspent when the user typed the amount in", () => {
    expect(carry(NOW, NOW, { on: true, from: NOW }, left({ "2026-05": -150 }), () => true).over).toBe(0);
  });
  it("crosses the new year", () => {
    expect(carriedInto("2027-01", "2027-01", { on: true, from: "2026-12" }, left({ "2026-11": -10, "2026-12": -5 }))).toBe(-15);
  });
});

describe("carryQuestion", () => {
  const ask = (setting: Settings["carryOver"], p: Partial<Parameters<typeof carryQuestion>[0]> = {}) =>
    carryQuestion({ setting, lastLeft: 120, over: 0, currentKey: NOW, ...p });
  it("asks whether to carry over until there's a real answer", () => {
    expect(ask(undefined)).toBe("turn-on");
    // Saved when an earlier version's popup was closed, which may not have been meant as a no.
    expect(ask({ on: false })).toBe("turn-on");
    expect(ask({ on: false, declined: true })).toBeNull();
    expect(ask({ on: true, from: NOW })).toBeNull();
  });
  it("has nothing to ask when the last period left nothing, or isn't known", () => {
    expect(ask(undefined, { lastLeft: 0 })).toBeNull();
    expect(ask(undefined, { lastLeft: null })).toBeNull();
  });
  it("asks about an overspend once in the period it lands in", () => {
    expect(ask({ on: true, from: NOW }, { over: -150 })).toBe("overspent");
    expect(ask({ on: true, from: NOW, overspent: { [NOW]: "take-off" } }, { over: -150 })).toBeNull();
    expect(ask({ on: true, from: NOW, overspent: { "2026-05": "covered" } }, { over: -150 })).toBe("overspent");
  });
});

describe("enteredByHand", () => {
  const range = { from: "2026-06-01", to: "2026-06-30" };
  const tx = (p: Partial<Transaction>): Transaction => ({
    id: "m", date: "2026-06-01", description: "Last month", amount: 228, type: "expense", currency: "EUR",
    category: "Needs", source: "manual", categorySource: "manual", excluded: false, ...p,
  });
  it("finds a typed-in entry for the amount, rounded or not", () => {
    expect(enteredByHand([tx({})], range, -228)).toBe(true);
    expect(enteredByHand([tx({})], range, -228.4)).toBe(true);
    expect(enteredByHand([tx({ type: "income", category: "Uncategorized" })], range, 228)).toBe(true);
  });
  it("is stricter with small amounts, so an ordinary purchase isn't taken for it", () => {
    expect(enteredByHand([tx({ amount: 4.5 })], range, -4)).toBe(false);
    expect(enteredByHand([tx({ amount: 4 })], range, -4)).toBe(true);
  });
  it("ignores another amount, direction, period or source, and entries left out", () => {
    expect(enteredByHand([tx({ amount: 200 })], range, -228)).toBe(false);
    expect(enteredByHand([tx({})], range, 228)).toBe(false);
    expect(enteredByHand([tx({ date: "2026-05-31" })], range, -228)).toBe(false);
    expect(enteredByHand([tx({ source: "statement" })], range, -228)).toBe(false);
    expect(enteredByHand([tx({ excluded: true })], range, -228)).toBe(false);
    expect(enteredByHand([tx({ amount: 0.5 })], range, 0)).toBe(false);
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

describe("Safe to spend with an amount carried over", () => {
  const base = {
    transactions: [], periodKey: NOW, paydayOfMonth: 1, now: new Date(2026, 5, 15),
    summary: { income: 2000, totalExpenses: 0, needs: 0, wants: 0, savings: 0, remaining: 2000 },
  };
  it("takes an overspend off and adds what was left, without changing the income", () => {
    expect(computeSafeToSpend({ ...base, carriedOver: -228 })).toMatchObject({ safe: 1772, carriedOver: -228, income: 2000 });
    expect(computeSafeToSpend({ ...base, carriedOver: 120 }).safe).toBe(2120);
    expect(computeSafeToSpend(base)).toMatchObject({ safe: 2000, carriedOver: 0 });
  });
});
