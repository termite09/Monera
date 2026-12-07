"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { formatCurrency, formatDate, cleanDescription } from "@/lib/format";
import { cn, roundMoney } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MerchantGroup } from "@/lib/insights";
import { HiddenItems } from "../_components/HiddenItems";

interface Props {
  /** Any spending at all this period (before hiding merchants). */
  hasSpending: boolean;
  /** All spending this period, whatever is hidden, after refunds. */
  periodSpending: number;
  /** What every merchant row adds up to (hidden ones too); each row is net of its own refunds. */
  rowsTotal: number;
  /** Money back that no row took off (the purchase was in an earlier period). */
  otherRefunds: number;
  /** Last period's spending — only up to the same day while this period runs. */
  prevSpending: number;
  comparedToSamePoint: boolean;
  /** Both periods are fully covered by statements, so comparing them is fair. */
  canCompare?: boolean;
  /** The running period has no statement yet: its figure is only bills. */
  noStatement?: boolean;
  /** Visible merchants, biggest first. */
  merchants: MerchantGroup[];
  /** Places hidden from this list. */
  hiddenNames: string[];
  onHide: (name: string) => void;
  onShow: (name: string) => void;
  onShowAll: () => void;
}

/** Hiding a place only tidies this list. */
const HIDDEN_NOTE = "Hidden from this list only. They still count in your spending totals.";

const TOP_N = 5;
const TXS_SHOWN = 20;

export function MerchantsTab({ hasSpending, periodSpending, rowsTotal, otherRefunds, prevSpending, comparedToSamePoint, canCompare = true, noStatement = false, merchants, hiddenNames, onHide, onShow, onShowAll }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAllFor, setShowAllFor] = useState<Set<string>>(new Set());
  const [showAllMerchants, setShowAllMerchants] = useState(false);
  // Hiding removes the row that had focus; the heading takes it instead of the page.
  const headingRef = useRef<HTMLHeadingElement>(null);
  // It closes too, so an Undo brings it back as a plain row.
  const hide = (name: string) => {
    onHide(name);
    setExpanded(null);
    headingRef.current?.focus();
  };

  if (!hasSpending) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-muted-foreground text-sm">No spending this period</p>
          <p className="text-muted-foreground text-xs mt-1">Add a statement or a transaction to see where your money went.</p>
        </CardContent>
      </Card>
    );
  }

  // Each bar is the place's share of the period's spending, so the top five
  // don't all look full when they cost about the same.
  const barBase = Math.max(rowsTotal, ...merchants.map((m) => m.total), 0.01);
  const visible = showAllMerchants ? merchants : merchants.slice(0, TOP_N);
  const diff = roundMoney(periodSpending - prevSpending);
  const lastPeriod = comparedToSamePoint ? "this time last period" : "last period";

  return (
    <Card>
      <CardHeader className="pb-2 pt-4 px-4">
        <CardTitle className="text-lg font-semibold text-foreground">
          <h2 ref={headingRef} tabIndex={-1} className="focus-visible:outline-none">Where your money went</h2>
        </CardTitle>
        {/* Spent this period, and the change since last period: arrow and words, never colour alone. */}
        <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">
          <span className="font-medium text-foreground tabular-nums font-mono">{formatCurrency(periodSpending)}</span>
          {comparedToSamePoint ? " spent so far" : " spent"}
          {/* Rows are net of their own refunds; money back with no row here (an earlier purchase, a friend paying you back) is named so the two add up. */}
          {otherRefunds >= 0.01 && (
            <>
              {" "}(<span className="tabular-nums font-mono">{formatCurrency(rowsTotal)}</span> − <span className="tabular-nums font-mono">{formatCurrency(otherRefunds)}</span> money back)
            </>
          )}
          {noStatement && " · no statement for this pay period yet, so only bills are counted"}
          {/* Only compared when both periods are fully covered: a partly imported period would look cheap. */}
          {prevSpending > 0 && canCompare && !noStatement && (
            <>
              {" · "}
              {diff === 0 ? (
                `the same as ${lastPeriod}`
              ) : (
                <>
                  {diff > 0 ? <ArrowUp size={12} className="inline align-[-1px]" aria-hidden /> : <ArrowDown size={12} className="inline align-[-1px]" aria-hidden />}
                  <span className="tabular-nums font-mono">{formatCurrency(Math.abs(diff))}</span>
                  {diff > 0 ? " more" : " less"} than {lastPeriod}
                </>
              )}
            </>
          )}
        </p>
        <HiddenItems
          names={hiddenNames}
          note={HIDDEN_NOTE}
          onShow={onShow}
          onShowAll={onShowAll}
          onAfterShow={() => headingRef.current?.focus()}
          className="mt-1"
        />
      </CardHeader>
      <CardContent className="px-0 pb-2">
        {merchants.length === 0 ? (
          <p className="text-sm text-muted-foreground px-4 py-2">Every place is hidden. Use Hidden above to bring them back.</p>
        ) : (
          <ul>
            {visible.map((m) => {
              const isOpen = expanded === m.key;
              const shown = showAllFor.has(m.key) ? m.transactions : m.transactions.slice(0, TXS_SHOWN);
              return (
                <li key={m.key} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() => setExpanded(isOpen ? null : m.key)}
                      aria-expanded={isOpen}
                      className="w-full flex flex-col gap-1.5 px-4 py-3 hover:bg-secondary/50 transition-colors text-left"
                    >
                      <span className="flex items-center gap-2 w-full">
                        {/* Details go on a second line, so the name keeps the room on a phone. */}
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm text-foreground wrap-break-word">{m.name}</span>
                          {(m.count > 1 || m.refunded > 0) && (
                            <span className="block text-xs text-muted-foreground">
                              {[
                                m.count > 1 && `${m.count} times`,
                                m.refunded > 0 && `after ${formatCurrency(m.refunded)} back`,
                              ].filter(Boolean).join(" · ")}
                            </span>
                          )}
                        </span>
                        <span className="text-sm font-medium tabular-nums font-mono text-foreground shrink-0">{formatCurrency(m.total)}</span>
                        <ChevronDown
                          size={14}
                          aria-hidden
                          className={cn("text-muted-foreground shrink-0 transition-transform duration-200", isOpen && "rotate-180")}
                        />
                      </span>
                      <span className="block h-1.5 rounded-full bg-secondary overflow-hidden" aria-hidden>
                        <span
                          className="block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500 bg-chart-bar"
                          style={{ width: `${Math.min(100, (m.total / barBase) * 100)}%` }}
                        />
                      </span>
                    </button>
                  {isOpen && (
                    <div className="mx-4 mb-3 rounded-lg bg-secondary/50">
                      <ul className="divide-y divide-border">
                        {shown.map((tx) => (
                          <li key={tx.id} className="flex items-center gap-2 px-3 py-2.5">
                            <div className="flex-1 min-w-0">
                              <p className="text-xs text-muted-foreground">{formatDate(tx.date)}</p>
                              <p className="text-sm text-foreground wrap-break-word">{cleanDescription(tx.description)}</p>
                            </div>
                            {/* Money back is shown as +, so the rows add up to the place's figure. */}
                            <span className="text-sm tabular-nums font-mono text-foreground shrink-0 w-20 text-right">
                              {tx.type === "income" ? "+" : ""}{formatCurrency(tx.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {shown.length < m.transactions.length && (
                        <button
                          type="button"
                          onClick={() => setShowAllFor((prev) => new Set([...prev, m.key]))}
                          className="w-full py-2.5 text-xs text-primary font-medium text-center border-t border-border hover:bg-secondary transition-colors rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Show all {m.transactions.length} transactions
                        </button>
                      )}
                      {/* Hiding lives with the place it hides, not on every row. */}
                      <div className="flex items-center justify-between gap-3 px-3 py-1 border-t border-border">
                        <span className="text-xs text-muted-foreground">Still counts in your totals</span>
                        <button
                          type="button"
                          onClick={() => hide(m.name)}
                          className="tap-area shrink-0 py-2 text-xs font-medium text-foreground underline underline-offset-2 hover:text-primary transition-colors"
                          aria-label={`Hide from this list: ${m.name}. It still counts in your spending totals.`}
                        >
                          Hide from this list
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {merchants.length > TOP_N && (
          <button
            type="button"
            onClick={() => setShowAllMerchants((v) => !v)}
            className="w-full py-3 text-sm text-primary font-medium hover:bg-secondary/50 transition-colors rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showAllMerchants ? `Show top ${TOP_N} only` : `Show all ${merchants.length} places`}
          </button>
        )}
      </CardContent>
    </Card>
  );
}
