import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented } from "@/components/ui/segmented";
import { formatShortDate } from "@/lib/format";
import { parseDateStr } from "@/lib/periods";
import { buildWeekdayData, chartRange, chartRangeLabel, fullDayName, weekdayTransactions, type WeekdayChartMode, type WeekdayPoint } from "@/lib/weekday";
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
export function SpendingByDayCard({ transactions, periodKey, paydayOfMonth, today, latestImported, noStatement, onDayClick }: {
  /** What has happened so far, bills included. */
  transactions: Transaction[];
  periodKey: string;
  paydayOfMonth: number;
  /** "YYYY-MM-DD" */
  today: string;
  latestImported: string | null;
  noStatement: boolean;
  onDayClick: (pick: DayPick) => void;
}) {
  // The chart follows the pay period in the header. It opens on the whole
  // period: statements are exported by hand and always end before today, so
  // "this week" is usually still empty.
  const [mode, setMode] = useState<WeekdayChartMode>("period");
  const todayDate = useMemo(() => parseDateStr(today), [today]);
  const data = useMemo(
    () => buildWeekdayData(transactions, mode, periodKey, paydayOfMonth, todayDate),
    [transactions, mode, periodKey, paydayOfMonth, todayDate]
  );
  const label = chartRangeLabel(mode, periodKey, paydayOfMonth, todayDate);
  // Where the data stops, when the chart reaches past it: an empty stretch after
  // the statement is "not imported yet", not "no spending".
  const span = chartRange(mode, periodKey, paydayOfMonth, todayDate);
  const statementEnds = latestImported && latestImported < span.to && latestImported < today ? latestImported : null;

  const handleDayClick = useCallback(
    (point: WeekdayPoint) =>
      onDayClick({ point, transactions: weekdayTransactions(transactions, mode, periodKey, paydayOfMonth, todayDate, point), rangeLabel: label }),
    [onDayClick, transactions, mode, periodKey, paydayOfMonth, todayDate, label]
  );

  // One-line takeaway so the chart reads without an axis.
  const peak = data.find((d) => d.isMax);
  const scope = mode === "year" ? "this year" : "this period";
  const takeaway = !peak ? null
    : mode === "week" ? <>Most spent this week: {fullDayName(peak.day)}, {money(peak.amount)}.</>
    : <>{fullDayName(peak.day)}s cost you the most {scope}: {money(peak.amount)}.</>;

  return (
    <Card className="md:flex md:flex-col">
      <CardHeader className="pb-1 pt-4 px-4 flex-row flex-wrap items-center justify-between gap-2 md:shrink-0 md:px-6">
        <CardTitle className="text-lg font-semibold text-foreground"><h2>Spending by day</h2></CardTitle>
        <Segmented
          items={CHART_MODES}
          value={mode}
          onChange={setMode}
          label="Chart range"
          kind="radio"
          className="flex gap-0.5 p-0.5 rounded-lg bg-secondary"
          itemClassName="min-h-11 sm:min-h-8 px-3 rounded-md text-sm"
        />
      </CardHeader>
      <p className="px-4 md:px-6 text-sm text-muted-foreground pb-2 md:shrink-0">
        {takeaway ?? label}
        {statementEnds && !noStatement && <> Your statement ends {formatShortDate(statementEnds)}.</>}
      </p>
      <CardContent className="px-4 pb-4 md:px-6 md:flex-1 md:min-h-0 md:flex md:flex-col">
        <WeekdayChart
          data={data}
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
