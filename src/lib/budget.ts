import { Transaction, Settings, PeriodSummary } from "@/types";
import { getPeriodRange, inRange, MS_PER_DAY, paydayIn, parseDateStr, toDateStr } from "@/lib/periods";
import { newestStatementRow } from "@/lib/coverage";
import { EARLY_PAY_DAYS, isDeclinedPay, matchesPayKeyword, periodDate } from "@/lib/earlyPay";
import { roundMoney } from "@/lib/utils";
import { getPeriodSpend, paidBackBeyond } from "@/lib/finance";

const matchesKeyword = matchesPayKeyword;

/**
 * Which of the period's deposits are the user's pay.
 *  1. Deposits matching a saved salary keyword (several employers all count).
 *  2. Otherwise, when we know roughly what they earn, the largest deposit that's
 *     at least half of it — so typing your pay AND importing the statement that
 *     contains it never counts it twice.
 *  3. Otherwise, with no expected pay, the largest deposit (labelling only — all
 *     deposits count as income either way).
 */
function findSalaryTxs(incomeTxs: Transaction[], keywords: string[], expectedPay: number): Transaction[] {
  const byKeyword = incomeTxs.filter((t) => matchesKeyword(t, keywords));
  if (byKeyword.length > 0) return byKeyword;
  const largestFirst = [...incomeTxs].sort((a, b) => b.amount - a.amount);
  if (expectedPay > 0) {
    const likely = largestFirst.find((t) => t.amount >= expectedPay * 0.5);
    return likely ? [likely] : [];
  }
  return largestFirst.slice(0, 1);
}

/** How far back from a statement's last day setup looks for pay: a full month and a few days. */
const PAY_LOOKBACK_DAYS = 35;

/**
 * The deposit most likely to be the user's pay, for setup to ask "Is this your
 * pay?": the largest money-in from a statement in the last 35 days it covers.
 * Looking back a whole month, not just the newest pay period, keeps pay that
 * arrived a day or two early (weekends, bank holidays) in view when a small
 * transfer lands after payday. Refunds don't count (they carry the category of
 * what they refund), and neither do entries typed in by hand or regular bills.
 */
export function findPayCandidate(transactions: Transaction[]): Transaction | null {
  const lastDay = newestStatementRow(transactions);
  if (!lastDay) return null;
  const fromStatements = transactions.filter((t) => t.source === "statement");
  const start = parseDateStr(lastDay);
  start.setDate(start.getDate() - PAY_LOOKBACK_DAYS);
  const window = { from: toDateStr(start), to: lastDay };
  const deposits = fromStatements.filter(
    (t) => !t.excluded && t.type === "income" && t.category === "Uncategorized" && inRange(t.date, window)
  );
  return deposits.reduce<Transaction | null>((best, t) => (!best || t.amount > best.amount ? t : best), null);
}

/** Pay this many days after payday is just late, not a sign of a different payday. */
const LATE_PAY_DAYS = 3;

/**
 * The day to offer as payday when pay arrived on `payDate`, or null when it
 * fits the payday given: up to EARLY_PAY_DAYS before it (weekends, "last
 * working day") or LATE_PAY_DAYS after. Measured between real dates, so pay
 * on 30 June for a payday on the 1st, or on 1 July for one on the 31st, fits.
 */
export function suggestedPayday(payDate: string, paydayOfMonth: number): number | null {
  const paid = parseDateStr(payDate);
  const fits = [-1, 0, 1].some((step) => {
    const month = new Date(paid.getFullYear(), paid.getMonth() + step, 1);
    const payday = new Date(month.getFullYear(), month.getMonth(), paydayIn(month.getFullYear(), month.getMonth(), paydayOfMonth));
    const daysAfter = Math.round((paid.getTime() - payday.getTime()) / MS_PER_DAY);
    return daysAfter >= -EARLY_PAY_DAYS && daysAfter <= LATE_PAY_DAYS;
  });
  return fits ? null : paid.getDate();
}

/** Income, spending and budget allocations for one pay period. */
export function computeBudget(transactions: Transaction[], settings: Settings, periodKey: string) {
  const { paydayOfMonth } = settings;
  const range = getPeriodRange(periodKey, paydayOfMonth);

  // Money in this period. Refunds are income tagged to a spending category and are
  // already netted against that category's spend, so they are not income too.
  const periodIncomeTxs = transactions.filter(
    (tx) => !tx.excluded && tx.type === "income" && tx.category === "Uncategorized" && inRange(periodDate(tx), range)
  );

  const periodBudget = settings.monthlyBudgets[periodKey];
  const budgetRule = periodBudget?.budgetRule ?? settings.defaultBudgetRule;
  const configuredIncome = periodBudget?.income ?? 0;
  const defaultIncome = settings.defaultIncome ?? 0;

  // Expected pay: per-period override > standing default > 0. This is what the
  // user told us they earn — a stand-in until the real deposit shows up.
  const salaryBasis = configuredIncome > 0 ? configuredIncome : Math.max(0, defaultIncome);

  const detectedIncome = roundMoney(periodIncomeTxs.reduce((s, t) => s + t.amount, 0));
  // A deposit the user said isn't pay is never taken for pay (it still counts as income).
  const notPay = new Set(settings.notPayIds ?? []);
  const payCandidates = periodIncomeTxs.filter((t) => !isDeclinedPay(t, notPay));
  const salaryTxs = findSalaryTxs(payCandidates, settings.salaryKeywords, salaryBasis);
  const detectedSalary = roundMoney(salaryTxs.reduce((s, t) => s + t.amount, 0));

  // What friends paid back beyond what was spent is money in too.
  const paidBackExtra = paidBackBeyond(transactions.filter((tx) => inRange(tx.date, range)));
  // Everything that isn't pay: gifts, something sold, freelance...
  const additionalIncome = roundMoney(detectedIncome - detectedSalary + paidBackExtra);

  // Pay is counted once: the real deposit when the statement has it, otherwise
  // the expected amount. Other income always adds on top.
  const salaryFromStatement = detectedSalary > 0;
  const salaryUsed = salaryFromStatement ? detectedSalary : salaryBasis;
  const income = roundMoney(salaryUsed + additionalIncome);

  // Single source of truth for period spend / refund-netting — shared with
  // Insights so the two can never show different totals.
  const { byCategory, total } = getPeriodSpend(transactions, periodKey, paydayOfMonth);

  const summary: PeriodSummary = {
    income,
    totalExpenses: total,
    needs: byCategory.Needs,
    wants: byCategory.Wants,
    savings: byCategory.Savings,
    remaining: roundMoney(income - total),
  };

  // Split from pay only, so the plan stays the same when a friend sends money or
  // something is carried over. That money is extra: in the total, in no budget.
  const budgetAllocations = {
    needs: roundMoney((salaryUsed * budgetRule.needs) / 100),
    wants: roundMoney((salaryUsed * budgetRule.wants) / 100),
    savings: roundMoney((salaryUsed * budgetRule.savings) / 100),
  };

  return {
    summary,
    /** Spending not sorted into a category yet — counted against Wants on screen. */
    uncategorizedExpense: byCategory.Uncategorized,
    budgetAllocations,
    budgetRule,
    incomeIsDetected: detectedIncome > 0,
    salaryBasis,
    additionalIncome,
    /** The part of additionalIncome that friends paid back beyond what was spent. */
    paidBackExtra,
    salaryUsed,
    salaryFromStatement,
    salaryTxIds: salaryTxs.map((t) => t.id),
    /**
     * Whether the user's pay is known: they entered it, or a deposit matches a
     * saved pay keyword. Without either, the largest deposit is only a guess
     * (it could be €20 from a friend), so Safe to spend isn't worked out from it.
     */
    payKnown: salaryBasis > 0 || salaryTxs.some((t) => matchesKeyword(t, settings.salaryKeywords)),
    /** The deposit we took to be pay, when it wasn't matched by a saved keyword — worth confirming. */
    unconfirmedSalaryTx:
      salaryFromStatement && !salaryTxs.some((t) => matchesKeyword(t, settings.salaryKeywords))
        ? salaryTxs[0]
        : null,
  };
}

export type Budget = ReturnType<typeof computeBudget>;
