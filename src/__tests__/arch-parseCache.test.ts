import { describe, it, expect, vi, afterEach } from "vitest";
import { packJson, unpackJson } from "@/lib/google/packedJson";
import { billAliasesOf } from "@/hooks/useTransactions";
import { formatSpanThisYear } from "@/lib/format";
import type { RecurringPayment, Transaction } from "@/types";

const cache = {
  "file1:1234:v11": { transactions: Array.from({ length: 300 }, (_, i) => ({ id: `t${i}`, date: "2026-11-01", description: "Coffee shop", amount: 3.5 })), cancelled: [], coverage: [], exchanges: [] },
};

afterEach(() => vi.unstubAllGlobals());

describe("the parse cache, stored compressed", () => {
  it("round-trips, and is much smaller than plain JSON", async () => {
    const text = await packJson(cache);
    expect(JSON.parse(text)).toHaveProperty("gzip");
    expect(text.length).toBeLessThan(JSON.stringify(cache).length / 4);
    expect(await unpackJson(JSON.parse(text))).toEqual(cache);
  });

  it("still reads an old, uncompressed file as it is", async () => {
    const old = { "file1:1234:v10": cache["file1:1234:v11"] };
    expect(await unpackJson(JSON.parse(JSON.stringify(old)))).toEqual(old);
  });

  it("writes plain JSON where the browser has no CompressionStream, and reads it back", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const text = await packJson(cache);
    expect(text).toBe(JSON.stringify(cache));
    expect(await unpackJson(JSON.parse(text))).toEqual(cache);
  });

  it("refuses (so the cache is rebuilt) a compressed file it can't unpack", async () => {
    const stored = JSON.parse(await packJson(cache));
    vi.stubGlobal("DecompressionStream", undefined);
    await expect(unpackJson(stored)).rejects.toThrow();
  });
});

describe("bill aliases", () => {
  const rent = { id: "rent", name: "Rent", amount: 900, dayOfMonth: 10, category: "Needs" } as unknown as RecurringPayment;

  it("take today from the caller (the app's one clock), not the device clock", () => {
    const rows = [{ date: "2026-10-03" } as Transaction];
    const a = billAliasesOf(rows, [rent], 1, "2026-12-08");
    const b = billAliasesOf(rows, [rent], 1, "2027-06-08");
    // A later today reaches further ahead, so it covers more occurrences.
    expect(b.size).toBeGreaterThan(a.size);
    expect(billAliasesOf(rows, [], 1, "2026-12-08").size).toBe(0);
  });
});

describe("formatSpanThisYear", () => {
  it("reads short within today's year, and names the year otherwise", () => {
    expect(formatSpanThisYear("2026-09-07", "2026-10-19", "2026-12-08")).toBe("7 Sep – 19 Oct");
    expect(formatSpanThisYear("2025-12-24", "2026-01-23", "2026-12-08")).toBe("24 Dec 2025 – 23 Jan 2026");
  });
});

describe("unpacking refuses an oversized file", () => {
  it("throws once the unpacked size passes the limit, so the cache is rebuilt instead", async () => {
    const stored = JSON.parse(await packJson(cache));
    await expect(unpackJson(stored, 1000)).rejects.toThrow(/too large/);
    await expect(unpackJson(stored)).resolves.toEqual(cache);
  });
});

describe("formatDaySpan (the Statements page's spans, unchanged)", () => {
  it("one month's days read compact; otherwise as formatDateSpan", async () => {
    const { formatDaySpan, getPeriodLabel } = await import("@/lib/format");
    expect(formatDaySpan("2026-12-01", "2026-12-06")).toBe("1–6 Dec 2026");
    expect(formatDaySpan("2026-11-28", "2026-12-06")).toBe("28 Nov – 6 Dec 2026");
    expect(formatDaySpan("2026-12-03", "2026-12-03")).toBe("3 Dec 2026");
    expect(formatDaySpan("2025-12-24", "2026-01-06")).toBe("24 Dec 2025 – 6 Jan 2026");
    // The period label names the year by the app's today, not the device clock.
    expect(getPeriodLabel("2026-11", 25, "2026-12-08")).toBe("25 Nov – 24 Dec");
    expect(getPeriodLabel("2026-11", 25, "2027-02-01")).toBe("25 Nov – 24 Dec 2026");
  });
});
