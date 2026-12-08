"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { cn, roundMoney } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MerchantGroup } from "@/lib/insights";
import { getCategorySwatchClass } from "@/lib/categories";
import type { Category } from "@/types";
import { HiddenItems } from "../_components/HiddenItems";
import { ChargeList } from "../_components/ChargeList";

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

/** Where most of a place's money went (Needs or Wants), so its bar wears that colour. */
function mainCategory(m: MerchantGroup): Category {
  const by = new Map<Category, number>();
  for (const t of m.transactions) if (t.type === "expense") by.set(t.category, (by.get(t.category) ?? 0) + t.amount);
  let best: Category = "Uncategorized";
  for (const [cat, sum] of by) if (sum > (by.get(best) ?? 0)) best = cat;
  return best;
}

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
  // A key for the bar colours: only the categories the bars use.
  const KEY: { cat: Category; label: string }[] = [
    { cat: "Needs", label: "Needs" },
    { cat: "Wants", label: "Wants" },
    { cat: "Savings", label: "Savings" },
    { cat: "Uncategorized", label: "Not sorted" },
  ];
  const usedCats = new Set(merchants.map(mainCategory));
  const barKey = KEY.filter((k) => usedCats.has(k.cat));
  const visible = showAllMerchants ? merchants : merchants.slice(0, TOP_N);
  const diff = roundMoney(periodSpending - prevSpending);
  const lastPeriod = comparedToSamePoint ? "this time last period" : "last period";

  return (
    <Card className="max-w-3xl">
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
        {barKey.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
            {barKey.map((k) => (
              <span key={k.cat} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className={cn("inline-block size-2.5 rounded-sm", k.cat === "Uncategorized" ? "bg-chart-bar" : getCategorySwatchClass(k.cat))} aria-hidden /> {k.label}
              </span>
            ))}
          </p>
        )}
      </CardHeader>
      {/* Capped, so on a wide screen each name stays near its amount. */}
      <CardContent className="px-0 pb-2">
        {merchants.length === 0 ? (
          <p className="text-sm text-muted-foreground px-4 py-2">Every merchant is hidden. Use Hidden below to bring them back.</p>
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
                          className={cn("block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500", mainCategory(m) === "Uncategorized" ? "bg-chart-bar" : getCategorySwatchClass(mainCategory(m)))}
                          style={{ width: `${Math.min(100, (m.total / barBase) * 100)}%` }}
                        />
                      </span>
                    </button>
                  {isOpen && (
                    <ChargeList
                      charges={shown}
                      footer={
                        <>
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
                        </>
                      }
                    />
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
            {showAllMerchants ? `Show top ${TOP_N} only` : `Show all ${merchants.length} merchants`}
          </button>
        )}
        {/* Below the list, so opening it never pushes the places off screen. */}
        <HiddenItems
          names={hiddenNames}
          note={HIDDEN_NOTE}
          onShow={onShow}
          onShowAll={onShowAll}
          onAfterShow={() => headingRef.current?.focus()}
          hint="still in your totals"
          className="px-4 pt-1 pb-2"
        />
      </CardContent>
    </Card>
  );
}
