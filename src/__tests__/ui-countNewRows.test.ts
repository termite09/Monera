import { describe, it, expect } from "vitest";
import { parseCSV } from "@/lib/parser";
import { mergeTransactions } from "@/lib/dedup";
import { filterInternalTransfers } from "@/lib/transfers";
import { knownRowsOf } from "@/hooks/useTransactions";
import { addedMessage, countNewRows, otherCurrencyNote } from "@/components/statements/newRows";
import { DEFAULT_SETTINGS } from "@/config/constants";

const H = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
const csv = (...rows: string[]) => [H, ...rows].join("\n");

const OLDER = csv(
  "Card Payment,Current,2026-10-07 18:03:14,2026-10-09 11:11:13,Delivery Hero,-2.89,0.00,EUR,COMPLETED,48.12",
  "Card Payment,Current,2026-10-25 09:13:24,,Esso,-40.00,0.00,EUR,PENDING,",
  // Money back from a savings vault, only the main account's side: an internal
  // transfer, so it's taken out of the figures.
  "Transfer,Current,2026-10-26 08:00:00,2026-10-26 08:00:01,From EUR Savings,50.00,0.00,EUR,COMPLETED,82.95",
);
const NEWER = csv(
  // The same payments, renamed and settled since...
  "Card Payment,Current,2026-10-07 18:03:14,2026-10-09 11:11:13,foody,-2.89,0.00,EUR,COMPLETED,48.12",
  "Card Payment,Current,2026-10-25 09:13:24,2026-10-27 12:17:21,Strovolos Avenue,-40.00,0.00,EUR,COMPLETED,32.95",
  // ...and one new one.
  "Card Payment,Current,2026-11-02 10:00:00,2026-11-03 10:00:00,Bakery,-3.10,0.00,EUR,COMPLETED,29.85",
);
const raw = mergeTransactions(parseCSV(OLDER).transactions, []);
const known = knownRowsOf(raw);
const none = knownRowsOf([]);

describe("countNewRows", () => {
  it("counts every row when nothing is added yet", () => {
    expect(countNewRows(NEWER, none, "EUR")).toMatchObject({ fresh: 3, otherCurrency: 0 });
  });

  it("counts nothing when the same file is added again, internal transfers included", () => {
    // The vault transfer isn't in the figures, but Monera has it.
    const shown = filterInternalTransfers(raw, DEFAULT_SETTINGS);
    expect(shown.some((t) => t.description === "From EUR Savings")).toBe(false);
    const r = countNewRows(OLDER, known, "EUR");
    expect(r).toMatchObject({ fresh: 0, otherCurrency: 0 });
    expect(addedMessage(r)).toBe("Already in Monera, nothing new.");
  });

  it("counts only rows not already in Monera, even when Revolut renamed them", () => {
    expect(countNewRows(NEWER, known, "EUR").fresh).toBe(1);
  });

  it("names rows in a currency Monera doesn't count, rather than calling them already added", () => {
    const gbp = csv("Card Payment,Current,2026-11-04 10:00:00,2026-11-05 10:00:00,Tesco,-5.00,0.00,GBP,COMPLETED,10.00");
    const r = countNewRows(gbp, known, "EUR");
    expect(r).toEqual({ fresh: 0, otherCurrency: 1, otherCodes: ["GBP"], main: "EUR", switchesTo: null });
    expect(otherCurrencyNote(r, 1)).toBe("These are in GBP. Monera only counts EUR, so they won't be added to your figures.");
    expect(addedMessage(r)).toBe("Saved. Its transactions in GBP aren't counted.");
  });

  it("a first statement counts in its own main currency", () => {
    const mixed = csv(
      "Card Payment,Current,2026-11-04 10:00:00,2026-11-05 10:00:00,Tesco,-5.00,0.00,GBP,COMPLETED,10.00",
      "Card Payment,Current,2026-11-04 11:00:00,2026-11-05 11:00:00,Boots,-6.00,0.00,GBP,COMPLETED,4.00",
      "Card Payment,Current,2026-11-04 12:00:00,2026-11-05 12:00:00,Cafe,-2.00,0.00,EUR,COMPLETED,8.00",
    );
    const r = countNewRows(mixed, none, "EUR");
    expect(r).toMatchObject({ fresh: 2, otherCurrency: 1, main: "GBP" });
    expect(otherCurrencyNote(r, 3)).toBe("1 in EUR won't be counted: Monera only counts GBP.");
  });

  it("says when a file would change which currency Monera counts", () => {
    const gbp = csv(...Array.from({ length: 4 }, (_, i) =>
      `Card Payment,Current,2026-11-0${i + 1} 10:00:00,2026-11-0${i + 1} 10:00:01,Tesco,-5.00,0.00,GBP,COMPLETED,10.00`));
    // 3 EUR rows loaded, 4 new GBP rows: GBP becomes the main currency.
    const r = countNewRows(gbp, known, "EUR", { main: 3, other: null });
    expect(r.switchesTo).toBe("GBP");
    expect(otherCurrencyNote(r, 4)).toBe("Adding this puts most of your transactions in GBP, so Monera will count GBP and leave out your EUR ones.");
    expect(addedMessage(r)).toBe("Added. Monera now counts GBP.");
    // With more EUR rows loaded, nothing changes.
    expect(countNewRows(gbp, known, "EUR", { main: 10, other: null }).switchesTo).toBeNull();
  });
});
