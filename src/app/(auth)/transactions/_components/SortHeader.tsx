import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SortDir, SortField } from "../listState";

const SORT_LABELS: Record<SortField, string> = { date: "Date", description: "Description", amount: "Amount", category: "Category" };

export function SortHeader({ field, sort, onSort, className }: {
  field: SortField;
  sort: { field: SortField; dir: SortDir };
  onSort: (field: SortField) => void;
  className?: string;
}) {
  const active = sort.field === field;
  const Icon = !active ? ArrowUpDown : sort.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      aria-label={`Sort by ${SORT_LABELS[field].toLowerCase()}${active ? `, ${sort.dir === "asc" ? "ascending" : "descending"}` : ""}`}
      className={cn("tap-area flex items-center gap-1 transition-colors", active ? "text-foreground" : "hover:text-foreground", className)}
    >
      {SORT_LABELS[field]}
      <Icon size={10} className={active ? undefined : "opacity-40"} aria-hidden />
    </button>
  );
}
