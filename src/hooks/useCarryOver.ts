import { useMemo } from "react";
import { useAppData } from "@/contexts/AppDataContext";
import { computeBudget } from "@/lib/budget";
import { carriedInto, enteredByHand } from "@/lib/carryOver";
import { coversWhole } from "@/lib/coverage";
import { addMonths, getPeriodKey, getPeriodRange } from "@/lib/periods";

/** What the last pay period left, and what each period starts with, for the dashboard and Settings. */
export function useCarryOver() {
  const { transactions, bills, coverage, facts, settings, today } = useAppData();
  const { firstImported, latestImported } = facts;

  return useMemo(() => {
    const { paydayOfMonth } = settings;
    const currentKey = getPeriodKey(today, paydayOfMonth);
    const known = new Map<string, number | null>();
    const leftOf = (key: string): number | null => {
      const seen = known.get(key);
      if (seen !== undefined) return seen;
      const range = getPeriodRange(key, paydayOfMonth);
      let left: number | null = null;
      if (coversWhole(range, firstImported, latestImported, coverage?.gaps ?? [])) {
        const { summary, payKnown } = computeBudget([...transactions, ...bills(range.from, range.to)], settings, key);
        if (payKnown) left = summary.remaining;
      }
      known.set(key, left);
      return left;
    };

    const lastKey = addMonths(currentKey, -1);
    const lastLeft = leftOf(lastKey);
    // Already typed in by hand this period: carrying it over too would count it twice.
    const byHand = lastLeft !== null && enteredByHand(transactions, getPeriodRange(currentKey, paydayOfMonth), lastLeft);
    return {
      lastRange: getPeriodRange(lastKey, paydayOfMonth),
      /** What the last pay period left, or null when it isn't fully known. */
      lastLeft,
      byHand,
      /** The first period to carry into, if switched on now. */
      startKey: byHand ? addMonths(currentKey, 1) : currentKey,
      /** What a period starts with (0 when off). */
      into: (key: string) => carriedInto(key, currentKey, settings.carryOver, leftOf),
      /** On for this period, but the last one's figures aren't complete, so it added nothing. */
      lastMissing: !!settings.carryOver?.on && !!settings.carryOver.from && settings.carryOver.from <= currentKey && lastLeft === null,
    };
  }, [transactions, bills, coverage, firstImported, latestImported, settings, today]);
}

export type CarryOver = ReturnType<typeof useCarryOver>;
