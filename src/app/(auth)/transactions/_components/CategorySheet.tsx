import { Panel } from "@/components/ui/panel";
import { getCategorySwatchClass } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { BUDGET_CATEGORIES } from "@/config/constants";
import type { Category } from "@/types";

/** Picks a category: for the ticked rows, or for one row tapped directly (then `current` is its category). */
export function CategorySheet({ open, title, current, onPick, onClose }: {
  open: boolean;
  title: string;
  current?: Category;
  onPick: (category: Category) => void;
  onClose: () => void;
}) {
  return (
    <Panel open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-1">
        {BUDGET_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            aria-current={current === cat ? "true" : undefined}
            onClick={() => onPick(cat)}
            className="flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-secondary transition-colors text-left"
          >
            <span className={cn("size-2.5 rounded-sm shrink-0", getCategorySwatchClass(cat))} aria-hidden />
            <span className="text-sm font-medium flex-1">{cat}</span>
            {current === cat && <span className="text-xs text-muted-foreground">Current</span>}
          </button>
        ))}
      </div>
    </Panel>
  );
}
