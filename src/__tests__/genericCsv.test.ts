import { describe, it, expect } from "vitest";
import { parseCSV } from "@/lib/parser";
import { csvLines } from "@/lib/parser/csv";

describe("other banks' CSV files", () => {
  it("reads every date month-first when one can only be read that way", () => {
    const csv = "Date,Description,Amount\n06/05/2026,Shop,-10.00\n06/30/2026,Cafe,-4.00\n";
    expect(parseCSV(csv).transactions.map((t) => t.date)).toEqual(["2026-06-05", "2026-06-30"]);
  });

  it("reads dates day-first by default and when one can only be read that way", () => {
    expect(parseCSV("Date,Description,Amount\n06/05/2026,Shop,-10.00\n").transactions[0].date).toBe("2026-05-06");
    expect(parseCSV("Date,Description,Amount\n06/05/2026,Shop,-10.00\n25/05/2026,Cafe,-4.00\n").transactions.map((t) => t.date)).toEqual(["2026-05-06", "2026-05-25"]);
  });

  it("takes the currency from the amount heading or symbol when there's no currency column", () => {
    expect(parseCSV("Date,Description,Amount (GBP)\n2026-06-01,Shop,-10.00\n").transactions[0].currency).toBe("GBP");
    expect(parseCSV("Date,Description,Amount\n2026-06-01,Shop,-£10.00\n").transactions[0].currency).toBe("GBP");
    expect(parseCSV("Date,Description,Amount\n2026-06-01,Shop,-10.00\n").transactions[0].currency).toBe("EUR");
  });

  it("keeps the ids rows always had, so saved changes still apply", async () => {
    const { occurrenceId } = await import("@/lib/utils");
    // Read month-first and in GBP now; the id is still the one it always had.
    const csv = "Date,Description,Amount\n06/05/2026,Shop,-£10.00\n06/30/2026,Cafe,-£4.00\n";
    const [shop] = parseCSV(csv).transactions;
    expect(shop).toMatchObject({ date: "2026-06-05", currency: "GBP" });
    expect(shop.id).toBe(occurrenceId("2026-05-06|Shop|-10|EUR", new Map()));
  });

  it("keeps a line break inside a quoted field in that field", () => {
    const csv = 'Date,Description,Amount\n2026-06-01,"Rent\nJune",-800.00\n2026-06-02,Shop,-5.00\n';
    const { transactions } = parseCSV(csv);
    expect(transactions).toHaveLength(2);
    expect(transactions[0].amount).toBe(800);
  });

  it("splits ordinary lines exactly as before", () => {
    expect(csvLines("a,b\r\nc,d\r\n\n")).toEqual(["a,b\r", "c,d\r"]);
  });
});

describe("a stray quote", () => {
  it("doesn't swallow the rows after it", () => {
    const csv = 'Date,Description,Amount\n2026-06-01,TV 55" stand,-80.00\n2026-06-02,Shop,-5.00\n2026-06-03,Cafe,-3.00\n';
    expect(parseCSV(csv).transactions.map((t) => t.description)).toEqual(['TV 55 stand', "Shop", "Cafe"]);
  });
});
