import { statementDates, type FileSpan } from "@/lib/coverage";
import { currencyCode } from "@/lib/format";
import type { DateRange } from "@/lib/periods";

export interface StatementSummary {
  /**
   * The transactions Transactions lists from it for its dates (the list its
   * link opens): each counted once, so a pending row and the settled row that
   * replaced it are one transaction, not two.
   */
  count: number;
  /** How many of those no other file has: what removing it would take out of the figures. */
  onlyHere: number;
  /** The dates of those, or null when there are none. */
  onlyHereDates: DateRange | null;
  /**
   * Where else every one of them is: another file's id, "several" when they're
   * spread over other files, or null when some are only in this one (or it
   * has none). Removing a file that's all elsewhere changes no figure.
   */
  alsoIn: string | "several" | null;
}

/** A transaction as Monera lists it: its id, the ids it absorbed (a stale pending row, a renamed one), its match key and date. */
interface Listed { id: string; aliases?: string[]; matchKey?: string; date: string }

/**
 * For each statement file: how many listed transactions it brought in, how
 * many only it holds, and whether other files hold them all. A file row
 * belongs to the listed transaction with its id (or one it absorbed), else
 * the one with its match key. Only transactions dated within the file's
 * dates count, by the same date the Transactions list filters on.
 */
export function statementSummaries(files: Record<string, FileSpan>, currency: string, listed: Listed[]): Record<string, StatementSummary> {
  const main = currencyCode(currency);
  const byId = new Map<string, Listed>();
  const byMatchKey = new Map<string, Listed>();
  for (const t of listed) {
    byId.set(t.id, t);
    t.aliases?.forEach((a) => byId.set(a, t));
    if (t.matchKey) byMatchKey.set(t.matchKey, t);
  }

  // The listed transactions each file brought in, and which files hold each.
  const txsOf = new Map<string, Map<string, Listed>>();
  const holders = new Map<string, Set<string>>();
  for (const [fileId, span] of Object.entries(files)) {
    const txs = new Map<string, Listed>();
    for (const r of span.rows ?? []) {
      if (currencyCode(r.currency) !== main) continue;
      const t = byId.get(r.id) ?? (r.matchKey ? byMatchKey.get(r.matchKey) : undefined);
      if (!t) continue;
      txs.set(t.id, t);
      const set = holders.get(t.id) ?? new Set<string>();
      set.add(fileId);
      holders.set(t.id, set);
    }
    txsOf.set(fileId, txs);
  }

  const result: Record<string, StatementSummary> = {};
  for (const [fileId, span] of Object.entries(files)) {
    const dates = statementDates(span, currency);
    const txs = [...(txsOf.get(fileId)?.values() ?? [])].filter((t) => !dates || (t.date >= dates.from && t.date <= dates.to));
    // The other files that hold each; empty for one only this file has.
    const others = txs.map((t) => new Set([...(holders.get(t.id) ?? [])].filter((f) => f !== fileId)));
    const only = txs.filter((_, i) => others[i].size === 0).map((t) => t.date).sort();
    const everyOneElsewhere = txs.length > 0 && only.length === 0;
    // Files that hold every one of them.
    const shared = everyOneElsewhere ? [...others[0]].filter((f) => others.every((o) => o.has(f))) : [];
    result[fileId] = {
      count: txs.length,
      onlyHere: only.length,
      onlyHereDates: only.length > 0 ? { from: only[0], to: only[only.length - 1] } : null,
      alsoIn: !everyOneElsewhere ? null : shared.length > 0 ? shared[0] : "several",
    };
  }
  return result;
}
