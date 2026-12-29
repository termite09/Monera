import { formatCurrency } from "@/lib/format";

/**
 * The figure that was tapped, repeated at the top of its panel, so the rows below
 * can be checked against it. Null (no statement for the period yet) shows "—",
 * as the card does, rather than a €0.00 that reads as nothing spent.
 */
export function SheetTotal({ amount, noneLabel = "No statement for this period yet" }: {
  amount: number | null;
  noneLabel?: string;
}) {
  return (
    <p className="shrink-0 font-mono tabular-nums text-2xl font-medium text-foreground mb-2">
      {amount === null ? <><span aria-hidden>—</span><span className="sr-only">{noneLabel}</span></> : formatCurrency(amount)}
    </p>
  );
}
