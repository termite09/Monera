import { describe, it, expect } from "vitest";
import { statementSummaries } from "@/app/(auth)/upload/statementSummary";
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
