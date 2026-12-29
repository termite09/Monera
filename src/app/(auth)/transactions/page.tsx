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
import { TransactionFilters, type ListType, type RangeMode } from "./_components/TransactionFilters";
import { BulkActionBar } from "./_components/BulkActionBar";
import { TransactionList } from "./_components/TransactionList";
import { ListSummary } from "./_components/ListSummary";
import { CategorySheet } from "./_components/CategorySheet";
import { MoneyInSheet } from "./_components/MoneyInSheet";
import { GoalSheet } from "./_components/GoalSheet";
import { useGoals } from "@/components/goals/useGoals";
import { goalIdOf, matchesGoalName } from "@/lib/goals";
import { sortRows, downloadCsv, firstSortDir, inList, initialFilters, listTotals, matchesSearch, saveFilters, searchElsewhere, type Filters, type SortField } from "./listState";
import { useListShortcuts } from "./useListShortcuts";
import { ruleOptionFor, useTransactionActions } from "./useTransactionActions";
import { getPeriodRange, inRange } from "@/lib/periods";
import { periodDate, type PayRule } from "@/lib/earlyPay";
import { canChooseMoneyIn, isPaidBack, moneyInKind, MONEY_IN_LABEL } from "@/lib/moneyIn";
import { expectedPayOf } from "@/lib/pipeline";
import { ruleKeywordFor, ruleNameFor, ruleReach } from "@/lib/ruleChanges";
import { cleanDescription, formatCurrency, formatSpanThisYear, senderName } from "@/lib/format";
import { useRowSelection } from "./useRowSelection";
import { roundMoney } from "@/lib/utils";
import { Transaction } from "@/types";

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

/** What the list's total is, so the number never stands alone. */
const TOTAL_LABEL: Record<ListType, string> = { expense: "Spent", income: "Received", savings: "Saved", all: "In minus out" };

/** What each list is called, for saying where a search did find something. */
const LIST_NAME: Record<ListType, string> = { expense: "Spending", income: "Income", savings: "Savings", all: "All" };

export default function TransactionsPage() {
  const {
    periodKey, setPeriodKey, today, transactions, bills, settings, currency, isLoading, txError,
    refetch, rules, settingsLoaded,
  } = useAppData();
  const { paydayOfMonth } = settings;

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
    return sortRows(scopedTxs.filter((t) => inList(t, listType)), sortField, sortDir);
  }, [scopedTxs, listType, sortField, sortDir]);

  const { summaryTotal, refunded, upcomingCount } = useMemo(() => listTotals(filtered, listType, today), [filtered, listType, today]);

  // Dates in this year read short; a span reaching another year names it.
  const span = (from: string, to: string) => formatSpanThisYear(from, to, today);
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

  const { saveNew, saveEdit, isBulkLoading, handleBulkExclude, handleBulkDefault, handleBulkCategoryChange, handleSingleCategory, handleMoneyIn, handleDelete } = useTransactionActions({
    selectedTxs, movable, bulkRule, clearSelection, refocusList, transactionsRef, setSelectCatSheet, setSingleCatTx,
  });

  // Money in: what each payment is, and the one whose kind is being chosen.
  const [moneyInTx, setMoneyInTx] = useState<Transaction | null>(null);
  const { salaryKeywords, notPayIds, defaultIncome, monthlyBudgets } = settings;
  const payRule = useMemo<PayRule>(
    () => ({ salaryKeywords, notPayIds, expectedPay: expectedPayOf({ defaultIncome, monthlyBudgets }) }),
    [salaryKeywords, notPayIds, defaultIncome, monthlyBudgets]
  );
  const moneyInOf = useCallback((tx: Transaction) => {
    if (tx.type !== "income" || tx.refund || tx.savingsMove || tx.category === "Savings") return undefined;
    return { label: MONEY_IN_LABEL[moneyInKind(tx, payRule)], canChange: canChooseMoneyIn(tx, payRule) };
  }, [payRule]);

  // Savings goals: the goal each savings row is in, and the one transfer whose goal is being chosen.
  const { goals, links, progress: goalProgress, createGoal, linkGoal } = useGoals();
  const [goalTx, setGoalTx] = useState<Transaction | null>(null);
  const goalOf = useCallback((tx: Transaction): string | null | undefined => {
    if (tx.category !== "Savings" || tx.excluded) return undefined;
    const id = goalIdOf(tx, goals, links);
    return id ? goals.find((g) => g.id === id)?.name ?? null : null;
  }, [goals, links]);
  // A statement transfer can bring every transfer with its name along, as a category rule does.
  const goalSameName = useMemo(() => {
    const keyword = goalTx?.source === "statement" ? ruleKeywordFor(goalTx.description) : null;
    return goalTx && keyword ? { keyword, name: ruleNameFor(goalTx.description, keyword) } : null;
  }, [goalTx]);
  const goalReach = useMemo(() => {
    if (!goalTx || !goalSameName) return 0;
    return transactions.filter((t) => t.id !== goalTx.id && t.source === "statement" && t.category === "Savings" && matchesGoalName(t.description, goalSameName.keyword)).length;
  }, [goalTx, goalSameName, transactions]);
  const pickGoal = (goal: { id: string; name: string } | null, everySameName: boolean) => {
    if (!goalTx) return;
    linkGoal([goalTx], goal, everySameName ? goalSameName?.keyword : undefined, goalSameName?.name).catch(() => {});
    setGoalTx(null);
  };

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
          paidBack={showRefund && filtered.some((t) => !t.excluded && isPaidBack(t))}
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
          showCategory
          allSelected={allSelected}
          onToggleAll={() => setSelected(allSelected ? new Set() : new Set(filtered.map((t) => t.id)))}
          selectMode={selectMode}
          selected={selected}
          today={today}
          onDelete={handleDelete}
          onEdit={handleEdit}
          onCheck={toggleSelect}
          onCategory={setSingleCatTx}
          moneyInOf={moneyInOf}
          onMoneyIn={setMoneyInTx}
          goalOf={goalOf}
          onGoal={setGoalTx}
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

      <MoneyInSheet
        open={!!moneyInTx}
        title={moneyInTx ? `What was the ${formatCurrency(moneyInTx.amount)} from ${senderName(moneyInTx.description)}?` : "What was this?"}
        current={moneyInTx ? moneyInKind(moneyInTx, payRule) : null}
        onPick={(kind) => { if (moneyInTx && moneyInKind(moneyInTx, payRule) !== kind) handleMoneyIn(moneyInTx, kind); setMoneyInTx(null); }}
        onClose={() => setMoneyInTx(null)}
      />

      <GoalSheet
        open={!!goalTx}
        key={goalTx?.id ?? "none"}
        title={!goalTx ? "Add to a goal" : goalOf(goalTx) ? `Goal for ${cleanDescription(goalTx.description)}` : `Add ${cleanDescription(goalTx.description)} to a goal`}
        current={goalTx ? goalIdOf(goalTx, goals, links) : null}
        progress={goalProgress}
        sameName={goalSameName}
        reach={goalReach}
        onPick={pickGoal}
        onCreate={async (fields, everySameName) => {
          if (!goalTx) return;
          const id = await createGoal(fields);
          await linkGoal([goalTx], { id, name: fields.name }, everySameName ? goalSameName?.keyword : undefined, goalSameName?.name);
          setGoalTx(null);
        }}
        onClose={() => setGoalTx(null)}
      />

      <Panel open={showAdd} onClose={() => setShowAdd(false)} title="Add transaction" className="overflow-y-auto" mobileClassName="max-h-[92vh]">
        <TransactionForm
          currency={currency}
          onSubmit={async (tx) => { await saveNew(tx); setShowAdd(false); }}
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
              await saveEdit(editingTx, updated);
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
