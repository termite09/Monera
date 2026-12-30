"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageShell } from "@/components/layout/PageShell";
import { ErrorState } from "@/components/layout/ErrorState";
import { Header } from "@/components/layout/Header";
import { shownAmount, SummaryCard } from "./_components/SummaryCard";
import { BudgetDonut, donutCenter } from "./_components/BudgetDonut";
import { dueDatesByCategory } from "./figures";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Onboarding } from "@/components/onboarding/Onboarding";
import { AppTour } from "@/components/onboarding/AppTour";
import { UpcomingChargesCard } from "./_components/UpcomingChargesCard";
import { useAppData } from "@/contexts/AppDataContext";
import { notifySaved } from "@/lib/notify";
import { payKeywordFor } from "@/lib/earlyPay";
import { getPeriodKey, parseDateStr, toDateStr } from "@/lib/periods";
import { formatCurrency, formatLongDate, formatShortDate, plural } from "@/lib/format";
import { addOnce, cn, roundMoney } from "@/lib/utils";
import { useCarryOver } from "@/hooks/useCarryOver";
import { carryingOver, circlesWithCarried } from "@/lib/carryOver";
import { CarryOverRow } from "./_components/CarryOverRow";
import { useDashboardData } from "./useDashboardData";
import { DrillDown, type SheetKind } from "./_sheets/DrillDown";
import { heroCard, heroNote, safeSentence } from "./_components/heroCard";
import { MissingStatementNotice, NoStatementCard, NoTransactionsYet, PayPrompt } from "./_components/Notices";
import { SpendingByDayCard, type DayPick } from "./_components/SpendingByDayCard";

const DASHBOARD_SLIDES = [
  {
    title: "What you can spend",
    body: "Safe to spend is what's left of your pay before payday, after what you've spent, saved, and the bills still due. Tap it to see how it's worked out.",
  },
  {
    title: "Your budget at a glance",
    body: "The circles show what's left in Needs, Wants and Savings this pay period. Tap one to see the transactions behind it.",
  },
  {
    title: "When you spend",
    body: "The chart shows which days of the week cost you most. Tap a day to see what you bought.",
  },
];

const DONUTS = [
  { category: "Needs", info: "Essential spending — rent, groceries, bills, transport." },
  { category: "Wants", info: "Everything optional — eating out, shopping, subscriptions." },
  { category: "Savings", info: "Money you put aside or invest." },
] as const;

/** Income, Spent and Saved: one card in three parts below the hero on phones, three cards beside it on wider screens. */
const TILES = "grid grid-cols-3 max-md:rounded-xl max-md:border max-md:border-border max-md:bg-card md:grid-cols-1 md:gap-3";
const TILE = "max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:not-first:border-l";

const longest = (texts: string[]) => texts.reduce((a, b) => (b.length > a.length ? b : a), "");

export default function DashboardPage() {
  const router = useRouter();
  const { periodKey, setPeriodKey, today, transactions, bills, coverage, facts, otherCurrency, exchangedOutBetween, settings, settingsLoaded, currency, isLoading: dataLoading, ready, txError, refetch, updateSettings } = useAppData();
  // Until settings arrive, the defaults (payday, period) would flash wrong
  // figures and dates: show the loading state instead.
  const isLoading = dataLoading || !settingsLoaded;
  const { paydayOfMonth } = settings;
  const carry = useCarryOver();
  // Only the running period takes anything over: a past one keeps its own figures.
  const carrying = carry.on && periodKey === getPeriodKey(today, paydayOfMonth);
  const dash = useDashboardData({ transactions, bills, coverage, facts, settings, periodKey, today, carriedOver: carrying ? carry.total : 0 });
  const { range, budget, safeInfo, latestImported, periodGaps, timing, noStatement, partial, upcoming, dueBy, toSave, spend, figures, payday } = dash;
  const { summary, budgetAllocations, budgetRule: split, uncategorizedExpense, unconfirmedSalaryTx } = budget;

  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [expandedCat, setExpandedCat] = useState<"Needs" | "Wants" | null>(null);
  const [dayPick, setDayPick] = useState<DayPick | null>(null);
  const [salaryPromptDismissed, setSalaryPromptDismissed] = useState(false);

  const closeSheet = useCallback(() => {
    setSheet(null);
    setExpandedCat(null);
    setDayPick(null);
  }, []);
  const goTo = (href: string) => { closeSheet(); router.push(href); };

  const handleDayClick = useCallback((pick: DayPick) => {
    setDayPick(pick);
    setSheet("weekday");
  }, []);

  const carryFrom = (from: string) => { updateSettings((s) => carryingOver(s, { from })).catch(() => {}); };

  // "Is this your pay?" — confirming saves a salary keyword so the deposit is
  // recognised every period; dismissing hides it for this visit.
  const confirmSalary = async () => {
    if (!unconfirmedSalaryTx) return;
    const keyword = payKeywordFor(unconfirmedSalaryTx.description);
    try {
      await updateSettings((s) => ({ ...s, salaryKeywords: addOnce(s.salaryKeywords, keyword) }));
    } catch { return; /* reported by the save queue */ }
    notifySaved("Saved as your pay");
  };

  // Onboarding shows until the user completes the wizard (which persists
  // `onboarded: true`), regardless of whether they uploaded first — so payday,
  // salary, and budget split always get collected. Guarded by `ready` to avoid
  // a flash before settings load.
  if (ready && !settings.onboarded) {
    return (
      <PageShell withNav={false}>
        <Onboarding />
      </PageShell>
    );
  }

  // Onboarded but no data yet → guide the user to import a statement instead of
  // showing zero-value cards. Excludes the load-error case (so the retry banner
  // shows instead) and bills-only accounts (which do render real budget data).
  if (ready && !isLoading && !txError && transactions.length === 0 && settings.recurringPayments.length === 0) {
    return (
      <PageShell>
        <Header periodKey={periodKey} onPeriodChange={setPeriodKey} paydayOfMonth={paydayOfMonth} isLoading={isLoading} periodReady={settingsLoaded} />
        <div className="p-4 max-w-2xl mx-auto flex flex-col gap-4 pt-5 md:max-w-[1040px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
          <NoTransactionsYet />
        </div>
      </PageShell>
    );
  }

  const paydayLabel = formatLongDate(payday);
  const exchanged = exchangedOutBetween(range.from, range.to);
  // An old statement leaves out what's been spent since, so Safe to spend reads
  // too high: say so where the figure is, not just in small grey print.
  const statementAge = latestImported ? Math.round((parseDateStr(today).getTime() - parseDateStr(latestImported).getTime()) / 86_400_000) : 0;
  const stale = timing === "current" && !noStatement && statementAge > 3;
  const note = heroNote({ timing, range, latestImported, partial, stale });

  // No pay entered or confirmed: budgets worked out from a guessed deposit would
  // be meaningless (and red), so the circles show no budget, as with no pay at all.
  const payUnknown = safeInfo.reason === "no-income";

  const hero = heroCard({
    safeInfo, summary, timing, note, spend,
    billsTotal: roundMoney(upcoming.reduce((s, b) => s + b.amount, 0)),
    onSafe: () => setSheet("safe"),
    onLeft: () => setSheet("remaining"),
    onAddPay: () => router.push("/settings?tab=basics"),
  });

  const summaryCards = [
    { label: "Income", amount: figures.income, sign: "+", onClick: () => setSheet("income") },
    // No statement for this period, or it hasn't started: nothing spent or saved is known.
    { label: "Spent", amount: figures.spent, onClick: () => setSheet("expenses") },
    { label: "Saved", amount: figures.saved, onClick: () => setSheet("savings") },
  ];

  // One size for all three, set by the longest.
  const tileSize = longest(summaryCards.map((c) => shownAmount(c.amount, c.sign)));

  const donutSpent = {
    Needs: summary.needs,
    // Unsorted spending counts against Wants, the flexible budget.
    Wants: summary.wants + uncategorizedExpense,
    Savings: summary.savings,
  };
  const expectedBudget = noStatement || timing === "future";
  const dueDates = dueDatesByCategory(upcoming);
  const ownCircles = {
    Needs: { spent: donutSpent.Needs, allocated: payUnknown ? 0 : budgetAllocations.needs },
    Wants: { spent: donutSpent.Wants, allocated: payUnknown ? 0 : budgetAllocations.wants },
    Savings: { spent: donutSpent.Savings, allocated: payUnknown ? 0 : budgetAllocations.savings },
  };
  const circlesCarry = carrying && safeInfo.applicable && !noStatement;
  const circles = circlesCarry ? circlesWithCarried(ownCircles, carry.total) : ownCircles;
  const donuts = DONUTS.map(({ category, info }) => {
    const when = dueDates[category];
    const figures = {
      ...circles[category],
      due: dueBy[category],
      carrying: circlesCarry,
      expected: expectedBudget,
      past: timing === "past",
    };
    const dueWhen = when ? `${when.oneDay ? "" : "by "}${formatShortDate(when.last)}` : undefined;
    return { category, info, figures, dueWhen, display: donutCenter({ category, ...figures }).display };
  });
  // One size for all three centre figures, set by the longest.
  const donutSize = longest(donuts.map((d) => d.display));

  return (
    <PageShell>
      {settingsLoaded ? (
        <Header periodKey={periodKey} onPeriodChange={setPeriodKey} paydayOfMonth={paydayOfMonth} isLoading={isLoading} periodReady={settingsLoaded} />
      ) : (
        <div className="sticky top-0 z-20 bg-background/80 border-b border-border" role="status" aria-label="Loading">
          <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-end lg:max-w-none lg:px-6"><Skeleton className="h-5 w-40" /></div>
        </div>
      )}

      {/* Left-aligned like every page; on wide laptops the dashboard widens to use the
          room beside the menu instead of leaving a blank strip. */}
      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-3 pt-4 md:max-w-[1040px] md:mx-0 md:px-6 md:pt-3 md:pb-0 xl:max-w-[1240px] min-[100rem]:max-w-[1440px] min-[100rem]:mx-auto">
        <h1 className="sr-only">Dashboard</h1>
        {isLoading ? <Skeleton className="h-6 w-64" /> : <p className="text-base text-muted-foreground">
          {timing === "current" ? (
            <><span className="font-semibold text-foreground">Today</span> · {formatLongDate(parseDateStr(today))}</>
          ) : timing === "past" ? (
            <><span className="font-semibold text-foreground">Past pay period</span> · ended {formatLongDate(parseDateStr(range.to))}</>
          ) : (
            <><span className="font-semibold text-foreground">Upcoming pay period</span> · starts {formatLongDate(parseDateStr(range.from))}</>
          )}
        </p>}

        {txError && <ErrorState message={txError} onRetry={refetch} />}
        {otherCurrency && (
          <p className="text-sm text-muted-foreground max-w-[65ch]">
            {plural(otherCurrency.count, "transaction")} in {otherCurrency.codes.join(" and ")} {otherCurrency.count === 1 ? "isn't" : "aren't"} counted. Monera counts only {currency}, your main currency.
          </p>
        )}
        {/* Exchanges aren't spending or income, but the money did leave the main currency. */}
        {exchanged > 0 && (
          <p className="text-sm text-muted-foreground max-w-[65ch]">
            <span className="font-mono tabular-nums">{formatCurrency(exchanged)}</span>{" "}moved to other currencies this pay period isn&apos;t counted.
          </p>
        )}
        {/* Only when part of this period is provably missing: Revolut's balance moved but no statement covers it. */}
        {periodGaps.length > 0 && (
          <MissingStatementNotice gaps={periodGaps} />
        )}

        {/* On very wide screens the period's figures sit on the left and its bills
            and spending by day beside them, so the whole period shows without scrolling. */}
        <div className="flex flex-col gap-3 min-[100rem]:grid min-[100rem]:grid-cols-[3fr_2fr] min-[100rem]:items-start">
        <div className="flex flex-col gap-3 min-w-0">
        {/* Summary: the answer first, then the three figures behind it */}
        <div className="grid gap-2 sm:gap-3 md:grid-cols-[3fr_2fr]">
          {isLoading ? (
            <>
              <div className="bg-card rounded-xl border border-border p-5 h-36">
                <Skeleton className="h-3.5 w-24 mb-3" />
                <Skeleton className="h-9 w-36 mb-3" />
                <Skeleton className="h-3.5 w-full max-w-72" />
              </div>
              <div className={TILES}>
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className={cn("bg-card rounded-xl border border-border p-3 h-16 sm:p-4 sm:h-20 md:h-auto", TILE)}>
                    <Skeleton className="h-3 w-14 mb-2" />
                    <Skeleton className="h-5 w-20" />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {noStatement ? (
                <NoStatementCard paydayLabel={paydayLabel} latestImported={latestImported} past={timing === "past"} />
              ) : (
                <SummaryCard {...hero} variant="hero" footer={carry.available && timing === "current" && safeInfo.applicable && (
                  <CarryOverRow
                    carry={carry} paydayOfMonth={paydayOfMonth} today={today}
                    // Shown at once and saved to Drive; a failed save says so and puts it back.
                    onToggle={(on) => updateSettings((s) => carryingOver(s, { on, from: carry.from })).catch(() => {})}
                    onFrom={carryFrom}
                    onMonths={() => setSheet("months")}
                  />
                )} />
              )}
              <div className={TILES}>
                {summaryCards.map((card) => (
                  <SummaryCard key={card.label} {...card} sizeFor={tileSize} className={TILE} />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Pay confirmation — the deposit we took to be pay, until it's confirmed */}
        {!isLoading && unconfirmedSalaryTx && !salaryPromptDismissed && (
          <PayPrompt
            tx={unconfirmedSalaryTx}
            replacesEntered={budget.salaryBasis > 0}
            onConfirm={confirmSalary}
            onDecline={() => {
              setSalaryPromptDismissed(true);
              // Remembered, so this deposit isn't taken for pay or asked about again.
              const id = unconfirmedSalaryTx.id;
              updateSettings((s) => ({ ...s, notPayIds: addOnce(s.notPayIds, id) })).catch(() => {});
              router.push("/settings?tab=basics");
            }}
          />
        )}

        {/* Budget progress */}
        <Card>
          <CardHeader className="pb-1 pt-4 px-4 md:px-6 flex-row flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <CardTitle className="text-lg font-semibold text-foreground">
              <h2>Budget progress</h2>
            </CardTitle>
            {/* The split behind the circles, and the way to change it for the period on screen. */}
            {!isLoading && (
              <p className="text-sm text-muted-foreground">
                <span className="font-mono tabular-nums" aria-hidden>{split.needs} / {split.wants} / {split.savings}</span>
                <span className="sr-only">Split: Needs {split.needs}%, Wants {split.wants}%, Savings {split.savings}%</span>
                {settings.monthlyBudgets[periodKey]?.budgetRule && " this period only"}
                {" · "}
                <Link href="/settings?tab=period" aria-label="Change this pay period's split" className="tap-area text-primary underline underline-offset-2">Change</Link>
              </p>
            )}
          </CardHeader>
          <CardContent className="px-4 pb-5 md:px-6">
            {isLoading ? (
              <div className="grid grid-cols-3 gap-3 mt-2 md:max-w-2xl md:mx-auto">
                {DONUTS.map(({ category }) => <Skeleton key={category} className="w-full max-w-45 aspect-square rounded-full mx-auto" />)}
              </div>
            ) : (
            <>
            <div className="grid grid-cols-3 gap-3 mt-2 md:max-w-2xl md:mx-auto">
              {donuts.map(({ category, info, figures, dueWhen }) => (
                <BudgetDonut
                  key={category}
                  category={category}
                  {...figures}
                  dueWhen={dueWhen}
                  upcoming={timing === "future"}
                  sizeFor={donutSize}
                  info={info}
                  action={circlesCarry && category !== "Needs" ? "Show month by month" : undefined}
                  onClick={() => {
                    // The months list what each left, which is on Wants, and saved.
                    if (circlesCarry && category !== "Needs") return setSheet("months");
                    if (category !== "Savings") setExpandedCat(category);
                    setSheet(category === "Savings" ? "savings" : "expenses");
                  }}
                />
              ))}
            </div>
            </>
            )}
          </CardContent>
        </Card>

        </div>

        {/* Support row: Upcoming + Weekday side-by-side on desktop, stacked beside the figures on very wide screens */}
        {/* The two cards match heights only when both have something to show; a
            short "has ended" card stays short instead of stretching into empty space. */}
        <div className={cn(
          "flex flex-col gap-3 md:grid md:grid-cols-2 min-[100rem]:flex min-[100rem]:flex-col min-[100rem]:items-stretch min-[100rem]:min-w-0",
          upcoming.length > 0 ? "md:items-stretch" : "md:items-start"
        )}>
          {isLoading ? (
            <>
              <Skeleton className="h-48 w-full rounded-xl" />
              <Skeleton className="h-48 w-full rounded-xl" />
            </>
          ) : (
          <>
          <UpcomingChargesCard
            charges={upcoming}
            periodTiming={timing}
            today={today}
            paydayLabel={formatShortDate(toDateStr(payday))}
          />

          <SpendingByDayCard
            transactions={dash.chartTxs}
            leaveOut={dash.chartLeaveOut}
            periodKey={periodKey}
            paydayOfMonth={paydayOfMonth}
            today={today}
            firstImported={dash.firstImported}
            latestImported={latestImported}
            noStatement={noStatement}
            // Safe to spend's details say how far the statement goes, so the chart needn't.
            statementNoted={timing === "current" || note !== null}
            onDayClick={handleDayClick}
          />
          </>
          )}
        </div>
        </div>
      </div>

      <DrillDown
        sheet={sheet}
        onClose={closeSheet}
        dash={dash}
        sentence={safeSentence({ safeInfo, spend, toSave, paydayLabel: formatShortDate(toDateStr(payday)) })}
        carry={carry}
        onCarryFrom={carryFrom}
        paydayOfMonth={paydayOfMonth}
        today={today}
        configuredIncome={settings.monthlyBudgets[periodKey]?.income ?? 0}
        dayPick={dayPick}
        expandedCat={expandedCat}
        setExpandedCat={setExpandedCat}
        goTo={goTo}
      />

      <AppTour pageKey="dashboard" slides={DASHBOARD_SLIDES} />
    </PageShell>
  );
}
