"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addMonths } from "@/lib/periods";
import { getPeriodLabel } from "@/lib/format";
import { useAppData } from "@/contexts/AppDataContext";
import { LogoMark } from "@/components/LogoMark";

interface CommonProps {
  paydayOfMonth?: number;
  isLoading?: boolean;
  /** When set, replaces the prev/next arrows with a plain label. */
  navLabel?: string;
  /**
   * False while the payday is still loading: the period label waits (a
   * placeholder holds its place) instead of showing a calendar month first.
   */
  periodReady?: boolean;
  /** What shows instead of the switcher; null leaves the place empty (the bar itself stays). */
  offLabel?: string | null;
  /** Steps through years instead of pay periods, in the same place. */
  /** `min`/`max`: the earliest and latest years to step to. */
  yearNav?: { year: number; onChange: (year: number) => void; min?: number; max?: number };
}

/**
 * Where the pay-period switcher can show, it needs the period and a way to change
 * it; only a bar that never shows it (`showPeriod={false}`) may leave them out.
 */
type HeaderProps = CommonProps & (
  | { showPeriod?: boolean; periodKey: string; onPeriodChange: (periodKey: string) => void }
  | { showPeriod: false; periodKey?: undefined; onPeriodChange?: undefined }
);

export function Header({ periodKey, onPeriodChange, paydayOfMonth = 1, isLoading = false, navLabel, periodReady = true, showPeriod = true, offLabel = "All pay periods", yearNav }: HeaderProps) {
  const { today } = useAppData();
  return (
    <header
      className="sticky top-0 z-20 bg-background/80 backdrop-blur-sm border-b border-border"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      {isLoading && (
        <div className="absolute top-0 inset-x-0 h-0.5 overflow-hidden" role="status" aria-label="Loading">
          <div className="h-full bg-primary/60 motion-safe:bg-primary motion-safe:animate-loading-sweep" />
        </div>
      )}

      <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between lg:max-w-none lg:px-6">
        <span className="flex items-center gap-1.5 text-base font-semibold text-foreground lg:hidden font-serif">
          <LogoMark size={22} />
          Monera
        </span>

        <div className="flex items-center gap-1 ml-auto lg:ml-0">
          {yearNav ? (
            <>
              <Button variant="ghost" size="icon" onClick={() => yearNav.onChange(yearNav.year - 1)} disabled={yearNav.min !== undefined && yearNav.year <= yearNav.min} className="size-11 sm:size-9 text-muted-foreground" aria-label="Previous year">
                <ChevronLeft size={16} aria-hidden />
              </Button>
              <span className="text-sm font-medium text-foreground min-w-35 text-center" aria-live="polite">
                {yearNav.year}
              </span>
              <Button variant="ghost" size="icon" onClick={() => yearNav.onChange(yearNav.year + 1)} disabled={yearNav.max !== undefined && yearNav.year >= yearNav.max} className="size-11 sm:size-9 text-muted-foreground" aria-label="Next year">
                <ChevronRight size={16} aria-hidden />
              </Button>
            </>
          ) : !showPeriod ? (
            // Where the switcher would be: what's on screen isn't for one pay period,
            // and the bar stays put, so switching tabs never moves the page.
            // Padded to where the arrows would be, so the label sits exactly where the period or year does.
            offLabel && <span className="px-12 sm:px-10"><span className="inline-block text-sm font-medium text-foreground min-w-35 text-center">{offLabel}</span></span>
          ) : navLabel ? (
            // Padded to where the arrows would be, so the label doesn't jump when they go.
            <span className="px-12 sm:px-10"><span className="inline-block text-sm font-medium text-foreground min-w-35 text-center">{navLabel}</span></span>
          ) : (
            <>
              <Button variant="ghost" size="icon" onClick={() => periodKey && onPeriodChange?.(addMonths(periodKey, -1))} className="size-11 sm:size-9 text-muted-foreground" aria-label="Previous pay period">
                <ChevronLeft size={16} aria-hidden />
              </Button>
              <span className="text-sm font-medium text-foreground min-w-35 text-center" aria-live="polite">
                {!periodReady ? (
                  <span className="inline-block h-4 w-28 align-middle rounded bg-secondary motion-safe:animate-pulse" aria-hidden />
                ) : (
                  periodKey && getPeriodLabel(periodKey, paydayOfMonth, today)
                )}
              </span>
              <Button variant="ghost" size="icon" onClick={() => periodKey && onPeriodChange?.(addMonths(periodKey, 1))} className="size-11 sm:size-9 text-muted-foreground" aria-label="Next pay period">
                <ChevronRight size={16} aria-hidden />
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
