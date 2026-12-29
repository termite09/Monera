import type { StatementCoverage } from "@/types";
import type { DateRange } from "@/lib/periods";
import { parseDateStr, toDateStr } from "@/lib/periods";

export interface CoverageSummary {
  /** First and last day any statement covers. */
  from: string;
  to: string;
  /** Stretches no statement covers although Revolut's balance changed across them. */
  gaps: DateRange[];
}

const shift = (date: string, days: number) => {
  const d = parseDateStr(date);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
};
const sameMoney = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100);

/**
 * What the statements cover for one currency, and where something is missing.
 * Statements whose dates don't meet are compared by balance: if Revolut's
 * balance at the end of the earlier one equals the start of the later one,
 * nothing happened in between and there's no gap. So a quiet few days is never
 * reported as missing.
 */
export function statementCoverage(coverage: StatementCoverage[], currency: string): CoverageSummary | null {
  const ranges = coverage.filter((c) => c.currency === currency).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  if (ranges.length === 0) return null;

  const gaps: DateRange[] = [];
  let to = ranges[0].to;
  let closing = ranges[0].closingBalance;
  for (const next of ranges.slice(1)) {
    if (next.from > to && !sameMoney(closing, next.openingBalance)) {
      // The days strictly between; when the two statements are on consecutive
      // days, the missing payments settled on one of those two days.
      const from = shift(to, 1);
      const until = shift(next.from, -1);
      gaps.push(from <= until ? { from, to: until } : { from: to, to: next.from });
    }
    if (next.to >= to) {
      to = next.to;
      closing = next.closingBalance;
    }
  }
  return { from: ranges[0].from, to, gaps };
}

/** Whether the statements cover every day of a range, first to last, with nothing missing in between. */
export function coversWhole(range: DateRange, firstImported: string | null, latestImported: string | null, gaps: DateRange[]): boolean {
  if (firstImported === null || latestImported === null) return false;
  return firstImported <= range.from && latestImported >= range.to && !gaps.some((g) => g.from <= range.to && g.to >= range.from);
}

/** What Monera knows about one statement file's dates. */
export interface FileSpan {
  coverage: StatementCoverage[];
  /** Its first and last transaction dates ("YYYY-MM-DD"), or null when it has none. */
  first: string | null;
  last: string | null;
  /** Each of its rows, as much as it takes to count them and spot the same row in another file. */
  rows?: { id: string; matchKey?: string; currency: string }[];
}

/**
 * The days one statement covers, for the Statements list: when payments in
 * the main currency settled, or, for a statement without Revolut's balance
 * column, its first and last transaction. Null when nothing is known.
 */
export function statementDates(span: FileSpan | undefined, currency: string): DateRange | null {
  if (!span) return null;
  const own = span.coverage.filter((c) => c.currency === currency);
  if (own.length > 0) {
    return { from: own.reduce((m, c) => (c.from < m ? c.from : m), own[0].from), to: own.reduce((m, c) => (c.to > m ? c.to : m), own[0].to) };
  }
  return span.first && span.last ? { from: span.first, to: span.last } : null;
}

/** The date of the newest row from a statement (not a bill or typed-in entry); null with none. */
export function newestStatementRow(transactions: { date: string; source: string }[]): string | null {
  return transactions.reduce<string | null>((latest, t) => (t.source === "statement" && (!latest || t.date > latest) ? t.date : latest), null);
}

/** The first day the statements cover: the earliest statement row or covered day. Null with no statements. */
export function firstStatementDay(transactions: { date: string; source: string }[], coverage: CoverageSummary | null): string | null {
  let first: string | null = coverage?.from ?? null;
  for (const t of transactions) if (t.source === "statement" && (!first || t.date < first)) first = t.date;
  return first;
}

/**
 * The last day Monera has statement data for: the later of the newest statement
 * row and the last day a statement covers (a top-up on an export's last day
 * still shows the export reaches that day). Bills and typed-in entries don't
 * count: they can be dated ahead. Null with no statements.
 */
export function latestStatementDay(transactions: { date: string; source: string }[], coverage: CoverageSummary | null): string | null {
  const newest = newestStatementRow(transactions);
  return coverage && (!newest || coverage.to > newest) ? coverage.to : newest;
}
