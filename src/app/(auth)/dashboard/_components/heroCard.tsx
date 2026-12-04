import type { ReactNode } from "react";
import type { PeriodSummary, PeriodTiming } from "@/types";
import { dailyAllowance, type SafeToSpend } from "@/lib/safeToSpend";
import { money } from "./money";

/**
 * The one tile that answers "can I spend?": Safe to spend in the running pay
 * period, "Left this period" otherwise. Returns the SummaryCard's props.
 */
export function heroCard({ safeInfo, summary, timing, paydayLabel, freshness, onSafe, onLeft }: {
  safeInfo: SafeToSpend;
  summary: PeriodSummary;
  timing: PeriodTiming;
  paydayLabel: string;
  /** "Statement up to …", or null when nothing is imported. */
  freshness: ReactNode;
  onSafe: () => void;
  onLeft: () => void;
}) {
  if (safeInfo.applicable) {
    const allowance = dailyAllowance(safeInfo.safe, safeInfo.daysLeft);
    return {
      label: "Safe to spend",
      amount: safeInfo.safe,
      negative: safeInfo.safe < 0,
      sentence:
        safeInfo.safe < 0 ? <>You&apos;ve spent {money(-safeInfo.safe)} more than is safe before payday on {paydayLabel}.</>
        : allowance !== null && safeInfo.daysLeft > 1 ? <>About {money(allowance)} a day for the next {safeInfo.daysLeft} days, until payday on {paydayLabel}.</>
        : allowance !== null ? <>Payday is tomorrow, {paydayLabel}.</>
        : <>Nothing left to spend safely before payday on {paydayLabel}.</>,
      note: freshness,
      onClick: onSafe,
    };
  }
  return {
    label: "Left this period",
    amount: summary.remaining,
    negative: summary.remaining < 0,
    sentence:
      safeInfo.reason === "no-income" ? <>Add your pay in Settings to see what&apos;s safe to spend before payday.</>
      : timing === "future" ? <>This pay period hasn&apos;t started yet.</>
      : summary.remaining >= 0 ? <>Left over from this pay period.</>
      : <>You spent more than came in this pay period.</>,
    note: timing === "current" ? freshness : null,
    onClick: onLeft,
  };
}
