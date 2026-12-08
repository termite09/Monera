import { describe, it, expect, vi, beforeEach } from "vitest";

// An in-memory Drive: file contents by id, and which writes should fail.
const files = new Map<string, string>();
const failWrites = new Set<string>();
const writes: string[] = [];
vi.mock("@/lib/google/drive", () => ({
  readFile: vi.fn(async (_t: string, id: string) => files.get(id) ?? ""),
  writeFile: vi.fn(async (_t: string, id: string, content: string) => {
    writes.push(id);
    if (failWrites.has(id)) {
      failWrites.delete(id);
      throw new Error(`Drive writeFile failed: 503 ${id}`);
    }
    files.set(id, content);
  }),
  listFiles: vi.fn(), createFolder: vi.fn(), createFile: vi.fn(),
}));

vi.mock("@/lib/notify", () => ({ notifyChangeNotSaved: vi.fn() }));
import { notifyChangeNotSaved } from "@/lib/notify";
import { QueryClient } from "@tanstack/query-core";
import { createWriteQueue } from "@/hooks/useWriteQueue";
import { fileChange, updateAppFiles } from "@/lib/google/appFiles";

const read = (id: string) => JSON.parse(files.get(id) as string);

beforeEach(() => {
  files.clear();
  failWrites.clear();
  writes.length = 0;
  files.set("excluded", JSON.stringify(["a", "b"]));
  files.set("overrides", JSON.stringify({ a: "Needs" }));
  files.set("manual", JSON.stringify([{ id: "m1" }, { id: "m2" }]));
});

describe("saving to several files at once", () => {
  it("writes every file, in the order given, and resolves with what each now holds", async () => {
    const out = await updateAppFiles("t", [
      fileChange<string[]>("excluded", (all) => all.filter((id) => id !== "a")),
      fileChange<Record<string, string>>("overrides", (o) => ({ ...o, b: "Wants" })),
    ]);
    expect(writes).toEqual(["excluded", "overrides"]);
    expect(out).toEqual([["b"], { a: "Needs", b: "Wants" }]);
    expect(read("excluded")).toEqual(["b"]);
  });

  it("when the second write fails, the first file is put back and the one error is thrown", async () => {
    failWrites.add("overrides");
    await expect(
      updateAppFiles("t", [
        fileChange<string[]>("excluded", (all) => [...all, "c"]),
        fileChange<Record<string, string>>("overrides", () => ({})),
      ])
    ).rejects.toThrow("503 overrides");
    expect(read("excluded")).toEqual(["a", "b"]);
    expect(read("overrides")).toEqual({ a: "Needs" });
  });

  it("an undo failing on its second file leaves Drive as it was (three files)", async () => {
    failWrites.add("overrides");
    await expect(
      updateAppFiles("t", [
        fileChange<{ id: string }[]>("manual", (all) => all.filter((t) => t.id !== "m1")),
        fileChange<Record<string, string>>("overrides", () => ({})),
        fileChange<string[]>("excluded", () => []),
      ])
    ).rejects.toThrow();
    expect(read("manual")).toEqual([{ id: "m1" }, { id: "m2" }]);
    expect(read("overrides")).toEqual({ a: "Needs" });
    expect(read("excluded")).toEqual(["a", "b"]);
    // The third file was never touched.
    expect(writes.filter((id) => id === "excluded")).toEqual([]);
  });

  it("writes nothing for a file the change leaves as it is", async () => {
    await updateAppFiles("t", [fileChange<string[]>("excluded", (all) => all), fileChange<Record<string, string>>("overrides", (o) => ({ ...o, c: "Wants" }))]);
    expect(writes).toEqual(["overrides"]);
  });

  it("an unreadable file fails the save before anything is written", async () => {
    files.set("overrides", "{not json");
    await expect(updateAppFiles("t", [fileChange<string[]>("excluded", () => []), fileChange("overrides", (o) => o)])).rejects.toThrow();
    expect(writes).toEqual([]);
  });
});

describe("a two-file save through the write queue", () => {
  it("failing on the second file: the screen and Drive both go back, with one message", async () => {
    type Data = { excluded: string[]; overrides: Record<string, string> };
    const KEY = ["tx"];
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.getQueryCache().build(qc, { queryKey: KEY, queryFn: () => Promise.reject(new Error("offline")) });
    qc.setQueryData<Data>(KEY, { excluded: ["a", "b"], overrides: { a: "Needs" } });
    vi.mocked(notifyChangeNotSaved).mockClear();
    failWrites.add("overrides");

    const q = createWriteQueue<Data>();
    const save = q.save(qc, KEY, () => ({ excluded: [], overrides: {} }), () =>
      updateAppFiles("t", [fileChange<string[]>("excluded", () => []), fileChange<Record<string, string>>("overrides", () => ({}))]).then(() => undefined)
    );
    expect(qc.getQueryData(KEY)).toEqual({ excluded: [], overrides: {} });
    await expect(save).rejects.toThrow();

    expect(qc.getQueryData(KEY)).toEqual({ excluded: ["a", "b"], overrides: { a: "Needs" } });
    expect(read("excluded")).toEqual(["a", "b"]);
    expect(notifyChangeNotSaved).toHaveBeenCalledTimes(1);
  });
});
