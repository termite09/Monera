import { useEffect, useRef } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateSpan, plural } from "@/lib/format";
import type { StatementPreview } from "@/lib/statements";
import { otherCurrencyNote, type NewRows } from "./newRows";

/** The file types both file pickers (setup and Statements) accept. */
export const STATEMENT_ACCEPT = ".csv,text/csv,.xlsx,.xls";

/** What a chosen statement holds, shown before anything is saved to Drive. */
export function StatementCheck({ statement, added, firstStatement = false, onAdd, onDone, onCancel, cancelLabel = "Cancel", saving = false, error }: {
  statement: StatementPreview;
  /** What it adds to what Monera already has. */
  added: NewRows;
  /** Nothing added before: every row is new, so "N new" would say nothing. */
  firstStatement?: boolean;
  onAdd: () => void;
  /** Closes the check when there's nothing new to add. */
  onDone: () => void;
  onCancel: () => void;
  cancelLabel?: string;
  /** Saving to Drive: the file stays here until it's saved, so a failure can simply be retried. */
  saving?: boolean;
  /** Why the last save failed, shown here next to "Add to Monera". */
  error?: string;
}) {
  // The button that was pressed to choose the file is gone: move focus here, so
  // keyboard and screen-reader users land on (and hear) what was found.
  const summaryRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { summaryRef.current?.focus(); }, [statement]);

  const nothingNew = !firstStatement && added.fresh === 0 && added.otherCurrency === 0;
  const note = otherCurrencyNote(added, statement.count);

  return (
    <Card className="border-primary/40">
      <CardContent className="p-4 flex flex-col gap-3">
        <div>
          <p ref={summaryRef} tabIndex={-1} className="text-sm font-semibold text-foreground focus-visible:outline-none">
            Found <span className="font-mono tabular-nums">{statement.count}</span> transaction{statement.count === 1 ? "" : "s"}
            {statement.from && statement.to && <>, {formatDateSpan(statement.from, statement.to)}</>}
            {!firstStatement && added.fresh > 0 && added.fresh < statement.count && (
              <>. <span className="font-mono tabular-nums">{added.fresh}</span> new</>
            )}
          </p>
          {nothingNew && <p className="text-sm text-foreground mt-0.5">All already in Monera, so nothing new to add.</p>}
          {note && <p className="text-sm text-foreground mt-0.5">{note}</p>}
          <p className="text-xs text-muted-foreground mt-0.5">
            From {statement.name}
            {statement.skipped > 0 && ` · ${plural(statement.skipped, "row")} we couldn't read will be skipped`}
          </p>
        </div>
        {error && (
          <p className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden /> {error}
          </p>
        )}
        <div className="flex gap-2">
          {nothingNew ? (
            // Adding it again would only put a second copy in Drive.
            <Button type="button" onClick={onDone} className="flex-1 sm:flex-none">Done</Button>
          ) : (
            <>
              <Button type="button" onClick={onAdd} disabled={saving} className="flex-1 sm:flex-none">
                {saving ? <><Loader2 size={16} className="motion-safe:animate-spin" aria-hidden /> Adding…</> : "Add to Monera"}
              </Button>
              <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>{cancelLabel}</Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
