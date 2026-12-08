import { Transaction, Category } from "@/types";
import { addMonths, clampDayToMonth, getPeriodBounds, getPeriodKey, getPeriodRange, inRange, parseDateStr, toDateStr, toMonthKey, MS_PER_DAY } from "@/lib/periods";
import { cleanDescription } from "@/lib/format";
import { roundMoney } from "@/lib/utils";
import { getPeriodSpend, netExpenseByCategory } from "@/lib/finance";
import { firstStatementDay, latestStatementDay, type CoverageSummary } from "@/lib/coverage";
import { pairRefunds } from "@/lib/refunds";
import { sameChargeName } from "@/lib/chargeNames";

export interface CategoryTotals {
  needs: number;
  wants: number;
  savings: number;
}

/**
 * Net spending by category for each of the 12 pay periods keyed in `year`
 * (index 0 = the period keyed `${year}-01`). Not-yet-sorted spending counts as
 * Wants, as everywhere in Monera. One pass to bucket, then the shared netting.
 */
export function periodTotalsForYear(transactions: Transaction[], year: number, paydayOfMonth = 1): CategoryTotals[] {
  const yearRange = { from: getPeriodRange(`${year}-01`, paydayOfMonth).from, to: getPeriodRange(`${year}-12`, paydayOfMonth).to };
  const buckets: Transaction[][] = Array.from({ length: 12 }, () => []);
  for (const tx of transactions) {
    if (!inRange(tx.date, yearRange)) continue;
    const month = Number(getPeriodKey(tx.date, paydayOfMonth).slice(5, 7));
    buckets[month - 1].push(tx);
  }
  return buckets.map((txs) => {
    const b = netExpenseByCategory(txs);
    return { needs: b.Needs, wants: roundMoney(b.Wants + b.Uncategorized), savings: b.Savings };
  });
}

// Collapse a raw description into a stable merchant key. Revolut descriptions
// are mostly clean merchant names, but we lowercase + squash whitespace and
// strip trailing reference numbers so "Wolt" and "Wolt  123" group together.
export function merchantKey(description: string): string {
  return description
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[#*]?\d{4,}.*$/, "")
    .trim() || "other";
}

/**
 * Whether a merchant or subscription is on a hidden list. Lists store the name
 * as shown when it was hidden; compared by merchant key so a later export that
 * writes it in another case ("NETFLIX" for "Netflix") stays hidden.
 */
export function isHiddenName(name: string, hidden: string[]): boolean {
  const key = merchantKey(name);
  return hidden.some((h) => merchantKey(h) === key);
}

/** `items` without those on a hidden list (see isHiddenName). Every screen uses this, so they agree. */
export function withoutHidden<T extends { name: string }>(items: T[], hidden: string[]): T[] {
  return hidden.length === 0 ? items : items.filter((i) => !isHiddenName(i.name, hidden));
}

// Shared with refund pairing; still exported from here for existing callers.
export { sameChargeName } from "@/lib/chargeNames";

export interface MerchantGroup {
  key: string;
  name: string;
  /** What was kept: charges less money back from the same place (never below zero). */
  total: number;
  /** Money back from this place in the same period. */
  refunded: number;
  /** Number of charges (refunds not counted). */
  count: number;
  /** Charges and refunds, newest first. */
  transactions: Transaction[];
}

/**
 * Charges grouped by merchant, biggest first. `refunds` (money back) are netted
 * against the place they came from, so a purchase refunded in full no longer
 * ranks as a big spend. A statement refund goes to the purchase it pays back
 * (refundedPurchase: same amount, on or before it), since shops name refunds
 * differently ("www.shop*City" / "Refund from Shop"); otherwise to a place of
 * the same name. Only within the same category, as spending is netted, so the
 * rows add up to it.
 *
 * Pairing looks through `purchases` (all of them, as the categorizer does),
 * preferring one whose name shares a word with the refund, and
 * each purchase is paid back once: two €15 refunds go to two €15 purchases. A
 * refund whose purchase isn't among `charges` (bought last period) stays off
 * the rows, as does money back with no place here; the caller shows it separately.
 */
export function groupByMerchant(charges: Transaction[], refunds: Transaction[] = [], purchases: Transaction[] = charges): MerchantGroup[] {
  const groups = new Map<string, MerchantGroup>();
  for (const tx of charges) {
    const key = merchantKey(tx.description);
    const group = groups.get(key) ?? { key, name: cleanDescription(tx.description), total: 0, refunded: 0, count: 0, transactions: [] };
    group.total += tx.amount;
    group.count += 1;
    group.transactions.push(tx);
    groups.set(key, group);
  }
  const inCharges = new Set(charges.map((c) => c.id));
  // The shared pairing (name first, then latest same amount, each purchase
  // once), kept to the refund's own category, as spending is netted.
  const pairs = pairRefunds(
    refunds.filter((r) => r.refund),
    purchases.filter((p) => p.type === "expense"),
    (r, p) => p.category === r.category
  );
  for (const tx of [...refunds].sort((a, b) => a.date.localeCompare(b.date))) {
    let group: MerchantGroup | undefined;
    const paired = pairs.get(tx.id);
    if (paired) {
      // Its purchase is outside these rows (an earlier period): it's money back, not this row's.
      if (!inCharges.has(paired.id)) continue;
      group = groups.get(merchantKey(paired.description));
    } else {
      group = groups.get(merchantKey(tx.description));
    }
    if (!group || !group.transactions.some((c) => c.type === "expense" && c.category === tx.category)) continue;
    group.refunded += tx.amount;
    group.transactions.push(tx);
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      total: roundMoney(Math.max(0, g.total - g.refunded)),
      refunded: roundMoney(g.refunded),
      transactions: g.transactions.sort((a, b) => b.date.localeCompare(a.date)),
    }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Money back that nets against spending: income in a spending category. Not
 * Uncategorized (pay lands there) and not Savings (moves back from a pocket).
 */
export function isRefund(tx: Transaction): boolean {
  return !tx.excluded && tx.type === "income" && (tx.category === "Needs" || tx.category === "Wants");
}

export interface Subscription {
  /** merchantKey of the charges, for finding them again. */
  key: string;
  name: string;
  /** The latest charge — what it costs now, after any price change. */
  amount: number;
  /** Sum of all detected charges. */
  total: number;
  /** Distinct calendar months the charge was seen in. */
  months: number;
  firstDate: string;
  lastDate: string;
  /** Charged every month (1) or every other month (2). */
  everyMonths: 1 | 2;
  /**
   * The category of this place's latest charge, so an expected charge lands in
   * the same circle: the user's latest choice wins (a gym moved to Needs).
   * Missing means Wants.
   */
  category?: "Needs" | "Wants";
}

/** What a subscription costs per month, whatever its billing rhythm. */
export function monthlyCost(sub: Subscription): number {
  return sub.amount / sub.everyMonths;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Surfaces likely subscriptions from transaction history: an optional-spending
 * (Wants) merchant charged a consistent amount on a monthly or bi-monthly rhythm.
 * Rent, fuel and savings transfers repeat too, but they aren't subscriptions.
 * Operates on all history, independent of the selected period.
 */
export function detectSubscriptions(transactions: Transaction[]): Subscription[] {
  const groups = new Map<string, { name: string; amounts: number[]; months: Set<string>; dates: string[] }>();
  for (const t of transactions) {
    if (t.excluded || t.type !== "expense" || t.category !== "Wants") continue;
    const key = merchantKey(t.description);
    const g = groups.get(key) ?? { name: cleanDescription(t.description), amounts: [], months: new Set<string>(), dates: [] };
    g.amounts.push(t.amount);
    g.months.add(t.date.slice(0, 7));
    g.dates.push(t.date);
    groups.set(key, g);
  }

  const subs: Subscription[] = [];
  for (const [key, g] of groups) {
    // Require strong evidence: 3+ distinct months and 3+ charges
    if (g.months.size < 3 || g.amounts.length < 3) continue;
    // A subscription charges about once a month; a shop you visit often doesn't.
    if (g.amounts.length > g.months.size * 1.25) continue;

    // The median, rounded to clean cents, is the basis for the tolerance check.
    const mid = roundMoney(median(g.amounts));
    // A subscription charges the same price, or switches once to a new price
    // (12.99 → 13.99). Shopping at the same shop varies every time, so: at most
    // two distinct prices within 15% of the median, or every charge within 3%.
    const distinct = new Set(g.amounts.map(roundMoney)).size;
    const within = (pct: number) => g.amounts.every((a) => Math.abs(a - mid) <= Math.max(0.5, mid * pct));
    if (!((distinct <= 2 && within(0.15)) || within(0.03))) continue;

    // Gaps between consecutive charges must be monthly (20–35 days) or bi-monthly (36–65).
    const dates = [...g.dates].sort();
    const intervals = dates.slice(1).map((d, i) => Math.round((parseDateStr(d).getTime() - parseDateStr(dates[i]).getTime()) / MS_PER_DAY));
    const medianInterval = median(intervals);
    if (medianInterval < 20 || medianInterval > 65) continue;
    if (!intervals.every((iv) => Math.abs(iv - medianInterval) <= medianInterval * 0.5)) continue;

    // Whether it's a subscription is decided on Wants alone (so rent never is).
    // Once it is, charges the user later moved to Needs (a gym) carry it on, so
    // it stays current instead of looking stopped.
    const later = continuedInNeeds(transactions, key, mid, dates[dates.length - 1]);
    const all = [
      ...g.dates.map((date, i) => ({ date, amount: g.amounts[i], category: "Wants" as const })),
      ...later.map((t) => ({ date: t.date, amount: t.amount, category: "Needs" as const })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    const newest = all[all.length - 1];
    subs.push({
      key,
      name: g.name,
      amount: roundMoney(newest.amount),
      total: roundMoney(all.reduce((s, c) => s + c.amount, 0)),
      months: new Set(all.map((c) => c.date.slice(0, 7))).size,
      firstDate: all[0].date,
      lastDate: newest.date,
      everyMonths: medianInterval > 35 ? 2 : 1,
      category: newest.category,
    });
  }

  return subs.sort((a, b) => b.months - a.months || b.amount - a.amount);
}

/**
 * A subscription's charges after `after` that the user put in Needs: the same
 * place at about its price (within 15%, as detection allows).
 */
function continuedInNeeds(transactions: Transaction[], key: string, price: number, after: string): Transaction[] {
  return transactions.filter((t) =>
    !t.excluded && t.type === "expense" && t.category === "Needs" && t.date > after &&
    Math.abs(t.amount - price) <= Math.max(0.5, price * 0.15) && merchantKey(t.description) === key
  );
}

/**
 * The charges behind a detected subscription, newest first: its Wants charges,
 * and later ones moved to Needs (see detectSubscriptions).
 */
export function subscriptionCharges(sub: Pick<Subscription, "key">, transactions: Transaction[]): Transaction[] {
  const wants = transactions.filter((t) => !t.excluded && t.type === "expense" && t.category === "Wants" && merchantKey(t.description) === sub.key);
  if (wants.length === 0) return [];
  const lastWants = wants.reduce((m, t) => (t.date > m ? t.date : m), wants[0].date);
  const later = continuedInNeeds(transactions, sub.key, roundMoney(median(wants.map((t) => t.amount))), lastWants);
  return [...wants, ...later].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * When a subscription should next charge: its last charge date stepped forward
 * by its rhythm until it's after today (clamped to shorter months).
 */
export function nextChargeDate(sub: Pick<Subscription, "lastDate" | "everyMonths">, today: Date): string {
  const todayStr = toDateStr(today);
  const [y, m, d] = sub.lastDate.split("-").map(Number);
  for (let step = sub.everyMonths; ; step += sub.everyMonths) {
    const month = new Date(y, m - 1 + step, 1);
    const candidate = toDateStr(new Date(month.getFullYear(), month.getMonth(), clampDayToMonth(month.getFullYear(), month.getMonth(), d)));
    if (candidate > todayStr) return candidate;
  }
}

export interface PeriodInsights {
  /** Net spending excluding savings — what "spent" means everywhere in Monera. */
  spending: number;
  prevSpending: number;
  /** True when "prev" covers last period only up to the same day as today. */
  comparedToSamePoint: boolean;
}

/**
 * One pay period's spending, compared with the period before.
 *
 * `now` is how far this period is known: today, or the statement's last day when
 * statements end earlier. Regular bills are known up to today regardless
 * (`billsNow`), so on last period's side they're cut at today's point too:
 * a bill counted this period is then also counted on the same day last period.
 */
export function buildPeriodInsights(
  transactions: Transaction[],
  periodKey: string,
  paydayOfMonth: number,
  now: Date = new Date(),
  billsNow: Date = now
): PeriodInsights {
  const spend = getPeriodSpend(transactions, periodKey, paydayOfMonth);

  // Compare like with like: while a period is still running, set it against last
  // period only up to the same day, not against last period's full total.
  const { start, end } = getPeriodBounds(periodKey, paydayOfMonth);
  const comparedToSamePoint = now >= start && now <= end;
  const prevKey = addMonths(periodKey, -1);
  let prevByCategory: Record<Category, number>;
  if (comparedToSamePoint) {
    // Counted in whole days (safe across clock changes), and never past the end of
    // last period: day 31 of March compares with all of February, not 3 days of March.
    const prev = getPeriodBounds(prevKey, paydayOfMonth);
    const rangeUpTo = (day: Date) => {
      const daysIn = Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() - start.getTime()) / MS_PER_DAY);
      const cutoff = new Date(prev.start.getFullYear(), prev.start.getMonth(), prev.start.getDate() + daysIn);
      return { from: toDateStr(prev.start), to: toDateStr(cutoff < prev.end ? cutoff : prev.end) };
    };
    const prevRange = rangeUpTo(now);
    const prevBillsRange = rangeUpTo(billsNow > now ? billsNow : now);
    prevByCategory = netExpenseByCategory(
      transactions.filter((t) => inRange(t.date, t.source === "recurring" ? prevBillsRange : prevRange))
    );
  } else {
    prevByCategory = getPeriodSpend(transactions, prevKey, paydayOfMonth).byCategory;
  }
  const prevTotal = prevByCategory.Needs + prevByCategory.Wants + prevByCategory.Savings + prevByCategory.Uncategorized;

  return {
    spending: roundMoney(spend.total - spend.byCategory.Savings),
    prevSpending: roundMoney(prevTotal - prevByCategory.Savings),
    comparedToSamePoint,
  };
}

/**
 * A subscription not charged for longer than its rhythm allows (one and a half
 * of its intervals) before the newest statement day: probably stopped. Judged
 * against the statements, not today, so a statement not added yet isn't
 * mistaken for a cancellation.
 */
export function isStopped(s: Pick<Subscription, "lastDate" | "everyMonths">, lastStatementDay: string | null): boolean {
  if (!lastStatementDay) return false;
  const days = (Date.parse(lastStatementDay) - Date.parse(s.lastDate)) / 86_400_000;
  return days > s.everyMonths * 30.5 * 1.5;
}

/**
 * Subscriptions that aren't already one of the user's bills (same name and
 * amount), so a charge is never listed, or added to a monthly total, twice.
 */
export function withoutBills<T extends Pick<Subscription, "name" | "amount">>(subs: T[], bills: { name: string; amount: number }[]): T[] {
  return subs.filter((s) => !bills.some((b) => Math.round(b.amount * 100) === Math.round(s.amount * 100) && sameChargeName(b.name, s.name)));
}

/**
 * The detected subscriptions the user hid (names in settings.excludedSubscriptions).
 * Only these go under "Hidden": one left out because it's already a bill was
 * never hidden, and "Show" couldn't bring it back.
 */
export function hiddenSubscriptionNames(
  all: Pick<Subscription, "name" | "amount">[],
  excluded: string[],
  bills: { name: string; amount: number }[] = []
): string[] {
  // One hidden and later added as a bill isn't listed either way, so Show couldn't bring it back.
  return withoutBills(all, bills).filter((s) => isHiddenName(s.name, excluded)).map((s) => s.name);
}

// The first statement day lives with the latest one, in coverage.ts; re-exported for callers here.
export { firstStatementDay };

/** What every screen reads about the statements: the days they cover and the subscriptions found in them. */
export interface StatementFacts {
  /** The first day the statements cover (see firstStatementDay). */
  firstImported: string | null;
  /** The last day the statements cover (see latestStatementDay). */
  latestImported: string | null;
  /** Every subscription detected, hidden ones included. */
  subscriptions: Subscription[];
  /** Those the user hasn't hidden. */
  visibleSubscriptions: Subscription[];
  /** Not hidden and not stopped: the ones expected to charge again. */
  activeSubscriptions: Subscription[];
}

/** Worked out once for the whole app, so the dashboard and Insights use the same definitions. */
export function statementFacts(transactions: Transaction[], coverage: CoverageSummary | null, excludedSubscriptions: string[] = []): StatementFacts {
  const latestImported = latestStatementDay(transactions, coverage);
  const subscriptions = detectSubscriptions(transactions);
  const visibleSubscriptions = withoutHidden(subscriptions, excludedSubscriptions);
  return {
    firstImported: firstStatementDay(transactions, coverage),
    latestImported,
    subscriptions,
    visibleSubscriptions,
    activeSubscriptions: visibleSubscriptions.filter((s) => !isStopped(s, latestImported)),
  };
}

/**
 * Whether "more/less than last period" is fair. The running period needs a
 * statement (`noStatement` otherwise: its figure is only bills), and both
 * periods need full statement cover: no partly imported last period, no gap.
 */
export function periodComparison(args: {
  transactions: { date: string; source: string }[];
  coverage: CoverageSummary | null;
  latestStatementDay: string | null;
  periodKey: string;
  paydayOfMonth: number;
  today: string;
}): { noStatement: boolean; canCompare: boolean } {
  const { transactions, coverage, latestStatementDay: latest, periodKey, paydayOfMonth, today } = args;
  const range = getPeriodRange(periodKey, paydayOfMonth);
  const prev = getPeriodRange(addMonths(periodKey, -1), paydayOfMonth);
  const running = periodKey === getPeriodKey(today, paydayOfMonth);
  const noStatement = running && (!latest || latest < range.from);
  const first = firstStatementDay(transactions, coverage);
  const prevPartial = !first || first > prev.from;
  const gap = (coverage?.gaps ?? []).some((g) => g.from <= range.to && g.to >= prev.from);
  return { noStatement, canCompare: !noStatement && !prevPartial && !gap };
}

/**
 * How many months on from its start a pay period counts in: the month most of
 * its days fall in. With payday on the 16th or later that's the next month
 * (24 Dec – 23 Jan is January's), otherwise the month it starts in.
 */
export function periodMonthShift(paydayOfMonth: number): 0 | 1 {
  return paydayOfMonth >= 16 ? 1 : 0;
}

/** The month ("YYYY-MM") a pay period counts in (see periodMonthShift). */
export function periodCountsIn(periodKey: string, paydayOfMonth: number): string {
  return addMonths(periodKey, periodMonthShift(paydayOfMonth));
}

/** The 12 pay periods that count in `year`, January's first: each the one mostly in that month. */
export function yearPeriodKeys(year: number, paydayOfMonth: number): string[] {
  const shift = periodMonthShift(paydayOfMonth);
  return Array.from({ length: 12 }, (_, i) => addMonths(toMonthKey(year, i), -shift));
}

/** The days `year`'s pay periods cover, first to last. */
export function yearRange(year: number, paydayOfMonth: number): { from: string; to: string } {
  const keys = yearPeriodKeys(year, paydayOfMonth);
  return { from: getPeriodRange(keys[0], paydayOfMonth).from, to: getPeriodRange(keys[11], paydayOfMonth).to };
}

/**
 * Net spending by category for each pay period counting in `year` (see
 * yearPeriodKeys), January's first. Not-yet-sorted spending counts as Wants.
 */
export function yearTotals(transactions: Transaction[], year: number, paydayOfMonth = 1): CategoryTotals[] {
  const keys = yearPeriodKeys(year, paydayOfMonth);
  const range = yearRange(year, paydayOfMonth);
  const buckets: Transaction[][] = keys.map(() => []);
  for (const tx of transactions) {
    if (!inRange(tx.date, range)) continue;
    const i = keys.indexOf(getPeriodKey(tx.date, paydayOfMonth));
    if (i >= 0) buckets[i].push(tx);
  }
  return buckets.map((txs) => {
    const b = netExpenseByCategory(txs);
    return { needs: b.Needs, wants: roundMoney(b.Wants + b.Uncategorized), savings: b.Savings };
  });
}

/**
 * The year a day's pay period counts in (see periodMonthShift): with payday
 * 24, 1–23 January belong to the period 24 Dec – 23 Jan, which is January's,
 * so the new year.
 */
export function yearOfPayPeriod(today: string, paydayOfMonth: number): number {
  return Number(periodCountsIn(getPeriodKey(today, paydayOfMonth), paydayOfMonth).slice(0, 4));
}

/**
 * When the statements start partway through `year`'s pay periods, that first
 * day ("since 24 May"), so a year total isn't read as the full year. Null when
 * the data covers the year from its start, or starts after it.
 */
export function yearDataStart(firstDay: string | null, year: number, paydayOfMonth: number): string | null {
  if (!firstDay) return null;
  const { from, to } = yearRange(year, paydayOfMonth);
  return firstDay > from && firstDay <= to ? firstDay : null;
}
