"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trash2, Plus, Search, Pencil, Check } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { getCategoryTextClass } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { BUDGET_CATEGORIES } from "@/config/constants";
import { notifyUndo } from "@/lib/notify";
import { Category, CategoryRule } from "@/types";
import { withRuleFor } from "@/lib/ruleChanges";
import { type DraftRule, plainRules, rowsBack, rowsFor, sameRules, withId } from "./rulesList";
import { sayNotSaved } from "./saveFailed";

/** Search and the category filter only help with a longer list (the same as Bills). */
const SEARCH_FROM = 6;

/**
 * Keyword → category rules, saved as you go: adding, removing and changing a
 * category save straight away (with Undo); a keyword saves when you leave the
 * field or press Enter, so typing doesn't write on every key. While nothing is
 * being typed or saved, the list follows the saved rules (a refresh from Drive,
 * another device, a failed save put back). A typed rule word that isn't added
 * yet counts as unsaved (`onDirtyChange`). Mount with a `key` to reset.
 */
export function RulesForm({ rules, updateRules, onDirtyChange }: {
  rules: CategoryRule[];
  updateRules: (next: CategoryRule[], before: CategoryRule[]) => Promise<CategoryRule[]>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [items, setItems] = useState(() => rules.map(withId));
  // The saved rules the rows were last built from or saved as: what a save's edit is worked out against.
  const [base, setBase] = useState(rules);
  // Saves on their way to Drive; the list only follows the saved rules once they've all landed.
  const [saving, setSaving] = useState(0);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<Category | "">("");
  const [newKw, setNewKw] = useState("");
  const [newCat, setNewCat] = useState<Category>("Wants");
  const [dupError, setDupError] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The rule whose keyword is being typed, and what it was, so Escape can put it back.
  const [editing, setEditing] = useState<{ id: number; original: string } | null>(null);
  // The same, read by handlers: Enter removes the field, and the blur that can follow must not save it twice.
  const editingRef = useRef(editing);
  // The row that just saved a new category or word, for a short "Saved" on it:
  // a row's dropdown saves straight away, unlike the drafts on Basics and Period.
  const [justSaved, setJustSaved] = useState<number | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashSaved = (id: number) => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
    setJustSaved(id);
    savedTimer.current = setTimeout(() => setJustSaved(null), 2000);
  };
  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);
  // A rename refused because another rule has that word.
  const [renameError, setRenameError] = useState<number | null>(null);
  // What gets focus once it appears: a row's word (by id), or the "Word in the name" field.
  const focusNext = useRef<number | "add" | null>(null);
  const focusRef = (key: number | "add") => (el: HTMLElement | null) => {
    if (el && focusNext.current === key) { focusNext.current = null; el.focus(); }
  };

  // Nothing typed or on its way, but the saved rules moved on: show them (React's
  // "adjust state while rendering" pattern, so there's no flash of the old list).
  if (editing === null && saving === 0 && !sameRules(rules, base)) {
    setBase(rules);
    setItems(rowsFor(rules, items));
  }

  // The latest list and base, for saves and undos that run after later changes.
  const itemsRef = useRef(items);
  const baseRef = useRef(base);
  const newKwRef = useRef(newKw);
  useLayoutEffect(() => {
    itemsRef.current = items;
    baseRef.current = base;
    newKwRef.current = newKw;
  });

  /** Applies a change to the latest list and saves the result; resolves with whether it saved. */
  const commit = (change: (prev: DraftRule[]) => DraftRule[]): Promise<boolean> => {
    const next = change(itemsRef.current);
    const before = baseRef.current;
    const after = plainRules(next);
    itemsRef.current = next;
    baseRef.current = after;
    setItems(next);
    setBase(after);
    setRenameError(null);
    setSaving((n) => n + 1);
    return updateRules(after, before)
      .then(() => true, (err) => {
        sayNotSaved(err);
        // Not saved: unless more changes came since, show the list as it was,
        // so nothing looks saved that isn't. Drive's copy follows.
        if (itemsRef.current === next) {
          const shown = rowsBack(before, next);
          itemsRef.current = shown;
          baseRef.current = before;
          setItems(shown);
          setBase(before);
        }
        return false;
      })
      .finally(() => setSaving((n) => n - 1));
  };
  /** Changes a row on screen only (typing), saved later by commitKeyword. */
  const edit = (change: (prev: DraftRule[]) => DraftRule[]) => setItems(change);
  /** Puts removed rows back where they were. */
  const restore = (removed: { rule: DraftRule; index: number }[]) =>
    commit((prev) => {
      const next = [...prev];
      for (const { rule, index } of removed) if (!next.some((r) => r.id === rule.id)) next.splice(Math.min(index, next.length), 0, rule);
      return next;
    });

  const startEditing = (r: DraftRule) => {
    const e = { id: r.id, original: r.keyword };
    editingRef.current = e;
    setEditing(e);
    setRenameError(null);
  };
  const finishEditing = (r: DraftRule, keep: boolean) => {
    const e = editingRef.current;
    if (!e || e.id !== r.id) return;
    editingRef.current = null;
    if (keep) commitKeyword(r, e.original);
    else edit((prev) => prev.map((x) => (x.id === r.id ? { ...x, keyword: e.original } : x)));
    setEditing(null);
  };

  const handleAddRule = () => {
    const keyword = newKw.trim().toLowerCase();
    if (!keyword) return;
    if (items.some((r) => r.keyword === keyword)) {
      setDupError(true);
      return;
    }
    setDupError(false);
    const category = newCat;
    const added = withId({ keyword, category });
    // Placed like a rule made from Transactions: at the top, but after any longer
    // rule containing the word, so "uber" never takes over "uber eats".
    commit((prev) => {
      const at = withRuleFor(plainRules(prev), keyword, category).findIndex((r) => r.keyword === keyword);
      return [...prev.slice(0, at), added, ...prev.slice(at)];
    }).then((saved) => {
      if (saved) notifyUndo(`Added a rule for “${keyword}”`, () => commit((prev) => prev.filter((r) => r.id !== added.id)));
      // Not saved: put what was typed back, unless something new was typed meanwhile.
      else if (!newKwRef.current.trim()) { setNewKw(keyword); setNewCat(category); }
    });
    setNewKw("");
    setNewCat("Wants");
  };
  const updateRule = (id: number, patch: Partial<CategoryRule>) =>
    edit((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const changeCategory = (rule: DraftRule, category: Category) => {
    if (rule.category === category) return;
    const before = rule.category;
    commit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, category } : r))).then((saved) => {
      if (!saved) return;
      flashSaved(rule.id);
      notifyUndo(`Moved “${rule.keyword}” to ${category}`, () => commit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, category: before } : r))));
    });
  };
  /**
   * Saves a typed keyword. Empty, unchanged, or already another rule's word: it
   * goes back to what it was (with a note for the last), so one rule never
   * silently takes over another. Saved in lower case, like added rules.
   */
  const commitKeyword = (rule: DraftRule, original: string) => {
    const keyword = rule.keyword.trim().toLowerCase();
    const putBack = () => edit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, keyword: original } : r)));
    if (!keyword || keyword === original) return putBack();
    if (itemsRef.current.some((r) => r.id !== rule.id && r.keyword === keyword)) {
      putBack();
      setRenameError(rule.id);
      return;
    }
    setRenameError(null);
    commit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, keyword } : r))).then((saved) => {
      if (saved) {
        flashSaved(rule.id);
        return notifyUndo(`Renamed “${original}” to “${keyword}”`, () => commit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, keyword: original } : r))));
      }
      // Not saved: open the word again with what was typed, ready to try again,
      // unless another word is being typed, the row has moved on, or focus has
      // gone somewhere outside the list (the reopened field takes focus).
      const row = itemsRef.current.find((r) => r.id === rule.id);
      const focus = document.activeElement;
      const focusFree = !focus || focus === document.body || !!focus.closest("[data-rules-list]");
      if (editingRef.current || row?.keyword !== original || !focusFree) return;
      edit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, keyword } : r)));
      const e = { id: rule.id, original };
      editingRef.current = e;
      setEditing(e);
    });
  };
  const removeRules = (ids: Set<number>) => {
    const removed = itemsRef.current.flatMap((rule, index) => (ids.has(rule.id) ? [{ rule, index }] : []));
    if (removed.length === 0) return;
    // Focus moves to the next rule on screen (or the one before); with none left, to adding one.
    const shown = visible.filter((r) => !ids.has(r.id));
    const at = visible.findIndex((r) => ids.has(r.id));
    const neighbour = shown[at] ?? shown[at - 1];
    focusNext.current = neighbour ? neighbour.id : "add";
    commit((prev) => prev.filter((r) => !ids.has(r.id))).then((saved) => {
      if (saved) notifyUndo(removed.length === 1 ? `Removed the rule for “${removed[0].rule.keyword}”` : `Removed ${removed.length} rules`, () => restore(removed));
    });
  };

  const exitSelectMode = () => { setSelectMode(false); setSelected(new Set()); setConfirmDelete(false); };

  const visible = items.filter((r) =>
    (!search || r.keyword.includes(search.toLowerCase())) && (!catFilter || r.category === catFilter)
  );
  const filtering = !!search || !!catFilter;
  // Only the ticked rows on screen count, and only they are removed: rules a search or filter hides are never removed unseen.
  const chosen = visible.filter((r) => selected.has(r.id));

  const handleBulkDelete = () => {
    removeRules(new Set(chosen.map((r) => r.id)));
    exitSelectMode();
  };

  // A rule word typed but not added, or a rename typed but not saved, would be lost by leaving.
  const editingRow = editing && items.find((r) => r.id === editing.id);
  const dirty = newKw.trim() !== "" || (!!editing && !!editingRow && editingRow.keyword.trim().toLowerCase() !== editing.original);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));

  const toggleSelectAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of visible) {
        if (allVisibleSelected) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  };

  const toggleSelected = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">Rules</h2>
        <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">
          A transaction whose name contains the word goes into that category. You can also make one by moving a transaction to another category. Changes here save straight away.
        </p>
      </div>

      {/* Add new */}
      <Card>
        <CardHeader className="pb-3 pt-4 px-4">
          <CardTitle className="text-lg font-semibold text-foreground"><h3>Add a rule</h3></CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 flex flex-col gap-3 sm:grid sm:grid-cols-[1fr_9rem_auto] sm:items-start">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rule-kw">Word in the name</Label>
            <Input
              id="rule-kw"
              ref={focusRef("add")}
              value={newKw}
              onChange={(e) => { setNewKw(e.target.value); setDupError(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") handleAddRule(); }}
              placeholder="e.g. netflix"
              aria-invalid={dupError}
              aria-describedby={dupError ? "rule-kw-err" : undefined}
              className={cn("h-11 sm:h-10", dupError && "border-destructive focus-visible:ring-destructive")}
            />
            {dupError && (
              <p id="rule-kw-err" role="alert" className="text-xs text-destructive">There’s already a rule for this word.</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rule-cat">Category</Label>
            <NativeSelect id="rule-cat" value={newCat} onChange={(e) => setNewCat(e.target.value as Category)} className="h-11 sm:h-10 font-medium">
              {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </NativeSelect>
          </div>
          <Button onClick={handleAddRule} variant="outline" className="w-full h-11 sm:h-10 sm:w-auto sm:mt-[1.375rem]">
            <Plus size={16} className="mr-1.5" aria-hidden />
            Add rule
          </Button>
        </CardContent>
      </Card>

      {/* Search + category filter: only with a longer list (or while one is in use, so it can be cleared) */}
      {(items.length >= SEARCH_FROM || filtering) && (
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rules…"
              aria-label="Search rules"
              className="h-11 sm:h-10 pl-9"
            />
          </div>
          <NativeSelect
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as Category | "")}
            aria-label="Filter rules by category"
            className="h-11 sm:h-10 px-2 shrink-0"
          >
            <option value="">All</option>
            {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </NativeSelect>
        </div>
      )}

      {items.length === 0 ? (
        <Card>
          <CardContent className="p-3">
            <p className="text-sm text-muted-foreground text-center py-6">No rules yet</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* List header */}
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground max-w-[65ch]">
              {filtering ? `${visible.length} of ${items.length} rules` : `${items.length} rule${items.length === 1 ? "" : "s"}`}
            </p>
            {selectMode ? (
              <div className="flex items-center gap-3">
                {visible.length > 0 && (
                  <button type="button" onClick={toggleSelectAll} className="tap-area inline-flex items-center min-h-11 px-2 text-sm sm:min-h-0 sm:px-0 sm:text-xs text-primary hover:underline">
                    {allVisibleSelected ? "Deselect all" : "Select all"}
                  </button>
                )}
                <button type="button" onClick={exitSelectMode} className="tap-area inline-flex items-center min-h-11 px-2 -mr-2 text-sm sm:min-h-0 sm:px-0 sm:mr-0 sm:text-xs text-muted-foreground hover:underline">
                  Cancel
                </button>
              </div>
            ) : (
              // Picking several only helps with more than one.
              items.length > 1 && (
                <button type="button" onClick={() => setSelectMode(true)} className="tap-area inline-flex items-center min-h-11 px-2 -mr-2 text-sm sm:min-h-0 sm:px-0 sm:mr-0 sm:text-xs text-primary hover:underline">
                  Select
                </button>
              )
            )}
          </div>

          <Card className="overflow-hidden">
            {/* Part of the page, not a scroll box inside it. */}
            <CardContent className="p-0">
              {visible.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No rules match</p>
              ) : (
                <div data-rules-list className="divide-y divide-border">
                  {visible.map((r) => (
                    <div key={r.id} className="py-2 px-3">
                      <div className="flex items-center gap-2">
                        {selectMode && (
                          <input
                            type="checkbox"
                            checked={selected.has(r.id)}
                            onChange={() => toggleSelected(r.id)}
                            aria-label={`Select rule ${r.keyword}`}
                            className="size-5 rounded accent-primary shrink-0 cursor-pointer"
                          />
                        )}
                        {editing?.id === r.id ? (
                          <Input
                            autoFocus
                            value={r.keyword}
                            onChange={(e) => updateRule(r.id, { keyword: e.target.value })}
                            onBlur={() => finishEditing(r, true)}
                            onKeyDown={(e) => {
                              // preventDefault: the key must not also "press" the row button that gets focus back.
                              if (e.key === "Enter") { e.preventDefault(); focusNext.current = r.id; finishEditing(r, true); }
                              if (e.key === "Escape") { e.preventDefault(); focusNext.current = r.id; finishEditing(r, false); }
                            }}
                            aria-label={`Word for the “${editing.original}” rule`}
                            className="flex-1 min-w-0 h-11 sm:h-10 px-2 rounded-md bg-background focus-visible:ring-1 focus-visible:ring-offset-0"
                          />
                        ) : (
                          // Reads as a list, with a pencil (always shown) to say the word can be changed.
                          <button
                            type="button"
                            ref={focusRef(r.id)}
                            onClick={() => startEditing(r)}
                            disabled={selectMode}
                            aria-label={`Edit rule ${r.keyword}`}
                            aria-describedby={renameError === r.id ? `rule-err-${r.id}` : undefined}
                            className="flex-1 min-w-0 min-h-11 sm:min-h-10 px-2 flex items-center gap-1.5 text-left text-sm text-foreground rounded-md hover:bg-secondary disabled:hover:bg-transparent disabled:cursor-default transition-colors"
                          >
                            {/* Phones wrap a long word rather than cut it short; wider screens have the room. */}
                            <span className="min-w-0 break-words sm:truncate">{r.keyword}</span>
                            {!selectMode && <Pencil size={12} aria-hidden className="shrink-0 text-muted-foreground" />}
                            {/* The Undo message announces the change; this is the quiet, in-place sign. */}
                            {justSaved === r.id && (
                              <span aria-hidden className="ml-auto shrink-0 inline-flex items-center gap-1 text-xs font-medium text-status-ok">
                                <Check size={12} aria-hidden />
                                Saved
                              </span>
                            )}
                          </button>
                        )}
                        <NativeSelect
                          value={r.category}
                          onChange={(e) => changeCategory(r, e.target.value as Category)}
                          disabled={selectMode}
                          aria-label={`Category for ${r.keyword || "this rule"}`}
                          className={cn("h-11 sm:h-10 px-2 rounded-md bg-background text-sm font-medium", getCategoryTextClass(r.category))}
                        >
                          {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </NativeSelect>
                        {!selectMode && (
                          <button
                            type="button"
                            onClick={() => removeRules(new Set([r.id]))}
                            className="text-muted-foreground hover:text-destructive transition-colors size-11 sm:size-8 flex items-center justify-center rounded-md shrink-0"
                            aria-label={`Remove ${r.keyword}`}
                          >
                            <Trash2 size={15} aria-hidden />
                          </button>
                        )}
                      </div>
                      {renameError === r.id && (
                        <p id={`rule-err-${r.id}`} role="alert" className="text-xs text-destructive mt-1 px-2">
                          There’s already a rule for that word, so the rename was undone.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {items.length > 1 && (
        <p className="text-xs text-muted-foreground -mt-2">When two rules match, the one higher in the list wins.</p>
      )}

      {/* Bulk remove bar: counts only the ticked rules on screen, which are the ones removed */}
      {selectMode && chosen.length > 0 && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-sm text-foreground">{chosen.length} rule{chosen.length !== 1 ? "s" : ""} selected</p>
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <p className="text-xs text-muted-foreground">Are you sure?</p>
              <button type="button" onClick={handleBulkDelete} className="tap-area text-xs font-medium text-destructive hover:underline">Remove</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="tap-area text-xs text-muted-foreground hover:underline">Cancel</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="tap-area flex items-center gap-1.5 text-sm font-medium text-destructive hover:underline">
              <Trash2 size={14} aria-hidden />
              Remove {chosen.length}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
