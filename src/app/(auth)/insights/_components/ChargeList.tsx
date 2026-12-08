"use client";

import type { ReactNode } from "react";
import type { Transaction } from "@/types";
import { formatCurrency, formatDate, formatShortDate } from "@/lib/format";
import { useAppData } from "@/contexts/AppDataContext";

/**
 * The charges behind an opened row, the same on Merchants and Bills & subs:
 * date and amount only, since the row above already names the place. Money
 * back is marked and shown as +, so the lines add up to the row's figure.
 * `footer` holds what acts on the whole row (show more, hide).
 */
export function ChargeList({ charges, footer }: { charges: Transaction[]; footer?: ReactNode }) {
  // "6 Dec" this year, "6 Dec 2025" before it.
  const year = useAppData().today.slice(0, 4);
  return (
    <div className="mx-4 mb-3 rounded-lg bg-secondary/50">
      <ul className="divide-y divide-border">
        {charges.map((tx) => (
          <li key={tx.id} className="flex items-center gap-2 px-3 py-2.5">
            {/* Quieter than the place's name above, so the rows read as its detail. */}
            <span className="flex-1 min-w-0 text-xs text-muted-foreground">
              {tx.date.startsWith(`${year}-`) ? formatShortDate(tx.date) : formatDate(tx.date)}
              {tx.type === "income" && " · money back"}
            </span>
            <span className="text-sm tabular-nums font-mono text-foreground shrink-0 text-right">
              {tx.type === "income" ? "+" : ""}{formatCurrency(tx.amount)}
            </span>
          </li>
        ))}
      </ul>
      {footer}
    </div>
  );
}
