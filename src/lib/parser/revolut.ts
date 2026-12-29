import { Transaction, ParsedCSV, StatementCoverage, CurrencyExchange } from "@/types";
import { parseStatementDate } from "./dates";
import { splitCsvLine, csvLines, parseMoney } from "./csv";
import { occurrenceId } from "@/lib/utils";

// Only these transaction types are imported, plus every kind of refund ("Card
// Refund", "Rev Payment Refund"…). ATM is cash taken out, which is spending.
// A top-up counts only when it's a payment from someone's bank (see
// isBankPayment). Everything else (Interest, Exchange…)
// is ignored. Normalized by uppercasing and stripping spaces/underscores so
// both "Card payment" and "CARD_PAYMENT" match.
const ALLOWED_TYPES = new Set([
  "ATM",
  "CARDPAYMENT",
  "CARDREFUND",
  "CHARGE",
  "REVPAYMENT",
  "TRANSFER",
]);

// States meaning "this never actually happened": not imported, but they cancel
// a pending copy from an earlier export. Everything else (COMPLETED, PENDING)
// is imported since settlement can take days and we don't want to wait on it.
const EXCLUDED_STATES = new Set(["DECLINED", "FAILED", "REVERTED"]);

/**
 * Money sent to Revolut from an account at another bank: a "Topup" named
 * "Payment from …". A salary paid straight into Revolut arrives like this. A
 * top-up from a card or phone wallet ("Top-up by *1234") is the user moving
 * their own money, so it stays out. Named by who sent it, never guessed: a
 * top-up worded any other way is left out as before. The other languages are
 * those translate.ts reads.
 */
const BANK_PAYMENT = /^(?:payment from|pagamento da|pago de|płatność od)\s/i;
export const isBankPayment = (description: string) => BANK_PAYMENT.test(description.trim());

const cents = (n: number) => Math.round(n * 100) / 100;

function normalizeType(type: string): string {
  return type.toUpperCase().replace(/[\s_]/g, "");
}

/** True when the header row is a Revolut export's. */
export function isRevolutHeader(headers: string[]): boolean {
  const h = headers.map((x) => x.toLowerCase());
  return h.includes("type") && h.includes("product") && h.includes("state") && h.some((x) => x.includes("completed date"));
}

/** When a row settled, to the second, as text that sorts in time order ("2026-04-09 08:00:05"). */
function settledAt(date: string, raw: string): string {
  const t = raw.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  return t ? `${date} ${t[1].padStart(2, "0")}:${t[2]}:${t[3] ?? "00"}` : `${date} 00:00:00`;
}

interface Row {
  i: number;
  state: string;
  type: string;
  product: string;
  /** "Started Date" exactly as exported, to the second. */
  started: string;
  date: string;
  description: string;
  listed: number;
  amount: number;
  currency: string;
  cancelled: boolean;
  /** Sent in from an account at another bank (see isBankPayment). */
  fromBank: boolean;
}

export function parseRevolutCSV(csvContent: string): ParsedCSV {
  const lines = csvLines(csvContent);
  if (lines.length < 2) {
    return { transactions: [], errors: ["Empty or invalid CSV file"] };
  }

  const headers = splitCsvLine(lines[0]);
  const col = (name: string) => headers.indexOf(name);
  const typeIdx = col("Type");
  const productIdx = col("Product");
  const stateIdx = col("State");
  const dateIdx = col("Started Date");
  const descIdx = col("Description");
  const amountIdx = col("Amount");
  const feeIdx = col("Fee");
  const currencyIdx = col("Currency");
  const completedIdx = col("Completed Date");
  const balanceIdx = col("Balance");

  const errors: string[] = [];
  const rows: Row[] = [];
  // Every settled row of the main account moves its balance, top-ups included,
  // so coverage is read from all of them, not just the ones imported.
  const coverage = new Map<string, StatementCoverage>();
  const balanceEnds = new Map<string, { first: string; last: string }>();
  // Exchanges are neither spending nor income, so they aren't transactions; the
  // money moved out of a currency is listed apart so Monera can say it isn't counted.
  const exchanges: CurrencyExchange[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = splitCsvLine(lines[i]);
    if (values.length < headers.length) continue;
    // Quote characters are dropped from values, as they always have been: ids are
    // built from the description, so keeping them would orphan saved overrides.
    const field = (idx: number) => (idx >= 0 ? (values[idx] ?? "").replace(/"/g, "") : "");

    const state = field(stateIdx).toUpperCase();
    const product = field(productIdx);
    const completed = parseStatementDate(field(completedIdx));
    const balance = parseMoney(field(balanceIdx));
    if (state === "COMPLETED" && (product === "Current" || productIdx < 0) && completed && !isNaN(balance)) {
      const currency = field(currencyIdx) || "EUR";
      const moved = (parseMoney(field(amountIdx)) || 0) - (parseMoney(field(feeIdx)) || 0);
      const opening = cents(balance - moved);
      const at = settledAt(completed, field(completedIdx));
      const seen = coverage.get(currency);
      const ends = balanceEnds.get(currency);
      if (!seen || !ends) {
        coverage.set(currency, { currency, from: completed, to: completed, openingBalance: opening, closingBalance: balance });
        balanceEnds.set(currency, { first: at, last: at });
      } else {
        if (completed < seen.from) seen.from = completed;
        if (completed > seen.to) seen.to = completed;
        // The balances at each end come from the first and last rows to settle,
        // whatever order the file lists them in. Rows settling at the same moment
        // keep file order: the first listed opens, the last listed closes.
        if (at < ends.first) { ends.first = at; seen.openingBalance = opening; }
        if (at >= ends.last) { ends.last = at; seen.closingBalance = balance; }
      }
    }

    const type = normalizeType(field(typeIdx));
    if (type === "EXCHANGE" && state === "COMPLETED" && (product === "Current" || productIdx < 0)) {
      const started = field(dateIdx).trim();
      const date = parseStatementDate(started);
      const listed = parseMoney(field(amountIdx));
      if (date && listed < 0) exchanges.push({ started, date, amount: cents(-listed), currency: field(currencyIdx) || "EUR" });
    }
    const description = field(descIdx) || "Unknown";
    const fromBank = type === "TOPUP" && isBankPayment(description);
    if (!ALLOWED_TYPES.has(type) && !type.endsWith("REFUND") && !fromBank) continue;
    // Declined, failed or reverted: never happened, but kept to cancel a pending
    // copy of the same payment imported from an earlier export.
    const cancelled = EXCLUDED_STATES.has(state);

    const started = field(dateIdx).trim();
    const date = parseStatementDate(started);
    if (!date) {
      if (!cancelled) errors.push(`Row ${i}: Could not parse date "${started}"`);
      continue;
    }

    const rawAmount = field(amountIdx);
    if (!rawAmount) continue;
    const listed = parseMoney(rawAmount);
    if (isNaN(listed)) {
      if (!cancelled) errors.push(`Row ${i}: Could not parse amount "${rawAmount}"`);
      continue;
    }
    // A fee is a cost on top of the amount: the Metal plan fee is "0.00" with
    // 18.99 in the Fee column.
    const fee = parseMoney(field(feeIdx));
    const amount = Math.round((listed - (isNaN(fee) ? 0 : fee)) * 100) / 100;
    if (amount === 0) continue;

    rows.push({
      i, state, type, product, started, date,
      description, listed, amount, currency: field(currencyIdx) || "EUR", cancelled, fromBank,
    });
  }

  // A move between the main account and a savings vault appears twice: once on
  // each side, at the same second, for opposite amounts. Found by that pairing,
  // not by the vault's name, so any vault works. The vault's side is always
  // dropped. Money into a vault counts as Savings; money back out is kept as
  // Savings coming back, so it takes that much off what was saved (never below
  // zero) instead of counting as income.
  const dropped = new Set<Row>();
  const savingsMoves = new Set<Row>();
  const withdrawals = new Set<Row>();
  for (const vault of rows) {
    if (vault.cancelled || vault.type !== "TRANSFER" || !vault.product || vault.product === "Current") continue;
    const main = rows.find((m) =>
      !m.cancelled && m.type === "TRANSFER" && m.product === "Current" && m.started === vault.started &&
      m.currency === vault.currency && m.amount === -vault.amount && !savingsMoves.has(m) && !withdrawals.has(m)
    );
    if (!main) continue;
    dropped.add(vault);
    (main.amount < 0 ? savingsMoves : withdrawals).add(main);
  }

  const transactions: Transaction[] = [];
  const cancelled: string[] = [];
  // Counts identical keys within this file so repeat purchases stay distinct.
  const counts = new Map<string, number>();
  const matchCounts = new Map<string, number>();

  const add = (r: Row) => {
    // One payment across overlapping exports: its start time, account, currency
    // and direction. Not its amount or name, which can change between a pending
    // row and the settled one (a fuel pre-authorisation, a renamed shop).
    // Kept as readable text, not hashed: a hash collision would merge two real payments.
    const baseKey = `${r.started}|${r.product}|${r.currency}|${r.amount < 0 ? "out" : "in"}`;
    const repeat = matchCounts.get(baseKey) ?? 0;
    matchCounts.set(baseKey, repeat + 1);
    const matchKey = repeat === 0 ? baseKey : `${baseKey}#${repeat}`;
    if (r.cancelled) {
      cancelled.push(matchKey);
      return;
    }
    // The id keeps its original recipe (listed amount included), so category
    // changes and leave-outs already saved against it still apply.
    const dedupKey = `${r.date}|${r.description}|${r.listed}|${r.currency}`;
    const withdrawal = withdrawals.has(r);
    transactions.push({
      id: occurrenceId(dedupKey, counts),
      date: r.date,
      description: r.description,
      amount: Math.abs(r.amount),
      type: r.amount < 0 ? "expense" : "income",
      currency: r.currency,
      // Money back out of a vault is Savings, set here so no rule or pay check
      // can take it for income. Moving it still works like any other row.
      category: withdrawal ? "Savings" : "Uncategorized",
      source: "statement",
      categorySource: withdrawal ? "manual" : "auto",
      excluded: false,
      matchKey,
      ...(r.state === "PENDING" && { pending: true }),
      ...(r.type.endsWith("REFUND") && r.amount > 0 && { refund: true }),
      ...((savingsMoves.has(r) || withdrawal) && { savingsMove: true }),
      ...(r.fromBank && { fromBank: true }),
    });
  };

  for (const r of rows) if (!dropped.has(r) && !withdrawals.has(r) && !r.fromBank) add(r);
  // Money back out of a vault was once dropped, and payments from another bank
  // after it, so they get their ids and match keys last, in that order: no row
  // that had an id before can lose it to one of these.
  for (const r of rows) if (withdrawals.has(r)) add(r);
  for (const r of rows) if (r.fromBank) add(r);

  return { transactions, errors, cancelled, coverage: [...coverage.values()], exchanges };
}
