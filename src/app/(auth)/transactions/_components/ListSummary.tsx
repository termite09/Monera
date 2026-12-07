import { Download } from "lucide-react";
import { formatCurrency, plural } from "@/lib/format";

/** The list's count and total (with refunds shown, so it adds up) and the export button. */
export function ListSummary({ count, upcoming = 0, label, total, gross, refunded, showRefund, canExport, onExport, onSearchAllDates }: {
  count: number;
  /** Rows listed but not happened yet (bills still to come): shown, not counted. */
  upcoming?: number;
  /** What the total is: "Spent", "Received", "Saved" or "Net". */
  label: string;
  total: number;
  gross: number;
  refunded: number;
  showRefund: boolean;
  canExport: boolean;
  onExport: () => void;
  /** While a search shows results for some dates only: widens it to every date. */
  onSearchAllDates?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="text-xs text-muted-foreground max-w-[70ch] flex-1 min-w-0 inline-flex flex-wrap items-center gap-x-1">
        {plural(count, "transaction")}
        {upcoming > 0 && <>{" "}·{" "}{upcoming} upcoming</>}
        {" "}·{" "}{label}{" "}
        <span className="font-medium text-foreground tabular-nums font-mono text-sm">{formatCurrency(total)}</span>
        {showRefund && (
          <span className="ml-1 text-muted-foreground">
            (<span className="font-mono tabular-nums">{formatCurrency(gross)}</span> − <span className="font-mono tabular-nums">{formatCurrency(refunded)}</span> refunded)
          </span>
        )}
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
      <button
        type="button"
        onClick={onExport}
        disabled={!canExport}
        aria-label="Export CSV"
        title="Export CSV"
        className="ml-auto inline-flex items-center justify-center gap-1.5 size-11 sm:size-auto sm:min-h-9 sm:px-3 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-50 disabled:pointer-events-none"
      >
        <Download size={16} aria-hidden /><span className="hidden sm:inline">Export CSV</span>
      </button>
    </div>
  );
}
