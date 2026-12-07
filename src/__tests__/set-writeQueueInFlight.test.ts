import { describe, it, expect } from "vitest";
import { QueryClient } from "@tanstack/query-core";
import { createWriteQueue, isWriteFailure, savesInFlight } from "@/hooks/useWriteQueue";

describe("saves in flight", () => {
  it("counts a save until it lands or fails, across queues", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["a"], 1);
    qc.setQueryData(["b"], 1);
    const a = createWriteQueue<number>();
    const b = createWriteQueue<number>();
    let land!: () => void;
    let fail!: (e: Error) => void;
    const first = a.save(qc, ["a"], (n) => n + 1, () => new Promise<void>((r) => { land = r; }));
    const second = b.save(qc, ["b"], (n) => n + 1, () => new Promise<void>((_, j) => { fail = j; }));
    expect(savesInFlight()).toBe(2);
    await Promise.resolve();
    land();
    await first;
    expect(savesInFlight()).toBe(1);
    fail(new Error("offline"));
    await second.catch(() => {});
    await Promise.resolve();
    expect(savesInFlight()).toBe(0);
  });
});

describe("isWriteFailure", () => {
  it("tells a failed write from a save refused before it started", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["c"], 1);
    const q = createWriteQueue<number>();
    const err = new Error("500");
    const caught = await q.save(qc, ["c"], (n) => n + 1, () => Promise.reject(err)).catch((e) => e);
    expect(isWriteFailure(caught)).toBe(true);
    expect(isWriteFailure(new Error("Not signed in to Google"))).toBe(false);
    expect(isWriteFailure(undefined)).toBe(false);
  });
});
