"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { Transaction } from "@/types";
import { formatCurrency, formatDate, getPeriodLabel } from "@/lib/format";
import { roundMoney } from "@/lib/utils";
import { yearPeriodKeys, yearTotals } from "@/lib/insights";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const YearBar = dynamic(
  () => import("../_components/YearBar").then((m) => m.YearBar),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> }
);

interface Props {
  /** What has happened so far, bills included. */
  transactions: Transaction[];
  paydayOfMonth: number;
  /** Chosen in the page header. */
  year: number;
  /** The running pay period, from the page's "today". */
  currentKey: string;
  /** The first day of data, when it falls partway through this year; else null. */
  dataFrom: string | null;
  /** "YYYY-MM-DD" */
  today: string;
  /** Still due by payday in the running pay period, as the dashboard counts it: in all and by category. */
  dueThisPeriod: { total: number; needs: number; wants: number; savings: number };
  onPeriodClick: (periodKey: string) => void;
}

export function YearTab({ transactions, paydayOfMonth, year, currentKey, dataFrom, today, dueThisPeriod, onPeriodClick }: Props) {
  // Each pay period counts in the year (and month) most of its days fall in.
  const keys = useMemo(() => yearPeriodKeys(year, paydayOfMonth), [year, paydayOfMonth]);
  const totals = useMemo(() => yearTotals(transactions, year, paydayOfMonth), [transactions, year, paydayOfMonth]);

  // "Spent" never includes savings — the same meaning as on the dashboard.
  const yearSpent = roundMoney(totals.reduce((s, m) => s + m.needs + m.wants, 0));
  const yearSaved = roundMoney(totals.reduce((s, m) => s + m.savings, 0));

  // "this year" only when it's both the calendar year and the running pay
  // period's (payday 24 on 28 Dec: that period is next year's); else "in 2025".
  const when = keys.includes(currentKey) && today.startsWith(`${year}-`) ? "this year" : `in ${year}`;

  // The chart's one-line takeaway: the finished period with the most spending
  // (said as spending, since a bar also stacks savings on top), and how the
  // running one stands, so its short bar isn't read as a cheap month. "Most
  // spent" needs at least two finished periods to compare.
  const spentIn = (i: number) => roundMoney(totals[i].needs + totals[i].wants);
  const finished = keys.map((key, i) => ({ key, spent: spentIn(i) })).filter((p) => p.key < currentKey && p.spent > 0);
  const peak = finished.length < 2 ? null : finished.reduce((best, p) => (p.spent > best.spent ? p : best));
  const runningIdx = keys.indexOf(currentKey);
  const due = dueThisPeriod.total;
  const takeaway = (
    <>
      {peak && <>Most spent: {getPeriodLabel(peak.key, paydayOfMonth, today)}, <Money amount={peak.spent} />. </>}
      {runningIdx >= 0 && (spentIn(runningIdx) > 0 || due > 0) && (
        <>
          This period so far: <Money amount={spentIn(runningIdx)} />
          {due > 0 && <>, plus <Money amount={due} /> still due</>}.
        </>
      )}
      {!peak && runningIdx < 0 && finished.length === 0 && <>Nothing spent in {year}.</>}
    </>
  );

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-3">
          {/* Labelled like the dashboard's tiles. */}
          <Card>
            <CardContent className="p-4 flex flex-col gap-1.5">
              <p className="text-sm font-semibold text-foreground">Spent {when}</p>
              <p className="text-xl sm:text-2xl font-medium text-foreground tabular-nums font-mono wrap-break-word leading-tight">{formatCurrency(yearSpent)}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex flex-col gap-1.5">
              <p className="text-sm font-semibold text-foreground">Saved {when}</p>
              <p className="text-xl sm:text-2xl font-medium text-foreground tabular-nums font-mono wrap-break-word leading-tight">{formatCurrency(yearSaved)}</p>
            </CardContent>
          </Card>
        </div>
        {/* Statements start partway through the year: the totals aren't the whole year. Said once, for both. */}
        {dataFrom && <p className="text-xs text-muted-foreground px-1">Counted from {formatDate(dataFrom)}, when your statements start.</p>}
      </div>

      <Card>
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-lg font-semibold text-foreground"><h2>By pay period</h2></CardTitle>
          <p className="text-sm text-muted-foreground mt-0.5 max-w-[80ch] text-pretty">{takeaway}</p>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <YearBar
            // A new year starts with nothing tapped.
            key={year}
            totals={totals}
            keys={keys}
            paydayOfMonth={paydayOfMonth}
            onPeriodClick={onPeriodClick}
            currentKey={currentKey}
            due={runningIdx >= 0 ? dueThisPeriod : undefined}
          />
        </CardContent>
      </Card>
    </>
  );
}

function Money({ amount }: { amount: number }) {
  return <span className="font-medium text-foreground font-mono tabular-nums">{formatCurrency(amount)}</span>;
}
