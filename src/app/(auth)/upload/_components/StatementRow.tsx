import Link from "next/link";
import { ChevronRight, FileText, Loader2, Trash2 } from "lucide-react";
import type { DriveFile } from "@/types";
import type { DateRange } from "@/lib/periods";
import { formatDate, formatDaySpan, plural } from "@/lib/format";
import { removeNote, type StatementSummary } from "../statementSummary";

/**
 * One statement in the list, by the days it covers, with what it holds and its
 * remove button. Removing asks first, saying what it would take out.
 */
export function StatementRow({ file, dates, summary, elsewhere, confirming, deleting, onAskRemove, onKeep, onRemove, takeRemoveFocus, takeBinFocus }: {
  file: DriveFile;
  /** The days it covers, or null when unknown. */
  dates: DateRange | null;
  /** What it holds, once Monera has read it. */
  summary: StatementSummary | undefined;
  /** Where else everything in it is, or null. */
  elsewhere: string | null;
  confirming: boolean;
  deleting: boolean;
  onAskRemove: () => void;
  onKeep: () => void;
  onRemove: () => void;
  /** Whether Remove should take focus now (once, when the confirmation opens). */
  takeRemoveFocus: () => boolean;
  /** Whether the bin button should take focus back now (after Keep). */
  takeBinFocus: () => boolean;
}) {
  // Listed by the days it covers: newer iPhone exports have random names,
  // so the name is only in the tooltip.
  const label = dates ? `statement ${formatDaySpan(dates.from, dates.to)}` : file.name;
  return (
    // Phones: while confirming, the warning and Keep / Remove take their own
    // full-width lines under the row. From tablet up: a grid that keeps the
    // warning under the dates and the buttons beside them.
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 px-2 sm:grid sm:grid-cols-[auto_1fr_auto] sm:gap-y-0">
      <FileText size={16} className="text-muted-foreground shrink-0 sm:row-span-2" aria-hidden />
      <div className="flex-1 min-w-0 sm:col-start-2 sm:row-start-1">
        {dates ? (
          <div title={file.name}>
            {/* Opens Transactions at these dates, to see what it brought in before removing it. */}
            <Link
              href={`/transactions?from=${dates.from}&to=${dates.to}`}
              className="tap-area group inline-flex items-center gap-0.5 text-sm font-medium text-foreground hover:underline underline-offset-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{formatDaySpan(dates.from, dates.to)}</span>
              <ChevronRight size={14} className="text-muted-foreground group-hover:text-foreground" aria-hidden />
            </Link>
            <p className="text-xs text-muted-foreground">
              {summary ? (
                <>{summary.count > 0 ? plural(summary.count, "transaction") : "No transactions"}{" · "}<span>Added {formatDate(file.createdTime)}</span></>
              ) : (
                `Added ${formatDate(file.createdTime)}`
              )}
            </p>
            {elsewhere && <p className="text-xs text-muted-foreground">All also in {elsewhere}</p>}
          </div>
        ) : (
          <>
            <p className="text-sm text-foreground truncate">{file.name}</p>
            <p className="text-xs text-muted-foreground">{formatDate(file.createdTime)}</p>
          </>
        )}
      </div>
      {confirming ? (
        <div className="shrink-0 flex items-center gap-1 max-sm:order-4 max-sm:basis-full max-sm:justify-end sm:col-start-3 sm:row-start-1 sm:row-span-2">
          <button type="button"
            onClick={onKeep}
            disabled={deleting}
            className="min-h-11 sm:min-h-8 px-3 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            Keep
          </button>
          <button type="button"
            ref={(el) => { if (el && takeRemoveFocus()) el.focus(); }}
            onClick={onRemove}
            disabled={deleting}
            aria-describedby={`remove-note-${file.id}`}
            className="min-h-11 sm:min-h-8 px-3 flex items-center gap-1 rounded-md text-xs font-medium text-destructive bg-destructive/10 hover:bg-destructive/20 disabled:cursor-wait transition-colors"
          >
            {deleting ? <Loader2 size={12} className="motion-safe:animate-spin" aria-hidden /> : <Trash2 size={12} aria-hidden />}
            Remove
          </button>
        </div>
      ) : (
        <button type="button"
          ref={(el) => { if (el && takeBinFocus()) el.focus(); }}
          onClick={onAskRemove}
          className="shrink-0 size-11 sm:size-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors sm:col-start-3 sm:row-start-1 sm:row-span-2"
          aria-label={`Remove ${label}`}
        >
          <Trash2 size={14} aria-hidden />
        </button>
      )}
      {/* What removing it costs, before the choice: full width on phones. */}
      {confirming && (
        <p id={`remove-note-${file.id}`} className="text-xs text-foreground max-w-[60ch] max-sm:order-3 max-sm:basis-full sm:mt-1 sm:col-start-2 sm:row-start-2">
          {removeNote(summary)}{" "}
          It goes to your Google Drive bin.
        </p>
      )}
    </div>
  );
}
