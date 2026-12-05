import { formatCurrency } from "@/lib/format";

/** The figure that was tapped, repeated at the top of its panel, so the rows below can be checked against it. */
export function SheetTotal({ amount }: { amount: number }) {
  return <p className="shrink-0 font-mono tabular-nums text-2xl font-medium text-foreground mb-2">{formatCurrency(amount)}</p>;
}
