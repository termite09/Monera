import { describe, it, expect, vi } from "vitest";
import { getPeriodKey, getPeriodBounds, addMonths, toMonthKey, getPeriodRange, inRange } from "@/lib/periods";
import { exchangedOut } from "@/lib/pipeline";
import { getPeriodLabel, formatCurrency, currencySymbol, dominantCurrency, setDisplayCurrency, currencyCode, formatDateSpan } from "@/lib/format";
import { getCategoryTextClass } from "@/lib/categories";
import { generateId, roundMoney, addOnce } from "@/lib/utils";

describe("roundMoney", () => {
  it("eliminates floating-point accumulation drift to clean cents", () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(15.5 + 3.99 + 0.01)).toBe(19.5);
    // a sum that drifts above its true value must not read as "over" by an epsilon
    expect(roundMoney(19.99 * 3)).toBe(59.97);
  });

  it("leaves already-clean values untouched", () => {
    expect(roundMoney(265)).toBe(265);
    expect(roundMoney(0)).toBe(0);
    expect(roundMoney(12.34)).toBe(12.34);
  });
});

describe("getPeriodKey", () => {
  it("returns YYYY-MM for payday=1", () => {
    expect(getPeriodKey("2024-06-15")).toBe("2024-06");
  });

  it("date before payday belongs to previous month key", () => {
    // Payday is 24th: Jun 10 belongs to May's period (May 24 – Jun 23)
    expect(getPeriodKey("2024-06-10", 24)).toBe("2024-05");
  });

  it("date on or after payday belongs to current month key", () => {
    expect(getPeriodKey("2024-06-24", 24)).toBe("2024-06");
    expect(getPeriodKey("2024-06-30", 24)).toBe("2024-06");
  });
});

describe("getPeriodBounds", () => {
  it("starts on payday and ends day before next payday", () => {
    const { start, end } = getPeriodBounds("2024-06", 24);
    expect(start.getDate()).toBe(24);
    expect(start.getMonth()).toBe(5); // June (0-indexed)
    // end should be July 23 23:59:59.999
    expect(end.getDate()).toBe(23);
    expect(end.getMonth()).toBe(6); // July
    expect(end.getMilliseconds()).toBe(999);
  });

  it("for payday=1 starts on the 1st", () => {
    const { start } = getPeriodBounds("2024-06", 1);
    expect(start.getDate()).toBe(1);
    expect(start.getMonth()).toBe(5);
  });
});

describe("getPeriodLabel", () => {
  it("returns long month name for payday=1", () => {
    expect(getPeriodLabel("2024-06", 1)).toBe("June 2024");
  });

  it("returns date range for non-1 payday", () => {
    const label = getPeriodLabel("2024-06", 24);
    expect(label).toContain("24");
    expect(label).toContain("Jun");
  });
});

describe("generateId", () => {
  it("produces consistent output", () => {
    expect(generateId("hello")).toBe(generateId("hello"));
  });

  it("produces different ids for different inputs", () => {
    expect(generateId("a")).not.toBe(generateId("b"));
  });
});

describe("formatCurrency", () => {
  it("formats with 2 decimal places", () => {
    expect(formatCurrency(1234.5)).toBe("€1,234.50");
  });

  it("uses provided currency symbol", () => {
    expect(formatCurrency(100, "$")).toBe("$100.00");
  });

  it("maps ISO codes to symbols", () => {
    expect(formatCurrency(12.5, "GBP")).toBe("£12.50");
    expect(formatCurrency(12.5, "EUR")).toBe("€12.50");
    expect(formatCurrency(12.5, "CHF")).toBe("CHF 12.50");
  });

  it("falls back to the display currency set from statements", () => {
    // It's only ever set in the browser.
    vi.stubGlobal("window", {});
    setDisplayCurrency("GBP");
    try {
      expect(formatCurrency(3)).toBe("£3.00");
    } finally {
      setDisplayCurrency("€");
      vi.unstubAllGlobals();
    }
  });

  it("never changes on the server, so one user's currency can't reach another's page", () => {
    setDisplayCurrency("GBP");
    expect(formatCurrency(3)).toBe("€3.00");
  });
});

describe("currencySymbol / dominantCurrency", () => {
  it("passes symbols through unchanged", () => {
    expect(currencySymbol("€")).toBe("€");
  });

  it("picks the most common statement currency and ignores recurring rows", () => {
    const rows = [
      { currency: "GBP", source: "statement" },
      { currency: "GBP", source: "statement" },
      { currency: "EUR", source: "statement" },
      { currency: "EUR", source: "recurring" },
      { currency: "EUR", source: "recurring" },
    ];
    expect(dominantCurrency(rows)).toBe("GBP");
    expect(dominantCurrency([])).toBeNull();
  });
});

describe("getCategoryTextClass", () => {
  it("keeps category labels in ink; only Uncategorized is muted", () => {
    expect(getCategoryTextClass("Needs")).toBe("text-foreground");
    expect(getCategoryTextClass("Wants")).toBe("text-foreground");
    expect(getCategoryTextClass("Savings")).toBe("text-foreground");
    expect(getCategoryTextClass("Uncategorized")).toBe("text-muted-foreground");
  });
});

describe("paydays on the 29th–31st", () => {
  it("falls back to the last day of shorter months", () => {
    // Paid on the 31st: the January period runs 31 Jan – 27 Feb 2026 (Feb has 28 days).
    const { start, end } = getPeriodBounds("2026-01", 31);
    expect([start.getMonth() + 1, start.getDate()]).toEqual([1, 31]);
    expect([end.getMonth() + 1, end.getDate()]).toEqual([2, 27]);
    const feb = getPeriodBounds("2026-02", 31);
    expect([feb.start.getMonth() + 1, feb.start.getDate()]).toEqual([2, 28]);
    expect([feb.end.getMonth() + 1, feb.end.getDate()]).toEqual([3, 30]);
  });

  it("assigns the last day of a short month to the new period", () => {
    expect(getPeriodKey("2026-02-28", 31)).toBe("2026-02");
    expect(getPeriodKey("2026-02-27", 31)).toBe("2026-01");
    expect(getPeriodKey("2026-03-31", 31)).toBe("2026-03");
  });
});

describe("getPeriodLabel — years", () => {
  it("adds the years when a pay period crosses New Year", () => {
    expect(getPeriodLabel("2024-12", 24)).toBe("24 Dec 2024 – 23 Jan 2025");
  });

  it("adds the year for a past year's period", () => {
    expect(getPeriodLabel("2024-06", 24)).toBe("24 Jun – 23 Jul 2024");
  });
});

describe("period keys", () => {
  it("steps months across year boundaries", () => {
    expect(addMonths("2024-01", -1)).toBe("2023-12");
    expect(addMonths("2024-12", 1)).toBe("2025-01");
    expect(toMonthKey(2024, -1)).toBe("2023-12");
  });

  it("gives a period's first and last day as strings", () => {
    expect(getPeriodRange("2024-01", 31)).toEqual({ from: "2024-01-31", to: "2024-02-28" });
    expect(inRange("2024-02-28", getPeriodRange("2024-01", 31))).toBe(true);
    expect(inRange("2024-02-29", getPeriodRange("2024-01", 31))).toBe(false);
  });

  it("names the period a date falls in, payday-aware", () => {
    expect(getPeriodKey("2026-10-10", 24)).toBe("2026-09");
    expect(getPeriodKey("2026-10-24", 24)).toBe("2026-10");
  });
});

describe("currencyCode", () => {
  it("turns a symbol into its ISO code and leaves codes alone", () => {
    expect(currencyCode("€")).toBe("EUR");
    expect(currencyCode("GBP")).toBe("GBP");
  });

  it("counts symbol and code rows as the same currency", () => {
    expect(dominantCurrency([
      { currency: "€", source: "manual" },
      { currency: "EUR", source: "statement" },
      { currency: "GBP", source: "statement" },
    ])).toBe("EUR");
  });
});

describe("addOnce", () => {
  it("adds a new item, and leaves the list alone when it's already there", () => {
    expect(addOnce(undefined, "Lidl")).toEqual(["Lidl"]);
    expect(addOnce(["Lidl"], "Wolt")).toEqual(["Lidl", "Wolt"]);
    expect(addOnce(["Lidl"], "Lidl")).toEqual(["Lidl"]);
  });
});

describe("formatCurrency with negative amounts", () => {
  it("puts a true minus sign before the symbol: −€45.00, not €-45.00", () => {
    expect(formatCurrency(-45, "EUR")).toBe("−€45.00");
    expect(formatCurrency(-1234.5, "GBP")).toBe("−£1,234.50");
  });

  it("never shows a minus for zero", () => {
    expect(formatCurrency(-0, "EUR")).toBe("€0.00");
    expect(formatCurrency(-0.001, "EUR")).toBe("€0.00");
  });
});

describe("formatDateSpan", () => {
  it("names the year once when both ends share it, and both years when they don't", () => {
    expect(formatDateSpan("2026-11-01", "2026-11-29")).toBe("1 Nov – 29 Nov 2026");
    expect(formatDateSpan("2025-12-24", "2026-01-31")).toBe("24 Dec 2025 – 31 Jan 2026");
    expect(formatDateSpan("2026-03-05", "2026-03-05")).toBe("5 Mar 2026");
  });
});

describe("exchangedOut", () => {
  const out = (started: string, amount: number, currency = "EUR") => ({ started, date: started.slice(0, 10), amount, currency });

  it("totals money moved out of the main currency within the dates, counting a copy from an overlapping export once", () => {
    const files = [[out("2026-04-16 07:48:13", 400), out("2026-05-02 10:00:00", 77)], [out("2026-04-16 07:48:13", 400)]];
    expect(exchangedOut(files.flat(), "EUR", { from: "2026-03-25", to: "2026-04-24" })).toBe(400);
    expect(exchangedOut(files.flat(), "EUR", { from: "2026-04-25", to: "2026-05-24" })).toBe(77);
  });

  it("ignores other currencies", () => {
    expect(exchangedOut([out("2026-04-16 07:48:13", 342.1, "GBP")], "EUR", { from: "2026-04-01", to: "2026-04-30" })).toBe(0);
  });
});
