import { Transaction, ParsedCSV } from "@/types";
import { parseRevolutCSV, isRevolutHeader } from "./revolut";
import { detectDateOrder, parseStatementDate } from "./dates";
import { splitCsvLine, csvLines, parseMoney } from "./csv";
import { occurrenceId } from "@/lib/utils";

// Find the first header index whose name contains any of the candidates
// (and none of `unless`, so "value" never picks up a "Value Date" column).
function findCol(headers: string[], candidates: string[], unless: string[] = []): number {
  for (const cand of candidates) {
    const idx = headers.findIndex((h) => h.includes(cand) && !unless.some((u) => h.includes(u)));
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * The currency of a file with no currency column: a code in the amount column's
 * heading ("Amount (GBP)"), else a symbol in its values (£, $, €), else EUR.
 */
function currencyOf(amountHeader: string, amounts: string[]): string {
  const code = amountHeader.match(/\b(eur|gbp|usd|chf|pln|sek|nok|dkk|czk|huf|ron|bgn)\b/i)?.[1];
  if (code) return code.toUpperCase();
  const symbols: Record<string, string> = { "£": "GBP", "$": "USD", "€": "EUR" };
  for (const a of amounts) for (const [sym, iso] of Object.entries(symbols)) if (a.includes(sym)) return iso;
  return "EUR";
}

/**
 * Generic CSV parser for non-Revolut exports. Auto-detects the date,
 * description and amount columns (or separate debit/credit columns) by header
 * name. Negative amounts (or debit column) are expenses, positives are income.
 */
function parseGenericCSV(lines: string[]): ParsedCSV {
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());

  const dateIdx = findCol(headers, ["completed date", "transaction date", "date posted", "posted", "date"]);
  const descIdx = findCol(headers, ["description", "name", "details", "merchant", "payee", "narrative", "reference", "memo"]);
  const amountIdx = findCol(headers, ["amount", "value"], ["date"]);
  const debitIdx = findCol(headers, ["debit", "paid out", "money out", "withdrawal"]);
  const creditIdx = findCol(headers, ["credit", "paid in", "money in", "deposit"]);
  const currencyIdx = findCol(headers, ["currency"]);

  const errors: string[] = [];
  if (dateIdx < 0) errors.push("Could not find a date column");
  if (amountIdx < 0 && debitIdx < 0 && creditIdx < 0) errors.push("Could not find an amount column");
  if (errors.length) return { transactions: [], errors };

  // Read without quote characters, as they always have been, so ids stay stable.
  const rows = lines.slice(1).map((line) => splitCsvLine(line).map((x) => x.replace(/"/g, "")));
  const order = detectDateOrder(rows.map((v) => v[dateIdx] ?? ""));
  const fileCurrency = currencyOf(headers[amountIdx >= 0 ? amountIdx : debitIdx >= 0 ? debitIdx : creditIdx] ?? "", rows.map((v) => v[amountIdx >= 0 ? amountIdx : debitIdx >= 0 ? debitIdx : creditIdx] ?? ""));

  const transactions: Transaction[] = [];
  const counts = new Map<string, number>();
  for (const v of rows) {
    if (v.length < headers.length) continue;

    const date = parseStatementDate(v[dateIdx], order);
    if (!date) continue;

    let amount = NaN;
    // Many banks fill both columns, writing 0.00 in the one not used, so a
    // column only counts when it holds a non-zero amount.
    const nonZero = (idx: number) => {
      const n = idx >= 0 && v[idx] ? parseMoney(v[idx]) : NaN;
      return isNaN(n) || n === 0 ? NaN : Math.abs(n);
    };
    if (amountIdx >= 0 && v[amountIdx]) amount = parseMoney(v[amountIdx]);
    else if (!isNaN(nonZero(debitIdx))) amount = -nonZero(debitIdx);
    else if (!isNaN(nonZero(creditIdx))) amount = nonZero(creditIdx);
    if (isNaN(amount) || amount === 0) continue;

    const description = (descIdx >= 0 ? v[descIdx] : "") || "Unknown";
    const columnCurrency = currencyIdx >= 0 ? v[currencyIdx] : "";
    const currency = columnCurrency || fileCurrency;
    // The id is built exactly as before this file's date order and currency were
    // worked out (each date read on its own, EUR when there's no currency
    // column), so changes saved against these rows keep applying.
    const dedupKey = `${parseStatementDate(v[dateIdx]) ?? date}|${description}|${amount}|${columnCurrency || "EUR"}`;

    transactions.push({
      id: occurrenceId(dedupKey, counts),
      date,
      description,
      amount: Math.abs(amount),
      type: amount < 0 ? "expense" : "income",
      currency,
      category: "Uncategorized",
      source: "statement",
      categorySource: "auto",
      excluded: false,
    });
  }

  return { transactions, errors };
}

/**
 * Entry point: routes to the Revolut parser for Revolut exports, otherwise
 * falls back to the generic column-detecting parser.
 */
export function parseCSV(content: string): ParsedCSV {
  const lines = csvLines(content);
  if (lines.length < 2) return { transactions: [], errors: ["Empty or invalid CSV file"] };
  return isRevolutHeader(splitCsvLine(lines[0])) ? parseRevolutCSV(content) : parseGenericCSV(lines);
}
