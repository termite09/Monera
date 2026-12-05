import type { Category, Settings } from "@/types";

/** The public repository, and its Discussions where people ask, suggest and report. */
export const GITHUB_URL = "https://github.com/termite09/Monera";
export const DISCUSSIONS_URL = `${GITHUB_URL}/discussions`;

export const DRIVE_ROOT_FOLDER = "Monera";
/** Holds every uploaded statement, whatever the bank. The Drive name predates other banks. */
export const STATEMENTS_FOLDER = "revolut-exports";
export const APP_DATA_FOLDER = "app-data";

export const DRIVE_FILES = {
  manualTransactions: "manual-transactions.json",
  categoryOverrides: "category-overrides.json",
  settings: "settings.json",
  categoryRules: "category-rules.json",
  excludedTransactions: "excluded-transactions.json",
  parseCache: "parse-cache.json",
} as const;

// v2: currency is stored as an ISO code ("EUR"), not a symbol ("€").
// 3: "investment account" joins the savings keywords.
export const SETTINGS_VERSION = 3;

export const DEFAULT_SETTINGS: Settings = {
  currency: "EUR",
  paydayOfMonth: 1,
  defaultIncome: 0,
  defaultBudgetRule: { needs: 30, wants: 60, savings: 10 },
  monthlyBudgets: {},
  salaryKeywords: [],
  selfTransferKeywords: [],
  // Generic Revolut savings-vault and investment phrasing — safe defaults the user can edit.
  savingsVaultKeywords: ["eur savings", "savings for", "investment account"],
  repaymentsReduceSpending: false,
  recurringPayments: [],
  onboarded: false,
  excludedSubscriptions: [],
  tourPages: {},
  settingsVersion: SETTINGS_VERSION,
};

/** The categories a person can file spending under. */
export const BUDGET_CATEGORIES: Exclude<Category, "Uncategorized">[] = ["Needs", "Wants", "Savings"];

/** The three parts of a budget split, as onboarding and Settings describe them. */
export const BUDGET_SPLIT_ROWS = [
  { key: "needs", label: "Needs", hint: "Rent, groceries, bills, transport", placeholder: "50" },
  { key: "wants", label: "Wants", hint: "Eating out, shopping, subscriptions", placeholder: "30" },
  { key: "savings", label: "Savings", hint: "Money you put aside or invest", placeholder: "20" },
] as const;

export const MONTH_NAMES = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December"
];

export const WEEKDAY_LABELS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

/** Statements bigger than this are almost certainly the wrong file. */
export const MAX_STATEMENT_BYTES = 25 * 1024 * 1024;
