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
import { compareBy, downloadCsv, inList, initialFilters, listTotals, saveFilters, type Filters, type SortField } from "./listState";
import { useListShortcuts } from "./useListShortcuts";
import { notifyUndo } from "@/lib/notify";
import { getPeriodRange, inRange } from "@/lib/periods";
import { periodDate } from "@/lib/earlyPay";
import { formatShortDate, cleanDescription, plural } from "@/lib/format";
import { refundPairNote } from "./refundPairNote";
import { useRowSelection } from "./useRowSelection";
import { roundMoney } from "@/lib/utils";
import { Category, Transaction } from "@/types";

const TRANSACTIONS_SLIDES = [
  {
    title: "Everything you spent",
    body: "Every transaction from your Revolut statements, for the pay period shown at the top. Search, or filter by category to find something.",
  },
  {
    title: "Fix a category",
    body: "Tick the box on one or more rows, then choose Move to… to put them in Needs, Wants or Savings. Shift-click to tick a run of rows at once.",
  },
  {
    title: "Leave things out",
    body: "Transfers between your own accounts shouldn't count as spending. Tick them and choose Leave out — you can undo it straight away.",
  },
];

const PAGE_SIZE = 50;

/** What the list's total is, so the number never stands alone. */
const TOTAL_LABEL: Record<ListType, string> = { expense: "Spent", income: "Received", savings: "Saved", all: "Net" };

export default function TransactionsPage() {
  const {
    periodKey, setPeriodKey, transactions, bills, settings, currency, isLoading, txError,
    addManualTransaction, deleteManualTransaction, updateManualTransaction, bulkUpdateCategory, updateCategory,
    bulkExclude, bulkResetToDefault, refetch,
  } = useAppData();
  const { paydayOfMonth } = settings;
  const today = useToday();

  const searchParams = useSearchParams();
  const [filters, setFilters] = useState(() => initialFilters(searchParams.get("category")));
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
      sortDir: f.sortField !== field ? (field === "date" ? "desc" : "asc") : f.sortDir === "asc" ? "desc" : "asc",
    }));
    setPage(1);
  }, []);

  const handleRangeMode = (mode: RangeMode) => {
    // Starting a custom range pre-fills it with the period on screen.
    const range = getPeriodRange(periodKey, paydayOfMonth);
    changeFilters(
      mode === "custom" && (!customFrom || !customTo)
        ? { rangeMode: mode, customFrom: range.from, customTo: range.to }
        : { rangeMode: mode }
    );
  };

  // Everything in the chosen dates (a custom range, or the pay period on screen),
  // with that span's recurring bills, narrowed by category and search.
  const scopedTxs = useMemo(() => {
    const range = customActive ? { from: customFrom, to: customTo } : getPeriodRange(periodKey, paydayOfMonth);
    const query = search.trim().toLowerCase();
    return [...transactions, ...bills(range.from, range.to)].filter(
      (t) =>
        // A pay period places early pay by the payday it counts from; custom dates go by the date itself.
        inRange(customActive ? t.date : periodDate(t), range) &&
        (category === "All" || t.category === category) &&
        (!query || t.description.toLowerCase().includes(query))
    );
  }, [transactions, bills, periodKey, paydayOfMonth, category, search, customActive, customFrom, customTo]);

  const filtered = useMemo(() => {
    const compare = compareBy[sortField];
    return scopedTxs
      .filter((t) => inList(t, listType))
      .sort((a, b) => (sortDir === "desc" ? -compare(a, b) : compare(a, b)));
  }, [scopedTxs, listType, sortField, sortDir]);

  const { summaryTotal, grossExpense, refunded, upcomingCount } = useMemo(() => listTotals(filtered, listType, today), [filtered, listType, today]);

  const rangeLabel = customActive ? `${formatShortDate(customFrom)} – ${formatShortDate(customTo)}` : undefined;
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
      if (undoMessage && undoRun) notifyUndo(undoMessage, undoRun, note?.description, note?.fix);
    } finally {
      setIsBulkLoading(false);
    }
  };

  const handleBulkExclude = (exclude: boolean) => {
    const ids = [...selected];
    const leaving = scopedTxs.filter((t) => selected.has(t.id));
    const note = exclude ? refundPairNote(leaving, transactions, bulkExclude) : undefined;
    runBulk(
      () => bulkExclude(ids, exclude),
      exclude && leaving.length === 1 && note
        ? `Left out ${cleanDescription(leaving[0].description)}`
        : `${exclude ? "Left out" : "Counted"} ${plural(ids.length, "transaction")}${exclude ? "" : " again"}`,
      () => bulkExclude(ids, !exclude),
      note
    );
  };

  const handleBulkDefault = () => {
    const ids = [...selected];
    runBulk(() => bulkResetToDefault(ids));
  };

  const handleBulkCategoryChange = async (cat: Category) => {
    const moved = scopedTxs.filter((t) => selected.has(t.id) && t.type !== "income");
    clearSelection();
    setSelectCatSheet(false);
    if (moved.length === 0) return;
    const before = moved.map((t) => ({ txId: t.id, category: t.category }));
    await bulkUpdateCategory(moved.map((t) => ({ txId: t.id, category: cat })));
    notifyUndo(`Moved ${moved.length} to ${cat}`, () => bulkUpdateCategory(before));
  };

  const handleSingleCategory = async (tx: Transaction, cat: Category) => {
    setSingleCatTx(null);
    if (tx.category === cat) return;
    const before = tx.category;
    await updateCategory(tx.id, cat);
    notifyUndo(`Moved ${cleanDescription(tx.description)} to ${cat}`, () => updateCategory(tx.id, before));
  };

  const handleDelete = useCallback(async (id: string) => {
    const tx = transactionsRef.current.find((t) => t.id === id);
    await deleteManualTransaction(id);
    if (!tx) return;
    const { date, description, amount, type, currency: txCurrency, category: cat, notes, excluded } = tx;
    // Added back counted, then left out again the usual way, so "Count again"
    // can bring it back later (a left-out flag saved on the entry itself couldn't be cleared).
    notifyUndo(`Deleted ${cleanDescription(description)}`, async () => {
      const restoredId = await addManualTransaction({ date, description, amount, type, currency: txCurrency, category: cat, notes, excluded: false });
      if (excluded) await bulkExclude([restoredId], true);
    });
  }, [deleteManualTransaction, addManualTransaction, bulkExclude]);

  const handleEdit = useCallback((id: string) => {
    setEditingTx(transactionsRef.current.find((t) => t.id === id) ?? null);
  }, []);

  // Download what's on screen (things that have happened) as a CSV file.
  const exportCsv = () =>
    downloadCsv(
      filtered.filter((t) => t.date <= today),
      `monera-transactions-${customActive ? `${customFrom}-to-${customTo}` : periodKey}.csv`
    );
  useListShortcuts(clearSelection);

  const allSelected = filtered.length > 0 && filtered.every((t) => selected.has(t.id));
  const sort = { field: sortField, dir: sortDir };
  const incurredCount = filtered.length - upcomingCount;

  return (
    <PageShell>
      <Header
        periodKey={periodKey}
        onPeriodChange={setPeriodKey}
        paydayOfMonth={paydayOfMonth}
        isLoading={isLoading}
        navLabel={rangeLabel}
      />

      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-4 md:max-w-[1040px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-foreground">Transactions</h1>
        {txError && <ErrorState message={txError} onRetry={refetch} />}

        <TransactionFilters
          search={search}
          onSearchChange={(v) => { setFilters((f) => ({ ...f, search: v })); setPage(1); }}
          listType={listType}
          onListTypeChange={(v) => changeFilters(v === "income" || v === "savings" ? { listType: v, category: "All" } : { listType: v })}
          category={category}
          onCategoryChange={(v) => changeFilters({ category: v })}
          rangeMode={rangeMode}
          onRangeModeChange={handleRangeMode}
          customFrom={customFrom}
          onCustomFromChange={(v) => changeFilters({ customFrom: v })}
          customTo={customTo}
          onCustomToChange={(v) => changeFilters({ customTo: v })}
          onAdd={() => setShowAdd(true)}
        />

        <ListSummary
          count={incurredCount}
          label={TOTAL_LABEL[listType]}
          total={summaryTotal}
          gross={grossExpense}
          refunded={refunded}
          showRefund={showRefund}
          canExport={filtered.length > 0}
          onExport={exportCsv}
        />

        <TransactionList
          isLoading={isLoading}
          rows={visibleRows}
          total={filtered.length}
          empty={txError && transactions.length === 0 ? "load-error" : searching ? "search" : "filters"}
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
        {selectMode && <div className="h-32 lg:hidden" aria-hidden />}
      </div>

      {selectMode && (
        <BulkActionBar
          selectedCount={selected.size}
          selectedTotal={selectedTotal}
          isBulkLoading={isBulkLoading}
          hasIncluded={selectedTxs.some((t) => !t.excluded)}
          hasExcluded={selectedTxs.some((t) => t.excluded)}
          hasDefaultable={selectedTxs.some((t) => t.categorySource === "override" || t.excluded)}
          hasExpensesSelected={selectedTxs.some((t) => t.type !== "income")}
          onExclude={() => handleBulkExclude(true)}
          onInclude={() => handleBulkExclude(false)}
          onCategory={() => setSelectCatSheet(true)}
          onDefault={handleBulkDefault}
          onClear={clearSelection}
        />
      )}

      <CategorySheet
        open={selectCatSheet || !!singleCatTx}
        title={singleCatTx ? `Move ${cleanDescription(singleCatTx.description)} to…` : `Move ${selected.size} to…`}
        current={singleCatTx?.category}
        onPick={(cat) => (singleCatTx ? handleSingleCategory(singleCatTx, cat) : handleBulkCategoryChange(cat))}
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
