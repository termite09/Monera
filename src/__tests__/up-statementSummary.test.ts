import { describe, it, expect } from "vitest";
import { removeNote, statementSummaries } from "@/app/(auth)/upload/statementSummary";
import type { FileSpan } from "@/lib/coverage";

type R = { id: string; matchKey?: string; currency?: string };
const span = (rows: R[], dates?: { from: string; to: string }): FileSpan => ({
  coverage: dates ? [{ currency: "EUR", from: dates.from, to: dates.to } as FileSpan["coverage"][number]] : [],
  first: null, last: null,
  rows: rows.map((r) => ({ currency: "EUR", ...r })),
});
type L = { id: string; aliases?: string[]; matchKey?: string; date?: string };
const listed = (...txs: L[]) => txs.map((t) => ({ date: "2026-12-01", ...t }));

describe("what each statement holds", () => {
  it("counts its transactions in the main currency only", () => {
    const s = statementSummaries({ a: span([{ id: "1" }, { id: "2" }, { id: "3", currency: "GBP" }]) }, "EUR", listed({ id: "1" }, { id: "2" }));
    expect(s.a).toMatchObject({ count: 2, onlyHere: 2, alsoIn: null });
  });

  it("counts a pending row and the settled row that replaced it once, as the list does", () => {
    // The settled row absorbed the pending one: the list shows one transaction, with the pending id as an alias.
    const file = span([{ id: "pend", matchKey: "k1" }, { id: "paid", matchKey: "k2" }, { id: "other" }]);
    const s = statementSummaries({ a: file }, "EUR", listed({ id: "paid", aliases: ["pend"], matchKey: "k2" }, { id: "other" }));
    expect(s.a.count).toBe(2);
    expect(s.a.onlyHere).toBe(2);
  });

  it("counts only what's dated within its dates, by the date the list filters on", () => {
    const file = span([{ id: "in" }, { id: "before" }], { from: "2026-11-01", to: "2026-12-06" });
    const s = statementSummaries({ a: file }, "EUR", listed({ id: "in", date: "2026-11-15" }, { id: "before", date: "2026-10-31" }));
    expect(s.a.count).toBe(1);
  });

  it("leaves out rows the list doesn't show", () => {
    const s = statementSummaries({ a: span([{ id: "1" }, { id: "gone" }]) }, "EUR", listed({ id: "1" }));
    expect(s.a.count).toBe(1);
  });

  it("names the other statement that has every one of them, and dates what's only here", () => {
    const s = statementSummaries({
      older: span([{ id: "1" }, { id: "2" }]),
      newer: span([{ id: "1" }, { id: "2" }, { id: "3" }]),
    }, "EUR", listed({ id: "1" }, { id: "2" }, { id: "3", date: "2026-12-03" }));
    expect(s.older).toMatchObject({ alsoIn: "newer", onlyHere: 0, onlyHereDates: null });
    expect(s.newer).toMatchObject({ alsoIn: null, onlyHere: 1, onlyHereDates: { from: "2026-12-03", to: "2026-12-03" } });
  });

  it("knows the same transaction by its match key when the id differs", () => {
    const s = statementSummaries({ a: span([{ id: "1", matchKey: "k" }]), b: span([{ id: "9", matchKey: "k" }, { id: "2" }]) }, "EUR", listed({ id: "9", matchKey: "k" }, { id: "2" }));
    expect(s.a).toMatchObject({ count: 1, alsoIn: "b" });
  });

  it("says when they're spread over several others", () => {
    const s = statementSummaries(
      { mid: span([{ id: "1" }, { id: "2" }]), a: span([{ id: "1" }, { id: "0" }]), b: span([{ id: "2" }, { id: "3" }]) },
      "EUR", listed({ id: "0" }, { id: "1" }, { id: "2" }, { id: "3" })
    );
    expect(s.mid.alsoIn).toBe("several");
  });

  it("says nothing for a file with no rows, or rows Monera never read", () => {
    const s = statementSummaries({ empty: span([]), old: { coverage: [], first: null, last: null } }, "€", []);
    expect(s.empty).toMatchObject({ count: 0, onlyHere: 0, alsoIn: null });
    expect(s.old).toMatchObject({ count: 0, onlyHere: 0, alsoIn: null });
  });
});

// A statement with Revolut's balances: the days payments settled, and the balance either side.
type Cov = { from: string; to: string; open?: number; close?: number };
const withCoverage = (rows: R[], c: Cov): FileSpan => ({
  coverage: [{ currency: "EUR", from: c.from, to: c.to, openingBalance: c.open ?? 0, closingBalance: c.close ?? 0 }],
  first: c.from, last: c.to,
  rows: rows.map((r) => ({ currency: "EUR", ...r })),
});

describe("what removing a statement would change", () => {
  it("counts a pending row on its last day as only in this file", () => {
    // A ends with a pending payment on 6 Dec, after its last settled day (5 Dec); B covers to 5 Dec.
    const files = {
      a: withCoverage([{ id: "1" }, { id: "2" }, { id: "pend" }], { from: "2026-10-01", to: "2026-12-05" }),
      b: withCoverage([{ id: "1" }, { id: "2" }], { from: "2026-10-01", to: "2026-12-05" }),
    };
    const s = statementSummaries(files, "EUR", listed({ id: "1", date: "2026-10-10" }, { id: "2", date: "2026-11-10" }, { id: "pend", date: "2026-12-06" }));
    // The count matches the list its link opens (its dates), but removing it takes the pending one too.
    expect(s.a).toMatchObject({ count: 2, total: 3, onlyHere: 1, onlyHereDates: { from: "2026-12-06", to: "2026-12-06" }, alsoIn: null });
    // The dashboard's "Statement up to" counts that pending row, so without A it would say 5 Dec.
    expect(removeNote(s.a)).toBe("1 transaction (6 Dec) is only in this file and would leave your figures. Your statements would then end on 5 Dec 2026.");
  });

  it("names the end day the dashboard would show: a pending row after the last settled day counts", () => {
    // B (what stays) settles up to 20 Nov and ends with a pending row on 21 Nov; A covers to 30 Nov.
    const files = {
      a: withCoverage([{ id: "1" }], { from: "2026-11-01", to: "2026-11-30" }),
      b: withCoverage([{ id: "1" }, { id: "pend" }], { from: "2026-11-01", to: "2026-11-20" }),
    };
    const s = statementSummaries(files, "EUR", listed({ id: "1", date: "2026-11-05" }, { id: "pend", date: "2026-11-21" }));
    expect(s.a.coverageChange).toMatchObject({ endsOn: "2026-11-21", startsOn: null });
  });

  it("names the start day the dashboard would show, from rows before the first covered day too", () => {
    const files = {
      a: withCoverage([{ id: "1" }], { from: "2026-10-01", to: "2026-11-30" }),
      b: withCoverage([{ id: "early" }, { id: "1" }], { from: "2026-11-01", to: "2026-11-30" }),
    };
    const s = statementSummaries(files, "EUR", listed({ id: "early", date: "2026-10-28" }, { id: "1", date: "2026-11-05" }));
    expect(s.a.coverageChange).toMatchObject({ startsOn: "2026-10-28", endsOn: null });
  });

  it("says when your statements would end sooner, even with every transaction elsewhere", () => {
    // A covers to 30 Nov, though its last counted row is on 20 Nov; B covers to 20 Nov with that row.
    const files = {
      a: withCoverage([{ id: "1" }], { from: "2026-11-01", to: "2026-11-30" }),
      b: withCoverage([{ id: "1" }], { from: "2026-11-01", to: "2026-11-20" }),
    };
    const s = statementSummaries(files, "EUR", listed({ id: "1", date: "2026-11-20" }));
    expect(s.a).toMatchObject({ onlyHere: 0, alsoIn: "b", coverageChange: { endsOn: "2026-11-20", startsOn: null, gaps: [] } });
    expect(removeNote(s.a)).toBe("Everything in it is in another statement too. Your statements would then end on 20 Nov 2026.");
    // B adds no days A doesn't cover, so removing it changes nothing.
    expect(s.b.coverageChange).toBeNull();
    expect(removeNote(s.b)).toBe("Everything in it is in another statement too, so removing it changes nothing.");
  });

  it("says when your statements would start later", () => {
    const files = {
      a: withCoverage([{ id: "1" }], { from: "2026-10-01", to: "2026-11-30" }),
      b: withCoverage([{ id: "1" }], { from: "2026-11-01", to: "2026-11-30" }),
    };
    const s = statementSummaries(files, "EUR", listed({ id: "1", date: "2026-11-05" }));
    expect(removeNote(s.a)).toBe("Everything in it is in another statement too. Your statements would then start on 1 Nov 2026.");
  });

  it("says when it would leave a gap between the others", () => {
    // October, November and December, each starting on the balance the last one ended on.
    const files = {
      oct: withCoverage([{ id: "1" }], { from: "2026-10-01", to: "2026-10-31", open: 0, close: 100 }),
      nov: withCoverage([], { from: "2026-11-01", to: "2026-11-30", open: 100, close: 50 }),
      dec: withCoverage([{ id: "2" }], { from: "2026-12-01", to: "2026-12-06", open: 50, close: 20 }),
    };
    const s = statementSummaries(files, "EUR", listed({ id: "1", date: "2026-10-05" }, { id: "2", date: "2026-12-02" }));
    expect(s.nov.coverageChange).toMatchObject({ endsOn: null, startsOn: null, gaps: [{ from: "2026-11-01", to: "2026-11-30" }] });
    expect(removeNote(s.nov)).toBe("None of its transactions count in your figures. No statement would cover 1–30 Nov.");
  });

  it("never says everything is elsewhere for a file with nothing in your main currency", () => {
    const files = { gbp: span([{ id: "g1", currency: "GBP" }]), eur: span([{ id: "1" }]) };
    const s = statementSummaries(files, "EUR", listed({ id: "1" }));
    expect(s.gbp).toMatchObject({ count: 0, total: 0, onlyHere: 0, alsoIn: null, coverageChange: null });
    expect(removeNote(s.gbp)).toBe("None of its transactions count in your figures, so removing it changes nothing.");
    expect(removeNote(s.gbp)).not.toMatch(/another statement/);
  });

  it("says when it's the only statement", () => {
    const s = statementSummaries({ a: withCoverage([{ id: "1" }], { from: "2026-11-01", to: "2026-11-30" }) }, "EUR", listed({ id: "1", date: "2026-11-05" }));
    expect(removeNote(s.a)).toBe("1 transaction (5 Nov) is only in this file and would leave your figures. You'd have no statements left.");
  });
});
