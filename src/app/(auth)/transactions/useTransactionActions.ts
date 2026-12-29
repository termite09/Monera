"use client";

import { useCallback, useState, type RefObject } from "react";
import { useAppData } from "@/contexts/AppDataContext";
import { notifyUndo } from "@/lib/notify";
import { ruleKeywordFor, ruleNameFor, withRuleFor } from "@/lib/ruleChanges";
import { cleanDescription, plural } from "@/lib/format";
import { refundPairNote } from "./refundPairNote";
import { quietly } from "./quietly";
import { MONEY_IN_CATEGORY } from "@/lib/moneyIn";
import type { Category, Transaction } from "@/types";
import type { NewTransaction, ChoicesSnapshot } from "@/hooks/useTransactions";

/** "“a”, “b” and “c”" */
const listOf = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** One row by its name, several by their count: "Zara", "3 transactions". */
const nameOrCount = (rows: Transaction[]) => (rows.length === 1 ? cleanDescription(rows[0].description) : plural(rows.length, "transaction"));

/** A snapshot with every override cleared, so the rows follow their rule instead of staying pinned. */
const withoutOverrides = (snap: ChoicesSnapshot): ChoicesSnapshot => ({
  ...snap,
  overrides: Object.fromEntries(Object.keys(snap.overrides).map((id) => [id, null])),
});

/** A rule is only made from statement rows: bills and your own entries keep the category you gave them. */
export const ruleKeywordForRow = (tx: Transaction) => (tx.source === "statement" ? ruleKeywordFor(tx.description) : null);

/** The rules ticked rows can make (one per name), or why there are none. */
export function ruleOptionFor(rows: Transaction[]): { keywords: string[]; names?: string[]; reason?: string } {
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

/**
 * What the Transactions page does to rows: leave out, count again, back to
 * automatic, move (with or without a rule), delete. Each saves, then offers
 * an undo that puts back exactly what was there.
 */
export function useTransactionActions({ selectedTxs, movable, bulkRule, clearSelection, refocusList, transactionsRef, setSelectCatSheet, setSingleCatTx }: {
  /** The ticked rows on screen. */
  selectedTxs: Transaction[];
  /** Of those, the ones "Move to…" acts on. */
  movable: Transaction[];
  /** The rules the ticked rows can make. */
  bulkRule: ReturnType<typeof ruleOptionFor>;
  clearSelection: () => void;
  /** Puts lost focus back on the page once a sheet has closed. */
  refocusList: () => void;
  /** The latest transactions, read by the stable row callbacks. */
  transactionsRef: RefObject<Transaction[]>;
  setSelectCatSheet: (open: boolean) => void;
  setSingleCatTx: (tx: Transaction | null) => void;
}) {
  const {
    transactions, rules, updateRules, snapshotChoices, restoreChoices, bulkExclude, bulkResetToDefault,
    bulkUpdateCategory, updateCategory, deleteManualTransaction, addManualTransaction, updateManualTransaction,
  } = useAppData();
  const [isBulkLoading, setIsBulkLoading] = useState(false);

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

  /** Says what money in was: paid back (comes off spending) or extra (on top of pay). */
  const handleMoneyIn = async (tx: Transaction, kind: "paid-back" | "extra") => {
    const name = cleanDescription(tx.description);
    const snap = snapshotChoices([tx.id]);
    // A failed save has already been reported by the save queue, and put back.
    try { await updateCategory(tx.id, MONEY_IN_CATEGORY[kind]); } catch { return; }
    notifyUndo(kind === "extra" ? `${name} counts as extra` : `${name} comes off your spending`, quietly(() => restoreChoices(snap)));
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
  }, [deleteManualTransaction, addManualTransaction, bulkExclude, transactionsRef]);

  const saveNew = async (entry: NewTransaction) => {
    const id = await addManualTransaction(entry);
    notifyUndo(`Added ${cleanDescription(entry.description)}`, quietly(() => deleteManualTransaction(id)));
  };

  const saveEdit = async (before: Transaction, entry: NewTransaction) => {
    await updateManualTransaction(before.id, entry);
    const { date, description, amount, type, currency, category, notes } = before;
    // Whether it's left out is saved apart from the entry, so an edit or its undo never changes that.
    notifyUndo(`Saved ${cleanDescription(entry.description)}`, quietly(() =>
      updateManualTransaction(before.id, { date, description, amount, type, currency, category, notes, excluded: false })
    ));
  };

  return { saveNew, saveEdit, isBulkLoading, handleBulkExclude, handleBulkDefault, handleBulkCategoryChange, handleSingleCategory, handleMoneyIn, handleDelete };
}
