import { AlertCircle, CheckCircle } from "lucide-react";
import type { CoverageSummary } from "@/lib/coverage";
import { formatDateSpan, formatDaySpan, formatShortDate } from "@/lib/format";

/**
 * One place that says whether anything needs doing: what the statements cover
 * (checked against Revolut's balance between them) and when the next one is due.
 */
export function CoverageStatus({ coverage, next }: { coverage: CoverageSummary; next: { due: boolean; payday: string } | null }) {
  if (coverage.gaps.length > 0) {
    return (
      <section aria-labelledby="gaps-heading" className="rounded-xl border border-border bg-card px-4 py-3 flex items-start gap-3">
        <AlertCircle size={18} className="mt-0.5 shrink-0 text-foreground" aria-hidden />
        <div className="min-w-0">
          <h2 id="gaps-heading" className="text-sm font-semibold text-foreground">
            Missing {coverage.gaps.map((g) => formatDateSpan(g.from, g.to)).join(", ")}
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">
            Your Revolut balance changed on those days but no statement covers them, so they aren&apos;t counted. Add a statement that includes them.
          </p>
        </div>
      </section>
    );
  }
  if (next?.due) {
    return (
      <section aria-labelledby="due-heading" className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 flex items-start gap-3">
        <AlertCircle size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <h2 id="due-heading" className="text-sm font-semibold text-foreground">
            Payday was {formatShortDate(next.payday)}. Add a statement to update your figures.
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">Yours cover {formatDaySpan(coverage.from, coverage.to)}, with no gaps.</p>
        </div>
      </section>
    );
  }
  return (
    <p className="flex items-start gap-2 text-sm text-foreground">
      <CheckCircle size={16} className="mt-0.5 shrink-0 text-foreground" aria-hidden />
      <span>
        <span className="font-medium">Up to date:</span> {formatDaySpan(coverage.from, coverage.to)}, no gaps.{" "}
        <span className="text-muted-foreground">Next statement after {next && formatShortDate(next.payday)}.</span>
      </span>
    </p>
  );
}
