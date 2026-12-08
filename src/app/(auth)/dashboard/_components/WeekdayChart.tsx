"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { fullDayName, type WeekdayPoint } from "@/lib/weekday";

interface WeekdayChartProps {
  data: WeekdayPoint[];
  onDayClick?: (point: WeekdayPoint) => void;
  /** Shown when every bar is empty. */
  emptyLabel: string;
  /** Darken the top bar: only when the sentence above names it. */
  highlightMax?: boolean;
}

/** Room above the bars for the named bar's figure, in px. */
const TOP_GAP = 20;
const GROW_MS = 600;

/**
 * The value the full bar height stands for: the tallest bar rounded up to a
 * tidy scale (100, 250, 1,200...), so the top bar usually stops a little short
 * of the top. Five steps from zero, as chart libraries do by default.
 */
export function chartTop(max: number): number {
  if (!(max > 0)) return 1;
  const rough = max / 4;
  const digits = Math.floor(Math.log10(rough)) + 1;
  const magnitude = 10 ** digits;
  const scale = digits !== 1 ? 0.05 : 0.1;
  const base = Math.ceil(rough / magnitude / scale - 1e-9);
  for (let extra = 0; ; extra++) {
    const step = (base + extra) * scale * magnitude;
    if (Math.ceil(max / step - 1e-9) <= 4) return 4 * step;
  }
}

/** Spent, refunded and the net — the same net the bar shows. */
function BarTooltip({ point }: { point: WeekdayPoint }) {
  const { day, spent, refunded, amount } = point;
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2 flex flex-col gap-1 min-w-32 font-mono text-xs">
      <span className="font-sans font-semibold text-foreground">{fullDayName(day)}</span>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">Spent</span>
        <span className="text-foreground">{formatCurrency(spent)}</span>
      </div>
      {refunded > 0 && (
        <>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Refunded</span>
            <span className="text-foreground">−{formatCurrency(refunded)}</span>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-border pt-1 font-semibold">
            <span>Net</span>
            <span className="text-foreground">{formatCurrency(amount)}</span>
          </div>
        </>
      )}
    </div>
  );
}

/** Where the pointer is over the bars: which day, and how far down (px from the chart's top). */
interface Hover {
  index: number;
  y: number;
  /** Already showing: slide to the new spot instead of appearing there. */
  moving: boolean;
}

/**
 * Seven bars, drawn with plain elements (no chart library: this card is on
 * every dashboard visit). Hover shows the day's figures; clicking a bar, or its
 * day label below, opens its transactions.
 */
export function WeekdayChart({ data, onDayClick, emptyLabel, highlightMax = false }: WeekdayChartProps) {
  // With reduced motion on, bars appear at once instead of growing.
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const empty = data.every((d) => d.amount === 0);

  // Bars grow from the bottom once, on first show; later changes slide between heights.
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (empty) return;
    // Two frames, so the browser has drawn the empty bars before they grow.
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setGrown(true)); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [empty]);

  const animate = !reduceMotion;
  const top = chartTop(Math.max(...data.map((d) => d.amount)));
  const heights = data.map((d) => (animate && !grown ? 0 : Math.min(100, (d.amount / top) * 100)));
  // The named figure waits until the bars stop moving, so it doesn't float mid-air.
  const heightsKey = heights.join(",");
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const settled = !animate || settledKey === heightsKey;

  // The tooltip, measured so it can flip to stay inside the chart.
  const [hover, setHover] = useState<Hover | null>(null);
  const [lastIndex, setLastIndex] = useState(0);
  const tipRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const [tipSize, setTipSize] = useState<{ w: number; h: number } | null>(null);
  const [plotSize, setPlotSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const tip = tipRef.current;
    const plot = plotRef.current;
    if (!tip || !plot) return;
    const observer = new ResizeObserver(() => {
      setTipSize({ w: tip.offsetWidth, h: tip.offsetHeight });
      setPlotSize({ w: plot.offsetWidth, h: plot.offsetHeight });
    });
    observer.observe(tip);
    observer.observe(plot);
    return () => observer.disconnect();
  }, [empty]);

  if (empty) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground h-24 md:flex-1 md:min-h-24">
        {emptyLabel}
      </div>
    );
  }

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const index = Math.min(data.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * data.length)));
    const y = e.clientY - box.top + TOP_GAP;
    setHover((prev) => ({ index, y, moving: prev !== null }));
    setLastIndex(index);
  };

  // Beside the hovered day's centre and below the pointer, 10px off; flipped
  // left or up when it would leave the bars' area.
  let tipX = 0;
  let tipY = 0;
  if (hover && tipSize && plotSize) {
    const centre = ((hover.index + 0.5) / data.length) * plotSize.w;
    tipX = centre + 10 + tipSize.w > plotSize.w ? Math.max(centre - 10 - tipSize.w, 0) : centre + 10;
    tipY = hover.y + 10 + tipSize.h > TOP_GAP + plotSize.h ? Math.max(hover.y - 10 - tipSize.h, TOP_GAP) : hover.y + 10;
  }

  // Mobile renders at a fixed height; on desktop the chart fills its (fixed-height)
  // card via flex, so the bars grow to use the available vertical space.
  return (
    <div className="md:h-full md:flex md:flex-col">
      <div className="relative h-36 md:h-44" aria-hidden>
        <div ref={plotRef} className="absolute inset-x-0 bottom-0 flex" style={{ top: TOP_GAP }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {data.map((entry, i) => {
            const named = highlightMax && entry.isMax;
            return (
              <div key={entry.day} className="relative flex-1">
                {hover?.index === i && <div className="absolute inset-0 bg-secondary opacity-60" />}
                {/* The top bar is marked in ink, not a category colour: navy already means Needs. */}
                <div
                  className={cn("absolute bottom-0 inset-x-[10%] rounded-t-[4px]", onDayClick && "cursor-pointer")}
                  style={{
                    height: `${heights[i]}%`,
                    backgroundColor: entry.future ? "var(--secondary)" : named ? "var(--foreground)" : "var(--chart-bar)",
                    opacity: named ? 0.85 : 1,
                    transition: animate ? `height ${GROW_MS}ms ease` : undefined,
                  }}
                  onTransitionEnd={() => setSettledKey(heightsKey)}
                  onClick={onDayClick && heights[i] > 0 ? () => onDayClick(entry) : undefined}
                />
                {/* Only the bar the sentence names carries its figure. */}
                {named && settled && (
                  <span
                    className="absolute inset-x-0 text-center font-mono tabular-nums leading-none text-foreground whitespace-nowrap pointer-events-none"
                    style={{ bottom: `calc(${heights[i]}% + 4px)`, fontSize: 11 }}
                  >
                    {formatCurrency(entry.amount)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div
          ref={tipRef}
          className="absolute left-0 top-0 z-10 pointer-events-none"
          style={{
            transform: `translate(${tipX}px, ${tipY}px)`,
            visibility: hover && tipSize && plotSize ? "visible" : "hidden",
            transition: animate && hover?.moving ? "transform 400ms ease" : undefined,
          }}
        >
          <BarTooltip point={data[hover?.index ?? lastIndex] ?? data[0]} />
        </div>
      </div>
      {/* Day labels double as the keyboard/screen-reader way into each bar. */}
      <div className="grid grid-cols-7 border-t border-border pt-1 md:shrink-0">
        {data.map((entry) => {
          const spoken = `${fullDayName(entry.day)}: ${formatCurrency(entry.amount)} spent`;
          const cls = cn("py-1 text-xs text-center rounded-md", highlightMax && entry.isMax ? "font-semibold text-foreground" : "text-muted-foreground");
          return onDayClick && !entry.future ? (
            <button
              key={entry.day}
              type="button"
              onClick={() => onDayClick(entry)}
              aria-label={`${spoken}. Show transactions`}
              className={cn(cls, "relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] hover:text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
            >
              {entry.day}
            </button>
          ) : (
            <span key={entry.day} className={cls}><span aria-hidden>{entry.day}</span><span className="sr-only">{spoken}</span></span>
          );
        })}
      </div>
    </div>
  );
}
