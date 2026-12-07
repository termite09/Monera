import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { DriveFile } from "@/types";

vi.mock("@/lib/google/drive", () => ({
  listFiles: vi.fn(),
  createFolder: vi.fn(async (_t: string, name: string) => `new-${name}`),
  createFile: vi.fn(async (_t: string, name: string) => `new-${name}`),
  readFile: vi.fn(async () => "{}"),
  writeFile: vi.fn(),
}));
import { listFiles, createFile, createFolder, readFile } from "@/lib/google/drive";
import { ensureDriveStructure, pickAppFile, isInitialContent, type DriveStructure } from "@/lib/google/folders";
import { DRIVE_FILES, DRIVE_ROOT_FOLDER, STATEMENTS_FOLDER, APP_DATA_FOLDER } from "@/config/constants";

const file = (id: string, name: string, createdTime: string, size?: string, modifiedTime?: string): DriveFile =>
  ({ id, name, mimeType: "application/json", createdTime, size, modifiedTime }) as DriveFile;

const allAppFiles = () => Object.values(DRIVE_FILES).map((n, i) => file(`id-${n}`, n, `2026-01-0${i + 1}`, "50"));

/** Answers each folder listing from a queue per folder. */
function driveWith(lists: { root: DriveFile[]; sub: DriveFile[][]; app: DriveFile[][] }) {
  vi.mocked(listFiles).mockImplementation(async (_t, q) => {
    if (q.startsWith(`name='${DRIVE_ROOT_FOLDER}'`)) return lists.root;
    if (q.includes("mimeType='application/vnd.google-apps.folder'")) return lists.sub.length > 1 ? lists.sub.shift()! : lists.sub[0];
    return lists.app.length > 1 ? lists.app.shift()! : lists.app[0];
  });
}

async function run(current?: DriveStructure) {
  const p = ensureDriveStructure("t", current);
  await vi.runAllTimersAsync();
  return p;
}

const root = [file("root", DRIVE_ROOT_FOLDER, "2025-01-01")];
const subs = [file("st", STATEMENTS_FOLDER, "2025-01-01"), file("ad", APP_DATA_FOLDER, "2025-01-01")];

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(listFiles).mockReset();
  vi.mocked(createFile).mockClear();
  vi.mocked(createFolder).mockClear();
  vi.mocked(readFile).mockReset();
});
afterEach(() => vi.useRealTimers());

const contents: Record<string, string> = {};
const S = DRIVE_FILES.settings;

describe("isInitialContent", () => {
  it("treats empty lists and settings before setup as untouched", () => {
    expect(isInitialContent("manualTransactions", "[]")).toBe(true);
    expect(isInitialContent("categoryOverrides", "{}")).toBe(true);
    expect(isInitialContent("settings", JSON.stringify({ onboarded: false, paydayOfMonth: 1 }))).toBe(true);
    expect(isInitialContent("settings", JSON.stringify({ onboarded: true }))).toBe(false);
    expect(isInitialContent("excludedTransactions", '["a"]')).toBe(false);
    expect(isInitialContent("categoryOverrides", "not json")).toBe(false);
  });
});

describe("pickAppFile", () => {
  beforeEach(() => vi.mocked(readFile).mockImplementation(async (_t, id) => contents[id]));

  it("with one copy, uses it without reading anything", async () => {
    expect((await pickAppFile("t", [file("only", S, "2025-01-01")], "settings"))?.id).toBe("only");
    expect(readFile).not.toHaveBeenCalled();
  });

  it("keeps the copy this device already uses, whatever the sizes", async () => {
    const files = [file("fresh", S, "2026-06-01", "9000"), file("used", S, "2025-01-01", "10")];
    expect((await pickAppFile("t", files, "settings", "used"))?.id).toBe("used");
    expect(readFile).not.toHaveBeenCalled();
  });

  it("prefers a copy the user saved something in over a newer untouched one", async () => {
    contents.fresh = JSON.stringify({ onboarded: false });
    contents.real = JSON.stringify({ onboarded: true });
    const files = [file("fresh", S, "2026-06-01", "300", "2026-06-01"), file("real", S, "2025-01-01", "200", "2025-02-01")];
    expect((await pickAppFile("t", files, "settings"))?.id).toBe("real");
  });

  it("among copies with saved content, uses the most recently changed, not the biggest", async () => {
    contents.a = JSON.stringify({ onboarded: true, big: "x".repeat(500) });
    contents.b = JSON.stringify({ onboarded: true });
    const files = [file("a", S, "2026-01-01", "600", "2026-01-02"), file("b", S, "2025-01-01", "20", "2026-05-01")];
    expect((await pickAppFile("t", files, "settings"))?.id).toBe("b");
  });

  it("fails rather than guess when a duplicate can't be read", async () => {
    contents.ok = JSON.stringify({ onboarded: true });
    vi.mocked(readFile).mockImplementation(async (_t, id) => {
      if (id === "broken") throw new Error("Drive readFile failed: 503");
      return contents[id];
    });
    const files = [file("broken", S, "2026-06-01"), file("ok", S, "2025-01-01")];
    await expect(pickAppFile("t", files, "settings")).rejects.toThrow("503");
  });

  it("ignores a stale id that's no longer listed", async () => {
    contents.x = "[]"; contents.y = '["kept"]';
    const files = [file("x", DRIVE_FILES.excludedTransactions, "2026-01-01"), file("y", DRIVE_FILES.excludedTransactions, "2025-01-01")];
    expect((await pickAppFile("t", files, "excludedTransactions", "gone"))?.id).toBe("y");
  });
});

describe("ensureDriveStructure", () => {
  it("finds an existing account's files with three listings and creates nothing", async () => {
    driveWith({ root, sub: [subs], app: [allAppFiles()] });
    const s = await run();
    expect(listFiles).toHaveBeenCalledTimes(3);
    expect(createFile).not.toHaveBeenCalled();
    expect(createFolder).not.toHaveBeenCalled();
    expect(s.fileIds.settings).toBe(`id-${DRIVE_FILES.settings}`);
  });

  it("lists app data again before creating a file that seems missing, and uses it if it's there", async () => {
    const full = allAppFiles();
    const short = full.filter((f) => f.name !== DRIVE_FILES.settings);
    driveWith({ root, sub: [subs], app: [short, full] });
    const s = await run();
    expect(createFile).not.toHaveBeenCalled();
    expect(s.fileIds.settings).toBe(`id-${DRIVE_FILES.settings}`);
  });

  it("still creates a file that is really missing (e.g. one added in a newer version)", async () => {
    const short = allAppFiles().filter((f) => f.name !== DRIVE_FILES.parseCache);
    driveWith({ root, sub: [subs], app: [short] });
    const s = await run();
    expect(createFile).toHaveBeenCalledTimes(1);
    expect(s.fileIds.parseCache).toBe(`new-${DRIVE_FILES.parseCache}`);
  });

  it("lists subfolders again before creating one inside an existing Monera folder", async () => {
    driveWith({ root, sub: [[subs[0]], subs], app: [allAppFiles()] });
    const s = await run();
    expect(createFolder).not.toHaveBeenCalled();
    expect(s.appDataId).toBe("ad");
  });

  it("lists app data again when an existing folder comes back empty", async () => {
    driveWith({ root, sub: [subs], app: [[], allAppFiles()] });
    await run();
    expect(createFile).not.toHaveBeenCalled();
    expect(listFiles).toHaveBeenCalledTimes(4);
  });

  it("keeps the folder ids this device uses when there are two Monera folders", async () => {
    const twoRoots = [file("newer", DRIVE_ROOT_FOLDER, "2026-01-01"), file("root", DRIVE_ROOT_FOLDER, "2025-01-01")];
    driveWith({ root: twoRoots, sub: [subs], app: [allAppFiles()] });
    const s = await run({ rootId: "root", statementsFolderId: "st", appDataId: "ad", fileIds: {} as DriveStructure["fileIds"] });
    expect(s.rootId).toBe("root");
  });

  it("looks for the Monera folder again before making a new one, if this device used one", async () => {
    let calls = 0;
    driveWith({ root: [], sub: [subs], app: [allAppFiles()] });
    const base = vi.mocked(listFiles).getMockImplementation()!;
    vi.mocked(listFiles).mockImplementation(async (t, q) => {
      if (q.startsWith(`name='${DRIVE_ROOT_FOLDER}'`)) return calls++ === 0 ? [] : root;
      return base(t, q);
    });
    const s = await run({ rootId: "root", statementsFolderId: "st", appDataId: "ad", fileIds: {} as DriveStructure["fileIds"] });
    expect(s.rootId).toBe("root");
    expect(createFolder).not.toHaveBeenCalled();
  });

  it("sets up a new account without waiting to list again", async () => {
    driveWith({ root: [], sub: [[]], app: [[]] });
    const s = await run();
    expect(listFiles).toHaveBeenCalledTimes(3);
    expect(s.rootId).toBe(`new-${DRIVE_ROOT_FOLDER}`);
    expect(createFile).toHaveBeenCalledTimes(Object.keys(DRIVE_FILES).length);
  });
});
