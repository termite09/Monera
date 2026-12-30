"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/useMediaQuery";

interface SummaryCardProps {
  label: string;
  /** null = no figure to show yet (e.g. no statement for this period). */
  amount: number | null;
  /** "hero" is the one tile that answers the screen's question (safe to spend). */
  variant?: "hero" | "default";
  /** Prefix shown before the amount, e.g. "+" for money coming in. */
  sign?: string;
  /** Plain-language line under the amount (hero only). */
  sentence?: ReactNode;
  /** Small supporting line under the sentence, e.g. how current the data is (hero only). */
  note?: ReactNode;
  /** Red when the figure means "over" — the only colour a tile ever takes. */
  negative?: boolean;
  /** Controls at the foot of the card, apart from the part that opens its details (hero only). */
  footer?: ReactNode;
  /** The longest figure of the tiles shown together, so they all use one size. */
  sizeFor?: string;
  className?: string;
  onClick?: () => void;
  /** What tapping does, for screen readers. */
  action?: string;
}

/**
 * Three tiles share a phone's width, so long figures ("+€12,345.67",
 * "450 000,00 Ft") step down a size instead of running out of the tile.
 * Wider screens have room for the full size.
 */
export function tileFontSize(shown: string): string {
  // Bigger than the tile's label, so the figure reads first.
  // Never split across lines ("+" alone above "€2,000.00"): longer figures step down a size instead.
  if (shown.length <= 9) return "whitespace-nowrap text-base sm:text-lg";
  if (shown.length <= 12) return "whitespace-nowrap text-sm sm:text-lg";
  return "text-[11px] wrap-anywhere sm:text-base md:text-lg";
}

/** The figure as written: "+€2,000.00", "−€20.00", or a dash when there's none. */
export function shownAmount(amount: number | null, sign = ""): string {
  return amount === null ? "—" : `${amount < 0 ? "−" : sign}${formatCurrency(Math.abs(amount))}`;
}

export function SummaryCard({
  label,
  amount,
  variant = "default",
  sign = "",
  sentence,
  note,
  negative = false,
  footer,
  sizeFor,
  className,
  onClick,
  action = "Show details",
}: SummaryCardProps) {
  const shouldReduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  // A money figure shows its real value straight away; it never counts up from
  // €0 through wrong amounts. When it changes (another pay period), it moves
  // from the old value to the new one, so the change itself is visible.
  const [displayed, setDisplayed] = useState(amount ?? 0);
  const shownRef = useRef(amount ?? 0);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    const from = shownRef.current;
    const to = amount ?? 0;
    const show = (v: number) => { shownRef.current = v; setDisplayed(v); };
    if (shouldReduceMotion || from === to) { show(to); return; }
    const start = performance.now();
    const duration = 400;
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      show(from + (to - from) * eased);
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [amount, shouldReduceMotion]);
  const hero = variant === "hero";
  // The full figure for screen readers — the visible one may be moving.
  const prefix = amount !== null && amount < 0 ? "−" : sign;
  const shown = shownAmount(amount, sign);
  const spoken = amount === null ? label : `${label}: ${shown}`;
  // The hero's sentence and note are read after its name, not hidden by it.
  const describedId = useId();
  // Nothing to open (e.g. a period that hasn't started): a plain tile, not a dead button.
  const Tile = onClick ? "button" : "div";

  return (
    // No entrance of its own: the page already eases in once.
    <div className={cn("flex flex-col rounded-xl border border-border bg-card", className)}>
      <Tile
        {...(onClick ? { type: "button" as const, onClick } : { role: "group" })}
        aria-label={onClick ? `${spoken}. ${action}` : spoken}
        aria-describedby={hero && (sentence || note) ? describedId : undefined}
        className={cn(
          "w-full flex-1 text-left flex flex-col transition-colors", footer ? "rounded-t-xl" : "rounded-xl",
          onClick && "hover:bg-secondary/40 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          // Supporting tiles sit in a row of three on phones and stack as compact
          // label-and-figure rows beside the hero on wider screens.
          hero ? "p-5 gap-1.5 md:px-6 md:justify-center" : "p-3 gap-1.5 sm:p-4 md:flex-row md:items-center md:gap-3 md:px-5 md:py-3"
        )}
      >
        {/* In the phone row of three, the label steps back so the figure leads. */}
        <span className={cn("flex items-center", hero ? "w-full font-semibold text-foreground text-sm" : "w-full text-xs font-medium text-muted-foreground md:w-auto md:flex-1 md:text-sm md:font-semibold md:text-foreground")}>
          {label}
          {/* Not on the tiles' phone row: three arrows side by side only crowd it. */}
          {hero && onClick && <ChevronRight size={14} className="ml-auto text-muted-foreground shrink-0" aria-hidden />}
        </span>
        <span
          aria-hidden
          className={cn(
            "font-mono tabular-nums font-medium leading-tight",
            hero ? "text-4xl sm:text-5xl tracking-[-0.01em]" : tileFontSize(sizeFor ?? shown),
            negative ? "text-destructive" : "text-foreground"
          )}
        >
          {amount === null ? "—" : <>{prefix}{formatCurrency(Math.abs(displayed))}</>}
        </span>
        {hero && (sentence || note) && (
          <span id={describedId} className="flex flex-col gap-1.5">
            {sentence && <span className="text-base leading-relaxed text-foreground/80 max-w-[52ch] text-pretty">{sentence}</span>}
            {note && <span className="text-xs text-muted-foreground">{note}</span>}
          </span>
        )}
        {!hero && onClick && <ChevronRight size={14} className="hidden md:block text-muted-foreground shrink-0" aria-hidden />}
      </Tile>
      {footer}
    </div>
  );
}
