"use client";

import { useState } from "react";
import { BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Rectangle, type BarShapeProps } from "recharts";
import { formatCurrency, getDisplayCurrency, getPeriodLabel } from "@/lib/format";
import { cn, roundMoney } from "@/lib/utils";
import type { CategoryTotals } from "@/lib/insights";
import { MONTH_NAMES } from "@/config/constants";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAppData } from "@/contexts/AppDataContext";

interface YearBarProps {
  /** The 12 pay periods counting in the year, January's first. */
  totals: CategoryTotals[];
  /** Their period keys, in the same order. */
  keys: string[];
  paydayOfMonth?: number;
  onPeriodClick?: (periodKey: string) => void;
  /** The pay period still running, marked as unfinished. */
  currentKey?: string;
  /** What's still due before payday in the running period, by category (as on the dashboard). */
  due?: { needs: number; wants: number; savings: number };
}

// Each bar is where the period's money went: spent (Needs, Wants), then saved on
// top. The running period's bills still due stack above that as one block of
// neutral ticks, as the dashboard's key draws them: solid is money that moved,
// ticks are still due.
const SERIES = [
  { key: "needs", name: "Needs", color: "var(--cat-needs)" },
  { key: "wants", name: "Wants", color: "var(--cat-wants)" },
  { key: "savings", name: "Savings", color: "var(--cat-savings)" },
] as const;
const DUE = { key: "due", name: "Still due", color: "var(--muted-foreground)" } as const;
const ALL_SERIES = [...SERIES, DUE];
/** The still-due block is never thinner than this, so it reads as "more to come", not a glitch. */
const MIN_DUE_PX = 8;

type Datum = CategoryTotals & { month: string; periodKey: string; due: number };

/** A bar's figures: its pay period, each category, then what was spent (and what's still due). */
function PeriodTooltip({ active, payload, paydayOfMonth, currentKey, today }: { active?: boolean; payload?: { payload: Datum }[]; paydayOfMonth: number; currentKey?: string; today: string }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const due = d.due;
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2 flex flex-col gap-1 min-w-44 font-mono text-xs text-foreground">
      <span className="font-sans font-semibold">
        {getPeriodLabel(d.periodKey, paydayOfMonth, today)}
        {d.periodKey === currentKey && <span className="font-normal text-muted-foreground"> · so far</span>}
      </span>
      {SERIES.map((s) => (
        <div key={s.key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 font-sans text-muted-foreground">
            <span className="size-2 rounded-sm" style={{ background: s.color }} aria-hidden />{s.name}
          </span>
          <span>{formatCurrency(d[s.key])}</span>
        </div>
      ))}
      <div className="flex items-center justify-between gap-4 border-t border-border pt-1 font-semibold">
        <span className="font-sans">Spent</span>
        <span>{formatCurrency(d.needs + d.wants)}</span>
      </div>
      {due > 0 && (
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-muted-foreground">Still due</span>
          <span>{formatCurrency(due)}</span>
        </div>
      )}
    </div>
  );
}

/** The ticks of "still due", as a legend swatch. */
function DueSwatch() {
  return (
    <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden>
      {[0, 3, 6, 9].map((y) => <rect key={y} x="0" y={y} width="10" height="2" fill="var(--muted-foreground)" fillOpacity="0.75" />)}
    </svg>
  );
}

/** A short axis figure: "€800", "€1.2k". */
export function compactMoney(v: number): string {
  const symbol = getDisplayCurrency();
  if (v >= 1000) return `${symbol}${(Math.round(v / 100) / 10).toString()}k`;
  return `${symbol}${Math.round(v)}`;
}

/**
 * Touch: the period whose figures show under the chart. The one tapped, while
 * it's one of these bars (a tap from another year doesn't count); else the
 * running one, else the latest with anything in it.
 */
export function selectedPeriod(bars: { periodKey: string; empty: boolean }[], picked: string | null, currentKey?: string): string | null {
  if (picked && bars.some((b) => b.periodKey === picked)) return picked;
  if (currentKey && bars.some((b) => b.periodKey === currentKey)) return currentKey;
  return bars.findLast((b) => !b.empty)?.periodKey ?? null;
}

// With a mouse, hovering a bar shows its figures and clicking a bar or month
// opens the period. On a touch screen there's no hover and the columns are
// narrow, so tapping a bar or month selects it: its figures show in a fixed
// line under the chart, with an Open button to go to it.
export function YearBar({ totals, keys, paydayOfMonth = 1, onPeriodClick, currentKey, due }: YearBarProps) {
  const hover = useMediaQuery("(hover: hover)");
  // A narrower scale on phones leaves each month a column wide enough to tap.
  const wide = useMediaQuery("(min-width: 640px)");
  const { today } = useAppData();
  const [picked, setPicked] = useState<string | null>(null);
  // Each bar is labelled with the month most of its pay period falls in.
  const data: Datum[] = MONTH_NAMES.map((name, idx) => {
    const running = keys[idx] === currentKey;
    return {
      month: name.slice(0, 3),
      periodKey: keys[idx],
      ...totals[idx],
      due: running && due ? roundMoney(due.needs + due.wants + due.savings) : 0,
    };
  });
  const isEmpty = (d: Datum) => d.needs + d.wants + d.savings === 0 && d.periodKey !== currentKey;
  const topSeries = data.map((d) => ALL_SERIES.findLastIndex((s) => d[s.key] > 0));
  const showsDue = data.some((d) => d.due > 0);
  const selectedKey = selectedPeriod(data.map((d) => ({ periodKey: d.periodKey, empty: isEmpty(d) })), picked, currentKey);
  const selected = data.find((d) => d.periodKey === selectedKey) ?? null;
  const dimmed = (idx: number) => !hover && selectedKey !== null && data[idx]?.periodKey !== selectedKey;

  return (
    <div>
      {/* The key first, so the colours are known before the bars are read. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-block size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden /> {s.name}
          </span>
        ))}
        {showsDue && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <DueSwatch /> Still due before payday
          </span>
        )}
      </div>
      <div className="h-56 -mx-3 sm:mx-0" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            // The chart is hidden from screen readers, so it isn't a keyboard stop either: the months below are.
            accessibilityLayer={false}
            margin={{ top: 5, right: 0, left: 0, bottom: 0 }}
            // Touch: a tap anywhere in a month's column selects it, not just on its bar.
            onClick={(state) => {
              if (hover || state?.activeTooltipIndex == null) return;
              const d = data[Number(state.activeTooltipIndex)];
              if (d) setPicked(d.periodKey);
            }}
          >
            <XAxis dataKey="month" hide />
            {/* A few light lines with figures, so amounts read without tapping. */}
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <YAxis
              width={wide ? 44 : 28}
              tickSize={wide ? 6 : 0}
              tickCount={3}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => compactMoney(v)}
              tick={{ fontSize: wide ? 12 : 10, fill: "var(--muted-foreground)" }}
            />
            {/* Ticks across the bar, in the dashboard key's neutral colour. */}
            <defs>
              <pattern id="due-ticks" width="3" height="3" patternUnits="userSpaceOnUse">
                <rect width="3" height="2" fill={DUE.color} fillOpacity={0.75} />
              </pattern>
            </defs>
            {/* The tooltip names the pay period itself (the "May" bar can run 24 May – 23 Jun) and its totals. */}
            {/* No floating tooltip on touch: it would cover the narrow neighbouring bars. The line under the chart shows the figures. */}
            <Tooltip
              content={hover ? <PeriodTooltip paydayOfMonth={paydayOfMonth} currentKey={currentKey} today={today} /> : () => null}
              cursor={hover ? { fill: "var(--secondary)", opacity: 0.6 } : false}
            />
            {ALL_SERIES.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                stackId="a"
                fill={s.color}
                name={s.name}
                // In a stack Recharts passes the stack's top, not this segment's value, so read the
                // period's own amount still due: only a period with bills still to come gets ticks.
                minPointSize={s.key === DUE.key ? (_v, idx) => ((data[idx]?.due ?? 0) > 0 ? MIN_DUE_PX : 0) : undefined}
                // Round whichever segment is on top — Savings is often zero, leaving Wants or Needs there.
                shape={(props: BarShapeProps) => (
                  <Rectangle
                    {...props}
                    radius={topSeries[props.index] === i ? [4, 4, 0, 0] : 0}
                    fill={s.key === DUE.key ? "url(#due-ticks)" : s.color}
                    // Touch: the bars not selected step back, so the selected one stands out.
                    opacity={dimmed(props.index) ? 0.45 : 1}
                    className={onPeriodClick ? "[@media(hover:hover)]:cursor-pointer" : undefined}
                    onClick={() => {
                      const key = data[props.index]?.periodKey;
                      if (!key) return;
                      if (hover) onPeriodClick?.(key);
                      else setPicked(key);
                    }}
                  />
                )}
                animationDuration={600}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Period labels double as the keyboard/screen-reader way into each bar. */}
      <div className="grid grid-cols-12 border-t border-border pt-1 ml-4 -mr-3 sm:ml-11 sm:mr-0">
        {data.map((d) => {
          const running = d.periodKey === currentKey;
          const spoken = `Pay period ${getPeriodLabel(d.periodKey, paydayOfMonth, today)}: ${formatCurrency(d.needs + d.wants)} spent, ${formatCurrency(d.savings)} saved${running ? ` so far, still in progress${d.due > 0 ? `, ${formatCurrency(d.due)} still due` : ""}` : ""}`;
          // 44px tall, so a month is easy to hit with a thumb.
          const isSelected = !hover && d.periodKey === selectedKey;
          const className = cn(
            "min-h-11 flex flex-col items-center justify-center text-[10px] sm:text-xs rounded-md",
            running || isSelected ? "font-semibold text-foreground" : "text-muted-foreground",
            isSelected && "bg-secondary"
          );
          // The running month says it isn't finished, so its short bar isn't read as a cheap month.
          const label = running ? <>{d.month}<span className="hidden sm:block text-[10px] leading-none font-normal text-muted-foreground" aria-hidden>so far</span></> : d.month;
          // With a mouse a month opens its period; on touch it selects it (see above).
          if (!hover) {
            return (
              <button
                key={d.periodKey}
                type="button"
                onClick={() => setPicked(d.periodKey)}
                aria-pressed={isSelected}
                aria-label={`${spoken}. Show its figures`}
                className={cn(className, "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
              >
                {label}
              </button>
            );
          }
          // An empty period has nothing to open, so it isn't a stop in the tab order.
          return onPeriodClick && !isEmpty(d) ? (
            <button
              key={d.periodKey}
              type="button"
              onClick={() => onPeriodClick(d.periodKey)}
              aria-label={`${spoken}. Open on the dashboard`}
              className={cn(className, "hover:text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
            >
              {label}
            </button>
          ) : (
            <span key={d.periodKey} className={className} aria-label={spoken}>{label}</span>
          );
        })}
      </div>
      {/* Touch: the selected period's figures, in one fixed place. */}
      {!hover && selected && (
        <div className="mt-2 flex items-center gap-3 rounded-lg bg-secondary/50 pl-3 pr-1" aria-live="polite">
          <p className="flex-1 min-w-0 py-2 text-xs text-muted-foreground">
            <span className="block text-sm font-semibold text-foreground">
              {getPeriodLabel(selected.periodKey, paydayOfMonth, today)}
              {selected.periodKey === currentKey && <span className="font-normal text-muted-foreground"> · so far</span>}
            </span>
            Spent <span className="font-mono tabular-nums text-foreground">{formatCurrency(selected.needs + selected.wants)}</span>
            {" · "}Saved <span className="font-mono tabular-nums text-foreground">{formatCurrency(selected.savings)}</span>
            {selected.due > 0 && <>{" · "}Still due <span className="font-mono tabular-nums text-foreground">{formatCurrency(selected.due)}</span></>}
          </p>
          {onPeriodClick && !isEmpty(selected) && (
            <button
              type="button"
              onClick={() => onPeriodClick(selected.periodKey)}
              aria-label={`Open ${getPeriodLabel(selected.periodKey, paydayOfMonth, today)} on the dashboard`}
              className="min-h-11 shrink-0 px-3 rounded-md text-sm font-medium text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open
            </button>
          )}
        </div>
      )}
      {onPeriodClick && (
        <p className="text-xs text-muted-foreground mt-1 px-1">
          {hover ? "Click a bar to open that pay period." : "Tap a month to see it."}
        </p>
      )}
    </div>
  );
}

