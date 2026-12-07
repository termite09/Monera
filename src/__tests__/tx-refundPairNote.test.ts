import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Transaction } from "@/types";

const undos: { message: string; undo: () => unknown }[] = [];
vi.mock("@/lib/notify", () => ({
  notifyUndo: (message: string, undo: () => unknown) => { undos.push({ message, undo }); },
}));

const { refundPairNote } = await import("@/app/(auth)/transactions/refundPairNote");

const tx = (over: Partial<Transaction>): Transaction => ({
  id: "x", date: "2026-06-11", description: "Gadget Store", amount: 150, type: "expense", currency: "EUR",
  category: "Wants", source: "statement", categorySource: "auto", excluded: false, ...over,
});
const purchase = tx({ id: "p" });
const refund = tx({ id: "r", date: "2026-06-12", type: "income", refund: true });

describe("leaving out half of a refund pair", () => {
  beforeEach(() => { undos.length = 0; });

  it("says the other half still counts, and offers to leave it out", () => {
    const note = refundPairNote([purchase], [purchase, refund], vi.fn(), vi.fn());
    expect(note?.description).toBe("Its €150.00 refund still counts.");
    expect(note?.fix.label).toBe("Leave out refund");
  });

  it("the fix's Undo puts back both halves, as the first toast is gone", async () => {
    const calls: string[] = [];
    const bulkExclude = vi.fn(async (ids: string[], exclude: boolean) => { calls.push(`${exclude ? "out" : "in"}:${ids.join()}`); });
    const undoFirst = vi.fn(async () => { calls.push("undo-first"); });
    const note = refundPairNote([purchase], [purchase, refund], bulkExclude, undoFirst);
    await note!.fix.run();
    expect(undos.map((u) => u.message)).toEqual(["Left out Gadget Store too"]);
    undos[0].undo();
    await vi.waitFor(() => expect(undoFirst).toHaveBeenCalled());
    expect(calls).toEqual(["out:r", "in:r", "undo-first"]);
  });

  it("offers no undo when leaving out the other half couldn't be saved", async () => {
    const note = refundPairNote([purchase], [purchase, refund], vi.fn(async () => { throw new Error("save failed"); }), vi.fn());
    await expect(note!.fix.run()).resolves.toBeUndefined();
    expect(undos).toEqual([]);
  });

  it("says nothing when there's no pair", () => {
    expect(refundPairNote([tx({ id: "z", description: "Zara", amount: 9 })], [purchase, refund], vi.fn(), vi.fn())).toBeUndefined();
  });
});
