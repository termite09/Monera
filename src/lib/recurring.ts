import { Transaction, RecurringPayment } from "@/types";
import { getPeriodBounds, getPeriodKey, getPeriodRange, parseDateStr, periodKeysBetween, toDateStr, clampDayToMonth, MS_PER_DAY } from "@/lib/periods";
import { formatMonthYear } from "@/lib/format";
import { generateId } from "@/lib/utils";
import { sameChargeName } from "@/lib/insights";

/** The id of a bill's occurrence on one day ("YYYY-MM-DD"). */
export function billOccurrenceId(billId: string, date: string): string {
  return generateId(`recurring-${billId}@${date}`);
}

/**
 * Expands configured recurring payments into synthetic expense transactions
 * for a given budget period: each day the bill falls on inside it, usually one
 * (two when a month-end payday makes a period span two of the bill's days, e.g.
 * payday 31 and a bill on the 30th: 28 Feb and 30 Mar). Bills are mostly paid
 * outside the imported account; one that also shows in a statement is dropped
 * later, by billsBetween.
 */
export function getRecurringTransactions(
  recurring: RecurringPayment[],
  periodKey: string,
  paydayOfMonth = 1,
  currency = "EUR"
): Transaction[] {
  const { start, end } = getPeriodBounds(periodKey, paydayOfMonth);
  const onDay = (month: Date, day: number) =>
    new Date(month.getFullYear(), month.getMonth(), clampDayToMonth(month.getFullYear(), month.getMonth(), day));
  const txs: Transaction[] = [];

  for (const r of recurring) {
    if (!r.amount || r.amount <= 0) continue;
    if (r.startMonth && periodKey < r.startMonth) continue;
    if (r.endMonth && periodKey > r.endMonth) continue;

    // A budget period spans two calendar months; keep the bill's day in each that
    // falls inside it.
    const days = [...new Set([onDay(start, r.dayOfMonth), onDay(end, r.dayOfMonth)].map(toDateStr))]
      .filter((d) => d >= toDateStr(start) && d <= toDateStr(end))
      .sort();

    days.forEach((date, n) => txs.push({
      // Keyed by the day it falls on, so changing payday never moves a saved
      // choice to another occurrence. The id it had before (keyed by pay period)
      // is kept as an alias, so choices saved under it still apply.
      id: billOccurrenceId(r.id, date),
      aliases: [generateId(n === 0 ? `recurring-${r.id}-${periodKey}` : `recurring-${r.id}-${periodKey}-${n + 1}`)],
      date,
      description: r.name,
      amount: r.amount,
      type: "expense",
      currency,
      category: r.category,
      source: "recurring",
      categorySource: "manual",
      excluded: false,
      billId: r.id,
    }));
  }

  return txs;
}

/**
 * Recurring occurrences across an arbitrary date span — generated per payday
 * period the span overlaps, then clamped to `[from, to]` (inclusive, date-only)
 * and de-duped by id. Screens get bills through billsBetween, which uses this.
 */
export function getRecurringInRange(
  recurring: RecurringPayment[],
  from: Date,
  to: Date,
  paydayOfMonth = 1,
  currency = "EUR"
): Transaction[] {
  const fromStr = toDateStr(from);
  const toStr = toDateStr(to);
  const seen = new Set<string>();
  const out: Transaction[] = [];

  for (const key of periodKeysBetween(from, to, paydayOfMonth)) {
    for (const t of getRecurringTransactions(recurring, key, paydayOfMonth, currency)) {
      if (t.date < fromStr || t.date > toStr || seen.has(t.id)) continue;
      seen.add(t.id);
      out.push(t);
    }
  }

  return out;
}

/**
 * The day regular bills start counting: the start of the pay period holding the
 * first transaction Monera has, or of today's period when there are none yet.
 * Before that Monera knows nothing about the user's money, so it mustn't invent
 * spending from their bills.
 */
export function billsStartDate(transactions: Transaction[], paydayOfMonth: number, today: string): string {
  const first = transactions.reduce((min, t) => (t.source !== "recurring" && t.date < min ? t.date : min), today);
  return getPeriodRange(getPeriodKey(first, paydayOfMonth), paydayOfMonth).from;
}

const PAID_IN_STATEMENT_DAYS = 3;
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / MS_PER_DAY;

/**
 * Bills are meant for payments made outside the imported account, but a bill
 * can also appear in the statement (a bank's own plan fee, say). The statement
 * row is the real payment, so that occurrence of the bill is left out. Matched
 * on all three: the same amount to the cent, within a few days, and a word of
 * the bill's name in the description, so an unrelated purchase that happens to
 * cost the same never hides a bill. Each statement row covers one occurrence.
 */
function withoutPaidInStatement(bills: Transaction[], statement: Transaction[]): Transaction[] {
  const candidates = statement.filter((t) => t.source === "statement" && t.type === "expense" && !t.excluded);
  if (candidates.length === 0) return bills;
  const used = new Set<Transaction>();
  return bills.filter((b) => {
    const paid = candidates.find((t) =>
      !used.has(t) &&
      Math.round(t.amount * 100) === Math.round(b.amount * 100) &&
      daysApart(t.date, b.date) <= PAID_IN_STATEMENT_DAYS &&
      sameChargeName(t.description, b.description)
    );
    if (!paid) return true;
    used.add(paid);
    return false;
  });
}

/**
 * The bills falling between `from` and `to` ("YYYY-MM-DD", inclusive), never
 * before `start`, minus any occurrence the statement already shows as paid.
 */
export function billsBetween(
  recurring: RecurringPayment[],
  from: string,
  to: string,
  start: string,
  paydayOfMonth: number,
  currency: string,
  statement: Transaction[] = []
): Transaction[] {
  const first = from > start ? from : start;
  if (first > to) return [];
  return withoutPaidInStatement(getRecurringInRange(recurring, parseDateStr(first), parseDateStr(to), paydayOfMonth, currency), statement);
}

/** "Sep 2025 – Mar 2026", "From Sep 2025", "Until Mar 2026", or null when a bill applies to every period. */
export function billPeriodLabel(r: Pick<RecurringPayment, "startMonth" | "endMonth">): string | null {
  if (r.startMonth && r.endMonth) return `${formatMonthYear(r.startMonth)} – ${formatMonthYear(r.endMonth)}`;
  if (r.startMonth) return `From ${formatMonthYear(r.startMonth)}`;
  if (r.endMonth) return `Until ${formatMonthYear(r.endMonth)}`;
  return null;
}

/** Where a bill stands in a pay period: not started yet, charging, or finished. */
export function billStatus(r: Pick<RecurringPayment, "startMonth" | "endMonth">, periodKey: string): "upcoming" | "active" | "ended" {
  if (r.startMonth && periodKey < r.startMonth) return "upcoming";
  if (r.endMonth && periodKey > r.endMonth) return "ended";
  return "active";
}

/**
 * Moves bill choices saved under a bill occurrence's old id (keyed by pay
 * period) onto its id keyed by date. The old id names a different occurrence
 * once the payday changes, so a leave-out or move saved under it would jump to
 * another month; moved now, it stays on the bill it was made for.
 * `oldToNew` maps each old id to the occurrence's id (built with the payday in
 * use). Category moves, plain leave-outs and "all:" marks are all rewritten.
 * Running it again changes nothing. A choice already saved under the new id
 * wins over one under the old.
 */
export function rehomeBillChoices<C>(
  overrides: Record<string, C>,
  excludedIds: string[],
  oldToNew: Map<string, string>
): { overrides: Record<string, C>; excludedIds: string[]; changed: boolean } {
  let changed = false;
  const nextOverrides: Record<string, C> = {};
  for (const [id, cat] of Object.entries(overrides)) {
    const to = oldToNew.get(id);
    if (to === undefined) { nextOverrides[id] = cat; continue; }
    changed = true;
    if (!(to in overrides) && !(to in nextOverrides)) nextOverrides[to] = cat;
  }
  const seen = new Set<string>();
  const nextExcluded: string[] = [];
  for (const entry of excludedIds) {
    let next = entry;
    if (entry.startsWith("all:")) {
      const ids = entry.slice(4).split("|");
      const moved = [...new Set(ids.map((id) => oldToNew.get(id) ?? id))];
      if (moved.length !== ids.length || moved.some((id, i) => id !== ids[i])) next = "all:" + moved.join("|");
    } else {
      next = oldToNew.get(entry) ?? entry;
    }
    if (next !== entry) changed = true;
    if (seen.has(next)) { changed = true; continue; }
    seen.add(next);
    nextExcluded.push(next);
  }
  return changed ? { overrides: nextOverrides, excludedIds: nextExcluded, changed } : { overrides, excludedIds, changed };
}

/**
 * Old bill ids to new, from each occurrence's id and its aliases. An old id that
 * is also a loaded row's id (or names two occurrences) is left alone, so a
 * statement row's choices are never touched.
 */
export function billIdMoves(billAliases: Map<string, string[]>, rowIds: Set<string>): Map<string, string> {
  const moves = new Map<string, string>();
  const clash = new Set<string>();
  for (const [id, aliases] of billAliases) {
    for (const old of aliases) {
      if (old === id || rowIds.has(old) || billAliases.has(old)) continue;
      if (moves.has(old) && moves.get(old) !== id) clash.add(old);
      moves.set(old, id);
    }
  }
  clash.forEach((old) => moves.delete(old));
  return moves;
}
