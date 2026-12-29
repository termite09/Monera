import type { Transaction } from "@/types";
import { getPeriodKey, getPeriodRange, MS_PER_DAY, parseDateStr, toDateStr } from "@/lib/periods";

/**
 * Pay that lands up to this many days before payday (a weekend, a bank holiday,
 * "last working day") still pays for the period that starts on payday.
 */
export const EARLY_PAY_DAYS = 5;

/**
 * The keyword saved when the user confirms a deposit is their pay: its
 * description in lower case, without the parts that change every month (words
 * holding digits, month names), wherever they are. "ACME 05/2026 SALARY" →
 * "acme salary"; "Salary May Northwind" → "salary northwind".
 */
export function payKeywordFor(description: string): string {
  const words = description.replace(/•/g, "").toLowerCase().split(/\s+/).filter(Boolean);
  const steady = words.filter((w) => !/\d/.test(w) && !MONTHS.has(w.replace(/[^\p{L}]/gu, "")));
  // Only generic words left ("transfer from 44213378" → "transfer from") would
  // match every transfer, so keep the whole description then.
  const telling = steady.some((w) => w.replace(/[^\p{L}]/gu, "").length >= 3 && !GENERIC_WORDS.has(w));
  return (telling ? steady : words).join(" ");
}

const MONTHS = new Set([
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
]);

/** Words in many deposits' descriptions that say nothing about who paid. */
const GENERIC_WORDS = new Set(["transfer", "from", "payment", "sepa", "incoming", "received", "credit", "bank", "the", "and", "for", "ref", "reference",
  // The same, as Revolut words them in the other languages Monera reads.
  "pagamento", "pago", "płatność", "transferencia", "trasferimento", "bonifico", "przelew"]);

/**
 * A deposit matching one of the user's pay keywords (case-insensitive): the
 * keyword appears in the description, or each of its words does, in order, so
 * a reference that changes between them doesn't stop it matching
 * ("acme salary" matches "ACME 06/2026 SALARY").
 */
export function matchesPayKeyword(tx: Pick<Transaction, "description">, keywords: string[]): boolean {
  const desc = tx.description.toLowerCase();
  return keywords.some((k) => {
    const keyword = k.trim().toLowerCase();
    if (!keyword) return false;
    if (desc.includes(keyword)) return true;
    const words = keyword.split(/\s+/);
    if (words.length < 2) return false;
    let from = 0;
    for (const w of words) {
      const at = desc.indexOf(w, from);
      if (at < 0) return false;
      from = at + w.length;
    }
    return true;
  });
}

/**
 * True when the user said this deposit isn't their pay ("Is this your pay?" →
 * No), under its id or one it had in another export.
 */
export function isDeclinedPay(tx: Pick<Transaction, "id" | "aliases">, notPay: ReadonlySet<string>): boolean {
  return notPay.size > 0 && (notPay.has(tx.id) || (tx.aliases ?? []).some((a) => notPay.has(a)));
}

/** What tells pay apart: the user's pay keywords, the pay they told us about, and deposits they said aren't pay. */
export interface PayRule {
  salaryKeywords?: string[];
  /** The pay the user expects each period, or 0 when unknown. */
  expectedPay?: number;
  notPayIds?: string[];
}

/**
 * Pay, by the one rule early pay and the budget share: never a deposit the
 * user said isn't pay; with pay keywords set, a deposit matching one; with
 * none, one at least half the pay the user told us about. With neither,
 * nothing can be told apart, so nothing is pay by this rule.
 */
export function isPay(tx: Transaction, { salaryKeywords = [], expectedPay = 0 }: PayRule, notPay: ReadonlySet<string>): boolean {
  if (tx.type !== "income" || tx.refund || isDeclinedPay(tx, notPay)) return false;
  const hasKeywords = salaryKeywords.some((k) => k.trim() !== "");
  return hasKeywords ? matchesPayKeyword(tx, salaryKeywords) : expectedPay > 0 && tx.amount >= expectedPay * 0.5;
}

/**
 * Marks pay that arrived just before payday with the payday it counts from
 * (`countsFrom`), so it pays for the period it's meant for, not the one ending.
 * Pay is told apart by isPay, so a deposit the user said isn't pay never moves.
 * Only statement deposits move: typed-in entries keep the date they were given.
 */
export function withEarlyPay(txs: Transaction[], { paydayOfMonth, ...rule }: PayRule & { paydayOfMonth: number }): Transaction[] {
  const hasKeywords = (rule.salaryKeywords ?? []).some((k) => k.trim() !== "");
  if (!hasKeywords && !((rule.expectedPay ?? 0) > 0)) return txs;
  const notPay = new Set(rule.notPayIds ?? []);
  return txs.map((tx) => {
    if (tx.source !== "statement" || tx.type !== "income" || tx.category !== "Uncategorized" || tx.excluded) return tx;
    if (!isPay(tx, rule, notPay)) return tx;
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
