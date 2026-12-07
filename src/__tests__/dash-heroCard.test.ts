import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement, ReactNode } from "react";
import { heroCard, heroNote } from "@/app/(auth)/dashboard/_components/heroCard";
import type { SafeToSpend } from "@/lib/safeToSpend";
import type { PeriodSummary } from "@/types";

const text = (n: ReactNode) => (n == null ? null : renderToStaticMarkup(n as ReactElement).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"));
const summary = (remaining: number): PeriodSummary => ({ income: 2100, totalExpenses: 0, needs: 0, wants: 0, savings: 0, remaining });
const safeInfo = (p: Partial<SafeToSpend>): SafeToSpend => ({
  applicable: true, income: 2100, spentSoFar: 0, savedSoFar: 0, billsDue: 0, billItems: [], safe: 0, daysLeft: 9, ...p,
});
const noop = () => {};
const hero = (s: Partial<SafeToSpend>, extra: { timing?: "current" | "past" | "future"; remaining?: number; toSave?: number } = {}) =>
  heroCard({ safeInfo: safeInfo(s), summary: summary(extra.remaining ?? 0), timing: extra.timing ?? "current", paydayLabel: "Wednesday 24 June", note: null, toSave: extra.toSave, onSafe: noop, onLeft: noop });

describe("heroCard sentence", () => {
  it("spreads Safe to spend over the days left", () => {
    const h = hero({ safe: 982.13 });
    expect(h.amount).toBe(982.13);
    expect(text(h.sentence)).toBe("About €109.12 a day for the next 9 days, until payday on Wednesday 24 June.");
  });
  it("leaves the savings goal out of the per-day figure, and says so", () => {
    const h = hero({ safe: 982.13 }, { toSave: 270 });
    expect(h.amount).toBe(982.13); // still matches the circles
    expect(text(h.sentence)).toBe("About €79.12 a day for the next 9 days, until payday on Wednesday 24 June. That leaves €270.00 for savings.");
  });
  it("says when all that's left is needed for the savings goal, with the real shortfall", () => {
    expect(text(hero({ safe: 100 }, { toSave: 270 }).sentence)).toBe("Keep it for savings: you're still €270.00 short of your goal before payday on Wednesday 24 June.");
  });
  it("on the last day says what can be spent today, apart from savings", () => {
    expect(text(hero({ safe: 300, daysLeft: 1 }, { toSave: 270 }).sentence)).toBe("Payday is tomorrow, Wednesday 24 June: €30.00 to spend today, €270.00 for savings.");
  });
  it("on the last day says payday is tomorrow", () => {
    expect(text(hero({ safe: 50, daysLeft: 1 }).sentence)).toBe("Payday is tomorrow, Wednesday 24 June.");
  });
  it("tells over-after-bills apart from overspending", () => {
    expect(text(hero({ safe: -100, billsDue: 800 }).sentence)).toBe("Bills still due take you €100.00 past your pay before payday on Wednesday 24 June.");
    expect(text(hero({ safe: -100, billsDue: 50 }).sentence)).toBe("You've spent €100.00 more than is safe before payday on Wednesday 24 June.");
    expect(hero({ safe: -100 }).negative).toBe(true);
  });
  it("never says about €0.00 a day", () => {
    expect(text(hero({ safe: 0.05 }).sentence)).toBe("Nothing left to spend safely before payday on Wednesday 24 June.");
  });
  it("says nothing is left at exactly zero", () => {
    expect(text(hero({ safe: 0 }).sentence)).toBe("Nothing left to spend safely before payday on Wednesday 24 June.");
  });
  it("shows what was left in a past period", () => {
    const left = hero({ applicable: false, reason: "not-current-period" }, { timing: "past", remaining: 300 });
    expect(left.label).toBe("Left this period");
    expect(left.amount).toBe(300);
    expect(text(left.sentence)).toBe("Left over from this pay period.");
    expect(text(hero({ applicable: false, reason: "not-current-period" }, { timing: "past", remaining: -5 }).sentence)).toBe("You spent more than came in this pay period.");
  });
  it("asks for pay when there's none, with a dash instead of a red negative", () => {
    const h = hero({ applicable: false, reason: "no-income" }, { remaining: -838.87 });
    expect(h.amount).toBeNull();
    expect(h.negative).toBe(false);
    expect(text(h.sentence)).toBe("Add your pay in Settings to see what's safe to spend before payday.");
    // The tile opens Settings.
    const onAddPay = () => {};
    const linked = heroCard({ safeInfo: safeInfo({ applicable: false, reason: "no-income" }), summary: summary(0), timing: "current", paydayLabel: "x", note: null, onSafe: noop, onLeft: noop, onAddPay });
    expect(linked.onClick).toBe(onAddPay);
    expect(linked.action).toBe("Add your pay");
  });
  it("shows a dash, not the whole pay, before a period starts", () => {
    const h = hero({ applicable: false, reason: "not-current-period" }, { timing: "future", remaining: 2100 });
    expect(h.amount).toBeNull();
    expect(h.onClick).toBeUndefined();
    expect(text(h.sentence)).toBe("This pay period hasn't started yet.");
  });
});

describe("heroNote", () => {
  const JUNE = { from: "2026-06-01", to: "2026-06-30" };
  it("says how current the running period's statement is", () => {
    expect(text(heroNote({ timing: "current", range: JUNE, latestImported: "2026-06-14", partial: { from: "2026-06-01", to: "2026-06-14" }, stale: false }))).toBe("Statement up to 14 Jun");
  });
  it("warns when the statement is old", () => {
    expect(text(heroNote({ timing: "current", range: JUNE, latestImported: "2026-06-05", partial: null, stale: true }))).toBe("Spending after 5 Jun isn't counted yet: add a newer statement.");
  });
  it("warns when the statements start after the period began", () => {
    expect(text(heroNote({ timing: "current", range: JUNE, latestImported: "2026-06-14", partial: { from: "2026-06-05", to: "2026-06-14" }, stale: false }))).toBe("Statement covers only 5 Jun – 14 Jun");
  });
  it("warns when a past period is only partly covered, and says nothing when fully covered", () => {
    const MAY = { from: "2026-05-01", to: "2026-05-31" };
    expect(text(heroNote({ timing: "past", range: MAY, latestImported: "2026-05-23", partial: { from: "2026-05-01", to: "2026-05-23" }, stale: false }))).toBe("Statement covers only 1 May – 23 May");
    expect(heroNote({ timing: "past", range: MAY, latestImported: "2026-06-14", partial: null, stale: false })).toBeNull();
  });
  it("says nothing for an upcoming period or with no statement", () => {
    expect(heroNote({ timing: "future", range: JUNE, latestImported: "2026-06-14", partial: null, stale: false })).toBeNull();
    expect(heroNote({ timing: "current", range: JUNE, latestImported: null, partial: null, stale: false })).toBeNull();
  });
});
