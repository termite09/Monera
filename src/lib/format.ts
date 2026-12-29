/** Money, dates and periods as people read them. */

import { getPeriodBounds, parseDateStr, toDateStr } from "@/lib/periods";

const CURRENCY_SYMBOLS: Record<string, string> = { EUR: "€", GBP: "£", USD: "$" };
const SYMBOL_CODES: Record<string, string> = { "€": "EUR", "£": "GBP", "$": "USD" };

/** Turns an ISO code ("GBP") into its symbol ("£"); symbols pass through unchanged. */
export function currencySymbol(currency: string): string {
  if (CURRENCY_SYMBOLS[currency]) return CURRENCY_SYMBOLS[currency];
  return /^[A-Z]{3}$/.test(currency) ? `${currency} ` : currency;
}

/** Turns a symbol ("€") into its ISO code ("EUR"); codes pass through unchanged. */
export function currencyCode(currency: string): string {
  return SYMBOL_CODES[currency.trim()] ?? currency;
}

// The currency every amount is shown in. Set by AppDataProvider from the user's
// statements, so formatCurrency() call sites don't each need it threaded through.
// Only ever changed in the browser, so the server's copy can't leak between users.
let displayCurrency = "€";

export function setDisplayCurrency(currency: string): void {
  if (typeof window === "undefined") return;
  displayCurrency = currencySymbol(currency);
}

export function getDisplayCurrency(): string {
  return displayCurrency;
}

/** The most common currency across imported statement rows, or null if none. */
export function dominantCurrency(transactions: { currency: string; source: string }[]): string | null {
  const counts = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.source === "recurring" || !tx.currency) continue;
    const code = currencyCode(tx.currency);
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [c, n] of counts) if (n > bestCount) { best = c; bestCount = n; }
  return best;
}

// Building an Intl formatter is the expensive part of formatting, so each one
// is created once and reused for every amount and date on screen.
const moneyFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dayMonthFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dayMonthYearFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const monthYearShortFormat = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });
const monthYearLongFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });
const monthShortFormat = new Intl.DateTimeFormat("en-GB", { month: "short" });
const weekdayShortFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short" });
const longDateFormat = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });

/**
 * "€1,234.50". Negative amounts read "−€45.00", with a true minus sign (U+2212)
 * before the symbol, never "€-45.00". Anything that rounds to zero has no sign.
 */
export function formatCurrency(amount: number, currency?: string): string {
  const symbol = currency ? currencySymbol(currency) : displayCurrency;
  const digits = moneyFormat.format(Math.abs(amount));
  const negative = amount < 0 && digits !== moneyFormat.format(0);
  return `${negative ? "\u2212" : ""}${symbol}${digits}`;
}

// en-GB abbreviates September as "Sept"; every other month is three letters.
// One style everywhere: "7 Sep", "24 Sep – 23 Oct", "7 Sep 2025".
const evenMonth = (s: string) => s.replace("Sept", "Sep");

export function formatDate(dateStr: string): string {
  // Full ISO timestamps (e.g. Drive's createdTime) already carry a zone, so only
  // date-only strings are pinned to local midnight.
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
  return evenMonth(dayMonthYearFormat.format(isDateOnly ? parseDateStr(dateStr) : new Date(dateStr)));
}

/** "7 Sep" */
export function formatShortDate(dateStr: string): string {
  return evenMonth(dayMonthFormat.format(parseDateStr(dateStr)));
}

/** "Sep 2025" (short) or "September 2025" (long) for a "YYYY-MM" key. */
export function formatMonthYear(monthKey: string, style: "short" | "long" = "short"): string {
  const [y, m] = monthKey.split("-").map(Number);
  const date = new Date(y, m - 1, 1);
  return style === "long" ? monthYearLongFormat.format(date) : evenMonth(monthYearShortFormat.format(date));
}

/** "14 Sep – 19 Sep", or "14 Sep" for a single day. */
export function formatDateRange(from: string, to: string): string {
  return from === to ? formatShortDate(from) : `${formatShortDate(from)} – ${formatShortDate(to)}`;
}

/** "Sep" */
export function formatMonthShort(dateStr: string): string {
  return evenMonth(monthShortFormat.format(parseDateStr(dateStr)));
}

/** "Mon 7 Sep" */
export function formatWeekdayDate(dateStr: string): string {
  return `${weekdayShortFormat.format(parseDateStr(dateStr))} ${formatShortDate(dateStr)}`;
}

/** "Monday 7 September" */
export function formatLongDate(date: Date): string {
  return longDateFormat.format(date);
}

/**
 * "September 2025" with payday on the 1st, otherwise "24 Sep – 23 Oct".
 * `today` ("YYYY-MM-DD", the app's one clock) decides which year needs no label.
 */
export function getPeriodLabel(periodKey: string, paydayOfMonth = 1, today?: string): string {
  if (paydayOfMonth <= 1) return formatMonthYear(periodKey, "long");
  const { start, end } = getPeriodBounds(periodKey, paydayOfMonth);
  const fmt = (d: Date) => formatShortDate(toDateStr(d));
  // Add the year only when it isn't this year, so stepping back across January
  // stays unambiguous without cluttering the everyday label.
  if (start.getFullYear() !== end.getFullYear()) {
    return `${fmt(start)} ${start.getFullYear()} – ${fmt(end)} ${end.getFullYear()}`;
  }
  const thisYear = today ? Number(today.slice(0, 4)) : new Date().getFullYear();
  const yearSuffix = end.getFullYear() === thisYear ? "" : ` ${end.getFullYear()}`;
  return `${fmt(start)} – ${fmt(end)}${yearSuffix}`;
}

/** Short capitals that are real abbreviations, kept as written. */
// Two-letter codes with a Y (Cyprus, Cayman, New York, Paraguay) read as having
// a vowel, so they're listed; ones that are also words ("BY", "MY") are not.
const KEEP_CAPS = new Set(["AB", "AG", "AS", "ATM", "BNP", "BV", "CY", "KY", "NY", "PY", "EU", "EUR", "GBP", "HSBC", "IBAN", "ING", "LLC", "NV", "OY", "PLC", "SA", "SEPA", "UAB", "UK", "US", "USD"]);
/** Small joining words, written in lower case inside a name ("Bank of Cyprus", "Cafe de la Paix"). */
const CONNECTORS = new Set(["AND", "AT", "DA", "DE", "DEL", "DELLA", "DEN", "DER", "DES", "DI", "DU", "EL", "ET", "FOR", "IN", "LA", "LE", "LES", "OF", "ON", "THE", "TO", "UND", "VAN", "VON"]);
/** Plain words with no vowel that aren't abbreviations: "Mr", "Dr", "St", "Ltd". */
const VOWELLESS_WORDS = new Set(["DR", "JR", "LTD", "MR", "MRS", "MS", "MT", "SR", "ST"]);

/**
 * One capitalised word inside a name in capitals: an abbreviation stays as
 * written (a known one, a single letter, or Latin letters with no vowel, such
 * as "DHL" or "BP"); a joining word after the first reads in lower case;
 * anything else reads in title case.
 */
function softenWord(word: string, first: boolean): string {
  if (KEEP_CAPS.has(word) || word.length === 1) return word;
  if (/^[A-Z]+$/.test(word) && !/[AEIOUY]/.test(word) && !VOWELLESS_WORDS.has(word)) return word;
  if (!first && CONNECTORS.has(word)) return word.toLowerCase();
  return word[0] + word.slice(1).toLowerCase();
}

/**
 * Names written all in capitals by the bank ("Transfer to ANDREAS NEOPHITOU",
 * "BANK OF CYPRUS") read in title case: only runs of capitalised words with at
 * least two of two letters or more, so a single brand ("ACME") stays as
 * written. A single letter can sit inside a run ("MR J SMITH"). Display only:
 * matching uses matchingKey, which never depends on this.
 */
function softenCapitals(text: string): string {
  return text.replace(/(?<!\p{L})\p{Lu}+(?:\s+\p{Lu}+)+(?!\p{L})/gu, (run) => {
    const words = run.match(/\p{Lu}+/gu) ?? [];
    if (words.filter((w) => w.length >= 2).length < 2) return run;
    let index = 0;
    return run.replace(/\p{Lu}+/gu, (word) => softenWord(word, index++ === 0));
  });
}

/** The name as shown: no "•", single spaces, and names in capitals in title case. */
export function cleanDescription(description: string): string {
  return softenCapitals(description.replace(/•/g, "").replace(/\s+/g, " ").trim());
}

/** How Revolut words money sent by someone, in the languages Monera reads. */
const SENT_BY = /^(?:(?:payment|transfer) from|pagamento da|pago de|transferencia de|płatność od)\s+(?=\S)/i;

/** Who sent money, for "€2,000.00 from Acme Ltd": the name as shown, without "Payment from". */
export function senderName(description: string): string {
  return cleanDescription(cleanDescription(description).replace(SENT_BY, ""));
}

/**
 * The capitals step cleanDescription had on 8 Dec 2026, frozen here for
 * matchingKey only. It changes nothing but letter case, so after lower-casing
 * it matters only for Greek capital sigma, whose lower-case form depends on
 * the letters around it. Kept so no saved rule matches differently.
 */
function frozenCapitals(text: string): string {
  return text.replace(/(?<!\p{L})\p{Lu}{2,}(?:\s+\p{Lu}{2,})+(?!\p{L})/gu, (run) =>
    run.replace(/\p{Lu}+/gu, (word) => (word.length < 3 || FROZEN_KEEP_CAPS.has(word) ? word : word[0] + word.slice(1).toLowerCase()))
  );
}
const FROZEN_KEEP_CAPS = new Set(["ATM", "BNP", "EUR", "GBP", "HSBC", "IBAN", "ING", "SEPA", "UAB", "USD"]);

/**
 * The text rules are matched on: the name with no "•", single spaces, in lower
 * case. Separate from cleanDescription, so a change to how names are shown can
 * never change which rules match a transaction.
 */
export function matchingKey(description: string): string {
  return frozenCapitals(description.replace(/•/g, "").replace(/\s+/g, " ").trim()).toLowerCase();
}

export function ordinal(n: number): string {
  if (n % 10 === 1 && n !== 11) return `${n}st`;
  if (n % 10 === 2 && n !== 12) return `${n}nd`;
  if (n % 10 === 3 && n !== 13) return `${n}rd`;
  return `${n}th`;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "1 Nov – 29 Nov 2026", "24 Dec 2025 – 31 Jan 2026", or "5 Mar 2026": a span that stands alone, so it names the year. */
export function formatDateSpan(from: string, to: string): string {
  if (from === to) return formatDate(to);
  return from.slice(0, 4) === to.slice(0, 4) ? `${formatShortDate(from)} – ${formatDate(to)}` : `${formatDate(from)} – ${formatDate(to)}`;
}

/** "7 Sep – 19 Oct" when both days are in `today`'s year; otherwise as formatDateSpan, naming the year. */
export function formatSpanThisYear(from: string, to: string, today: string): string {
  const year = today.slice(0, 4);
  return from.slice(0, 4) === year && to.slice(0, 4) === year ? `${formatShortDate(from)} – ${formatShortDate(to)}` : formatDateSpan(from, to);
}

/** A span that stands alone, naming the year; one month's days read "1–6 Dec 2026" (else as formatDateSpan). */
export function formatDaySpan(from: string, to: string): string {
  if (from !== to && from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${formatDate(to)}`;
  return formatDateSpan(from, to);
}
