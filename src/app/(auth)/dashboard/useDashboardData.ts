import { useMemo } from "react";
import type { Transaction, Settings, PeriodTiming } from "@/types";
import { useBudget } from "@/hooks/useBudget";
import { latestStatementDay, type CoverageSummary } from "@/lib/coverage";
import { billsStillToCome, computeSafeToSpend, expectedSubscriptionCharges, nextPayday } from "@/lib/safeToSpend";
import { detectSubscriptions, isStopped, withoutHidden } from "@/lib/insights";
import { getPeriodKey, getPeriodRange, inRange, parseDateStr, toDateStr } from "@/lib/periods";
import { periodDate } from "@/lib/earlyPay";
import { roundMoney } from "@/lib/utils";
import { regularCharges } from "@/lib/weekday";
import { billsByCategory, cardFigures, firstStatementDay, hasNoStatement, partialCoverage, spendable, stillToSave } from "./figures";

/** Everything the dashboard shows for one pay period, derived from the app's data. */
export function useDashboardData({ transactions, bills, coverage, settings, periodKey, today }: {
  transactions: Transaction[];
  /** From the app data: the bills between two dates. */
  bills: (from: string, to: string) => Transaction[];
  /** What the statements cover, from the app data. */
  coverage: CoverageSummary | null;
  settings: Settings;
  periodKey: string;
  /** "YYYY-MM-DD" */
  today: string;
}) {
  const { paydayOfMonth } = settings;
  const range = useMemo(() => getPeriodRange(periodKey, paydayOfMonth), [periodKey, paydayOfMonth]);

  // The period's bills join the imported transactions; only what has happened
  // so far counts towards the figures (later bills are "still due").
  const allTxs = useMemo(() => [...transactions, ...bills(range.from, range.to)], [transactions, bills, range]);
  const currentTxs = useMemo(() => allTxs.filter((tx) => tx.date <= today), [allTxs, today]);

  // Spending by day can show this week or the whole year, not just this period,
  // so it gets the bills for everything it can show (so far), not just this period's.
  const chartTxs = useMemo(() => {
    const year = periodKey.slice(0, 4);
    const t = parseDateStr(today);
    const monday = new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7));
    const from = [`${year}-01-01`, range.from, toDateStr(monday)].sort()[0];
    const to = [`${year}-12-31`, range.to, today].sort().reverse()[0];
    return [...transactions, ...bills(from, to)].filter((tx) => tx.date <= today);
  }, [transactions, bills, periodKey, range, today]);

  const budget = useBudget(currentTxs, settings, periodKey);

  // How current the numbers are: the last day a statement covers. That's the
  // later of its newest transaction and its last settled row of any kind (a
  // top-up on the export's last day still shows the export reaches that day),
  // so the dashboard and the Statements page give the same date.
  const latestImported = useMemo(() => latestStatementDay(transactions, coverage), [transactions, coverage]);
  // Detected subscriptions expected before payday. Safe to spend holds them back,
  // and the "Upcoming bills" card lists exactly what Safe to spend holds back.
  // Stopped subscriptions aren't expected again, so nothing is held back for them.
  const subscriptions = useMemo(
    () => withoutHidden(detectSubscriptions(transactions), settings.excludedSubscriptions ?? []).filter((s) => !isStopped(s, latestImported)),
    [transactions, settings.excludedSubscriptions, latestImported]
  );
  // Spending by day leaves out charges that land on a fixed date (bills paid from
  // the account, subscriptions, stopped ones too): their weekday isn't a habit.
  const chartLeaveOut = useMemo(
    () => regularCharges(transactions, settings.recurringPayments, withoutHidden(detectSubscriptions(transactions), settings.excludedSubscriptions ?? [])),
    [transactions, settings.recurringPayments, settings.excludedSubscriptions]
  );
  const safeInfo = useMemo(() => {
    // One clock for the whole dashboard: the day from useToday.
    const now = parseDateStr(today);
    return computeSafeToSpend({
      transactions: allTxs,
      periodKey,
      paydayOfMonth,
      summary: budget.summary,
      now,
      payKnown: budget.payKnown,
      expectedCharges: expectedSubscriptionCharges(subscriptions, now, range.to),
    });
  }, [subscriptions, allTxs, periodKey, paydayOfMonth, budget, today, range.to]);

  // The period's transactions for the drill-down sheets, newest first.
  const { expenses, income, savings } = useMemo(() => {
    const out = { expenses: [] as Transaction[], income: [] as Transaction[], savings: [] as Transaction[] };
    for (const tx of currentTxs) {
      if (tx.excluded || !inRange(periodDate(tx), range)) continue;
      if (tx.type === "income") out.income.push(tx);
      // Money back for a purchase is listed with it (shown as +), so a panel's
      // rows add up to its total, which is net of refunds.
      if (tx.type === "expense" || tx.category !== "Uncategorized") {
        out.expenses.push(tx);
        if (tx.category === "Savings") out.savings.push(tx);
      }
    }
    for (const list of Object.values(out)) list.sort((a, b) => b.date.localeCompare(a.date));
    return out;
  }, [currentTxs, range]);

  // Stretches of this pay period no statement covers although money moved.
  const periodGaps = useMemo(
    () => (coverage?.gaps ?? []).filter((g) => g.from <= range.to && g.to >= range.from),
    [coverage, range]
  );

  const currentKey = getPeriodKey(today, paydayOfMonth);
  const timing: PeriodTiming = periodKey === currentKey ? "current" : periodKey < currentKey ? "past" : "future";
  const firstImported = useMemo(() => firstStatementDay(transactions, coverage?.from), [transactions, coverage]);
  const noStatement = hasNoStatement(timing, range, firstImported, latestImported);
  // Part of the period has no statement (it starts later or stops earlier): the figures miss that part.
  const partial = noStatement ? null : partialCoverage(range, firstImported, latestImported);

  // The bills the "Upcoming bills" card lists: what Safe to spend holds back in the
  // running period, and all the bills and expected charges of one that hasn't
  // started. Both come from the one definition, billsStillToCome.
  const upcoming = useMemo(
    () => (timing === "future" ? billsStillToCome(allTxs, subscriptions, range, today).billItems : safeInfo.billItems),
    [timing, allTxs, subscriptions, range, today, safeInfo.billItems]
  );
  // Bills still to come, by category — the circles count them as committed.
  const dueBy = billsByCategory(upcoming);
  const toSave = stillToSave(budget.budgetAllocations.savings, budget.summary.savings, dueBy.Savings);

  return {
    range,
    currentTxs,
    chartTxs,
    chartLeaveOut,
    budget,
    safeInfo,
    periodExpenseTxs: expenses,
    periodIncomeTxs: income,
    periodSavingsTxs: savings,
    latestImported,
    periodGaps,
    timing,
    noStatement,
    firstImported,
    partial,
    upcoming,
    dueBy,
    toSave,
    /** The headline: what can be spent, with what's still to save left out. */
    spend: spendable(safeInfo.applicable ? safeInfo.safe : roundMoney(budget.summary.income - dueBy.Needs - dueBy.Wants - dueBy.Savings), toSave),
    figures: cardFigures({ timing, noStatement, summary: budget.summary }),
    payday: nextPayday(periodKey, paydayOfMonth),
  };
}
