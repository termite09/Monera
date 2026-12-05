"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Trash2, Plus, Search } from "lucide-react";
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

/** A rule while it's being edited. The id is local only — it keeps a row stable while its keyword changes. */
interface DraftRule extends CategoryRule {
  id: number;
}

let nextId = 0;
const withId = (rule: CategoryRule): DraftRule => ({ ...rule, id: nextId++ });

/**
 * Keyword → category rules, saved as you go: adding, removing and changing a
 * category save straight away (with Undo); a keyword saves when you leave the
 * field or press Enter, so typing doesn't write on every key. Mount with a `key` to reset.
 */
export function RulesForm({ rules, updateRules }: {
  rules: CategoryRule[];
  updateRules: (next: CategoryRule[], before: CategoryRule[]) => Promise<CategoryRule[]>;
}) {
  const [items, setItems] = useState(() => rules.map(withId));
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<Category | "">("");
  const [newKw, setNewKw] = useState("");
  const [newCat, setNewCat] = useState<Category>("Wants");
  const [dupError, setDupError] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);

  // The latest list and saved rules, for saves and undos that run after later changes.
  const itemsRef = useRef(items);
  const rulesRef = useRef(rules);
  useLayoutEffect(() => {
    itemsRef.current = items;
    rulesRef.current = rules;
  });

  /** Applies a change to the latest list and saves the result. */
  // The list as last saved from here: what a save's edit is worked out against
  // (typing changes the rows on screen before the keyword is saved).
  const committedRef = useRef<CategoryRule[]>(rules);
  const commit = (change: (prev: DraftRule[]) => DraftRule[]) => {
    const next = change(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
    const plain = (list: DraftRule[]) => list.map(({ keyword, category }) => ({ keyword, category }));
    const before = committedRef.current;
    committedRef.current = plain(next);
    updateRules(plain(next), before)
      .then((saved) => {
        if (itemsRef.current === next) committedRef.current = saved;
        // Show what was saved (it can include another device's rules), unless more changes came since.
        if (itemsRef.current === next && JSON.stringify(plain(next)) !== JSON.stringify(saved)) {
          const shown = saved.map(withId);
          itemsRef.current = shown;
          setItems(shown);
        }
      })
      .catch(() => {
        // useRules has put the saved rules back and said so; show those again.
        committedRef.current = rulesRef.current;
        setItems(rulesRef.current.map(withId));
      });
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

  const handleAddRule = () => {
    const keyword = newKw.trim().toLowerCase();
    if (!keyword) return;
    if (items.some((r) => r.keyword === keyword)) {
      setDupError(true);
      return;
    }
    setDupError(false);
    const added = withId({ keyword, category: newCat });
    commit((prev) => [added, ...prev]);
    notifyUndo(`Added a rule for “${keyword}”`, () => commit((prev) => prev.filter((r) => r.id !== added.id)));
    setNewKw("");
    setNewCat("Wants");
  };
  const updateRule = (id: number, patch: Partial<CategoryRule>) =>
    edit((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const changeCategory = (rule: DraftRule, category: Category) => {
    if (rule.category === category) return;
    const before = rule.category;
    commit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, category } : r)));
    notifyUndo(`Moved “${rule.keyword}” to ${category}`, () => commit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, category: before } : r))));
  };
  /** Saves a typed keyword, unless it's unchanged; an empty one goes back to what was saved. */
  const commitKeyword = (rule: DraftRule) => {
    const saved = rulesRef.current;
    const keyword = rule.keyword.trim();
    if (!keyword) {
      const index = itemsRef.current.findIndex((r) => r.id === rule.id);
      const original = saved[index]?.keyword;
      if (original) edit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, keyword: original } : r)));
      return;
    }
    const current = itemsRef.current.map(({ keyword: k, category }) => ({ keyword: k, category }));
    if (JSON.stringify(current) === JSON.stringify(saved)) return;
    commit((prev) => prev.map((r) => (r.id === rule.id ? { ...r, keyword } : r)));
  };
  const removeRules = (ids: Set<number>) => {
    const removed = itemsRef.current.flatMap((rule, index) => (ids.has(rule.id) ? [{ rule, index }] : []));
    if (removed.length === 0) return;
    commit((prev) => prev.filter((r) => !ids.has(r.id)));
    notifyUndo(removed.length === 1 ? `Removed the rule for “${removed[0].rule.keyword}”` : `Removed ${removed.length} rules`, () => restore(removed));
  };

  const exitSelectMode = () => { setSelectMode(false); setSelected(new Set()); setConfirmDelete(false); };

  const handleBulkDelete = () => {
    removeRules(selected);
    exitSelectMode();
  };

  const visible = items.filter((r) =>
    (!search || r.keyword.includes(search.toLowerCase())) && (!catFilter || r.category === catFilter)
  );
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
          Teach Monera where things belong: any transaction containing a word goes into that category. If two rules match, the first one wins.
        </p>
      </div>

      {/* Add new */}
      <Card>
        <CardHeader className="pb-3 pt-4 px-4">
          <CardTitle className="text-lg font-semibold text-foreground">Add a rule</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rule-kw">Keyword (in description)</Label>
            <Input
              id="rule-kw"
              value={newKw}
              onChange={(e) => { setNewKw(e.target.value); setDupError(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") handleAddRule(); }}
              placeholder="e.g. netflix"
              className={cn("h-11", dupError && "border-destructive focus-visible:ring-destructive")}
            />
            {dupError && (
              <p className="text-xs text-destructive">There’s already a rule for this word.</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rule-cat">Category</Label>
            <NativeSelect id="rule-cat" value={newCat} onChange={(e) => setNewCat(e.target.value as Category)} className="h-11 font-medium">
              {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </NativeSelect>
          </div>
          <Button onClick={handleAddRule} variant="outline" className="w-full">
            <Plus size={16} className="mr-1.5" aria-hidden />
            Add rule
          </Button>
        </CardContent>
      </Card>

      {/* Search + category filter row */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rules…"
            aria-label="Search rules"
            className="h-11 pl-9"
          />
        </div>
        <NativeSelect
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as Category | "")}
          aria-label="Filter rules by category"
          className="h-11 px-2 shrink-0"
        >
          <option value="">All</option>
          {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </NativeSelect>
      </div>

      {/* List header */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground max-w-[65ch]">{visible.length} of {items.length} rules</p>
        {!selectMode ? (
          <button type="button" onClick={() => setSelectMode(true)} className="tap-area text-xs text-primary hover:underline">
            Select
          </button>
        ) : (
          <div className="flex items-center gap-3">
            <button type="button" onClick={toggleSelectAll} className="tap-area text-xs text-primary hover:underline">
              {allVisibleSelected ? "Deselect all" : "Select all"}
            </button>
            <button type="button" onClick={exitSelectMode} className="tap-area text-xs text-muted-foreground hover:underline">
              Cancel
            </button>
          </div>
        )}
      </div>

      <Card className="overflow-hidden">
        <CardContent className="p-0 max-h-[60vh] overflow-y-auto">
          <div className="divide-y divide-border">
            {visible.map((r) => (
              <div key={r.id} className="flex items-center gap-2 py-2 px-3">
                {selectMode && (
                  <input
                    type="checkbox"
                    checked={selected.has(r.id)}
                    onChange={() => toggleSelected(r.id)}
                    aria-label={`Select rule ${r.keyword}`}
                    className="size-5 rounded accent-primary shrink-0 cursor-pointer"
                  />
                )}
                <Input
                  value={r.keyword}
                  onChange={(e) => updateRule(r.id, { keyword: e.target.value })}
                  onBlur={() => commitKeyword(r)}
                  onKeyDown={(e) => { if (e.key === "Enter") commitKeyword(r); }}
                  disabled={selectMode}
                  aria-label="Shop name contains"
                  className="flex-1 min-w-0 h-11 sm:h-8 px-2 rounded-md bg-background focus-visible:ring-1 focus-visible:ring-offset-0 disabled:opacity-60 disabled:cursor-default"
                />
                <NativeSelect
                  value={r.category}
                  onChange={(e) => changeCategory(r, e.target.value as Category)}
                  disabled={selectMode}
                  aria-label={`Category for ${r.keyword || "this rule"}`}
                  className={cn("h-11 sm:h-8 px-2 rounded-md bg-background text-xs font-medium", getCategoryTextClass(r.category))}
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
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Bulk delete action bar */}
      {selectMode && selected.size > 0 && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-sm text-foreground">{selected.size} rule{selected.size !== 1 ? "s" : ""} selected</p>
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <p className="text-xs text-muted-foreground">Are you sure?</p>
              <button type="button" onClick={handleBulkDelete} className="tap-area text-xs font-medium text-destructive hover:underline">Delete</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="tap-area text-xs text-muted-foreground hover:underline">Cancel</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="tap-area flex items-center gap-1.5 text-sm font-medium text-destructive hover:underline">
              <Trash2 size={14} aria-hidden />
              Delete {selected.size}
            </button>
          )}
        </div>
      )}

    </div>
  );
}
