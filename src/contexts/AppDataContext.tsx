"use client";

import { createContext, useCallback, useContext, useMemo, ReactNode } from "react";
import { useSession } from "next-auth/react";
import { Transaction, Settings, Category, CategoryRule } from "@/types";
import { DriveStructure } from "@/lib/google/folders";
import { useDrive } from "@/hooks/useDrive";
import { useTransactions, type NewTransaction, type ChoicesSnapshot, type KnownRows } from "@/hooks/useTransactions";
import { useSettings, type SettingsChange } from "@/hooks/useSettings";
import { useRules } from "@/hooks/useRules";
import { useToday } from "@/hooks/useToday";
import { usePeriodAnchor } from "@/hooks/usePeriodAnchor";
import { useTokenRecovery } from "@/hooks/useTokenRecovery";
import { billsBetween, billsStartDate } from "@/lib/recurring";
import { newestStatementRow, statementCoverage, statementDates, type CoverageSummary, type FileSpan } from "@/lib/coverage";
import { SetupScreen } from "@/components/layout/SetupScreen";
import { signOutAndClear } from "@/lib/session";
import type { DateRange } from "@/lib/periods";
import { statementFacts, type StatementFacts } from "@/lib/insights";
import { setDisplayCurrency } from "@/lib/format";
import { exchangedOut, inMainCurrency } from "@/lib/pipeline";

interface AppDataContextValue {
  /** The pay period on screen, as "YYYY-MM" (the month it starts in). */
  periodKey: string;
  setPeriodKey: (key: string) => void;
  /** Today as "YYYY-MM-DD", from useToday: the one clock every screen uses. */
  today: string;
  accessToken: string | undefined;
  /** ISO code of the currency most statement rows are in (falls back to settings). */
  currency: string;
  structure: DriveStructure | null;
  /** Only those in `currency`: amounts in different currencies can't be added up. */
  transactions: Transaction[];
  /** Every row already loaded (ids, aliases, match keys), before anything is filtered out: for "N new" on a statement. */
  knownRows: KnownRows;
  /** Transactions left out for being in another currency, and which currencies. */
  otherCurrency: { count: number; codes: string[] } | null;
  /**
   * The regular bills from Settings falling between `from` and `to` ("YYYY-MM-DD"),
   * with the user's category moves and leave-outs applied. Never before
   * `billsStart`. Bills aren't in `transactions`: every total that counts them
   * adds these, so all screens agree. A charge the statement already shows is
   * left out so totals count it once; `evenIfInStatement` keeps it, for a
   * bill's own history ("€X paid since").
   */
  bills: (from: string, to: string, opts?: { evenIfInStatement?: boolean }) => Transaction[];
  /** Bills count from here: the start of the pay period of the first transaction. */
  billsStart: string;
  /** What the statements cover in the main currency, and any stretch missing between them. */
  coverage: CoverageSummary | null;
  /** The first and last day the statements cover, and the subscriptions found in them (hidden and stopped ones split out). */
  facts: StatementFacts;
  /** The days one statement file covers (by Drive file id), or null when unknown. */
  statementDatesOf: (fileId: string) => DateRange | null;
  /** What Monera read from each statement file (dates, rows), by Drive file id. */
  statementFiles: Record<string, FileSpan>;
  /** Money exchanged out of the main currency between two dates: not counted anywhere, so worth a note. */
  exchangedOutBetween: (from: string, to: string) => number;
  settings: Settings;
  /** Settings have loaded from Drive (or failed and fell back to defaults). */
  settingsLoaded: boolean;
  rules: CategoryRule[];
  rulesLoaded: boolean;
  isLoading: boolean;
  // True only once Drive structure, settings, and transactions have all loaded —
  // a reliable signal for first-run/onboarding decisions (isLoading can read false
  // before a load has even started).
  ready: boolean;
  txError: string | null;
  /** Resolves with the new entry's id. */
  addManualTransaction: (tx: NewTransaction) => Promise<string>;
  deleteManualTransaction: (txId: string) => Promise<void>;
  updateManualTransaction: (id: string, updates: NewTransaction) => Promise<void>;
  updateCategory: (txId: string, category: Category) => Promise<void>;
  bulkUpdateCategory: (updates: { txId: string; category: Category }[]) => Promise<void>;
  bulkExclude: (ids: string[], shouldExclude: boolean) => Promise<void>;
  bulkResetToDefault: (ids: string[]) => Promise<void>;
  /** Rows' saved categories and leave-outs, exactly, for an undo. */
  snapshotChoices: (ids: string[]) => ChoicesSnapshot;
  restoreChoices: (snapshot: ChoicesSnapshot) => Promise<void>;
  /** Takes a change to the latest settings, e.g. `(s) => ({ ...s, onboarded: true })`. */
  updateSettings: (change: SettingsChange) => Promise<void>;
  /** Saves an edit of the rules (from `before` to `next`) onto Drive's latest copy; resolves with the rules as saved. */
  updateRules: (next: CategoryRule[], before: CategoryRule[]) => Promise<CategoryRule[]>;
  /** Reloads transactions; resolves once done, with `isError` if the reload failed (it never throws). */
  refetch: () => Promise<{ isError: boolean }>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { data: session, update: refreshSession } = useSession();
  const accessToken = session?.error ? undefined : session?.accessToken;
  const drive = useDrive(accessToken, session?.user?.email ?? undefined);
  const { structure } = drive;
  const { settings, updateSettings, settingsLoaded, settingsFailed, refetchSettings, needsReauth: settingsRefused } = useSettings(accessToken, structure);
  const { rules, updateRules, rulesLoaded, rulesFailed, refetchRules, needsReauth: rulesRefused } = useRules(accessToken, structure);
  // One clock for the whole app: every screen reads `today` from here.
  const today = useToday();
  const tx = useTransactions(accessToken, structure, rules, settings, settingsLoaded, today, session?.user?.name);

  // Show amounts in the currency the user's statements are actually in (a GBP
  // account shows £), falling back to the settings default. Set during render —
  // before any child renders — so every formatCurrency() call agrees.
  // Only that currency is counted; the rest are left out with a note (see inMainCurrency).
  const main = useMemo(() => inMainCurrency(tx.transactions, settings.currency), [tx.transactions, settings.currency]);
  const { currency, transactions, otherCurrency } = main;
  setDisplayCurrency(currency);

  const { paydayOfMonth } = settings;
  const latestStatementDate = useMemo(() => newestStatementRow(transactions), [transactions]);
  const coverage = useMemo(() => statementCoverage(tx.coverage, currency), [tx.coverage, currency]);
  const { fileSpans } = tx;
  const statementDatesOf = useCallback((fileId: string) => statementDates(fileSpans[fileId], currency), [fileSpans, currency]);
  const { exchanges } = tx;
  const exchangedOutBetween = useCallback((from: string, to: string) => exchangedOut(exchanges, currency, { from, to }), [exchanges, currency]);
  const billsStart = useMemo(() => billsStartDate(transactions, paydayOfMonth, today), [transactions, paydayOfMonth, today]);
  const { recurringPayments, excludedSubscriptions } = settings;
  const { applyUserChanges } = tx;
  // A bill the statement already shows as paid isn't counted a second time.
  const bills = useCallback(
    (from: string, to: string, opts?: { evenIfInStatement?: boolean }) =>
      applyUserChanges(billsBetween(recurringPayments, from, to, billsStart, paydayOfMonth, currency, opts?.evenIfInStatement ? [] : transactions)),
    [applyUserChanges, recurringPayments, billsStart, paydayOfMonth, currency, transactions]
  );
  // Statement dates and subscriptions, once for every screen.
  const facts = useMemo(() => statementFacts(transactions, coverage, excludedSubscriptions ?? []), [transactions, coverage, excludedSubscriptions]);

  // Which pay period to show, kept right as data arrives (see usePeriodAnchor).
  const [periodKey, setPeriodKey] = usePeriodAnchor({ today, paydayOfMonth, latestStatementDate, statementsLoaded: tx.hasLoaded, settingsLoaded });

  // A refused token is renewed and everything loads again (see useTokenRecovery).
  // Settings and rules reload only once the folders are known; before that they
  // haven't run, and start by themselves once they are.
  useTokenRecovery({
    accessToken,
    sessionError: session?.error,
    refreshSession,
    tokenRefused: drive.needsReauth || tx.needsReauth || settingsRefused || rulesRefused,
    reloads: [drive.refetch, structure ? tx.refetch : null, structure ? refetchSettings : null, structure ? refetchRules : null],
  });

  const value = useMemo<AppDataContextValue>(
    () => ({
      periodKey,
      setPeriodKey,
      today,
      accessToken,
      currency,
      structure,
      transactions,
      knownRows: tx.knownRows,
      otherCurrency,
      bills,
      billsStart,
      coverage,
      facts,
      statementDatesOf,
      statementFiles: fileSpans,
      exchangedOutBetween,
      settings,
      settingsLoaded,
      rules,
      rulesLoaded,
      isLoading: drive.isLoading || tx.isLoading,
      ready: !!structure && settingsLoaded && tx.hasLoaded,
      txError: tx.error,
      addManualTransaction: tx.addManualTransaction,
      deleteManualTransaction: tx.deleteManualTransaction,
      updateManualTransaction: tx.updateManualTransaction,
      updateCategory: tx.updateCategory,
      bulkUpdateCategory: tx.bulkUpdateCategory,
      bulkExclude: tx.bulkExclude,
      bulkResetToDefault: tx.bulkResetToDefault,
      snapshotChoices: tx.snapshotChoices,
      restoreChoices: tx.restoreChoices,
      updateSettings,
      updateRules,
      refetch: tx.refetch,
    }),
    [
      periodKey, setPeriodKey, today, accessToken, currency, structure, transactions, tx.knownRows, otherCurrency, bills, billsStart, coverage, facts, statementDatesOf, fileSpans, exchangedOutBetween, settings, settingsLoaded, rules, rulesLoaded,
      drive.isLoading, tx.isLoading, tx.hasLoaded, tx.error, tx.addManualTransaction, tx.deleteManualTransaction,
      tx.updateManualTransaction, tx.updateCategory, tx.bulkUpdateCategory, tx.bulkExclude, tx.bulkResetToDefault, tx.snapshotChoices, tx.restoreChoices,
      tx.refetch, updateSettings, updateRules,
    ]
  );

  // Only show SetupScreen when we have a token (Drive initialization is actually
  // in progress). Without this guard, the "loading" flash during the
  // session-loading race after OAuth redirect would show SetupScreen prematurely
  // and then complete without Drive ever having fired.
  if (!structure && !!accessToken) {
    if (drive.missingScope) {
      return (
        <SetupScreen
          error="missing drive access"
          errorTitle="Monera needs access to its Drive files"
          errorMessage="Google signed you in without it. Sign in again and, on Google's screen, tick the box for Google Drive files (or choose Select all)."
          retryLabel="Sign in again"
          onRetry={() => signOutAndClear("DriveAccess")}
        />
      );
    }
    return <SetupScreen error={drive.error} onRetry={drive.refetch} />;
  }

  // Running on default settings or no rules after a failed read would show the
  // wrong numbers, and the next save would overwrite what's in Drive.
  if (settingsFailed || rulesFailed) {
    return (
      <SetupScreen
        error="load failed"
        errorTitle="Couldn't load your settings"
        errorMessage="We couldn't read your settings from Google Drive. This is usually temporary, so please try again."
        folderHref={structure ? `https://drive.google.com/drive/folders/${structure.rootId}` : undefined}
        onRetry={() => {
          if (settingsFailed) refetchSettings();
          if (rulesFailed) refetchRules();
        }}
      />
    );
  }

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used inside AppDataProvider");
  return ctx;
}
