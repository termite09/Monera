import { Transaction, PeriodSummary, TransactionSource, Category } from "@/types";
import { getPeriodBounds, toDateStr, daysToPayday, getPeriodRange, inRange, parseDateStr, type DateRange } from "@/lib/periods";
import { roundMoney } from "@/lib/utils";
import { netExpenseByCategory, netExpenseTotal } from "@/lib/finance";
import { merchantKey, nextChargeDate, sameChargeName, type Subscription } from "@/lib/insights";

/** A charge still to come before payday: a bill, a dated entry, or an expected subscription. */
export interface UpcomingBill {
  name: string;
  amount: number;
  date: string;
  source: TransactionSource;
  category: Category;
  /** A detected subscription whose next charge is inferred from the last one. */
  estimated?: boolean;
  lastChargeDate?: string;
}

/** A detected subscription expected to charge on `date`. */
export interface ExpectedCharge {
  name: string;
  amount: number;
  date: string;
  lastChargeDate: string;
  /** The category its last charge was in; Wants when unknown. */
  category?: Category;
}

/** Short label for what kind of upcoming charge this is. */
export function billKind(bill: UpcomingBill): string {
  if (bill.estimated) return "Expected";
  const kind = bill.source === "manual" ? "Added by you" : "Regular bill";
  // A bill sorted as Savings (a pension, an insurance policy, a transfer): say so plainly.
  return bill.category === "Savings" ? `${kind} · Savings` : kind;
}

/**
 * Every charge of the detected subscriptions after `today` and on or before
 * `until` (YYYY-MM-DD), each inferred from the last real one.
 */
export function expectedSubscriptionCharges(subscriptions: Subscription[], today: Date, until: string): ExpectedCharge[] {
  const out: ExpectedCharge[] = [];
  for (const s of subscriptions) {
    let from = today;
    for (let date = nextChargeDate(s, from); date <= until; date = nextChargeDate(s, from)) {
      out.push({ name: s.name, amount: s.amount, date, lastChargeDate: s.lastDate, ...(s.category && { category: s.category }) });
      from = parseDateStr(date);
    }
  }
  return out;
}

export interface SafeToSpend {
  applicable: boolean;
  /** Why the number isn't shown, when applicable is false. */
  reason?: "not-current-period" | "no-income";
  income: number;
  /** Brought in from the last pay period: below zero when it was overspent. 0 when carrying over is off. */
  carriedOver: number;
  /** Net incurred spend (Needs + Wants + Uncategorized), date ≤ today. */
  spentSoFar: number;
  /** Net incurred Savings-category outflows, date ≤ today. */
  savedSoFar: number;
  /** Committed charges still to come this period (date > today). */
  billsDue: number;
  billItems: UpcomingBill[];
  safe: number;
  /** Days from today until the period ends (next payday). */
  daysLeft: number;
}

/**
 * What "safe to spend" works out to per day until payday — the number that turns
 * a balance into something you can act on. Null when there's nothing to spread
 * (no days left, or nothing safe to spend).
 */
export function dailyAllowance(safe: number, daysLeft: number): number | null {
  if (daysLeft <= 0 || safe <= 0) return null;
  const perDay = Math.floor((safe / daysLeft) * 100) / 100;
  // Less than a cent a day isn't something to spend: never "about €0.00 a day".
  return perDay >= 0.01 ? perDay : null;
}

/** The next payday after the given period — the day after the period ends. */
export function nextPayday(periodKey: string, paydayOfMonth: number): Date {
  const { end } = getPeriodBounds(periodKey, paydayOfMonth);
  return new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
}

const notApplicable = (reason: SafeToSpend["reason"], income = 0, bills: Pick<SafeToSpend, "billsDue" | "billItems"> = { billsDue: 0, billItems: [] }): SafeToSpend => ({
  applicable: false,
  reason,
  income,
  carriedOver: 0,
  spentSoFar: 0,
  savedSoFar: 0,
  ...bills,
  safe: 0,
  daysLeft: 0,
});

export interface SafeToSpendInput {
  /** Every transaction, including the period's generated recurring bills. */
  transactions: Transaction[];
  periodKey: string;
  paydayOfMonth: number;
  summary: PeriodSummary;
  /** Injected so the result is deterministic in tests. */
  now: Date;
  /** Detected subscriptions expected before payday — held back like bills. */
  expectedCharges?: ExpectedCharge[];
  /** False when no pay is entered or confirmed: the income is only a guess, so nothing is worked out from it. */
  payKnown?: boolean;
  /** What the last pay period left, or overspent (below zero), when carrying over is on. */
  carriedOver?: number;
}

/**
 * The charges still to come in a period after `nowStr`: its dated bills, plus the
 * expected subscriptions no listed bill already stands for. Worked out whether or
 * not Safe to spend can be shown, so bills due are never hidden.
 */
export function upcomingBills(transactions: Transaction[], range: DateRange, nowStr: string, expectedCharges: ExpectedCharge[] = []): Pick<SafeToSpend, "billsDue" | "billItems"> {
  const upcoming = transactions.filter((tx) => !tx.excluded && tx.type === "expense" && inRange(tx.date, range) && tx.date > nowStr);

  // Expected subscriptions due before payday, unless a listed bill is the same
  // charge (a bill the user added wins over our guess): the same name, or a
  // shared word at the same price ("Netflix plan" and "NETFLIX.COM").
  const isListed = (c: ExpectedCharge) =>
    upcoming.some((tx) =>
      merchantKey(tx.description) === merchantKey(c.name) ||
      (Math.round(tx.amount * 100) === Math.round(c.amount * 100) && sameChargeName(tx.description, c.name))
    );
  const estimates = expectedCharges.filter((c) => c.date > nowStr && c.date <= range.to && !isListed(c));

  const billsDue = roundMoney(netExpenseTotal(upcoming) + estimates.reduce((s, c) => s + c.amount, 0));
  const billItems: UpcomingBill[] = [
    ...upcoming.map((tx) => ({ name: tx.description, amount: tx.amount, date: tx.date, source: tx.source, category: tx.category })),
    ...estimates.map((c) => ({
      name: c.name, amount: c.amount, date: c.date, source: "statement" as const, category: c.category ?? ("Wants" as const),
      estimated: true, lastChargeDate: c.lastChargeDate,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return { billsDue, billItems };
}

/**
 * THE definition of "bills still to come" in a pay period, for every screen:
 * its dated bills after today, plus the detected subscriptions expected in it
 * (unless a bill already stands for one). For a period that hasn't started,
 * that's all of its bills and expected charges; for one that's over, nothing.
 * `subscriptions` should already leave out hidden and stopped ones.
 */
export function billsStillToCome(transactions: Transaction[], subscriptions: Subscription[], range: DateRange, today: string): Pick<SafeToSpend, "billsDue" | "billItems"> {
  if (today >= range.to) return { billsDue: 0, billItems: [] };
  // Before the period starts, count from the day before it.
  const start = parseDateStr(range.from);
  const dayBefore = toDateStr(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1));
  const after = today > dayBefore ? today : dayBefore;
  return upcomingBills(transactions, range, after, expectedSubscriptionCharges(subscriptions, parseDateStr(after), range.to));
}

/**
 * Forward-looking "what you can still spend before payday" for the CURRENT
 * period:
 *
 *   safe = income + carried over − spent so far − saved so far − payments still due
 *
 * Only meaningful for the period containing `now`; other periods (and accounts
 * with no income configured/detected) return applicable:false so the UI can
 * degrade honestly instead of showing a confident number built on nothing.
 * With no income, the bills still due are returned anyway, so they're still listed.
 */
export function computeSafeToSpend({
  transactions, periodKey, paydayOfMonth, summary, now, expectedCharges = [], payKnown = true, carriedOver = 0,
}: SafeToSpendInput): SafeToSpend {
  const { start, end } = getPeriodBounds(periodKey, paydayOfMonth);
  if (now < start || now > end) return notApplicable("not-current-period");
  const range = getPeriodRange(periodKey, paydayOfMonth);
  const nowStr = toDateStr(now);
  const bills = upcomingBills(transactions, range, nowStr, expectedCharges);
  if (summary.income <= 0 || !payKnown) return notApplicable("no-income", summary.income, bills);

  // What has happened so far. Reuse the single netting implementation so these
  // figures reconcile with the dashboard/Insights totals.
  const incurred = transactions.filter((tx) => !tx.excluded && inRange(tx.date, range) && tx.date <= nowStr);
  const incurredByCat = netExpenseByCategory(incurred);
  const spentSoFar = roundMoney(incurredByCat.Needs + incurredByCat.Wants + incurredByCat.Uncategorized);
  const savedSoFar = incurredByCat.Savings;

  return {
    applicable: true,
    income: summary.income,
    carriedOver,
    spentSoFar,
    savedSoFar,
    ...bills,
    safe: roundMoney(summary.income + carriedOver - spentSoFar - savedSoFar - bills.billsDue),
    daysLeft: daysToPayday(periodKey, paydayOfMonth, now),
  };
}
