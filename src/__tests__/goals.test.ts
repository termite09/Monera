import { describe, it, expect } from "vitest";
import {
  NO_GOAL, addGoal, deleteGoal, editGoal, goalForUndo, goalIdOf, goalPercent, goalsProgress,
  linkToGoal, restoreGoal, undoLinkToGoal,
} from "@/lib/goals";
import { DEFAULT_SETTINGS } from "@/config/constants";
import type { SavingsGoal, Settings, Transaction } from "@/types";

const TODAY = "2026-06-20";

const tx = (over: Partial<Transaction>): Transaction => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  date: "2026-06-10",
  description: "To Weddings",
  amount: 50,
  type: "expense",
  currency: "EUR",
  category: "Savings",
  source: "statement",
  categorySource: "auto",
  excluded: false,
  ...over,
});

const wedding: SavingsGoal = { id: "g-wedding", name: "Wedding", target: 3000, keywords: ["to weddings"] };
const holiday: SavingsGoal = { id: "g-holiday", name: "Holiday" };
const settings = (over: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, savingsGoals: [wedding, holiday], goalLinks: {}, ...over });

describe("which goal a savings transfer is in", () => {
  it("follows a goal's names, matched like category rules", () => {
    expect(goalIdOf(tx({ description: "To WEDDINGS • vault" }), [wedding, holiday], {})).toBe("g-wedding");
    expect(goalIdOf(tx({ description: "To Travel" }), [wedding, holiday], {})).toBeNull();
  });

  it("follows a vault both ways: money in (“To …”) and back out (“From …”)", () => {
    const out = tx({ description: "From EUR Savings for weddings", type: "income", amount: 1.86 });
    const goal = { ...wedding, keywords: ["to eur savings for weddings"] };
    expect(goalIdOf(out, [goal], {})).toBe("g-wedding");
    expect(goalIdOf(tx({ description: "To EUR Savings for weddings" }), [goal], {})).toBe("g-wedding");
    // A name that is only "to" plus a couple of letters isn't stretched to match everything.
    expect(goalIdOf(tx({ description: "From AB" }), [{ ...wedding, keywords: ["to ab"] }], {})).toBeNull();
  });

  it("puts a transaction where it was put by hand, under any of its ids, over a goal's names", () => {
    const moved = tx({ id: "new-id", aliases: ["old-id"] });
    expect(goalIdOf(moved, [wedding, holiday], { "old-id": "g-holiday" })).toBe("g-holiday");
    expect(goalIdOf(moved, [wedding, holiday], { "new-id": NO_GOAL })).toBeNull();
  });

  it("counts a goal that was deleted as none", () => {
    expect(goalIdOf(tx({ id: "a" }), [holiday], { a: "g-gone" })).toBeNull();
  });

  it("only matches names on statement rows: bills and your own entries are put in by hand", () => {
    expect(goalIdOf(tx({ source: "manual" }), [wedding], {})).toBeNull();
    expect(goalIdOf(tx({ source: "recurring" }), [wedding], {})).toBeNull();
    expect(goalIdOf(tx({ id: "m", source: "manual" }), [wedding], { m: "g-wedding" })).toBe("g-wedding");
  });
});

describe("goal totals", () => {
  it("adds money moved in, takes off money taken out, and starts from what was already saved", () => {
    const rows = [
      tx({ date: "2026-05-14" }),
      tx({ date: "2026-06-14" }),
      tx({ date: "2026-06-02", type: "income", amount: 30, savingsMove: true }),
    ];
    const { goals } = goalsProgress(rows, [{ ...wedding, startAmount: 1000 }], {}, TODAY);
    expect(goals[0].total.saved).toBe(1070);
    expect(goals[0].total.items.map((t) => t.date)).toEqual(["2026-06-14", "2026-06-02", "2026-05-14"]);
  });

  it("counts only Savings that has happened and isn't left out", () => {
    const rows = [
      tx({}),
      tx({ category: "Wants" }),
      tx({ excluded: true }),
      tx({ date: "2026-06-25" }),
    ];
    expect(goalsProgress(rows, [wedding], {}, TODAY).goals[0].total.saved).toBe(50);
  });

  it("never goes below zero", () => {
    const rows = [tx({ type: "income", amount: 500 })];
    expect(goalsProgress(rows, [wedding], {}, TODAY).goals[0].total.saved).toBe(0);
  });

  it("puts savings in no goal under unassigned, so goals and unassigned add up to what was saved", () => {
    const rows = [tx({}), tx({ description: "To Travel", amount: 80 }), tx({ category: "Needs", amount: 999 })];
    const p = goalsProgress(rows, [wedding, holiday], {}, TODAY);
    expect(p.goals.map((g) => g.total.saved)).toEqual([50, 0]);
    expect(p.unassigned.saved).toBe(80);
  });

  it("works out how far along a goal is, only when it has a target", () => {
    expect(goalPercent(wedding, 1240)).toBe(41);
    expect(goalPercent(wedding, 5000)).toBe(100);
    expect(goalPercent(holiday, 300)).toBeNull();
  });
});

describe("changing goals", () => {
  it("adds, edits and deletes a goal, and deleting drops the links into it", () => {
    let s = addGoal(settings(), { id: "g-car", name: "Car" });
    expect(s.savingsGoals?.map((g) => g.name)).toEqual(["Wedding", "Holiday", "Car"]);

    s = editGoal(s, "g-car", { name: "New car", target: 8000 });
    expect(s.savingsGoals?.[2]).toEqual({ id: "g-car", name: "New car", target: 8000 });
    // An emptied amount is removed, names stay.
    s = editGoal(s, "g-wedding", { name: "Wedding", target: undefined, startAmount: 200 });
    expect(s.savingsGoals?.[0]).toEqual({ id: "g-wedding", name: "Wedding", startAmount: 200, keywords: ["to weddings"] });

    s = { ...s, goalLinks: { a: "g-car", b: "g-holiday" } };
    s = deleteGoal(s, "g-car");
    expect(s.savingsGoals?.map((g) => g.id)).toEqual(["g-wedding", "g-holiday"]);
    expect(s.goalLinks).toEqual({ b: "g-holiday" });
  });

  it("puts a deleted goal back exactly, with its links, in its place", () => {
    const start = settings({ goalLinks: { a: "g-wedding", b: "g-holiday" } });
    const deleted = goalForUndo(start, "g-wedding");
    expect(deleted).not.toBeNull();
    const back = restoreGoal(deleteGoal(start, "g-wedding"), deleted!);
    expect(back.savingsGoals).toEqual(start.savingsGoals);
    expect(back.goalLinks).toEqual(start.goalLinks);
  });

  it("puts one transaction in a goal by hand, and undo puts back what it had", () => {
    const row = tx({ id: "a", aliases: ["old-a"] });
    const start = settings({ goalLinks: { "old-a": "g-holiday" } });
    const { settings: s, change } = linkToGoal(start, [row], "g-wedding");
    expect(s.goalLinks).toEqual({ a: "g-wedding" });
    expect(undoLinkToGoal(s, change).goalLinks).toEqual({ "old-a": "g-holiday" });
  });

  it("with a name, moves the name to the goal and lets the rows follow it, and undo moves it back", () => {
    const row = tx({ id: "a" });
    const start = settings({ goalLinks: { a: "g-holiday" } });
    const { settings: s, change } = linkToGoal(start, [row], "g-holiday", "to weddings");
    expect(s.savingsGoals?.find((g) => g.id === "g-wedding")?.keywords).toBeUndefined();
    expect(s.savingsGoals?.find((g) => g.id === "g-holiday")?.keywords).toEqual(["to weddings"]);
    expect(s.goalLinks).toEqual({});
    expect(goalIdOf(tx({ id: "b" }), s.savingsGoals ?? [], s.goalLinks ?? {})).toBe("g-holiday");

    const back = undoLinkToGoal(s, change);
    expect(back.savingsGoals).toEqual(start.savingsGoals);
    expect(back.goalLinks).toEqual(start.goalLinks);
  });

  it("takes a transfer out of every goal, by hand or by name", () => {
    const row = tx({ id: "a" });
    const byHand = linkToGoal(settings(), [row], NO_GOAL).settings;
    expect(goalIdOf(row, byHand.savingsGoals ?? [], byHand.goalLinks ?? {})).toBeNull();

    const byName = linkToGoal(settings(), [row], NO_GOAL, "to weddings").settings;
    expect(byName.savingsGoals?.some((g) => g.keywords?.includes("to weddings"))).toBe(false);
    expect(goalIdOf(tx({ id: "b" }), byName.savingsGoals ?? [], byName.goalLinks ?? {})).toBeNull();
  });

  it("works on settings saved before goals existed", () => {
    const old: Settings = { ...DEFAULT_SETTINGS };
    const { settings: s } = linkToGoal(addGoal(old, holiday), [tx({ id: "a" })], "g-holiday");
    expect(s.goalLinks).toEqual({ a: "g-holiday" });
    expect(deleteGoal(old, "g-x").savingsGoals).toEqual([]);
  });
});
