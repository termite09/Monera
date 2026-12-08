import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented } from "@/components/ui/segmented";
import { formatShortDate } from "@/lib/format";
import { parseDateStr } from "@/lib/periods";
import { buildWeekdayData, chartRange, chartRangeLabel, fullDayName, weekdayVerdict, weekdayTransactions, type WeekdayChartMode, type WeekdayLeaveOut, type WeekdayPoint } from "@/lib/weekday";
import type { Transaction } from "@/types";
import { money } from "./money";

const WeekdayChart = dynamic(
  () => import("./WeekdayChart").then((m) => m.WeekdayChart),
  { ssr: false, loading: () => <Skeleton className="h-40 w-full" /> }
);

// No calendar month: Monera thinks in pay periods, and with payday on the 1st
// the two are the same thing anyway.
const CHART_MODES: { value: WeekdayChartMode; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "period", label: "Period" },
  { value: "year", label: "Year" },
];

const EMPTY_CHART_LABEL: Record<WeekdayChartMode, string> = {
  week: "No spending this week",
  period: "No spending this period",
  year: "No spending this year",
};

/** A tapped day: its bar, the transactions behind it, and the span the chart shows. */
export interface DayPick {
  point: WeekdayPoint;
  transactions: Transaction[];
  rangeLabel: string;
}

/** Which weekdays cost the most, over the week, the pay period on screen, or the year. */
export function SpendingByDayCard({ transactions, leaveOut, periodKey, paydayOfMonth, today, firstImported, latestImported, noStatement, statementNoted, onDayClick }: {
  /** What has happened so far, bills included. */
  transactions: Transaction[];
  /** Charges that land on a fixed date (see regularCharges): left out like bills. */
  leaveOut?: WeekdayLeaveOut;
  periodKey: string;
  paydayOfMonth: number;
  /** "YYYY-MM-DD" */
  today: string;
  firstImported: string | null;
  latestImported: string | null;
  noStatement: boolean;
  /** The card above already says where the statement stops, so this one needn't. */
  statementNoted: boolean;
  onDayClick: (pick: DayPick) => void;
}) {
  // The chart follows the pay period in the header. It opens on the view that
  // can say something true: the whole period when it shows a habit, else the
  // year when that does, else the period. Statements are exported by hand and
  // always end before today, so "this week" is usually still empty.
  const [chosen, setChosen] = useState<WeekdayChartMode | null>(null);
  const todayDate = useMemo(() => parseDateStr(today), [today]);
  const verdictFor = useCallback((m: WeekdayChartMode) => {
    const data = buildWeekdayData(transactions, m, periodKey, paydayOfMonth, todayDate, leaveOut);
    const span = chartRange(m, periodKey, paydayOfMonth, todayDate);
    // The days the statements cover inside the span.
    const covered = noStatement || !latestImported ? null : {
      from: [span.from, firstImported ?? span.from].sort()[1],
      to: [span.to, today, latestImported].sort()[0],
    };
    return { data, span, verdict: m === "week" ? null : weekdayVerdict(data, covered) };
  }, [transactions, periodKey, paydayOfMonth, todayDate, leaveOut, noStatement, latestImported, firstImported, today]);
  const auto = useMemo<WeekdayChartMode>(() => {
    if (verdictFor("period").verdict?.kind === "habit") return "period";
    return verdictFor("year").verdict?.kind === "habit" ? "year" : "period";
  }, [verdictFor]);
  const mode = chosen ?? auto;
  const { data, span, verdict } = useMemo(() => verdictFor(mode), [verdictFor, mode]);
  const label = chartRangeLabel(mode, periodKey, paydayOfMonth, todayDate);
  // Where the data stops, when the chart reaches past it: an empty stretch after
  // the statement is "not imported yet", not "no spending".
  const statementEnds = latestImported && latestImported < span.to && latestImported < today ? latestImported : null;

  const handleDayClick = useCallback(
    (point: WeekdayPoint) =>
      onDayClick({ point, transactions: weekdayTransactions(transactions, mode, periodKey, paydayOfMonth, todayDate, point, leaveOut), rangeLabel: label }),
    [onDayClick, transactions, mode, periodKey, paydayOfMonth, todayDate, label, leaveOut]
  );

  // One-line takeaway so the chart reads without an axis. A week is one exact
  // day each, so its top day is a plain fact. Over a period or a year, "Fridays
  // cost you the most" claims a habit, so it's said only when the data backs it;
  // otherwise the line says what does drive the chart (see weekdayVerdict).
  const peak = data.find((d) => d.isMax);
  const scope = mode === "year" ? "this year" : "this period";
  const takeaway = mode === "week"
    ? peak && <>Most spent this week: {fullDayName(peak.day)}, {money(peak.amount)}.</>
    : verdict?.kind === "habit" ? <>{fullDayName(verdict.point.day)}s cost you the most {scope}: {money(verdict.point.amount)}.</>
    : verdict?.kind === "one-payment" && verdict.point.largestDate
      ? <>One payment makes {fullDayName(verdict.point.day)} the top day: {money(verdict.point.largest)} on {formatShortDate(verdict.point.largestDate)}.</>
    : verdict?.kind === "too-few" ? <>Too few weeks yet to show which day costs the most.</>
    : null;
  const named = mode === "week" || verdict?.kind === "habit";

  return (
    <Card className="md:flex md:flex-col">
      <CardHeader className="pb-1 pt-4 px-4 flex-row flex-wrap items-center justify-between gap-2 md:shrink-0 md:px-6">
        <CardTitle className="text-lg font-semibold text-foreground"><h2>Spending by day</h2></CardTitle>
        <Segmented
          items={CHART_MODES}
          value={mode}
          onChange={setChosen}
          label="Chart range"
          kind="radio"
          className="flex gap-0.5 p-0.5 rounded-lg bg-secondary"
          itemClassName="min-h-11 sm:min-h-8 px-3 rounded-md text-sm"
        />
      </CardHeader>
      <p className="px-4 md:px-6 text-sm text-muted-foreground pb-2 md:shrink-0">
        {takeaway || <>{label}.</>}
        {" "}<span className="whitespace-nowrap">Bills left out.</span>
        {/* Only when the chart has imported days and runs past them, and the card
            above doesn't already say so: an empty span says so itself. */}
        {statementEnds && !noStatement && !statementNoted && statementEnds >= span.from && <> Your statement ends {formatShortDate(statementEnds)}.</>}
      </p>
      <CardContent className="px-4 pb-4 md:px-6 md:flex-1 md:min-h-0 md:flex md:flex-col">
        <WeekdayChart
          data={data}
          highlightMax={named}
          onDayClick={handleDayClick}
          emptyLabel={
            noStatement ? "No statement yet"
            : statementEnds && statementEnds < span.from ? "Nothing imported for these days yet"
            : EMPTY_CHART_LABEL[mode]
          }
        />
      </CardContent>
    </Card>
  );
}
