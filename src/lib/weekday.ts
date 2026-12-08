import { Transaction, RecurringPayment } from "@/types";
import { WEEKDAY_LABELS } from "@/config/constants";
import { sameChargeName } from "@/lib/chargeNames";
import { isRefund, subscriptionCharges, type Subscription } from "@/lib/insights";
import { getPeriodRange, inRange, parseDateStr, toDateStr, type DateRange } from "@/lib/periods";
import { formatShortDate } from "@/lib/format";
import { roundMoney } from "@/lib/utils";

export type WeekdayChartMode = "period" | "week" | "year";

export interface WeekdayPoint {
  day: string;
  /** Net spend: spending minus refunds, never below zero. What the bar shows. */
  amount: number;
  spent: number;
  refunded: number;
  /** A day later this week — drawn empty and not clickable. */
  future: boolean;
  isMax: boolean;
  /** The biggest single charge in this bar, to tell a habit from one large payment. */
  largest: number;
  /** The day of that charge ("YYYY-MM-DD"), or null when the bar has none. */
  largestDate: string | null;
  /** The exact date, in week mode only. */
  dateStr: string | null;
}

// Refunds use the app's one rule (isRefund): money back in Needs or Wants. Salary
// lands as Uncategorized income and must never count as a negative spend.
// Money moved to savings isn't spending, here as everywhere else in the app:
// neither the move nor money coming back from savings shows on the chart.
// Regular bills are left out too: rent falls on whatever weekday the landlord
// picks, which says nothing about the user's spending habits.
const isSpendingRow = (t: Transaction) =>
  t.source !== "recurring" && t.category !== "Savings" && (t.type === "expense" || isRefund(t));

/** Any more rows to leave out of the chart, such as regular charges (see regularCharges). */
export type WeekdayLeaveOut = (t: Transaction) => boolean;

/**
 * Charges that land on a fixed date, not on a day the user chose: a bill from
 * Settings paid from the imported account (same amount, a word of its name)
 * and the charges of detected subscriptions. Their weekday is chance, so the
 * chart leaves them out, as it does bills.
 */
export function regularCharges(transactions: Transaction[], bills: Pick<RecurringPayment, "name" | "amount">[], subscriptions: Pick<Subscription, "key">[]): WeekdayLeaveOut {
  const subIds = new Set(subscriptions.flatMap((s) => subscriptionCharges(s, transactions).map((t) => t.id)));
  const billCents = bills.filter((b) => b.amount > 0).map((b) => ({ name: b.name, cents: Math.round(b.amount * 100) }));
  return (t) =>
    t.type === "expense" &&
    (subIds.has(t.id) || billCents.some((b) => b.cents === Math.round(t.amount * 100) && sameChargeName(t.description, b.name)));
}

/** Monday = 0 … Sunday = 6. */
const weekdayIndex = (dateStr: string) => (parseDateStr(dateStr).getDay() + 6) % 7;

function mondayOf(today: Date): Date {
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekdayIndex(toDateStr(today)));
}

/** The dates a chart mode covers: this week, a calendar year, or a pay period. */
export function chartRange(mode: WeekdayChartMode, key: string, paydayOfMonth: number, today: Date): DateRange {
  if (mode === "week") {
    const monday = mondayOf(today);
    return { from: toDateStr(monday), to: toDateStr(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)) };
  }
  const y = Number(key.slice(0, 4));
  if (mode === "year") return { from: `${y}-01-01`, to: `${y}-12-31` };
  return getPeriodRange(key, paydayOfMonth);
}

export function chartRangeLabel(mode: WeekdayChartMode, key: string, paydayOfMonth: number, today: Date): string {
  if (mode === "year") return key.slice(0, 4);
  const { from, to } = chartRange(mode, key, paydayOfMonth, today);
  return `${formatShortDate(from)} – ${formatShortDate(to)}`;
}

/** Spending per weekday over the mode's range. In week mode each bar is one exact date. */
export function buildWeekdayData(
  transactions: Transaction[],
  mode: WeekdayChartMode,
  key: string,
  paydayOfMonth: number,
  today: Date,
  leaveOut?: WeekdayLeaveOut
): WeekdayPoint[] {
  const range = chartRange(mode, key, paydayOfMonth, today);
  const spent = [0, 0, 0, 0, 0, 0, 0];
  const refunded = [0, 0, 0, 0, 0, 0, 0];
  const largest = [0, 0, 0, 0, 0, 0, 0];
  const largestDate: (string | null)[] = [null, null, null, null, null, null, null];
  for (const t of transactions) {
    if (t.excluded || !isSpendingRow(t) || leaveOut?.(t) || !inRange(t.date, range)) continue;
    const i = weekdayIndex(t.date);
    if (t.type === "expense") {
      spent[i] += t.amount;
      if (t.amount > largest[i]) {
        largest[i] = t.amount;
        largestDate[i] = t.date;
      }
    } else if (isRefund(t)) refunded[i] += t.amount;
  }

  const todayStr = toDateStr(today);
  const monday = mondayOf(today);
  const points = WEEKDAY_LABELS.map((day, i) => {
    const dateStr = mode === "week" ? toDateStr(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)) : null;
    const future = dateStr !== null && dateStr > todayStr;
    return {
      day,
      amount: future ? 0 : roundMoney(Math.max(0, spent[i] - refunded[i])),
      spent: future ? 0 : roundMoney(spent[i]),
      refunded: future ? 0 : roundMoney(refunded[i]),
      future,
      isMax: false,
      largest: future ? 0 : roundMoney(largest[i]),
      largestDate: future ? null : largestDate[i],
      dateStr,
    };
  });
  const max = Math.max(...points.map((p) => p.amount));
  return points.map((p) => ({ ...p, isMax: p.amount > 0 && p.amount === max }));
}

/** How many of each weekday (Monday first) fall between two dates, inclusive. */
function weekdayCounts(from: string, to: string): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const end = parseDateStr(to);
  for (let d = parseDateStr(from); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    counts[(d.getDay() + 6) % 7] += 1;
  }
  return counts;
}

/** Each weekday must have been seen this many times before one is called a habit. */
export const HABIT_MIN_WEEKS = 4;

/**
 * What the chart can honestly say about its top bar:
 * - "habit": the days the statements cover hold at least four of every weekday,
 *   and the top day stays on top without its single biggest charge, so "Fridays
 *   cost you the most" is a fair claim;
 * - "one-payment": the top day is only on top because of one large payment
 *   (more than half its bar; without it, another day would cost as much), so
 *   that payment is what the chart shows. Never one bigger than the bar, as a
 *   refund on the same day can make it;
 * - "no-top-day": two days tie, or the top day is on top only by several
 *   charges together, so no one day or payment can be named;
 * - "too-few": not enough weeks yet to call any day a habit;
 * - null: nothing spent.
 */
export type WeekdayVerdict =
  | { kind: "habit"; point: WeekdayPoint }
  | { kind: "one-payment"; point: WeekdayPoint }
  | { kind: "no-top-day" }
  | { kind: "too-few" }
  | null;

export function weekdayVerdict(points: WeekdayPoint[], covered: DateRange | null): WeekdayVerdict {
  const peaks = points.filter((p) => p.isMax);
  if (peaks.length === 0) return null;
  if (peaks.length > 1) return { kind: "no-top-day" };
  const peak = peaks[0];
  const withoutBiggest = Math.max(0, peak.amount - peak.largest);
  if (points.some((p) => p !== peak && p.amount > withoutBiggest)) {
    const onePayment = peak.largestDate !== null && peak.largest > peak.amount / 2 && peak.largest <= peak.amount;
    return onePayment ? { kind: "one-payment", point: peak } : { kind: "no-top-day" };
  }
  if (!covered || covered.from > covered.to || weekdayCounts(covered.from, covered.to).some((n) => n < HABIT_MIN_WEEKS)) return { kind: "too-few" };
  return { kind: "habit", point: peak };
}

/** The bar the chart can call a habit ("Fridays cost you the most"), or null (see weekdayVerdict). Used by tests. */
export function weekdayHabit(points: WeekdayPoint[], covered: DateRange | null): WeekdayPoint | null {
  const v = weekdayVerdict(points, covered);
  return v?.kind === "habit" ? v.point : null;
}

const FULL_DAY: Record<string, string> = {
  Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday",
};

/** "Saturday" for a short weekday label — used by the chart's spoken labels and takeaways. */
export function fullDayName(label: string): string {
  return FULL_DAY[label] ?? label;
}

/** Transactions behind one bar: the exact date in week mode, otherwise that weekday across the range. */
export function weekdayTransactions(
  transactions: Transaction[],
  mode: WeekdayChartMode,
  key: string,
  paydayOfMonth: number,
  today: Date,
  point: Pick<WeekdayPoint, "day" | "dateStr">,
  leaveOut?: WeekdayLeaveOut
): Transaction[] {
  const dayIdx = WEEKDAY_LABELS.indexOf(point.day);
  const range = point.dateStr ? { from: point.dateStr, to: point.dateStr } : chartRange(mode, key, paydayOfMonth, today);
  return transactions
    .filter((t) => !t.excluded && isSpendingRow(t) && !leaveOut?.(t) && inRange(t.date, range) && (point.dateStr !== null || weekdayIndex(t.date) === dayIdx))
    .sort((a, b) => b.date.localeCompare(a.date));
}
