import type { ReactNode } from "react";
import type { PeriodSummary, PeriodTiming } from "@/types";
import type { DateRange } from "@/lib/periods";
import { dailyAllowance, type SafeToSpend } from "@/lib/safeToSpend";
import { formatDateRange, formatShortDate } from "@/lib/format";
import { money } from "./money";

/**
 * The small line under the hero figure: how much of the period the statements
 * cover. A warning (darker text) whenever the figure leaves days out that
 * already happened; otherwise how current it is. Null when there's nothing to say.
 */
export function heroNote({ timing, range, latestImported, partial, stale }: {
  timing: PeriodTiming;
  range: DateRange;
  latestImported: string | null;
  /** The part of the period the statements cover, when less than all of it. */
  partial: DateRange | null;
  /** The running period's statement is more than a few days old. */
  stale: boolean;
}): ReactNode {
  if (timing === "future" || !latestImported) return null;
  const warn = (text: ReactNode) => <span className="font-medium text-foreground">{text}</span>;
  if (timing === "current") {
    // An old statement leaves out what's been spent since, so Safe to spend reads too high.
    if (stale) return warn(<>Spending after {formatShortDate(latestImported)} isn&apos;t counted yet: add a newer statement.</>);
    // The statements start after the period began: its first days are missing.
    if (partial && partial.from > range.from) return warn(<>Statement covers only {formatDateRange(partial.from, partial.to)}</>);
    return <>Statement up to {formatShortDate(latestImported)}</>;
  }
  return partial ? warn(<>Statement covers only {formatDateRange(partial.from, partial.to)}</>) : null;
}

/**
 * The one tile that answers "can I spend?": Safe to spend in the running pay
 * period, "Left this period" otherwise. Returns the SummaryCard's props.
 */
export function heroCard({ safeInfo, summary, timing, paydayLabel, note, toSave = 0, onSafe, onLeft, onAddPay }: {
  safeInfo: SafeToSpend;
  summary: PeriodSummary;
  timing: PeriodTiming;
  paydayLabel: string;
  /** The line under the sentence (see heroNote). */
  note: ReactNode;
  /** What's still to save towards the Savings target: part of Safe to spend, not for spending. */
  toSave?: number;
  onSafe: () => void;
  onLeft: () => void;
  /** Opens Settings, where pay is entered. */
  onAddPay?: () => void;
}) {
  if (safeInfo.applicable) {
    // The per-day figure leaves the savings goal alone, so following it still
    // saves what was planned. The hero figure stays Safe to spend, which matches
    // the circles and the panel.
    const forSavings = Math.min(toSave, Math.max(0, safeInfo.safe));
    const allowance = dailyAllowance(safeInfo.safe - forSavings, safeInfo.daysLeft);
    const savingsLine = forSavings > 0 ? <> That leaves {money(forSavings)} for savings.</> : null;
    return {
      label: "Safe to spend",
      amount: safeInfo.safe,
      negative: safeInfo.safe < 0,
      sentence:
        // Over because of bills still to come, not spending: say which.
        safeInfo.safe < 0 && safeInfo.safe + safeInfo.billsDue >= 0 ? <>Bills still due take you {money(-safeInfo.safe)} past your pay before payday on {paydayLabel}.</>
        : safeInfo.safe < 0 ? <>You&apos;ve spent {money(-safeInfo.safe)} more than is safe before payday on {paydayLabel}.</>
        : allowance !== null && safeInfo.daysLeft > 1 ? <>About {money(allowance)} a day for the next {safeInfo.daysLeft} days, until payday on {paydayLabel}.{savingsLine}</>
        // The last day: say what can be spent today, apart from what's for savings.
        : allowance !== null && forSavings > 0 ? <>Payday is tomorrow, {paydayLabel}: {money(allowance)} to spend today, {money(forSavings)} for savings.</>
        : allowance !== null ? <>Payday is tomorrow, {paydayLabel}.</>
        // Everything left is needed for the savings goal (and may not reach it).
        : forSavings > 0 ? <>Keep it for savings: you&apos;re still {money(toSave)} short of your goal before payday on {paydayLabel}.</>
        : <>Nothing left to spend safely before payday on {paydayLabel}.</>,
      note,
      onClick: onSafe,
    };
  }
  // No pay known in the running period: a dash, not a red "over" that's only
  // spending with no pay to set it against.
  if (safeInfo.reason === "no-income") {
    return {
      label: "Safe to spend",
      amount: null,
      negative: false,
      sentence: <>Add your pay in Settings to see what&apos;s safe to spend before payday.</>,
      note,
      onClick: onAddPay,
      action: "Add your pay",
    };
  }
  // An upcoming period has nothing left or spent yet: a dash, not the whole pay.
  if (timing === "future") {
    return {
      label: "Left this period",
      amount: null,
      negative: false,
      sentence: <>This pay period hasn&apos;t started yet.</>,
      note: null,
      onClick: undefined,
    };
  }
  return {
    label: "Left this period",
    amount: summary.remaining,
    negative: summary.remaining < 0,
    sentence:
      summary.remaining >= 0 ? <>Left over from this pay period.</>
      : <>You spent more than came in this pay period.</>,
    note,
    onClick: onLeft,
  };
}
