"use client";

import { useState, useMemo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { PageShell } from "@/components/layout/PageShell";
import { Header } from "@/components/layout/Header";
import { ErrorState } from "@/components/layout/ErrorState";
import { Panel } from "@/components/ui/panel";
import { TransactionForm } from "./_components/TransactionForm";
import { AppTour } from "@/components/onboarding/AppTour";
import { useAppData } from "@/contexts/AppDataContext";
import { useToday } from "@/hooks/useToday";
import { TransactionFilters, type ListType, type RangeMode } from "./_components/TransactionFilters";
import { BulkActionBar } from "./_components/BulkActionBar";
import { TransactionList } from "./_components/TransactionList";
import { ListSummary } from "./_components/ListSummary";
import { CategorySheet } from "./_components/CategorySheet";
import { compareBy, downloadCsv, firstSortDir, inList, initialFilters, listTotals, matchesSearch, saveFilters, searchElsewhere, type Filters, type SortField } from "./listState";
import { useListShortcuts } from "./useListShortcuts";
import { notifyUndo } from "@/lib/notify";
import { getPeriodRange, inRange } from "@/lib/periods";
import { periodDate } from "@/lib/earlyPay";
import { ruleKeywordFor, ruleNameFor, ruleReach, withRuleFor } from "@/lib/ruleChanges";
import { formatShortDate, formatDateSpan, cleanDescription, plural } from "@/lib/format";
import { refundPairNote } from "./refundPairNote";
import { useRowSelection } from "./useRowSelection";
import { quietly } from "./quietly";
import { roundMoney } from "@/lib/utils";
import { Category, Transaction } from "@/types";
import type { ChoicesSnapshot } from "@/hooks/useTransactions";

const TRANSACTIONS_SLIDES = [
  {
    title: "Everything you spent",
    body: "Every transaction from your Revolut statements, for the pay period shown at the top. Search, or filter by category to find something.",
  },
  {
    title: "Fix a category",
    body: "Tap a row's category to change it, and every one like it. Or tick several rows and choose Move to…. Shift-click ticks a run of rows at once.",
  },
  {
    title: "Leave things out",
    body: "Transfers between your own accounts shouldn't count as spending. Tick them and choose Leave out — you can undo it straight away.",
  },
];

const PAGE_SIZE = 50;

/** "“a”, “b” and “c”" */
const listOf = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** What the list's total is, so the number never stands alone. */
const TOTAL_LABEL: Record<ListType, string> = { expense: "Spent", income: "Received", savings: "Saved", all: "In minus out" };

/** What each list is called, for saying where a search did find something. */
const LIST_NAME: Record<ListType, string> = { expense: "Spending", income: "Income", savings: "Savings", all: "All" };

/** One row by its name, several by their count: "Zara", "3 transactions". */
const nameOrCount = (rows: Transaction[]) => (rows.length === 1 ? cleanDescription(rows[0].description) : plural(rows.length, "transaction"));

/** A snapshot with every override cleared, so the rows follow their rule instead of staying pinned. */
const withoutOverrides = (snap: ChoicesSnapshot): ChoicesSnapshot => ({
  ...snap,
  overrides: Object.fromEntries(Object.keys(snap.overrides).map((id) => [id, null])),
});

/** A rule is only made from statement rows: bills and your own entries keep the category you gave them. */
const ruleKeywordForRow = (tx: Transaction) => (tx.source === "statement" ? ruleKeywordFor(tx.description) : null);

/** The rules ticked rows can make (one per name), or why there are none. */
function ruleOptionFor(rows: Transaction[]): { keywords: string[]; names?: string[]; reason?: string } {
  if (rows.length === 0) return { keywords: [] };
  if (rows.some((t) => t.source !== "statement")) return { keywords: [], reason: "Bills and your own entries can't make rules." };
  const keywords = rows.map(ruleKeywordForRow);
  if (keywords.some((k) => !k)) return { keywords: [], reason: rows.length === 1 ? "This name is too short for a rule." : "A name is too short for a rule." };
  const distinct = [...new Set(keywords as string[])];
  // More than 5 would be a guess, not a choice.
  if (distinct.length > 5) return { keywords: [], reason: "Rules can be made for up to 5 names at a time." };
  // Shown as the first row with each name writes it.
  const names = distinct.map((k) => ruleNameFor(rows[keywords.indexOf(k)].description, k));
  return { keywords: distinct, names };
}

export default function TransactionsPage() {
  const {
    periodKey, setPeriodKey, transactions, bills, settings, currency, isLoading, txError,
    addManualTransaction, deleteManualTransaction, updateManualTransaction, bulkUpdateCategory, updateCategory,
    bulkExclude, bulkResetToDefault, refetch, rules, updateRules, snapshotChoices, restoreChoices, settingsLoaded,
  } = useAppData();
  const { paydayOfMonth } = settings;
  const today = useToday();

  const searchParams = useSearchParams();
  const [filters, setFilters] = useState(() => initialFilters(searchParams.get("category"), { from: searchParams.get("from"), to: searchParams.get("to") }));
  const { search, category, listType, rangeMode, customFrom, customTo, sortField, sortDir } = filters;
  const [page, setPage] = useState(1);
  const { selected, setSelected, selectMode, toggleSelect, clearSelection, visibleIdsRef } = useRowSelection();

  // Persist filters across page navigations (sessionStorage clears on tab close).
  useEffect(() => {
    const timer = setTimeout(() => saveFilters(filters), 400);
    return () => clearTimeout(timer);
  }, [filters]);

  /** Changes filters and starts the list over: first page, nothing ticked. */
  const changeFilters = useCallback((patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setSelected(new Set());
    setPage(1);
  }, [setSelected]);

  const [showAdd, setShowAdd] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [selectCatSheet, setSelectCatSheet] = useState(false);
  // One transaction whose category is being changed straight from its row.
  const [singleCatTx, setSingleCatTx] = useState<Transaction | null>(null);
  const [isBulkLoading, setIsBulkLoading] = useState(false);

  const customActive = rangeMode === "custom" && !!customFrom && !!customTo;
  const searching = search.trim().length > 0;

  const handleSort = useCallback((field: SortField) => {
    setFilters((f) => ({
      ...f,
      sortField: field,
      sortDir: f.sortField !== field ? firstSortDir(field) : f.sortDir === "asc" ? "desc" : "asc",
    }));
    setPage(1);
  }, []);

  const handleRangeMode = (mode: RangeMode) => {
    // Custom always starts from the period on screen; either choice ends a search of all dates.
    const range = getPeriodRange(periodKey, paydayOfMonth);
    changeFilters(mode === "custom" ? { rangeMode: mode, customFrom: range.from, customTo: range.to, wideSearch: false } : { rangeMode: mode, wideSearch: false });
  };

  // Every date with a transaction, up to today at least: what "Search all dates" covers.
  const allDates = useMemo(() => {
    if (transactions.length === 0) return null;
    let from = transactions[0].date;
    let to = today;
    for (const t of transactions) {
      if (t.date < from) from = t.date;
      if (t.date > to) to = t.date;
    }
    return { from, to };
  }, [transactions, today]);
  // "Search all dates" belongs to the search: it lasts only while there's search text.
  const wide = filters.wideSearch && searching && !!allDates;
  const byDate = wide || customActive;
  // Offered only while the dates on screen don't already cover them all.
  const canSearchAllDates = !!allDates && !wide && !(customActive && customFrom <= allDates.from && customTo >= allDates.to);
  /** Widens the search to every date with a transaction, until the search is cleared. */
  const searchAllDates = () => changeFilters({ wideSearch: true });

  // The dates listed: every date (while searching them all), a custom range, or the pay period on screen.
  const range = useMemo(
    () => (wide && allDates ? allDates : customActive ? { from: customFrom, to: customTo } : getPeriodRange(periodKey, paydayOfMonth)),
    [wide, allDates, customActive, customFrom, customTo, periodKey, paydayOfMonth]
  );
  // Everything in the dates, before category, search and list type narrow it.
  const datedTxs = useMemo(
    () =>
      [...transactions, ...bills(range.from, range.to)].filter((t) =>
        // A pay period places early pay by the payday it counts from; custom dates go by the date itself.
        inRange(byDate ? t.date : periodDate(t), range)
      ),
    [transactions, bills, range, byDate]
  );
  const scopedTxs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return datedTxs.filter((t) => (category === "All" || t.category === category) && matchesSearch(t, query));
  }, [datedTxs, category, search]);

  // After a bulk action the bar (and the button that had focus) goes away: once
  // any sheet has closed and handed focus back, put lost focus on the page
  // heading, so keyboard and screen-reader users carry on from the list.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const refocusList = useCallback(() => {
    let frames = 0;
    const settle = () => {
      if (document.querySelector('[role="dialog"]') && frames++ < 60) return void requestAnimationFrame(settle);
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || active === document.body || !active.isConnected) headingRef.current?.focus();
      }, 0);
    };
    requestAnimationFrame(settle);
  }, []);

  const filtered = useMemo(() => {
    const compare = compareBy[sortField];
    return scopedTxs
      .filter((t) => inList(t, listType))
      .sort((a, b) => (sortDir === "desc" ? -compare(a, b) : compare(a, b)));
  }, [scopedTxs, listType, sortField, sortDir]);

  const { summaryTotal, refunded, upcomingCount } = useMemo(() => listTotals(filtered, listType, today), [filtered, listType, today]);

  // Dates in this year read short; a span reaching another year names it.
  const span = (from: string, to: string) =>
    from.slice(0, 4) === today.slice(0, 4) && to.slice(0, 4) === today.slice(0, 4) ? `${formatShortDate(from)} – ${formatShortDate(to)}` : formatDateSpan(from, to);
  const rangeLabel = wide ? "All dates" : customActive ? span(customFrom, customTo) : undefined;
  const scopeLabel = span(range.from, range.to);

  // A search with no matches here may have some in another category or list:
  // say where, so the dates aren't blamed for what the filters hide.
  const elsewhere = useMemo(
    () => (filtered.length > 0 ? undefined : searchElsewhere(datedTxs, search.trim().toLowerCase(), category, listType)),
    [filtered, datedTxs, search, category, listType]
  );
  const showRefund = listType === "expense" && refunded > 0;
  const visibleRows = filtered.slice(0, page * PAGE_SIZE);

  // Row callbacks read the latest list through refs, so they can stay stable and
  // ticking one row doesn't re-render all the others.
  const transactionsRef = useRef(transactions);
  useLayoutEffect(() => {
    visibleIdsRef.current = visibleRows.map((t) => t.id);
    transactionsRef.current = transactions;
  });


  const selectedTxs = useMemo(() => filtered.filter((t) => selected.has(t.id)), [filtered, selected]);
  const selectedTotal = useMemo(
    () => roundMoney(selectedTxs.reduce((s, t) => (t.excluded ? s : s + (t.type === "income" ? t.amount : -t.amount)), 0)),
    [selectedTxs]
  );

  // The rows "Move to…" acts on: money in follows its purchase, so it isn't moved.
  const movable = useMemo(() => selectedTxs.filter((t) => t.type !== "income"), [selectedTxs]);
  const bulkRule = useMemo(() => ruleOptionFor(movable), [movable]);
  const sheetOpen = selectCatSheet || !!singleCatTx;
  const sheetRule = useMemo(
    () => (singleCatTx ? (singleCatTx.source === "statement" ? ruleOptionFor([singleCatTx]) : { keywords: [] }) : bulkRule),
    [singleCatTx, bulkRule]
  );
  // How many other transactions the rule(s) would also decide; worked out only while the sheet is open.
  const sheetReach = useMemo(
    () => (sheetOpen ? ruleReach(transactions, rules, sheetRule.keywords, singleCatTx ? [singleCatTx.id] : movable.map((t) => t.id)) : 0),
    [sheetOpen, transactions, rules, sheetRule, singleCatTx, movable]
  );

  /** Runs a change to the ticked rows with the action bar showing progress, then offers an undo. */
  const runBulk = async (
    action: () => Promise<void>,
    undoMessage?: string,
    undoRun?: () => Promise<void>,
    note?: { description: string; fix: { label: string; run: () => unknown } }
  ) => {
    setIsBulkLoading(true);
    try {
      await action();
      clearSelection();
      if (undoMessage && undoRun) notifyUndo(undoMessage, quietly(undoRun), note?.description, note?.fix);
    } catch {
      // The save queue has already said it failed and put things back; the ticks stay for another go.
    } finally {
      setIsBulkLoading(false);
      refocusList();
    }
  };

  // Bulk actions act on the ticked rows on screen only: ticks from another period
  // or search are never acted on unseen.
  const handleBulkExclude = (exclude: boolean) => {
    const rows = selectedTxs;
    const ids = rows.map((t) => t.id);
    // Undo puts back each row's own leave-out exactly: one already left out stays left out.
    const snap = snapshotChoices(ids);
    const note = exclude ? refundPairNote(rows, transactions, bulkExclude, () => restoreChoices(snap)) : undefined;
    const what = nameOrCount(rows);
    runBulk(
      () => bulkExclude(ids, exclude),
      exclude ? `Left out ${what}` : `Counted ${what} again`,
      () => restoreChoices(snap),
      note
    );
  };

  const handleBulkDefault = () => {
    const ids = selectedTxs.map((t) => t.id);
    const snap = snapshotChoices(ids);
    runBulk(() => bulkResetToDefault(ids), `Back to automatic for ${nameOrCount(selectedTxs)}`, () => restoreChoices(snap));
  };

  const handleBulkCategoryChange = async (cat: Category, alsoRule: boolean) => {
    const moved = movable;
    const keywords = alsoRule ? bulkRule.keywords : [];
    setSelectCatSheet(false);
    if (moved.length === 0) return;
    // Undo puts back each row's saved choice exactly (automatic stays automatic).
    const snap = snapshotChoices(moved.map((t) => t.id));
    const what = moved.length === 1 ? cleanDescription(moved[0].description) : String(moved.length);
    // The ticks are cleared only once it's saved: a failed save (already reported
    // by the save queue, and put back) leaves them for another go.
    setIsBulkLoading(true);
    try {
      if (keywords.length === 0) {
        await bulkUpdateCategory(moved.map((t) => ({ txId: t.id, category: cat })));
        clearSelection();
        notifyUndo(`Moved ${what} to ${cat}`, quietly(() => restoreChoices(snap)));
        return;
      }
      // One rule per name; the rows then follow their rule (overrides they had are cleared, not pinned).
      const rulesBefore = rules;
      const withRules = keywords.reduce((list, k) => withRuleFor(list, k, cat, true), rules);
      await updateRules(withRules, rulesBefore);
      // The rules are saved even if clearing the overrides fails, so Undo is offered either way.
      try { await restoreChoices(withoutOverrides(snap)); } catch { /* reported by the save queue */ }
      clearSelection();
      // Named as the rows write them, like the sheet did.
      const shown = bulkRule.names ?? keywords;
      const names = `every ${listOf(shown.map((k) => `“${k}”`))}`;
      notifyUndo(`Moved ${what} to ${cat}, and ${names} (past and future)`, quietly(async () => {
        await updateRules(rulesBefore, withRules);
        await restoreChoices(snap);
      }));
    } catch {
      // Already reported by the save queue; the ticks stay.
    } finally {
      setIsBulkLoading(false);
      refocusList();
    }
  };

  const handleSingleCategory = async (tx: Transaction, cat: Category, alsoRule: boolean) => {
    setSingleCatTx(null);
    const keyword = alsoRule ? ruleKeywordForRow(tx) : null;
    if (tx.category === cat && !keyword) return;
    const name = cleanDescription(tx.description);
    // Undo puts back this row's saved choice exactly (automatic stays automatic).
    const snap = snapshotChoices([tx.id]);
    // A failed save has already been reported by the save queue, and put back.
    if (!keyword) {
      try { await updateCategory(tx.id, cat); } catch { return; }
      notifyUndo(`Moved ${name} to ${cat}`, quietly(() => restoreChoices(snap)));
      return;
    }
    // A rule, placed after more specific ones; the row then follows the rule
    // (an override of its own would pin it, so one it had is cleared instead).
    const rulesBefore = rules;
    const withRule = withRuleFor(rules, keyword, cat, true);
    try { await updateRules(withRule, rulesBefore); } catch { return; }
    // The rule is saved even if clearing the override fails, so Undo is offered either way.
    if (tx.categorySource === "override") {
      try { await restoreChoices(withoutOverrides(snap)); } catch { /* reported by the save queue */ }
    }
    notifyUndo(`Moved ${name} to ${cat}, and every “${ruleNameFor(tx.description, keyword)}” (past and future)`, quietly(async () => {
      await updateRules(rulesBefore, withRule);
      await restoreChoices(snap);
    }));
  };

  const handleDelete = useCallback(async (id: string) => {
    const tx = transactionsRef.current.find((t) => t.id === id);
    await deleteManualTransaction(id);
    if (!tx) return;
    const { date, description, amount, type, currency: txCurrency, category: cat, notes, excluded } = tx;
    // Added back counted, then left out again the usual way, so "Count again"
    // can bring it back later (a left-out flag saved on the entry itself couldn't be cleared).
    notifyUndo(`Deleted ${cleanDescription(description)}`, quietly(async () => {
      const restoredId = await addManualTransaction({ date, description, amount, type, currency: txCurrency, category: cat, notes, excluded: false });
      if (excluded) await bulkExclude([restoredId], true);
    }));
  }, [deleteManualTransaction, addManualTransaction, bulkExclude]);

  const handleEdit = useCallback((id: string) => {
    setEditingTx(transactionsRef.current.find((t) => t.id === id) ?? null);
  }, []);

  // Download what's on screen (things that have happened) as a CSV file.
  const exportCsv = () =>
    downloadCsv(
      filtered.filter((t) => t.date <= today),
      `monera-transactions-${byDate ? `${range.from}-to-${range.to}` : periodKey}.csv`
    );
  useListShortcuts(clearSelection);

  const allSelected = filtered.length > 0 && filtered.every((t) => selected.has(t.id));
  const sort = { field: sortField, dir: sortDir };
  const incurredCount = filtered.length - upcomingCount;

  return (
    <PageShell>
      <Header
        periodKey={periodKey}
        onPeriodChange={(key) => { clearSelection(); setPeriodKey(key); }}
        paydayOfMonth={paydayOfMonth}
        isLoading={isLoading}
        navLabel={rangeLabel}
        periodReady={settingsLoaded}
      />

      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-4 md:max-w-[1040px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
        <h1 ref={headingRef} tabIndex={-1} className="focus:outline-none text-2xl font-semibold tracking-[-0.01em] text-foreground">Transactions</h1>
        {txError && <ErrorState message={txError} onRetry={refetch} />}

        <TransactionFilters
          search={search}
          // Clearing the search also ends "Search all dates", back to the dates you were on.
          onSearchChange={(v) => { setFilters((f) => ({ ...f, search: v, wideSearch: v.trim() ? f.wideSearch : false })); setPage(1); clearSelection(); }}
          listType={listType}
          onListTypeChange={(v) => changeFilters(v === "income" || v === "savings" ? { listType: v, category: "All" } : { listType: v })}
          category={category}
          onCategoryChange={(v) => changeFilters({ category: v })}
          rangeMode={rangeMode}
          onRangeModeChange={handleRangeMode}
          wide={wide}
          customFrom={customFrom}
          onCustomFromChange={(v) => changeFilters({ customFrom: v })}
          customTo={customTo}
          onCustomToChange={(v) => changeFilters({ customTo: v })}
          onAdd={() => setShowAdd(true)}
        />

        {filtered.length > 0 && <ListSummary
          count={incurredCount}
          upcoming={upcomingCount}
          label={TOTAL_LABEL[listType]}
          total={summaryTotal}
          refunded={refunded}
          showRefund={showRefund}
          canExport={filtered.length > 0}
          onExport={exportCsv}
          onSearchAllDates={searching && canSearchAllDates ? searchAllDates : undefined}
        />}

        <TransactionList
          isLoading={isLoading}
          rows={visibleRows}
          total={filtered.length}
          empty={txError && transactions.length === 0 ? "load-error" : searching ? "search" : datedTxs.length === 0 ? "no-data" : "filters"}
          scope={scopeLabel}
          place={category !== "All" ? category : LIST_NAME[listType]}
          elsewhere={elsewhere && {
            count: elsewhere.count,
            where: elsewhere.allCategories ? "all categories" : LIST_NAME[elsewhere.list],
            show: () => changeFilters(elsewhere.allCategories ? { category: "All" } : { listType: elsewhere.list, category: "All" }),
          }}
          onSearchAllDates={canSearchAllDates ? searchAllDates : undefined}
          sort={sort}
          onSort={handleSort}
          showCategory={listType !== "income"}
          allSelected={allSelected}
          onToggleAll={() => setSelected(allSelected ? new Set() : new Set(filtered.map((t) => t.id)))}
          selectMode={selectMode}
          selected={selected}
          today={today}
          onDelete={handleDelete}
          onEdit={handleEdit}
          onCheck={toggleSelect}
          onCategory={setSingleCatTx}
          onLoadMore={() => setPage((p) => p + 1)}
        />
        {/* Room to scroll the last rows out from under the action bar. */}
        {selectMode && <div className="h-32 lg:h-28" aria-hidden />}
      </div>

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedTxs.length}
          selectedTotal={selectedTotal}
          isBulkLoading={isBulkLoading}
          hasIncluded={selectedTxs.some((t) => !t.excluded)}
          hasExcluded={selectedTxs.some((t) => t.excluded)}
          hasDefaultable={selectedTxs.some((t) => t.categorySource === "override" || t.excluded)}
          hasExpensesSelected={movable.length > 0}
          onExclude={() => handleBulkExclude(true)}
          onInclude={() => handleBulkExclude(false)}
          onCategory={() => setSelectCatSheet(true)}
          onDefault={handleBulkDefault}
          onClear={clearSelection}
        />
      )}

      <CategorySheet
        open={sheetOpen}
        title={singleCatTx ? `Move ${cleanDescription(singleCatTx.description)} to…` : `Move ${movable.length} to…`}
        current={singleCatTx?.category}
        ruleKeywords={sheetRule.keywords}
        ruleNames={sheetRule.names}
        several={!singleCatTx && movable.length > 1}
        ruleUnavailable={sheetRule.reason}
        ruleReach={sheetReach}
        key={singleCatTx?.id ?? "bulk"}
        onPick={(cat, alsoRule) => (singleCatTx ? handleSingleCategory(singleCatTx, cat, alsoRule) : handleBulkCategoryChange(cat, alsoRule))}
        onClose={() => { setSelectCatSheet(false); setSingleCatTx(null); }}
      />

      <Panel open={showAdd} onClose={() => setShowAdd(false)} title="Add transaction" className="overflow-y-auto" mobileClassName="max-h-[92vh]">
        <TransactionForm
          currency={currency}
          onSubmit={async (tx) => { await addManualTransaction(tx); setShowAdd(false); }}
          onCancel={() => setShowAdd(false)}
        />
      </Panel>

      <Panel open={!!editingTx} onClose={() => setEditingTx(null)} title="Edit transaction" className="overflow-y-auto" mobileClassName="max-h-[92vh]">
        {editingTx && (
          <TransactionForm
            currency={editingTx.currency}
            initialValues={editingTx}
            submitLabel="Save changes"
            onSubmit={async (updated) => {
              await updateManualTransaction(editingTx.id, updated);
              setEditingTx(null);
            }}
            onCancel={() => setEditingTx(null)}
          />
        )}
      </Panel>

      <AppTour pageKey="transactions" slides={TRANSACTIONS_SLIDES} />
    </PageShell>
  );
}
