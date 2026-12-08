import { describe, it, expect } from "vitest";
import { statementFacts, detectSubscriptions, firstStatementDay, isStopped, withoutHidden } from "@/lib/insights";
import { latestStatementDay } from "@/lib/coverage";
import type { Transaction } from "@/types";

let seq = 0;
const tx = (description: string, amount: number, date: string, source = "statement"): Transaction => ({
  id: `t${seq++}`, date, description, amount, currency: "EUR", category: "Wants", type: "expense",
  source, categorySource: "auto", excluded: false,
} as Transaction);
const monthly = (name: string, amount: number, dates: string[]) => dates.map((d) => tx(name, amount, d));

const txs = [
  ...monthly("Spotify", 10.99, ["2026-02-05", "2026-03-05", "2026-04-05", "2026-05-05", "2026-06-05"]),
  ...monthly("Netflix", 12.99, ["2026-02-10", "2026-03-10", "2026-04-10", "2026-05-10", "2026-06-10"]),
  // Stopped: last charged in March.
  ...monthly("Gym", 30, ["2025-12-01", "2026-01-01", "2026-02-01", "2026-03-01"]),
  tx("Groceries", 40, "2026-06-12"),
  tx("Rent bill", 900, "2026-07-01", "recurring"),
];
const coverage = { from: "2025-11-20", to: "2026-06-14", gaps: [] };

describe("statement facts, worked out once for every screen", () => {
  const facts = statementFacts(txs, coverage, ["NETFLIX"]);

  it("gives the same first and latest statement day as the single definitions", () => {
    expect(facts.firstImported).toBe(firstStatementDay(txs, coverage));
    expect(facts.firstImported).toBe("2025-11-20");
    expect(facts.latestImported).toBe(latestStatementDay(txs, coverage));
    expect(facts.latestImported).toBe("2026-06-14");
  });

  it("splits subscriptions into all, not hidden, and still charging", () => {
    const names = (subs: { name: string }[]) => subs.map((s) => s.name).sort();
    expect(names(facts.subscriptions)).toEqual(names(detectSubscriptions(txs)));
    expect(names(facts.subscriptions)).toContain("Netflix");
    expect(names(facts.visibleSubscriptions)).toEqual(names(withoutHidden(detectSubscriptions(txs), ["NETFLIX"])));
    expect(names(facts.visibleSubscriptions)).not.toContain("Netflix");
    // What the dashboard and the Year chart both hold back: hidden and stopped ones left out.
    expect(names(facts.activeSubscriptions)).toEqual(
      names(withoutHidden(detectSubscriptions(txs), ["NETFLIX"]).filter((s) => !isStopped(s, "2026-06-14")))
    );
    expect(names(facts.activeSubscriptions)).not.toContain("Gym");
  });

  it("has nothing with no statements", () => {
    expect(statementFacts([], null)).toEqual({ firstImported: null, latestImported: null, subscriptions: [], visibleSubscriptions: [], activeSubscriptions: [] });
  });
});
