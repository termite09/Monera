import { describe, it, expect } from "vitest";
import { isLeftOut, mergeTransactions, nextExcludedIds } from "@/lib/dedup";
import type { Transaction } from "@/types";

function makeTx(id: string, date: string, amount = 10): Transaction {
  return {
    id,
    date,
    description: `tx-${id}`,
    amount,
    type: "expense",
    currency: "EUR",
    category: "Wants",
    source: "statement",
    categorySource: "auto",
    excluded: false,
  };
}

describe("mergeTransactions", () => {
  it("sorts newest-first using ISO string comparison", () => {
    const revolut = [makeTx("r1", "2024-06-01"), makeTx("r2", "2024-06-15")];
    const manual = [makeTx("m1", "2024-06-10")];
    const merged = mergeTransactions(revolut, manual);
    expect(merged.map((t) => t.date)).toEqual(["2024-06-15", "2024-06-10", "2024-06-01"]);
  });

  it("deduplicates across both lists (revolut wins)", () => {
    const revolut = [makeTx("shared", "2024-06-01")];
    const manual = [makeTx("shared", "2024-06-01")];
    expect(mergeTransactions(revolut, manual)).toHaveLength(1);
  });

  it("drops the copy of a transaction that appears in two statements", () => {
    const tx = makeTx("a", "2024-06-01");
    expect(mergeTransactions([tx, { ...tx }], [])).toHaveLength(1);
  });

  it("keeps different transactions whose ids collide, giving one a new id", () => {
    const first = makeTx("same", "2024-06-01", 10);
    const second = { ...makeTx("same", "2024-06-02", 25), description: "something else" };
    const merged = mergeTransactions([first, second], []);
    expect(merged).toHaveLength(2);
    expect(new Set(merged.map((t) => t.id)).size).toBe(2);
  });

  it("decides which colliding transaction keeps the id regardless of order", () => {
    const first = makeTx("same", "2024-06-01", 10);
    const second = { ...makeTx("same", "2024-06-02", 25), description: "something else" };
    const idsOf = (txs: Transaction[]) => Object.fromEntries(txs.map((t) => [t.date, t.id]));
    expect(idsOf(mergeTransactions([first, second], []))).toEqual(idsOf(mergeTransactions([second, first], [])));
  });
});

describe("a pending copy listed beside its settled payment", () => {
  const row = (over: Partial<Transaction>): Transaction => ({
    ...makeTx(over.id ?? "x", over.date ?? "2026-03-10", over.amount ?? 25.5),
    description: "Corner Shop",
    ...over,
  });

  it("counts the payment once when the pending copy has a different start time", () => {
    const settled = row({ id: "settled", matchKey: "k-settled" });
    const pending = row({ id: "pending", matchKey: "k-pending", pending: true });
    const merged = mergeTransactions([settled, pending], []);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("settled");
    expect(merged[0].pending).toBeUndefined();
    // Changes saved against the pending copy still apply.
    expect(merged[0].aliases).toContain("pending");
  });

  it("matches the shop name whatever its case or spacing", () => {
    const settled = row({ id: "settled", matchKey: "a", description: "CORNER  SHOP" });
    const pending = row({ id: "pending", matchKey: "b", pending: true });
    expect(mergeTransactions([settled, pending], [])).toHaveLength(1);
  });

  it("keeps repeat purchases on different days apart", () => {
    const settled = row({ id: "settled", matchKey: "a", date: "2026-03-09" });
    const pending = row({ id: "pending", matchKey: "b", date: "2026-03-10", pending: true });
    expect(mergeTransactions([settled, pending], [])).toHaveLength(2);
  });

  it("keeps a pending payment of a different amount or shop", () => {
    const settled = row({ id: "settled", matchKey: "a" });
    expect(mergeTransactions([settled, row({ id: "p1", matchKey: "b", amount: 30, pending: true })], [])).toHaveLength(2);
    expect(mergeTransactions([settled, row({ id: "p2", matchKey: "c", description: "Other Shop", pending: true })], [])).toHaveLength(2);
  });

  it("lets one settled payment absorb only one pending copy", () => {
    const settled = row({ id: "settled", matchKey: "a" });
    const p1 = row({ id: "p1", matchKey: "b", pending: true });
    const p2 = row({ id: "p2", matchKey: "c", pending: true });
    expect(mergeTransactions([settled, p1, p2], [])).toHaveLength(2);
  });

  it("leaves manual entries alone", () => {
    const settled = row({ id: "settled", matchKey: "a" });
    const manual = row({ id: "manual", source: "manual", categorySource: "manual" });
    expect(mergeTransactions([settled], [manual])).toHaveLength(2);
  });
});

describe("nextExcludedIds", () => {
  it("leaves out every copy of a merged payment, so it stops counting", () => {
    const merged = { ...makeTx("new", "2026-03-10"), aliases: ["old"] };
    const next = nextExcludedIds([], new Set(["new", "old"]), true);
    expect(isLeftOut(merged, new Set(next))).toBe(true);
  });

  it("brings every copy back on undo and keeps other leave-outs", () => {
    expect(nextExcludedIds(["new", "old", "other"], new Set(["new", "old"]), false)).toEqual(["other"]);
  });

  it("never lists an id twice", () => {
    expect(nextExcludedIds(["new"], new Set(["new", "old"]), true).sort()).toEqual(["new", "old"]);
  });
});
