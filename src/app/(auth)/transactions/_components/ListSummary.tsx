import { Download } from "lucide-react";
import { formatCurrency, plural } from "@/lib/format";

/** The list's count and total (with refunds shown, so it adds up) and the export button. */
export function ListSummary({ count, upcoming = 0, label, total, refunded, showRefund, paidBack = false, canExport, onExport, onSearchAllDates }: {
  count: number;
  /** Rows listed but not happened yet (bills still to come): shown, not counted. */
  upcoming?: number;
  /** What the total is: "Spent", "Received", "Saved" or "In minus out". */
  label: string;
  total: number;
  refunded: number;
  showRefund: boolean;
  /** Some of it was paid back by people, not refunded by a shop. */
  paidBack?: boolean;
  canExport: boolean;
  onExport: () => void;
  /** While a search shows results for some dates only: widens it to every date. */
  onSearchAllDates?: () => void;
}) {
  // The figure leads (it's what people come to check); the counts follow, smaller.
  return (
    // The export button keeps to the first line, even when the summary wraps on a phone.
    <div className="flex items-start sm:items-center gap-x-3">
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="min-w-0 max-w-[70ch] text-xs text-muted-foreground">
        <span className="text-base font-semibold text-foreground">
          {label} <span className="tabular-nums">{formatCurrency(total)}</span>
        </span>
        {showRefund && <> after <span className="tabular-nums">{formatCurrency(refunded)}</span> {paidBack ? "paid back" : "in refunds"}</>}
        {" · "}{plural(count, "transaction")}
        {upcoming > 0 && ` · ${upcoming} upcoming, not counted yet`}
      </p>
      {onSearchAllDates && (
        <button
          type="button"
          onClick={onSearchAllDates}
          className="min-h-11 sm:min-h-9 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          Search all dates
        </button>
      )}
      </div>
      <button
        type="button"
        onClick={onExport}
        disabled={!canExport}
        aria-label="Export CSV"
        title="Export CSV"
        className="shrink-0 max-sm:-my-2.5 inline-flex items-center justify-center gap-1.5 size-11 sm:size-auto sm:min-h-9 sm:px-3 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-50 disabled:pointer-events-none"
      >
        <Download size={16} aria-hidden /><span className="hidden sm:inline">Export CSV</span>
      </button>
    </div>
  );
}
