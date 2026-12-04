import { formatCurrency } from "@/lib/format";

/** An amount inside a sentence, set in the figures font. */
export const money = (n: number) => <span className="font-mono tabular-nums font-medium text-foreground">{formatCurrency(n)}</span>;
