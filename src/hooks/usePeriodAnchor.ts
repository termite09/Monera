import { useState } from "react";
import { getPeriodKey, getPeriodRange } from "@/lib/periods";

/** What the shown period was last kept in step with. */
export interface PeriodAnchor {
  payday: number;
  /** The running pay period's key, as of the last render. */
  now: string;
  /** The newest statement row when last checked. */
  latestStatement: string | null;
  /** The statements' first load has been seen (it is recorded, not acted on). */
  loaded: boolean;
}

export interface AnchorInputs {
  /** "YYYY-MM-DD", from useToday: the one clock for the whole app. */
  today: string;
  paydayOfMonth: number;
  latestStatementDate: string | null;
  statementsLoaded: boolean;
  settingsLoaded: boolean;
}

export function initialAnchor(today: string, paydayOfMonth: number): PeriodAnchor {
  return { payday: paydayOfMonth, now: getPeriodKey(today, paydayOfMonth), latestStatement: null, loaded: false };
}

/**
 * Which pay period to show next, kept right as data arrives. Null when nothing
 * changes (the caller then sets no state, so rendering settles).
 *  - When the payday changes (settings load, onboarding, Settings), keep showing
 *    "now" under the new payday.
 *  - When a statement is added during this visit and none covers today's pay
 *    period yet (a first upload is usually last month's export), show the
 *    latest period that has one instead of an empty dashboard.
 *  - When payday passes while the app stays open, move on to the new period
 *    (an installed app can be left open for days).
 * All only apply while on "now"; a period the user picked is left alone.
 */
export function nextAnchor(anchor: PeriodAnchor, periodKey: string, inputs: AnchorInputs): { anchor: PeriodAnchor; periodKey: string } | null {
  const { today, paydayOfMonth, latestStatementDate, statementsLoaded, settingsLoaded } = inputs;
  const nowKey = getPeriodKey(today, paydayOfMonth);
  let next = anchor;
  // The statements first loading is recorded, not acted on: only a later change is an addition.
  if (!next.loaded && statementsLoaded) next = { ...next, latestStatement: latestStatementDate, loaded: true };

  const latestChanged = settingsLoaded && next.loaded && next.latestStatement !== latestStatementDate;
  const paydayChanged = next.payday !== paydayOfMonth;
  const paydayPassed = !paydayChanged && next.now !== nowKey;
  let key = periodKey;
  if (paydayChanged || latestChanged || paydayPassed) {
    if (paydayChanged && key === getPeriodKey(today, next.payday)) key = nowKey;
    if (paydayPassed && key === next.now) key = nowKey;
    if (latestChanged && latestStatementDate && key === nowKey && latestStatementDate < getPeriodRange(nowKey, paydayOfMonth).from) {
      key = getPeriodKey(latestStatementDate, paydayOfMonth);
    }
    next = { payday: paydayOfMonth, now: nowKey, latestStatement: latestChanged ? latestStatementDate : next.latestStatement, loaded: next.loaded };
  }
  return next === anchor && key === periodKey ? null : { anchor: next, periodKey: key };
}

/**
 * The pay period on screen, as "YYYY-MM". Opening the app always shows today's
 * period: returning users expect "now", and the dashboard says where their
 * latest statement ends. Adjusted during render (React's pattern for state
 * that follows other values), see nextAnchor.
 */
export function usePeriodAnchor(inputs: AnchorInputs): [string, (key: string) => void] {
  const [periodKey, setPeriodKey] = useState(() => getPeriodKey(inputs.today, inputs.paydayOfMonth));
  const [anchor, setAnchor] = useState(() => initialAnchor(inputs.today, inputs.paydayOfMonth));
  const step = nextAnchor(anchor, periodKey, inputs);
  if (step) {
    if (step.anchor !== anchor) setAnchor(step.anchor);
    if (step.periodKey !== periodKey) setPeriodKey(step.periodKey);
  }
  return [periodKey, setPeriodKey];
}
