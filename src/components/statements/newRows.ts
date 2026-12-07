import { parseCSV } from "@/lib/parser";
import { currencyCode, dominantCurrency } from "@/lib/format";
import type { KnownRows } from "@/hooks/useTransactions";

export interface NewRows {
  /** Rows Monera doesn't have yet, in the currency it counts. */
  fresh: number;
  /** Rows Monera doesn't have yet but won't count, being in another currency. */
  otherCurrency: number;
  /** The other currencies' codes, e.g. ["GBP"]. */
  otherCodes: string[];
  /** The currency Monera counts, e.g. "EUR". */
  main: string | null;
  /**
   * Monera counts whichever currency most rows are in. When this file tips that
   * over, the currency it will count from now on (and `main` is left out).
   */
  switchesTo: string | null;
}

/** How many rows Monera counts now: those in its currency, and those it leaves out. */
export interface LoadedCounts {
  main: number;
  other: { count: number; codes: string[] } | null;
}

/**
 * What a statement adds. A row is already there when Monera has its id (or
 * holds it as an alias), or the same match key: the same payment from an
 * overlapping export, even if Revolut renamed it. `known` is every row loaded,
 * before transfers and leave-outs are taken out, so those never count as new.
 * `currency` is the one Monera counts; with nothing loaded yet, it's the file's
 * own main currency, as it will be once the file is added. `loaded` says how
 * many rows are in each currency now, to tell when this file changes which
 * currency Monera counts.
 */
export function countNewRows(content: string, known: KnownRows, currency?: string, loaded?: LoadedCounts): NewRows {
  const rows = parseCSV(content).transactions;
  const main = known.ids.size && currency ? currencyCode(currency) : dominantCurrency(rows);
  const result: NewRows = { fresh: 0, otherCurrency: 0, otherCodes: [], main, switchesTo: null };
  const codes = new Set<string>();
  // Rows per currency once this file is in.
  const totals = new Map<string, number>();
  if (main && loaded && known.ids.size) {
    totals.set(main, loaded.main);
    // Only one other currency loaded: all its rows are in it. (With several, which
    // has how many isn't known, so they aren't counted.)
    if (loaded.other?.codes.length === 1) totals.set(loaded.other.codes[0], loaded.other.count);
  }
  for (const t of rows) {
    if (known.ids.has(t.id) || (t.matchKey && known.matchKeys.has(t.matchKey))) continue;
    const code = currencyCode(t.currency);
    totals.set(code, (totals.get(code) ?? 0) + 1);
    if (main && code !== main) { result.otherCurrency++; codes.add(code); }
    else result.fresh++;
  }
  result.otherCodes = [...codes].sort();
  if (main && loaded && known.ids.size) {
    const mainTotal = totals.get(main) ?? 0;
    for (const [code, n] of totals) if (code !== main && n > mainTotal && n > (totals.get(result.switchesTo ?? "") ?? 0)) result.switchesTo = code;
  }
  return result;
}

/** Why some rows won't count (or others will stop counting), or null when they all will. */
export function otherCurrencyNote(r: NewRows, total: number): string | null {
  if (r.switchesTo && r.main) {
    return `Adding this puts most of your transactions in ${r.switchesTo}, so Monera will count ${r.switchesTo} and leave out your ${r.main} ones.`;
  }
  if (!r.otherCurrency || !r.main) return null;
  const codes = r.otherCodes.join(" and ");
  return r.otherCurrency === total
    ? `These are in ${codes}. Monera only counts ${r.main}, so they won't be added to your figures.`
    : `${r.otherCurrency} in ${codes} won't be counted: Monera only counts ${r.main}.`;
}

/** What to say once the statement is saved. */
export function addedMessage(r: NewRows): string {
  if (r.switchesTo) return `Added. Monera now counts ${r.switchesTo}.`;
  if (r.fresh > 0) return `Added ${r.fresh} transaction${r.fresh === 1 ? "" : "s"}.`;
  if (r.otherCurrency > 0) return `Saved. Its transactions in ${r.otherCodes.join(" and ")} aren't counted.`;
  return "Already in Monera, nothing new.";
}
