import { describe, it, expect, vi } from "vitest";
import { billIdMoves, getRecurringInRange, rehomeBillChoices } from "@/lib/recurring";
import { generateId } from "@/lib/utils";
import { isLeftOut, nextExcludedIds } from "@/lib/dedup";
import type { RecurringPayment } from "@/types";

vi.mock("@/lib/insights", () => ({ sameChargeName: () => false }));

const rent = { id: "rent", name: "Rent", amount: 900, dayOfMonth: 10, category: "needs" } as unknown as RecurringPayment;

/** Each occurrence's id and its old (period-keyed) ids, as useTransactions builds them. */
function aliasesFor(payday: number) {
  const map = new Map<string, string[]>();
  for (const b of getRecurringInRange([rent], new Date(2026, 8, 1), new Date(2027, 1, 28), payday)) if (b.aliases) map.set(b.id, b.aliases);
  return map;
}
const occurrence = (date: string, payday: number) =>
  getRecurringInRange([rent], new Date(2026, 8, 1), new Date(2027, 1, 28), payday).find((b) => b.date === date)!;

describe("moving bill choices off period-keyed ids", () => {
  const oldNov = generateId("recurring-rent-2026-11"); // payday 1: the 10 November rent

  it("a leave-out saved under the old id stays on the same bill after payday changes", () => {
    const moves = billIdMoves(aliasesFor(1), new Set());
    const { excludedIds, changed } = rehomeBillChoices({}, [oldNov], moves);
    expect(changed).toBe(true);

    // Payday moves to the 25th: period 2026-11 now holds the 10 December rent.
    const nov = occurrence("2026-11-10", 25);
    const dec = occurrence("2026-12-10", 25);
    expect(dec.aliases).toContain(oldNov); // the drift this guards against
    const ids = new Set(excludedIds);
    expect(isLeftOut(nov, ids)).toBe(true);
    expect(isLeftOut(dec, ids)).toBe(false);
  });

  it("moves category overrides and whole-payment marks too", () => {
    const moves = billIdMoves(aliasesFor(1), new Set());
    const newNov = occurrence("2026-11-10", 1).id;
    const out = rehomeBillChoices({ [oldNov]: "wants", other: "needs" }, [`all:${oldNov}`, "row-1"], moves);
    expect(out.overrides).toEqual({ [newNov]: "wants", other: "needs" });
    expect(out.excludedIds).toEqual([`all:${newNov}`, "row-1"]);
  });

  it("running it again changes nothing, and returns the same copies", () => {
    const moves = billIdMoves(aliasesFor(1), new Set());
    const once = rehomeBillChoices({ [oldNov]: "wants" }, [oldNov, `all:${oldNov}`], moves);
    const twice = rehomeBillChoices(once.overrides, once.excludedIds, moves);
    expect(twice.changed).toBe(false);
    expect(twice.overrides).toBe(once.overrides);
    expect(twice.excludedIds).toBe(once.excludedIds);
  });

  it("a choice already saved under the new id wins, and nothing is listed twice", () => {
    const moves = billIdMoves(aliasesFor(1), new Set());
    const newNov = occurrence("2026-11-10", 1).id;
    const out = rehomeBillChoices({ [oldNov]: "wants", [newNov]: "savings" }, [newNov, oldNov], moves);
    expect(out.overrides).toEqual({ [newNov]: "savings" });
    expect(out.excludedIds).toEqual([newNov]);
  });

  it("never touches a statement row whose id happens to match an old bill id", () => {
    const moves = billIdMoves(aliasesFor(1), new Set([oldNov]));
    expect(rehomeBillChoices({ [oldNov]: "wants" }, [oldNov], moves).changed).toBe(false);
  });

  it("bring back still clears the moved leave-out", () => {
    const moves = billIdMoves(aliasesFor(1), new Set());
    const nov = occurrence("2026-11-10", 1);
    const { excludedIds } = rehomeBillChoices({}, [oldNov, `all:${oldNov}`], moves);
    const back = nextExcludedIds(excludedIds, new Set([nov.id, ...(nov.aliases ?? [])]), false);
    expect(back).toEqual([]);
  });
});
