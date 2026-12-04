import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatShortDate, plural } from "@/lib/format";
import type { StatementPreview } from "@/lib/statements";

/** What a chosen statement holds, shown before anything is saved to Drive. */
export function StatementCheck({ statement, onAdd, onCancel, cancelLabel = "Cancel" }: {
  statement: StatementPreview;
  onAdd: () => void;
  onCancel: () => void;
  cancelLabel?: string;
}) {
  return (
    <Card className="border-primary/40">
      <CardContent className="p-4 flex flex-col gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">
            Found <span className="font-mono tabular-nums">{statement.count}</span> transaction{statement.count === 1 ? "" : "s"}
            {statement.from && statement.to && <> from {formatShortDate(statement.from)} to {formatShortDate(statement.to)}</>}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {statement.name}
            {statement.skipped > 0 && ` · ${plural(statement.skipped, "row")} we couldn't read will be skipped`}
            . Transactions you&apos;ve already added won&apos;t be counted twice.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" onClick={onAdd} className="flex-1 sm:flex-none">Add to Monera</Button>
          <Button type="button" variant="outline" onClick={onCancel}>{cancelLabel}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
