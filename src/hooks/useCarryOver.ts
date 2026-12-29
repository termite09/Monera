import { useMemo } from "react";
import { useAppData } from "@/contexts/AppDataContext";
import { computeBudget } from "@/lib/budget";
import { carriedPeriod, carriedTotal, periodsBefore, type CarriedPeriod } from "@/lib/carryOver";
import { coversWhole } from "@/lib/coverage";
import { addMonths, getPeriodKey, getPeriodRange } from "@/lib/periods";

/** What past pay periods carry over into the running one, for the dashboard. */
export function useCarryOver() {
  const { transactions, bills, coverage, facts, settings, today } = useAppData();
  const { firstImported, latestImported } = facts;

  // Every finished period whose statements and pay are all known, newest first:
  // the months that can be picked. A guess for the others could say there's more
  // to spend than there is.
  const { currentKey, known } = useMemo(() => {
    const { paydayOfMonth } = settings;
    const currentKey = getPeriodKey(today, paydayOfMonth);
    if (!firstImported) return { currentKey, known: [] as CarriedPeriod[] };
    const known = periodsBefore(currentKey, getPeriodKey(firstImported, paydayOfMonth)).flatMap((key) => {
      const range = getPeriodRange(key, paydayOfMonth);
      if (!coversWhole(range, firstImported, latestImported, coverage?.gaps ?? [])) return [];
      const budget = computeBudget([...transactions, ...bills(range.from, range.to)], settings, key);
      return budget.payKnown ? [carriedPeriod(key, budget)] : [];
    });
    return { currentKey, known };
  }, [transactions, bills, coverage, firstImported, latestImported, settings, today]);

  return useMemo(() => {
    const from = settings.carriedOver?.from ?? addMonths(currentKey, -1);
    const periods = known.filter((p) => p.periodKey >= from);
    return {
      /** There's a past period to carry over, so the box can be offered. */
      available: known.length > 0,
      on: !!settings.carriedOver?.on && known.length > 0,
      from,
      /** The months to pick from, newest first. */
      choices: known.map((p) => p.periodKey),
      /** Those carried over, newest first. */
      periods,
      /** Periods since `from` left out because their statement or pay is missing. */
      skipped: periodsBefore(currentKey, from).length - periods.length,
      /** What they carry over together. */
      total: carriedTotal(periods),
    };
  }, [known, currentKey, settings.carriedOver]);
}

export type CarryOver = ReturnType<typeof useCarryOver>;
