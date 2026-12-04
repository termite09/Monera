import type { Transaction } from "@/types";
import { cleanDescription } from "@/lib/format";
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
}

const DEFAULT_FILTERS: Filters = {
  search: "", category: "All", listType: "expense", rangeMode: "period",
  customFrom: "", customTo: "", sortField: "date", sortDir: "desc",
};

/** Filters from this tab's last visit, overridden by a ?category= link from the dashboard. */
export function initialFilters(categoryParam: string | null): Filters {
  let stored: Partial<Filters> = {};
  try { stored = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? "{}"); } catch { /* none saved */ }
  const filters = { ...DEFAULT_FILTERS, ...stored };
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

/** Expenses and Savings are kept apart: moving money to savings isn't spending. */
export function inList(t: Transaction, list: ListType): boolean {
  if (list === "all") return true;
  if (list === "income") return t.type === "income";
  if (t.type === "income") return false;
  return list === "savings" ? t.category === "Savings" : t.category !== "Savings";
}

export const compareBy: Record<SortField, (a: Transaction, b: Transaction) => number> = {
  date: (a, b) => a.date.localeCompare(b.date),
  description: (a, b) => a.description.localeCompare(b.description),
  amount: (a, b) => a.amount - b.amount,
  category: (a, b) => a.category.localeCompare(b.category),
};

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

/** Excel runs cells starting with these as formulas; a leading apostrophe makes them plain text. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Downloads `rows` as a CSV file named `filename`. */
export function downloadCsv(rows: Transaction[], filename: string): void {
  const lines = [
    "Date,Description,Category,Amount,Notes,Left out",
    ...rows.map((t) => [
      t.date,
      csvCell(cleanDescription(t.description)),
      t.type === "income" ? "Income" : t.category,
      (t.type === "income" ? t.amount : -t.amount).toFixed(2),
      csvCell(t.notes ?? ""),
      t.excluded ? "yes" : "",
    ].join(",")),
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
