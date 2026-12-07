import { formatCurrency } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

interface Props {
  selectedCount: number;
  selectedTotal: number;
  isBulkLoading: boolean;
  hasIncluded: boolean;
  hasExcluded: boolean;
  hasDefaultable: boolean;
  hasExpensesSelected: boolean;
  onExclude: () => void;
  onInclude: () => void;
  onCategory: () => void;
  onDefault: () => void;
  onClear: () => void;
}

export function BulkActionBar({
  selectedCount, selectedTotal,
  isBulkLoading,
  hasIncluded, hasExcluded, hasDefaultable, hasExpensesSelected,
  onExclude, onInclude, onCategory, onDefault, onClear,
}: Props) {
  const barRef = useRef<HTMLDivElement>(null);
  // An undo toast stays reachable while rows are ticked: it sits just above the
  // bar (whatever height the bar wraps to) instead of under it.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const lift = () => root.style.setProperty("--toast-bottom", `${Math.round(window.innerHeight - bar.getBoundingClientRect().top + 8)}px`);
    lift();
    const observer = new ResizeObserver(lift);
    observer.observe(bar);
    window.addEventListener("resize", lift);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", lift);
      root.style.removeProperty("--toast-bottom");
    };
  }, []);

  return (
    <div ref={barRef} className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-4 left-0 right-0 lg:left-56 z-40 px-4" role="region" aria-label="Selected transactions">
      <div className="max-w-2xl mx-auto bg-card border border-border rounded-xl px-4 pt-3 pb-3 flex flex-col gap-2.5 md:max-w-none">
        {/* Row 1: count + total + clear */}
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-medium text-foreground" aria-live="polite">
              {selectedCount} selected
            </span>
            <span className="text-xs text-muted-foreground tabular-nums font-mono">
              {formatCurrency(selectedTotal)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClear}
            className="tap-area text-sm text-muted-foreground hover:text-foreground px-2 py-1 -my-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Clear
          </button>
        </div>
        {/* Row 2: actions or loading indicator */}
        {isBulkLoading ? (
          <div className="flex items-center gap-2 py-0.5">
            <Loader2 size={14} className="animate-spin text-muted-foreground" aria-hidden />
            <span className="text-xs text-muted-foreground" role="status">Updating…</span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {hasIncluded && (
              <Button variant="outline" size="sm" className="flex-1 min-w-34 whitespace-nowrap" onClick={onExclude}>
                Leave out
              </Button>
            )}
            {hasExcluded && (
              <Button variant="outline" size="sm" className="flex-1 min-w-34 whitespace-nowrap" onClick={onInclude}>
                Count again
              </Button>
            )}
            {hasExpensesSelected && (
              <Button size="sm" className="flex-1 min-w-34 whitespace-nowrap" onClick={onCategory}>
                Move to…
              </Button>
            )}
            {hasDefaultable && (
              <Button variant="outline" size="sm" className="flex-1 min-w-34 whitespace-nowrap" onClick={onDefault}>
                Back to automatic
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
