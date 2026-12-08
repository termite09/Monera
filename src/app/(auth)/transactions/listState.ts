import type { Transaction } from "@/types";
import { cleanDescription, matchingKey } from "@/lib/format";
import { netExpenseTotal } from "@/lib/finance";
import { roundMoney } from "@/lib/utils";
import type { ListType, RangeMode, CategoryFilter } from "./_components/TransactionFilters";

export type SortField = "date" | "description" | "amount" | "category";
export type SortDir = "asc" | "desc";

const FILTER_KEY = "monera-tx-filters";

export interface Filters {
  search: string;
  category: CategoryFilter;
  listType: ListType;
  rangeMode: RangeMode;
  customFrom: string;
  customTo: string;
  sortField: SortField;
  sortDir: SortDir;
  /** "Search all dates" pressed: part of the search, so clearing the search ends it. */
  wideSearch: boolean;
}

const DEFAULT_FILTERS: Filters = {
  search: "", category: "All", listType: "expense", rangeMode: "period",
  customFrom: "", customTo: "", sortField: "date", sortDir: "desc", wideSearch: false,
};

/** The direction a column sorts in on its first click: newest dates and largest amounts first. */
export function firstSortDir(field: SortField): SortDir {
  return field === "date" || field === "amount" ? "desc" : "asc";
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Filters from this tab's last visit, overridden by a ?category= link from the
 * dashboard, or by ?from=&to= dates from the Statements page (everything a
 * statement covers: every list, every category, no search).
 */
export function initialFilters(categoryParam: string | null, dates?: { from: string | null; to: string | null }): Filters {
  let stored: Partial<Filters> = {};
  try { stored = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? "{}"); } catch { /* none saved */ }
  const filters = { ...DEFAULT_FILTERS, ...stored };
  const { from, to } = dates ?? {};
  if (from && to && ISO_DATE.test(from) && ISO_DATE.test(to) && from <= to) {
    return { ...filters, rangeMode: "custom", customFrom: from, customTo: to, listType: "all", category: "All", search: "", wideSearch: false };
  }
  if (categoryParam === "Savings") return { ...filters, listType: "savings", category: "All" };
  if (categoryParam === "Needs" || categoryParam === "Wants" || categoryParam === "Uncategorized") {
    return { ...filters, listType: "expense", category: categoryParam };
  }
  return filters;
}

/** Keeps filters across page navigations (sessionStorage clears on tab close). */
export function saveFilters(filters: Filters): void {
  try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(filters)); } catch { /* storage blocked */ }
}

/**
 * Expenses and Savings are kept apart: moving money to savings isn't spending.
 * Money back for a purchase (a refund, or a friend's share when that option is
 * on) carries the purchase's category and is listed with it, so the list adds
 * up to the same Spent as the dashboard. Other money in (pay) is only Income.
 */
export function inList(t: Transaction, list: ListType): boolean {
  if (list === "all") return true;
  if (list === "income") return t.type === "income" && t.category === "Uncategorized";
  if (t.type === "income" && t.category === "Uncategorized") return false;
  return list === "savings" ? t.category === "Savings" : t.category !== "Savings";
}

/** A search matches the name as it's shown on the row (no "•", single spaces), or the notes. `query` is lower case. */
export function matchesSearch(t: Transaction, query: string): boolean {
  if (!query) return true;
  return matchingKey(t.description).includes(query) || (t.notes ?? "").toLowerCase().includes(query);
}

/**
 * Where a search that found nothing on screen does find something: in all
 * categories of the same list (when a category is picked), or else in another
 * list. `rows` are everything in the dates; `query` is lower case. Undefined
 * when there's nowhere else to look, so the dates are the honest answer.
 */
export function searchElsewhere(
  rows: Transaction[], query: string, category: CategoryFilter, list: ListType
): { count: number; list: ListType; allCategories: boolean } | undefined {
  if (!query) return undefined;
  const hits = rows.filter((t) => matchesSearch(t, query));
  if (category !== "All") {
    const count = hits.filter((t) => inList(t, list)).length;
    if (count > 0) return { count, list, allCategories: true };
  }
  if (list === "all") return undefined;
  const others = (["expense", "income", "savings"] as const).filter((l) => l !== list);
  for (const other of others) {
    const count = hits.filter((t) => inList(t, other)).length;
    if (count > 0) return { count, list: other, allCategories: false };
  }
  return undefined;
}

export const compareBy: Record<SortField, (a: Transaction, b: Transaction) => number> = {
  date: (a, b) => a.date.localeCompare(b.date),
  // By the name as it's shown on the row, so a "•" or a doubled space can't put rows out of order.
  description: (a, b) => cleanDescription(a.description).localeCompare(cleanDescription(b.description)),
  amount: (a, b) => a.amount - b.amount,
  category: (a, b) => a.category.localeCompare(b.category),
};

/**
 * Rows in the order compareBy gives (newest/largest first for "desc"). By name,
 * each row's shown name is worked out once, not twice per comparison; the sort
 * is stable, so the order is exactly compareBy's.
 */
export function sortRows(rows: Transaction[], field: SortField, dir: SortDir): Transaction[] {
  const sign = dir === "desc" ? -1 : 1;
  if (field !== "description") {
    const compare = compareBy[field];
    return [...rows].sort((a, b) => sign * compare(a, b));
  }
  return rows
    .map((row) => ({ row, key: cleanDescription(row.description) }))
    .sort((a, b) => sign * a.key.localeCompare(b.key))
    .map((k) => k.row);
}

/**
 * The list's total. Recurring projections and manual entries dated in the future
 * are still shown in the list (so upcoming bills stay visible), but they haven't
 * happened yet: the total only counts what has, matching every other total in the app.
 */
export function listTotals(rows: Transaction[], list: ListType, today: string) {
  let income = 0;
  let gross = 0;
  const incurred = rows.filter((t) => t.date <= today);
  for (const t of incurred) {
    if (t.excluded) continue;
    if (t.type === "income") income += t.amount;
    else gross += t.amount;
  }
  const net = netExpenseTotal(incurred);
  const total = list === "income" ? income : list === "all" ? income - gross : net;
  return {
    summaryTotal: roundMoney(total),
    grossExpense: roundMoney(gross),
    refunded: roundMoney(gross - net),
    upcomingCount: rows.length - incurred.length,
  };
}

/**
 * One CSV field, safe to open in a spreadsheet. Excel runs cells starting with
 * = + - @ or a tab as formulas, and some apps start a new row at a line break
 * even inside quotes, so every line of the value gets a leading apostrophe when
 * it starts with one (it then shows as plain text). Bare carriage returns become
 * line breaks first, so one can't sneak a formula onto a fresh row unquoted.
 */
export function csvCell(value: string): string {
  const safe = value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => (/^[=+\-@\t]/.test(line) ? `'${line}` : line))
    .join("\n");
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** What a row is, in words: money out, money back for a purchase, or money in. */
function rowType(t: Transaction): string {
  if (t.type === "expense") return "Expense";
  if (t.refund) return "Refund";
  return t.category === "Uncategorized" ? "Income" : "Money back";
}

/**
 * The CSV text for `rows`. Refunds and money back keep the category they're
 * netted against, so adding up a category matches the totals on screen.
 */
export function csvText(rows: Transaction[]): string {
  return [
    "Date,Description,Type,Category,Amount,Notes,Left out",
    ...rows.map((t) => [
      t.date,
      csvCell(cleanDescription(t.description)),
      rowType(t),
      rowType(t) === "Income" ? "" : t.category,
      (t.type === "income" ? t.amount : -t.amount).toFixed(2),
      csvCell(t.notes ?? ""),
      t.excluded ? "yes" : "",
    ].join(",")),
  ].join("\n");
}

/** Downloads `rows` as a CSV file named `filename`. */
export function downloadCsv(rows: Transaction[], filename: string): void {
  // The byte-order mark tells Excel the file is UTF-8, so "€" and accents open correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csvText(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
