import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement, ReactNode } from "react";
import { heroCard, heroNote, safeSentence } from "@/app/(auth)/dashboard/_components/heroCard";
import type { SafeToSpend } from "@/lib/safeToSpend";
import { spendable } from "@/app/(auth)/dashboard/figures";
import type { PeriodSummary } from "@/types";

const text = (n: ReactNode) => (n == null ? null : renderToStaticMarkup(n as ReactElement).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"));
const summary = (remaining: number, p: Partial<PeriodSummary> = {}): PeriodSummary => ({ income: 2100, totalExpenses: 0, needs: 0, wants: 0, savings: 0, remaining, ...p });
const safeInfo = (p: Partial<SafeToSpend>): SafeToSpend => ({
  applicable: true, income: 2100, carriedOver: 0, spentSoFar: 0, savedSoFar: 0, billsDue: 0, billItems: [], safe: 0, daysLeft: 9, ...p,
});
const noop = () => {};
type Extra = { timing?: "current" | "past" | "future"; remaining?: number; toSave?: number; billsTotal?: number; carriedOver?: number; summary?: Partial<PeriodSummary> };
const hero = (s: Partial<SafeToSpend>, extra: Extra = {}) => {
  const info = safeInfo(s);
  const toSave = extra.toSave ?? 0;
  // The page's own figures: the headline leaves what's still to save out.
  const base = info.applicable ? info.safe : 2100 - (extra.billsTotal ?? 0);
  const spend = spendable(base, toSave);
  const card = heroCard({
    safeInfo: { ...info, carriedOver: extra.carriedOver ?? 0 }, summary: summary(extra.remaining ?? 0, extra.summary), timing: extra.timing ?? "current", note: null,
    spend, billsTotal: extra.billsTotal, carriedOver: extra.carriedOver, onSafe: noop, onLeft: noop,
  });
  // Said in the details, not on the card.
  const details = info.applicable ? safeSentence({ safeInfo: { ...info, carriedOver: extra.carriedOver ?? 0 }, spend, toSave, paydayLabel: "Wednesday 24 June" }) : null;
  return { ...card, onCard: card.sentence, sentence: details ?? card.sentence };
};

describe("the Safe to spend card keeps to the figure", () => {
  it("shows where all that's left goes, then the total", () => {
    const h = hero({ safe: 982.13, billsDue: 129 }, { toSave: 270 });
    expect(h.onCard).toBeNull();
    expect(text(h.note)).toBe("SafeBills€129.00To save€270.00Total left €1,111.13");
  });
  it("leaves out a part there's none of, and the bar when everything is safe", () => {
    expect(text(hero({ safe: 500, billsDue: 100 }).note)).toBe("SafeBills€100.00Total left €600.00");
    expect(text(hero({ safe: 500 }).note)).toBe("Total left €500.00");
  });
  it("shows only what's needed when nothing is left to spend", () => {
    expect(text(hero({ safe: 100, billsDue: 50 }, { toSave: 270 }).note)).toBe("Bills€50.00To save€100.00Total left €150.00");
  });
  it("has no bar when bills come to more than is left", () => {
    expect(text(hero({ safe: -100, billsDue: 800 }).note)).toBe("Total left €700.00");
  });
  it("leaves extra money and an overspend carried in to the details", () => {
    expect(text(hero({ safe: 900 }, { carriedOver: -228 }).note)).toBe("Total left €900.00");
  });
  it("shows a total below zero with its sign", () => {
    expect(text(hero({ safe: -100 }).note)).toBe("Total left −€100.00");
  });
});

describe("heroCard sentence", () => {
  it("spreads Safe to spend over the days left", () => {
    const h = hero({ safe: 982.13 });
    expect(h.amount).toBe(982.13);
    expect(text(h.sentence)).toBe("About €109.12 a day until Wednesday 24 June.");
  });
  it("leaves what's still to save out of the headline, and per day is the headline divided by the days", () => {
    const h = hero({ safe: 982.13 }, { toSave: 270 });
    expect(h.amount).toBe(712.13);
    expect(text(h.sentence)).toBe("About €79.12 a day until Wednesday 24 June.");
  });
  it("when everything left is for savings, shows €0 and the real shortfall", () => {
    const h = hero({ safe: 100 }, { toSave: 270 });
    expect(h.amount).toBe(0);
    expect(h.negative).toBe(false);
    expect(text(h.sentence)).toBe("Nothing to spend before payday on Wednesday 24 June: the €100.00 left is kept for savings, €170.00 short of your goal.");
    expect(text(hero({ safe: 270 }, { toSave: 270 }).sentence)).toBe("Nothing to spend before payday on Wednesday 24 June: the €270.00 left is kept for savings.");
  });
  it("on the last day says payday is tomorrow", () => {
    const h = hero({ safe: 300, daysLeft: 1 }, { toSave: 270 });
    expect(h.amount).toBe(30);
    expect(text(h.sentence)).toBe("Payday is tomorrow, Wednesday 24 June.");
    expect(text(hero({ safe: 50, daysLeft: 1 }).sentence)).toBe("Payday is tomorrow, Wednesday 24 June.");
  });
  it("tells over-after-bills apart from overspending", () => {
    expect(text(hero({ safe: -100, billsDue: 800 }).sentence)).toBe("Bills still due take you €100.00 past your pay before payday on Wednesday 24 June.");
    expect(text(hero({ safe: -100, billsDue: 50 }).sentence)).toBe("You've spent €100.00 more than is safe before payday on Wednesday 24 June.");
    const over = hero({ safe: -100 }, { toSave: 270 });
    expect(over.negative).toBe(true);
    expect(over.amount).toBe(-100);
  });
  it("never says about €0.00 a day", () => {
    expect(text(hero({ safe: 0.05 }).sentence)).toBe("Nothing left to spend safely before payday on Wednesday 24 June.");
  });
  it("says nothing is left at exactly zero", () => {
    expect(text(hero({ safe: 0 }).sentence)).toBe("Nothing left to spend safely before payday on Wednesday 24 June.");
  });
  it("shows what was left in a past period, counting savings in the deficit", () => {
    const left = hero({ applicable: false, reason: "not-current-period" }, { timing: "past", remaining: 300 });
    expect(left.label).toBe("Left this period");
    expect(left.amount).toBe(300);
    expect(text(left.sentence)).toBe("Left over from this pay period.");
    expect(text(hero({ applicable: false, reason: "not-current-period" }, { timing: "past", remaining: -82.94, summary: { savings: 237.14 } }).sentence)).toBe("You spent and saved €82.94 more than came in.");
    expect(text(hero({ applicable: false, reason: "not-current-period" }, { timing: "past", remaining: -5 }).sentence)).toBe("You spent €5.00 more than came in.");
  });
  it("asks for pay when there's none, with a dash instead of a red negative", () => {
    const h = hero({ applicable: false, reason: "no-income" }, { remaining: -838.87 });
    expect(h.amount).toBeNull();
    expect(h.negative).toBe(false);
    expect(text(h.sentence)).toBe("Add your pay in Settings to see what's safe to spend before payday.");
    // The tile opens Settings.
    const onAddPay = () => {};
    const linked = heroCard({ safeInfo: safeInfo({ applicable: false, reason: "no-income" }), summary: summary(0), timing: "current", note: null, spend: { amount: 0, forSavings: 0 }, onSafe: noop, onLeft: noop, onAddPay });
    expect(linked.onClick).toBe(onAddPay);
    expect(linked.action).toBe("Add your pay");
  });
  it("before a period starts, shows the plan: expected pay minus bills and savings", () => {
    const h = hero({ applicable: false, reason: "not-current-period" }, { timing: "future", billsTotal: 800, toSave: 420 });
    expect(h.label).toBe("Planned to spend");
    expect(h.amount).toBe(880);
    expect(h.onClick).toBeUndefined();
    expect(text(h.sentence)).toBe("Your pay, minus €800.00 in bills and €420.00 kept for savings.");
    expect(text(hero({ applicable: false, reason: "not-current-period" }, { timing: "future" }).sentence)).toBe("Your pay.");
  });
  it("shows a dash before a period starts when no pay is expected", () => {
    const h = hero({ applicable: false, reason: "not-current-period" }, { timing: "future", summary: { income: 0 } });
    expect(h.amount).toBeNull();
    expect(text(h.sentence)).toBe("This pay period hasn't started yet.");
  });
});

describe("heroNote", () => {
  const JUNE = { from: "2026-06-01", to: "2026-06-30" };
  it("says nothing while the running period's statement is current", () => {
    expect(text(heroNote({ timing: "current", range: JUNE, latestImported: "2026-06-14", partial: { from: "2026-06-01", to: "2026-06-14" }, stale: false }))).toBeNull();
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

describe("heroCard with an amount carried over", () => {
  it("says on its own line what's included", () => {
    const past = (carriedOver: number) => hero({ applicable: false, reason: "not-current-period" }, { timing: "past", remaining: 500, carriedOver });
    expect(text(past(-228).note)).toBe("Includes −€228.00 carried over from last period.");
    expect(text(past(120).note)).toBe("Includes €120.00 carried over from last period.");
    expect(past(0).note).toBeNull();
  });
  it("blames the last period only when it alone puts this one below zero", () => {
    expect(text(hero({ safe: -100 }, { carriedOver: -228 }).sentence)).toBe("Last pay period's overspend takes you €100.00 past your pay before payday on Wednesday 24 June.");
    expect(text(hero({ safe: -300 }, { carriedOver: -228 }).sentence)).toBe("You've spent €300.00 more than is safe before payday on Wednesday 24 June.");
  });
  it("counts it in what a past period left", () => {
    const past = (remaining: number, carriedOver: number) => hero({ applicable: false, reason: "not-current-period" }, { timing: "past", remaining, carriedOver });
    expect(past(100, -228)).toMatchObject({ amount: -128, negative: true });
    expect(text(past(100, -228).sentence)).toBe("The last pay period's overspend was more than this one had left.");
    expect(past(-50, 80)).toMatchObject({ amount: 30, negative: false });
    expect(text(past(-50, 80).sentence)).toBe("What was carried over covered the €50.00 you went over.");
    expect(text(past(-50, -20).sentence)).toBe("You spent €50.00 more than came in.");
  });
});
