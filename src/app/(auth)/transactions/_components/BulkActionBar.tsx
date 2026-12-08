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

/** Buttons share a phone's width; from tablet up they're only as wide as their words. */
const ACTION = "flex-1 min-w-34 whitespace-nowrap max-md:h-11 md:flex-none md:min-w-0 md:px-4";

/** "Leave out" is Monera's word: what it does, for the tooltip and screen readers. */
const LEAVE_OUT_HINT = "Not counted in any total. Count it again any time.";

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
    <div ref={barRef} className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-4 left-0 right-0 lg:left-56 z-40 pointer-events-none" role="region" aria-label="Selected transactions">
      {/* The same width and edges as the page's list (see the page's content column), so the bar lines up with the table. */}
      <div className="px-4 max-w-2xl mx-auto md:max-w-[1040px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
      {/* Phones: count and Clear, then the actions on their own row. From tablet up: one
          slim row, the count on the left, actions sized to their words, then Clear. */}
      <div className="pointer-events-auto bg-card border border-border rounded-xl px-4 py-3 md:py-2 flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <div className="flex-1 md:flex-none min-w-0 flex items-baseline gap-2">
          <span className="text-sm font-medium text-foreground" aria-live="polite">
            {selectedCount} selected
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatCurrency(selectedTotal)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="tap-area md:order-last text-sm text-muted-foreground hover:text-foreground px-2 py-1 -my-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Clear
        </button>
        {isBulkLoading ? (
          <div className="basis-full md:basis-auto md:ml-auto flex items-center gap-2 py-0.5 md:min-h-9">
            <Loader2 size={14} className="animate-spin text-muted-foreground" aria-hidden />
            <span className="text-xs text-muted-foreground" role="status">Updating…</span>
          </div>
        ) : (
          <div className="basis-full md:basis-auto md:ml-auto flex flex-wrap gap-2">
            {hasIncluded && (
              <Button variant="outline" size="sm" className={ACTION} onClick={onExclude} title={LEAVE_OUT_HINT} aria-describedby="leave-out-hint">
                Leave out
              </Button>
            )}
            {hasExcluded && (
              <Button variant="outline" size="sm" className={ACTION} onClick={onInclude}>
                Count again
              </Button>
            )}
            {hasExpensesSelected && (
              <Button size="sm" className={ACTION} onClick={onCategory}>
                Move to…
              </Button>
            )}
            {hasDefaultable && (
              <Button variant="outline" size="sm" className={ACTION} onClick={onDefault}>
                Back to automatic
              </Button>
            )}
            <span id="leave-out-hint" className="sr-only">{LEAVE_OUT_HINT}</span>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
