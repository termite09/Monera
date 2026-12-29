import { useMemo } from "react";
import { useAppData } from "@/contexts/AppDataContext";
import { computeBudget } from "@/lib/budget";
import { carriedInto, carryQuestion, enteredByHand } from "@/lib/carryOver";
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
    const addedByHand = (key: string, amount: number) => enteredByHand(transactions, getPeriodRange(key, paydayOfMonth), amount);
    const into = (key: string) => carriedInto(key, currentKey, settings.carryOver, leftOf, addedByHand);
    const now = into(currentKey);
    return {
      /** What to ask on the dashboard, if anything (see carryQuestion). */
      question: carryQuestion({ setting: settings.carryOver, lastLeft, over: now.over, currentKey }),
      /** The overspend this period starts with (below zero), whether or not it's taken off; 0 for none. */
      over: now.over,
      /** The user said they covered it from somewhere else. */
      covered: now.over < 0 && now.amount === 0,
      lastRange: getPeriodRange(lastKey, paydayOfMonth),
      /** What the last pay period left, or null when it isn't fully known. */
      lastLeft,
      /** The user already typed the last period's amount into this one, so it isn't carried over too. */
      byHand: settings.carryOver?.on ? now.byHand : lastLeft !== null && addedByHand(currentKey, lastLeft),
      /** The running period: the first to carry into, if switched on now. */
      currentKey,
      /** What a period starts with (0 when off). */
      into: (key: string) => into(key).amount,
      /** On for this period, but the last one's figures aren't complete, so it added nothing. */
      lastMissing: !!settings.carryOver?.on && !!settings.carryOver.from && settings.carryOver.from <= currentKey && lastLeft === null,
    };
  }, [transactions, bills, coverage, firstImported, latestImported, settings, today]);
}

export type CarryOver = ReturnType<typeof useCarryOver>;
