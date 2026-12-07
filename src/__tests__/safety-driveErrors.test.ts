import { describe, it, expect, vi, afterEach } from "vitest";
import { createFile, writeFile, readFile } from "@/lib/google/drive";

afterEach(() => vi.unstubAllGlobals());

const reply = (status: number, body: unknown, statusText = "") =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, statusText });

describe("Drive errors say what went wrong", () => {
  it("includes the status and Drive's reason for a full Drive", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(403, { error: { errors: [{ reason: "storageQuotaExceeded" }] } })));
    await expect(createFile("t", "a.csv", "p", "x")).rejects.toThrow("Drive createFile failed: 403 storageQuotaExceeded");
  });

  it("falls back to the status text when the body isn't JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(404, "<html>", "Not Found")));
    await expect(writeFile("t", "id", "{}")).rejects.toThrow(/^Drive writeFile failed: 404 Not Found$/);
  });

  it("keeps the 'Drive <op> failed' start the upload messages look for", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(400, {})));
    await expect(readFile("t", "id")).rejects.toThrow(/^Drive \w+ failed: 400/);
  });
});

describe("updateAppFile", () => {
  it("doesn't write when the change returns the copy unchanged", async () => {
    const { updateAppFile } = await import("@/lib/google/folders");
    const fetchMock = vi.fn(async () => new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);
    await updateAppFile<string[]>("t", "id", (cur) => cur);
    expect(fetchMock).toHaveBeenCalledTimes(1); // the read only
    await updateAppFile<string[]>("t", "id", (cur) => [...cur, "x"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
