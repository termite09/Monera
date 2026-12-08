import { firstStatementDay, latestStatementDay, statementCoverage, statementDates, type CoverageSummary, type FileSpan } from "@/lib/coverage";
import { currencyCode, formatDate, formatDateSpan, formatShortDate, plural } from "@/lib/format";
import type { DateRange } from "@/lib/periods";

/** How removing a file would change the days your statements cover; null when it wouldn't. */
export interface CoverageChange {
  /** The new last day, when this file reaches past every other one. */
  endsOn: string | null;
  /** The new first day, when this file starts before every other one. */
  startsOn: string | null;
  /** Stretches no statement would cover any more. */
  gaps: DateRange[];
  /** No other file has dates: removing it leaves no statement. */
  noneLeft: boolean;
}

export interface StatementSummary {
  /**
   * The transactions Transactions lists from it for its dates (the list its
   * link opens): each counted once, so a pending row and the settled row that
   * replaced it are one transaction, not two.
   */
  count: number;
  /** Every listed transaction it brought in, whatever its date (a pending row on its last day too). */
  total: number;
  /** How many of those no other file has: what removing it would take out of the figures. */
  onlyHere: number;
  /** The dates of those, or null when there are none. */
  onlyHereDates: DateRange | null;
  /**
   * Where else every one of them is: another file's id, "several" when they're
   * spread over other files, or null when some are only in this one (or it
   * has none).
   */
  alsoIn: string | "several" | null;
  /** How removing it would change the days your statements cover, or null when it wouldn't. */
  coverageChange: CoverageChange | null;
}

/** A transaction as Monera lists it: its id, the ids it absorbed (a stale pending row, a renamed one), its match key and date. */
interface Listed { id: string; aliases?: string[]; matchKey?: string; date: string }

const sameRange = (a: DateRange, b: DateRange) => a.from === b.from && a.to === b.to;

/** The first and last day statements cover, by the dashboard's own rule (see latestStatementDay). */
function statementSpan(rows: Listed[], coverage: CoverageSummary | null): { first: string | null; last: string | null } {
  const dated = rows.map((t) => ({ date: t.date, source: "statement" }));
  return { first: firstStatementDay(dated, coverage), last: latestStatementDay(dated, coverage) };
}

/**
 * How the days covered change without one file: its ends, and any gap it was
 * filling. The ends are worked out as the dashboard works out "Statement up
 * to…", from the rows other files still hold and their coverage, so the note
 * names the day the dashboard would then show.
 */
function coverageWithout(fileId: string, files: Record<string, FileSpan>, currency: string, held: { tx: Listed; holders: Set<string> }[]): CoverageChange | null {
  if (!statementDates(files[fileId], currency)) return null;
  const others = Object.entries(files).filter(([id]) => id !== fileId);
  const coverageBefore = statementCoverage(Object.values(files).flatMap((s) => s.coverage), currency);
  const coverageAfter = statementCoverage(others.flatMap(([, s]) => s.coverage), currency);
  const before = statementSpan(held.map((h) => h.tx), coverageBefore);
  const after = statementSpan(held.filter((h) => [...h.holders].some((f) => f !== fileId)).map((h) => h.tx), coverageAfter);
  if (after.last === null) return { endsOn: null, startsOn: null, gaps: [], noneLeft: true };
  // Gaps as the dashboard finds them, from Revolut's balances, with and without this file.
  const gapsBefore = coverageBefore?.gaps ?? [];
  const change: CoverageChange = {
    endsOn: before.last !== null && after.last < before.last ? after.last : null,
    startsOn: before.first !== null && after.first !== null && after.first > before.first ? after.first : null,
    gaps: (coverageAfter?.gaps ?? []).filter((g) => !gapsBefore.some((b) => sameRange(b, g))),
    noneLeft: false,
  };
  return change.endsOn || change.startsOn || change.gaps.length > 0 ? change : null;
}

/**
 * For each statement file: how many listed transactions it brought in, how
 * many only it holds, whether other files hold them all, and whether removing
 * it changes the days your statements cover. A file row belongs to the listed
 * transaction with its id (or one it absorbed), else the one with its match
 * key. Only `count` is limited to the file's dates, by the same date the
 * Transactions list filters on, so it matches the list its link opens; what
 * removing it would take away counts every row.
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

  // Every listed transaction a file holds, with the files that hold it.
  const held = [...holders].map(([id, set]) => ({ tx: byId.get(id) as Listed, holders: set }));
  const result: Record<string, StatementSummary> = {};
  for (const [fileId, span] of Object.entries(files)) {
    const dates = statementDates(span, currency);
    const txs = [...(txsOf.get(fileId)?.values() ?? [])];
    const count = txs.filter((t) => !dates || (t.date >= dates.from && t.date <= dates.to)).length;
    // The other files that hold each; empty for one only this file has.
    const others = txs.map((t) => new Set([...(holders.get(t.id) ?? [])].filter((f) => f !== fileId)));
    const only = txs.filter((_, i) => others[i].size === 0).map((t) => t.date).sort();
    const everyOneElsewhere = txs.length > 0 && only.length === 0;
    // Files that hold every one of them.
    const shared = everyOneElsewhere ? [...others[0]].filter((f) => others.every((o) => o.has(f))) : [];
    result[fileId] = {
      count,
      total: txs.length,
      onlyHere: only.length,
      onlyHereDates: only.length > 0 ? { from: only[0], to: only[only.length - 1] } : null,
      alsoIn: !everyOneElsewhere ? null : shared.length > 0 ? shared[0] : "several",
      coverageChange: coverageWithout(fileId, files, currency, held),
    };
  }
  return result;
}

/** "1–6 Dec", "28 Nov – 6 Dec", "3 Dec", or with years when they differ. */
export function shortSpan({ from, to }: DateRange): string {
  if (from === to) return formatShortDate(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${formatShortDate(to)}`;
  return from.slice(0, 4) === to.slice(0, 4) ? `${formatShortDate(from)} – ${formatShortDate(to)}` : formatDateSpan(from, to);
}

/** How the days covered would change, in a sentence. */
function coverageNote(change: CoverageChange): string {
  if (change.noneLeft) return "You'd have no statements left.";
  const parts: string[] = [];
  if (change.startsOn && change.endsOn) parts.push(`Your statements would then cover only ${formatDateSpan(change.startsOn, change.endsOn)}.`);
  else if (change.endsOn) parts.push(`Your statements would then end on ${formatDate(change.endsOn)}.`);
  else if (change.startsOn) parts.push(`Your statements would then start on ${formatDate(change.startsOn)}.`);
  if (change.gaps.length > 0) parts.push(`No statement would cover ${change.gaps.map(shortSpan).join(", ")}.`);
  return parts.join(" ");
}

/**
 * What removing a statement takes out: the rows no other file has, and any
 * days only it covers. "Changes nothing" only when neither.
 */
export function removeNote(summary: StatementSummary | undefined): string {
  if (!summary) return "Its transactions leave your figures unless another statement has them.";
  const change = summary.coverageChange;
  const n = summary.onlyHere;
  let first: string;
  if (summary.total === 0) first = "None of its transactions count in your figures";
  else if (n === 0) first = "Everything in it is in another statement too";
  else {
    const when = summary.onlyHereDates ? ` (${shortSpan(summary.onlyHereDates)})` : "";
    first = `${plural(n, "transaction")}${when} ${n === 1 ? "is" : "are"} only in this file and would leave your figures`;
  }
  if (!change) return n === 0 ? `${first}, so removing it changes nothing.` : `${first}.`;
  return `${first}. ${coverageNote(change)}`;
}
