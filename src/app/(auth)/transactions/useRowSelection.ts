import { useCallback, useRef, useState } from "react";

/**
 * Which rows are ticked. Shift-click ticks the run of rows between the last
 * pick and this one; the page keeps `visibleIdsRef` up to date with the rows on
 * screen, so `toggleSelect` stays stable and ticking one row doesn't re-render
 * the others. Ticking never dismisses a pending Undo: the action bar lifts
 * the toast above itself instead (see BulkActionBar).
 */
export function useRowSelection() {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectMode = selected.size > 0;
  const visibleIdsRef = useRef<string[]>([]);
  const lastPickedRef = useRef<string | null>(null);

  const toggleSelect = useCallback((id: string, range = false) => {
    const anchor = lastPickedRef.current;
    lastPickedRef.current = id;
    setSelected((prev) => {
      const next = new Set(prev);
      if (range && anchor && anchor !== id) {
        const visible = visibleIdsRef.current;
        const a = visible.indexOf(anchor);
        const b = visible.indexOf(id);
        if (a !== -1 && b !== -1) {
          for (const rid of visible.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(rid);
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelected(new Set()), []);

  return { selected, setSelected, selectMode, toggleSelect, clearSelection, visibleIdsRef };
}
