import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/query-core";

vi.mock("@/lib/notify", () => ({ notifyChangeNotSaved: vi.fn() }));
import { notifyChangeNotSaved } from "@/lib/notify";
import { createWriteQueue } from "@/hooks/useWriteQueue";

const KEY = ["list", "file-1"];

/** A write the test finishes by hand. */
function deferred<T = void>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

let qc: QueryClient;
beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(notifyChangeNotSaved).mockClear();
});

describe("write queue", () => {
  it("runs writes one at a time, in order", async () => {
    qc.setQueryData(KEY, ["a"]);
    const q = createWriteQueue<string[]>();
    const order: string[] = [];
    const first = deferred();
    const one = q.save(qc, KEY, (l) => [...l, "b"], async () => { order.push("start b"); await first.promise; order.push("end b"); });
    const two = q.save(qc, KEY, (l) => [...l, "c"], async () => { order.push("start c"); });

    expect(qc.getQueryData(KEY)).toEqual(["a", "b", "c"]);
    await flush();
    expect(order).toEqual(["start b"]);
    first.resolve();
    await Promise.all([one, two]);
    expect(order).toEqual(["start b", "end b", "start c"]);
  });

  it("a failed save is taken off the screen even when the re-read fails (offline)", async () => {
    qc.setQueryData(KEY, ["a"]);
    const q = createWriteQueue<string[]>();
    // The re-read after the failure also fails.
    qc.getQueryCache().build(qc, { queryKey: KEY, queryFn: () => Promise.reject(new Error("offline")) });

    await expect(q.save(qc, KEY, (l) => [...l, "b"], () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
    await flush();

    expect(qc.getQueryData(KEY)).toEqual(["a"]);
    expect(notifyChangeNotSaved).toHaveBeenCalledTimes(1);
  });

  it("keeps a newer change that is still on its way when an older one fails", async () => {
    qc.setQueryData(KEY, ["a"]);
    const q = createWriteQueue<string[]>();
    const failing = deferred();
    const newer = deferred();
    const one = q.save(qc, KEY, (l) => [...l, "b"], () => failing.promise);
    const two = q.save(qc, KEY, (l) => [...l, "c"], () => newer.promise);
    expect(qc.getQueryData(KEY)).toEqual(["a", "b", "c"]);

    failing.reject(new Error("500"));
    await expect(one).rejects.toThrow("500");
    // The failed "b" is gone; "c" is still shown while it saves.
    expect(qc.getQueryData(KEY)).toEqual(["a", "c"]);

    newer.resolve();
    await two;
    expect(qc.getQueryData(KEY)).toEqual(["a", "c"]);
  });

  it("rebuilds from the copy a save returned, keeping another device's changes", async () => {
    qc.setQueryData(KEY, ["a"]);
    const q = createWriteQueue<string[]>();
    // Drive held "x" from another device; the save wrote it back with "b".
    await q.save(qc, KEY, (l) => [...l, "b"], async () => ["a", "x", "b"]);
    expect(qc.getQueryData(KEY)).toEqual(["a", "x", "b"]);

    await expect(q.save(qc, KEY, (l) => [...l, "c"], () => Promise.reject(new Error("no")))).rejects.toThrow();
    expect(qc.getQueryData(KEY)).toEqual(["a", "x", "b"]);
  });

  it("a load waits for pending saves and runs again if a change came in meanwhile", async () => {
    qc.setQueryData(KEY, ["a"]);
    const q = createWriteQueue<string[]>();
    const write = deferred();
    void q.save(qc, KEY, (l) => [...l, "b"], () => write.promise);

    let loads = 0;
    let stored = ["a"];
    const loading = q.afterSaves(KEY, async () => {
      loads += 1;
      if (loads === 1) void q.save(qc, KEY, (l) => [...l, "c"], async () => { stored = [...stored, "c"]; });
      return stored;
    });
    await flush();
    expect(loads).toBe(0); // waiting for the first save
    stored = ["a", "b"];
    write.resolve();
    expect(await loading).toEqual(["a", "b", "c"]);
    expect(loads).toBe(2);
  });

  it("a write that returns nothing still counts as landed for a later rebuild", async () => {
    qc.setQueryData(KEY, ["a"]);
    const q = createWriteQueue<string[]>();
    const later = deferred();
    await q.save(qc, KEY, (l) => [...l, "b"], async () => undefined);
    const p = q.save(qc, KEY, (l) => [...l, "c"], () => later.promise);
    const failing = q.save(qc, KEY, (l) => [...l, "d"], () => Promise.reject(new Error("x")));
    later.resolve();
    await p;
    await expect(failing).rejects.toThrow();
    expect(qc.getQueryData(KEY)).toEqual(["a", "b", "c"]);
  });
  it("a quiet save that fails is put right without a toast", async () => {
    qc.setQueryData(KEY, ["a"]);
    const q = createWriteQueue<string[]>();
    await expect(q.save(qc, KEY, (l) => [...l, "b"], () => Promise.reject(new Error("x")), { quiet: true })).rejects.toThrow();
    expect(qc.getQueryData(KEY)).toEqual(["a"]);
    expect(notifyChangeNotSaved).not.toHaveBeenCalled();
  });
});
