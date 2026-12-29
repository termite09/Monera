import type { ReactNode } from "react";
import type { PeriodSummary, PeriodTiming } from "@/types";
import type { DateRange } from "@/lib/periods";
import { dailyAllowance, type SafeToSpend } from "@/lib/safeToSpend";
import { formatDateRange, formatShortDate } from "@/lib/format";
import { roundMoney } from "@/lib/utils";
import { money } from "./money";
import { SafeBar } from "./SafeBar";

/**
 * The small line under the hero figure: how much of the period the statements
 * cover. Only a warning, whenever the figure leaves days out that already
 * happened; null when there's nothing to say.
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
    // Current: nothing to warn about. Its details say how far the statement goes.
    return null;
  }
  return partial ? warn(<>Statement covers only {formatDateRange(partial.from, partial.to)}</>) : null;
}

/**
 * What Safe to spend comes to: per day until payday, or why there's nothing to
 * spend. Said in the card's details, so the card keeps to the figure.
 */
export function safeSentence({ safeInfo, spend, toSave = 0, paydayLabel }: {
  safeInfo: SafeToSpend;
  /** The spendable headline and what's kept apart for savings (see spendable). */
  spend: { amount: number; forSavings: number };
  /** What's still to save towards the Savings target. */
  toSave?: number;
  paydayLabel: string;
}): ReactNode {
  const { carriedOver } = safeInfo;
  const allowance = dailyAllowance(spend.amount, safeInfo.daysLeft);
  const short = Math.round((toSave - spend.forSavings) * 100) / 100;
  return (
    // Only below zero because of the last period: say so, not that this one was overspent.
    safeInfo.safe < 0 && safeInfo.safe - carriedOver >= 0 ? <>Last pay period&apos;s overspend takes you {money(-safeInfo.safe)} past your pay before payday on {paydayLabel}.</>
    // Over because of bills still to come, not spending: say which.
    : safeInfo.safe < 0 && safeInfo.safe + safeInfo.billsDue >= 0 ? <>Bills still due take you {money(-safeInfo.safe)} past your pay before payday on {paydayLabel}.</>
    : safeInfo.safe < 0 ? <>You&apos;ve spent {money(-safeInfo.safe)} more than is safe before payday on {paydayLabel}.</>
    : allowance !== null && safeInfo.daysLeft > 1 ? <>About {money(allowance)} a day until {paydayLabel}.</>
    : allowance !== null ? <>Payday is tomorrow, {paydayLabel}.</>
    // Everything left is kept for savings, and may not reach the goal.
    : spend.forSavings > 0 ? <>Nothing to spend before payday on {paydayLabel}: the {money(spend.forSavings)} left is kept for savings{short > 0 ? <>, {money(short)} short of your goal</> : null}.</>
    : <>Nothing left to spend safely before payday on {paydayLabel}.</>
  );
}

/**
 * The one tile that answers "can I spend?": Safe to spend in the running pay
 * period, "Left this period" once it's over, the plan before it starts. Returns
 * the SummaryCard's props.
 *
 * Safe to spend leaves out what's still to save and the bills still due: the
 * figure is what can be spent, and a bar under it shows where all that's left
 * goes. The rest is in its details.
 */
export function heroCard({ safeInfo, summary, timing, note, spend, billsTotal = 0, carriedOver = 0, onSafe, onLeft, onAddPay }: {
  safeInfo: SafeToSpend;
  summary: PeriodSummary;
  timing: PeriodTiming;
  /** The line under the sentence (see heroNote). */
  note: ReactNode;
  /** The spendable headline and what's kept apart for savings (see spendable). */
  spend: { amount: number; forSavings: number };
  /** An upcoming period's bills and expected charges. */
  billsTotal?: number;
  /** What the period started with from the last one; below zero when that was overspent. */
  carriedOver?: number;
  onSafe: () => void;
  onLeft: () => void;
  /** Opens Settings, where pay is entered. */
  onAddPay?: () => void;
}) {
  // Its own line, so the headline never moves without saying why.
  const withCarried = carriedOver === 0 ? note : (
    <>
      <span className="block">Includes {money(carriedOver)} carried over from last period.</span>
      {note && <span className="block mt-1">{note}</span>}
    </>
  );
  if (safeInfo.applicable) {
    return {
      label: "Safe to spend",
      amount: spend.amount,
      negative: spend.amount < 0,
      sentence: null,
      note: (
        <>
          <SafeBar safe={spend.amount} bills={safeInfo.billsDue} toSave={spend.forSavings} />
          <span className="block text-sm">Total left {money(roundMoney(safeInfo.safe + safeInfo.billsDue))}</span>
          {note && <span className="block mt-1.5">{note}</span>}
        </>
      ),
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
  // Before a period starts: the plan, from the pay expected and the bills known.
  if (timing === "future") {
    return {
      label: summary.income > 0 ? "Planned to spend" : "Left this period",
      amount: summary.income > 0 ? spend.amount : null,
      negative: summary.income > 0 && spend.amount < 0,
      sentence: summary.income <= 0 ? <>This pay period hasn&apos;t started yet.</>
        : <>Your pay{billsTotal > 0 ? <>, minus {money(billsTotal)} in bills</> : null}{spend.forSavings > 0 ? <>{billsTotal > 0 ? " and" : ", minus"} {money(spend.forSavings)} kept for savings</> : null}.</>,
      note: null,
      onClick: undefined,
    };
  }
  const left = roundMoney(summary.remaining + carriedOver);
  return {
    label: "Left this period",
    amount: left,
    negative: left < 0,
    sentence:
      left < 0 && summary.remaining >= 0 ? <>The last pay period&apos;s overspend was more than this one had left.</>
      : left >= 0 && summary.remaining < 0 ? <>What was carried over covered the {money(-summary.remaining)} you went over.</>
      : summary.remaining >= 0 ? <>Left over from this pay period.</>
      // Saving counts as money out too: say so, or the deficit seems not to add up.
      : summary.savings > 0 ? <>You spent and saved {money(-summary.remaining)} more than came in.</>
      : <>You spent {money(-summary.remaining)} more than came in.</>,
    note: withCarried,
    onClick: onLeft,
  };
}
