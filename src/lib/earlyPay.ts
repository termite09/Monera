import type { Transaction } from "@/types";
import { getPeriodKey, getPeriodRange, MS_PER_DAY, parseDateStr, toDateStr } from "@/lib/periods";

/**
 * Pay that lands up to this many days before payday (a weekend, a bank holiday,
 * "last working day") still pays for the period that starts on payday.
 */
export const EARLY_PAY_DAYS = 5;

/**
 * The keyword saved when the user confirms a deposit is their pay: its
 * description in lower case, without words that hold digits (a payroll
 * reference or month that changes every time would stop it matching next
 * month). "Salary NORTHWIND REF 20260523" → "salary northwind ref".
 */
export function payKeywordFor(description: string): string {
  const words = description.replace(/•/g, "").toLowerCase().split(/\s+/).filter(Boolean);
  const steady = words.filter((w) => !/\d/.test(w));
  // Only generic words left ("transfer from 44213378" → "transfer from") would
  // match every transfer, so keep the whole description then.
  const telling = steady.some((w) => w.replace(/[^\p{L}]/gu, "").length >= 3 && !GENERIC_WORDS.has(w));
  return (telling ? steady : words).join(" ");
}

/** Words in many deposits' descriptions that say nothing about who paid. */
const GENERIC_WORDS = new Set(["transfer", "from", "payment", "sepa", "incoming", "received", "credit", "bank", "the", "and", "for", "ref", "reference"]);

/** A deposit matching one of the user's pay keywords (case-insensitive, partial). */
export function matchesPayKeyword(tx: Pick<Transaction, "description">, keywords: string[]): boolean {
  const desc = tx.description.toLowerCase();
  return keywords.some((k) => k.trim() !== "" && desc.includes(k.toLowerCase()));
}

/**
 * Marks pay that arrived just before payday with the payday it counts from
 * (`countsFrom`), so it pays for the period it's meant for, not the one ending.
 * It's pay by the same rule as the budget's: with pay keywords set, only a
 * deposit matching one; with none, one at least half the pay the user told us
 * about. With neither, nothing can be told apart, so nothing moves.
 * Only statement deposits move: typed-in entries keep the date they were given.
 */
export function withEarlyPay(
  txs: Transaction[],
  { paydayOfMonth, salaryKeywords, expectedPay }: { paydayOfMonth: number; salaryKeywords: string[]; expectedPay: number }
): Transaction[] {
  const hasKeywords = salaryKeywords.some((k) => k.trim() !== "");
  if (!hasKeywords && expectedPay <= 0) return txs;
  return txs.map((tx) => {
    if (tx.source !== "statement" || tx.type !== "income" || tx.category !== "Uncategorized" || tx.excluded) return tx;
    const isPay = hasKeywords ? matchesPayKeyword(tx, salaryKeywords) : tx.amount >= expectedPay * 0.5;
    if (!isPay) return tx;
    const { to } = getPeriodRange(getPeriodKey(tx.date, paydayOfMonth), paydayOfMonth);
    const payday = parseDateStr(to);
    payday.setDate(payday.getDate() + 1);
    const daysBefore = Math.round((payday.getTime() - parseDateStr(tx.date).getTime()) / MS_PER_DAY);
    return daysBefore <= EARLY_PAY_DAYS ? { ...tx, countsFrom: toDateStr(payday) } : tx;
  });
}

/** The date that places a transaction in a pay period: the payday early pay counts from, else its own date. */
export function periodDate(tx: Pick<Transaction, "date" | "countsFrom">): string {
  return tx.countsFrom ?? tx.date;
}
