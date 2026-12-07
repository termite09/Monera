import type { Category, CategoryRule, CurrencyExchange, Settings, Transaction } from "@/types";
import { applyCategorizationRules } from "@/lib/categorizer";
import { isLeftOut } from "@/lib/dedup";
import { withEarlyPay } from "@/lib/earlyPay";
import { currencyCode, dominantCurrency } from "@/lib/format";

/**
 * The steps between "statements loaded" and "the figures on screen" that the
 * app's hooks run, kept here as plain functions so a test can run the very
 * same chain on made-up statements.
 */

/**
 * The pay the user has told us about: their usual pay (Basics), or, with none,
 * the smallest pay they set for a single period. A deposit of half that or more
 * is pay, never money back from a friend. One unusually small period (a half-pay
 * month) doesn't lower the bar for every other period.
 */
export function expectedPayOf(settings: Pick<Settings, "defaultIncome" | "monthlyBudgets">): number {
  const usual = settings.defaultIncome ?? 0;
  if (usual > 0) return usual;
  const amounts = Object.values(settings.monthlyBudgets ?? {}).map((b) => b.income ?? 0).filter((n) => n > 0);
  return amounts.length ? Math.min(...amounts) : 0;
}

/**
 * Applies rules and the user's own changes (category moves, leave-outs). Also
 * used for bills, which are made from Settings rather than loaded, so a bill
 * can be moved or left out for one period like any other transaction.
 */
export function userChangesApplier({ rules, overrides, excludedIds, settings, expectedPay }: {
  rules: CategoryRule[];
  overrides: Record<string, Category>;
  excludedIds: string[];
  settings: Pick<Settings, "savingsVaultKeywords" | "repaymentsReduceSpending" | "salaryKeywords" | "paydayOfMonth" | "notPayIds">;
  expectedPay: number;
}): (txs: Transaction[]) => Transaction[] {
  const excluded = new Set(excludedIds);
  return (txs) =>
    withEarlyPay(
      // Leave-outs are marked first, so a left-out purchase can't take a refund.
      applyCategorizationRules(txs.map((tx) => (isLeftOut(tx, excluded) ? { ...tx, excluded: true } : tx)), rules, overrides, {
        savingsKeywords: settings.savingsVaultKeywords,
        repaymentsReduceSpending: settings.repaymentsReduceSpending,
        salaryKeywords: settings.salaryKeywords,
        expectedPay,
        notPayIds: settings.notPayIds,
      }),
      { paydayOfMonth: settings.paydayOfMonth ?? 1, salaryKeywords: settings.salaryKeywords ?? [], expectedPay, notPayIds: settings.notPayIds }
    );
}

/**
 * Every total adds amounts together, so only one currency can count: the one
 * most statement rows are in (else `fallback`). The rest are left out
 * everywhere, with a note, never silently added as if they were it.
 */
export function inMainCurrency(txs: Transaction[], fallback: string) {
  const currency = dominantCurrency(txs) ?? fallback;
  const kept: Transaction[] = [];
  const codes = new Set<string>();
  for (const t of txs) {
    const code = currencyCode(t.currency);
    if (code === currency) kept.push(t);
    else codes.add(code);
  }
  const count = txs.length - kept.length;
  return {
    currency,
    transactions: count ? kept : txs,
    otherCurrency: count ? { count, codes: [...codes].sort() } : null,
  };
}

/**
 * Money exchanged out of `currency` between `range.from` and `range.to`
 * (inclusive), each exchange counted once though overlapping exports list it
 * again. Not spending, so it's shown as a note rather than added to anything.
 */
export function exchangedOut(exchanges: CurrencyExchange[], currency: string, range: { from: string; to: string }): number {
  const seen = new Set<string>();
  let total = 0;
  for (const e of exchanges) {
    const key = `${e.started}|${e.amount}|${e.currency}`;
    if (e.currency !== currency || e.date < range.from || e.date > range.to || seen.has(key)) continue;
    seen.add(key);
    total += e.amount;
  }
  return Math.round(total * 100) / 100;
}
