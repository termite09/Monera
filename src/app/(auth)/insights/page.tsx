"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { notifySaved, notifyUndo } from "@/lib/notify";
import { PageShell } from "@/components/layout/PageShell";
import { Header } from "@/components/layout/Header";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { AppTour } from "@/components/onboarding/AppTour";
import { useAppData } from "@/contexts/AppDataContext";
import {
  buildPeriodInsights, groupByMerchant, hiddenSubscriptionNames, isHiddenName, isRefund,
  periodComparison, withoutBills, withoutHidden, yearDataStart, yearOfPayPeriod, yearRange,
} from "@/lib/insights";
import { billsStillToCome } from "@/lib/safeToSpend";
import { billsByCategory } from "../dashboard/figures";
import { addMonths, getPeriodKey, getPeriodRange, inRange, parseDateStr } from "@/lib/periods";
import { addOnce, roundMoney } from "@/lib/utils";
import { Segmented, TabPanel } from "@/components/ui/segmented";

import { MerchantsTab } from "./_tabs/MerchantsTab";
import { SubscriptionsTab } from "./_tabs/SubscriptionsTab";
import { YearTab } from "./_tabs/YearTab";
import { GoalsTab } from "./_tabs/GoalsTab";
import { GoalPanel } from "./_components/GoalPanel";
import { Panel } from "@/components/ui/panel";
import { GoalForm } from "@/components/goals/GoalForm";
import { useGoals } from "@/components/goals/useGoals";

const INSIGHTS_SLIDES = [
  {
    title: "Your insights",
    body: "Merchants shows where your money went this period, and how that compares with the last.",
  },
  {
    title: "Dig into the detail",
    body: "Bills & subs lists your bills and the regular charges Monera found. Year shows the whole year by pay period, and Goals what you're saving for.",
  },
];

type InsightsTab = "merchants" | "subscriptions" | "year" | "goals";

const INSIGHTS_TABS: { value: InsightsTab; label: string }[] = [
  { value: "merchants", label: "Merchants" },
  { value: "subscriptions", label: "Bills & subs" },
  { value: "year", label: "Year" },
  { value: "goals", label: "Goals" },
];

const isInsightsTab = (v: string | null): v is InsightsTab => INSIGHTS_TABS.some((t) => t.value === v);

export default function InsightsPage() {
  const { periodKey, setPeriodKey, today, transactions, bills, billsStart, coverage, facts, settings, settingsLoaded, isLoading, txError, refetch, updateSettings } = useAppData();
  const { paydayOfMonth } = settings;
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTabState] = useState<InsightsTab>(() => {
    const t = searchParams.get("tab");
    return isInsightsTab(t) ? t : "merchants";
  });
  // Kept in the address, so Back from a period opened on the dashboard returns to this tab.
  const setTab = (t: InsightsTab) => {
    setTabState(t);
    router.replace(`/insights?tab=${t}`, { scroll: false });
  };
  // The running pay period, from the same "today" as the rest of the page.
  const currentKey = getPeriodKey(today, paydayOfMonth);
  // Kept here, not in the Year tab, so the header can show it. Until the user
  // picks one it follows the running pay period's year (payday 31: most of
  // January is still December's period), and settings arriving after the
  // first render move it too.
  const [chosenYear, setYear] = useState<number | null>(null);
  const year = chosenYear ?? yearOfPayPeriod(today, paydayOfMonth);

  // Recurring bills for BOTH this and the previous period, so the "vs last
  // period" comparison sees last period's bills too. Only what has happened counts.
  const currentTxs = useMemo(() => {
    const from = getPeriodRange(addMonths(periodKey, -1), paydayOfMonth).from;
    const to = getPeriodRange(periodKey, paydayOfMonth).to;
    return [...transactions, ...bills(from, to)].filter((tx) => tx.date <= today);
  }, [transactions, bills, periodKey, paydayOfMonth, today]);

  // The pay periods counting in the chosen year (each in the year most of it
  // falls in), with their bills; only what has happened so far.
  const yearTxs = useMemo(() => {
    const { from, to } = yearRange(year, paydayOfMonth);
    return [...transactions, ...bills(from, to)].filter((tx) => tx.date <= today);
  }, [transactions, bills, year, paydayOfMonth, today]);

  // Every bill charged so far, for "paid since" on Subscriptions: charges the
  // statement also shows count too, since this is the bill's own history.
  const billsPaid = useMemo(() => bills(billsStart, today, { evenIfInStatement: true }), [bills, billsStart, today]);

  const { latestImported: lastStatementDay, firstImported: firstDay, activeSubscriptions } = facts;

  // Still due by payday in the running period, for the Year chart's takeaway:
  // worked out exactly as the dashboard's "due by payday" (bills, savings
  // transfers and expected subscriptions), so the two screens agree.
  // By category too, so the running bar can draw it in each one's colour.
  const dueThisPeriod = useMemo(() => {
    const range = getPeriodRange(currentKey, paydayOfMonth);
    const { billsDue, billItems } = billsStillToCome([...transactions, ...bills(range.from, range.to)], activeSubscriptions, range, today);
    const by = billsByCategory(billItems);
    return { total: billsDue, needs: by.Needs, wants: by.Wants, savings: by.Savings };
  }, [transactions, bills, currentKey, paydayOfMonth, activeSubscriptions, today]);
  // The first pay-period year with any data, so Previous year stops there.
  const firstYear = useMemo(() => {
    const first = transactions.reduce<string | null>((min, t) => (t.source !== "recurring" && (!min || t.date < min) ? t.date : min), firstDay);
    return first ? yearOfPayPeriod(first, paydayOfMonth) : undefined;
  }, [transactions, firstDay, paydayOfMonth]);
  // The first day anything in the year's total comes from: a bill can be counted
  // from before the first statement row (it starts with that pay period).
  const yearFrom = useMemo(
    () => yearDataStart(yearTxs.reduce<string | null>((min, t) => (!t.excluded && (!min || t.date < min) ? t.date : min), firstDay), year, paydayOfMonth),
    [yearTxs, firstDay, year, paydayOfMonth]
  );

  const insights = useMemo(
    () => {
      // "So far" means as far as the statements go: when they end before today,
      // last period is compared up to that day, not up to today, or the days
      // not imported yet would read as money not spent.
      const { from } = getPeriodRange(periodKey, paydayOfMonth);
      const upTo = lastStatementDay && lastStatementDay >= from && lastStatementDay < today ? lastStatementDay : today;
      // Bills are known up to today either way, so they're compared up to today.
      return buildPeriodInsights(currentTxs, periodKey, paydayOfMonth, parseDateStr(upTo), parseDateStr(today));
    },
    [currentTxs, periodKey, paydayOfMonth, today, lastStatementDay]
  );

  // Whether "more/less than last period" is fair (see periodComparison).
  const comparison = useMemo(
    () => periodComparison({ transactions, coverage, latestStatementDay: lastStatementDay, periodKey, paydayOfMonth, today }),
    [transactions, coverage, lastStatementDay, periodKey, paydayOfMonth, today]
  );

  // Where the money went this period: spending only (savings moves aren't shops),
  // each place net of the money it gave back.
  const allMerchants = useMemo(() => {
    const range = getPeriodRange(periodKey, paydayOfMonth);
    const inPeriod = currentTxs.filter((tx) => inRange(tx.date, range));
    const spending = inPeriod.filter((tx) => !tx.excluded && tx.type === "expense" && tx.category !== "Savings");
    // Refunds pair against every purchase, as the categorizer does, so one for
    // last period's purchase isn't taken off an unrelated place this period.
    return groupByMerchant(spending, inPeriod.filter(isRefund), transactions.filter((t) => t.type === "expense"));
  }, [currentTxs, transactions, periodKey, paydayOfMonth]);
  const hiddenMerchants = useMemo(() => settings.hiddenMerchants ?? [], [settings.hiddenMerchants]);
  const merchants = useMemo(() => withoutHidden(allMerchants, hiddenMerchants), [allMerchants, hiddenMerchants]);
  // What every row adds up to (hidden ones too). Money back for a purchase made
  // before this period has no row to come off, so it's shown so the two add up.
  const rowsTotal = roundMoney(allMerchants.reduce((s, m) => s + m.total, 0));
  const otherRefunds = roundMoney(rowsTotal - insights.spending);

  // Subscriptions span all history, not just the selected period.
  const { subscriptions: allSubscriptions, visibleSubscriptions } = facts;
  // Not hidden, and not already one of the user's bills (no charge counted twice).
  const subscriptions = useMemo(
    () => withoutBills(visibleSubscriptions, settings.recurringPayments),
    [visibleSubscriptions, settings.recurringPayments]
  );

  // Hiding only tidies a list, and the row vanishes at once, so the undo is offered
  // straight away along with what hiding does (and doesn't) change.
  type HiddenList = "hiddenMerchants" | "excludedSubscriptions";
  const show = (list: HiddenList, name: string) =>
    updateSettings((s) => ({ ...s, [list]: (s[list] ?? []).filter((n) => !isHiddenName(n, [name])) })).catch(() => {});
  const showAll = (list: HiddenList) => updateSettings((s) => ({ ...s, [list]: [] })).catch(() => {});
  const hide = (list: HiddenList, name: string) => {
    updateSettings((s) => ({ ...s, [list]: addOnce(s[list], name) })).catch(() => {});
    notifyUndo(
      `${name} hidden`,
      () => show(list, name),
      list === "hiddenMerchants" ? "It still counts in your spending totals." : "Your spending figures don't change."
    );
  };
  // Only the ones the user hid; one that's already a bill isn't listed at all.
  const hiddenSubscriptions = hiddenSubscriptionNames(allSubscriptions, settings.excludedSubscriptions ?? [], settings.recurringPayments);

  // Goals: the one shown (null for the savings in no goal), kept while its panel
  // slides away, and the new-goal form.
  const { goals, progress, createGoal, saveGoal, removeGoal } = useGoals();
  const [openGoal, setOpenGoal] = useState<string | null | undefined>(undefined);
  const [goalPanelOpen, setGoalPanelOpen] = useState(false);
  const showGoal = (id: string | null) => { setOpenGoal(id); setGoalPanelOpen(true); };
  const [newGoal, setNewGoal] = useState(false);
  const openProgress = openGoal === undefined ? null : openGoal === null ? { goal: null, total: progress.unassigned } : progress.goals.find((g) => g.goal.id === openGoal) ?? null;
  const goalNames = (except?: string) => goals.filter((g) => g.id !== except).map((g) => g.name);

  return (
    <PageShell>
      {/* Merchants steps through pay periods, Year through years, Subscriptions through neither. */}
      <Header
        periodKey={periodKey}
        onPeriodChange={setPeriodKey}
        paydayOfMonth={paydayOfMonth}
        isLoading={isLoading}
        periodReady={settingsLoaded}
        showPeriod={tab === "merchants"}
        // No stepping into years that haven't started: they could only show €0.00.
        yearNav={tab === "year" ? { year, onChange: setYear, min: firstYear, max: Math.max(Number(today.slice(0, 4)), yearOfPayPeriod(today, paydayOfMonth)) } : undefined}
      />

      {/* The same width as the dashboard, so the content edge stays put when switching pages. */}
      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-4 pt-5 md:max-w-[1040px] md:mx-0 md:px-6 xl:max-w-[1240px] min-[100rem]:max-w-[1440px] min-[100rem]:mx-auto">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-foreground">Insights</h1>

        {txError && <ErrorState message={txError} onRetry={refetch} />}

        <Segmented
          items={INSIGHTS_TABS}
          value={tab}
          onChange={setTab}
          label="Insights sections"
          idPrefix="insights"
          className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-secondary"
          // Four tabs share a phone's width: a touch smaller there so "Bills & subs" fits.
          itemClassName="min-h-11 rounded-md text-[13px] min-[400px]:text-sm px-1"
        />

        <TabPanel idPrefix="insights" value={tab} className="flex flex-col gap-4">
          {isLoading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : txError && transactions.length === 0 ? null /* the error above says why; "no spending" would mislead */ : (
            <>
              {tab === "merchants" && (
                <MerchantsTab
                  hasSpending={allMerchants.length > 0}
                  periodSpending={insights.spending}
                  rowsTotal={rowsTotal}
                  otherRefunds={otherRefunds}
                  prevSpending={insights.prevSpending}
                  comparedToSamePoint={insights.comparedToSamePoint}
                  canCompare={comparison.canCompare}
                  noStatement={comparison.noStatement}
                  merchants={merchants}
                  hiddenNames={hiddenMerchants}
                  onHide={(name) => hide("hiddenMerchants", name)}
                  onShow={(name) => show("hiddenMerchants", name)}
                  onShowAll={() => showAll("hiddenMerchants")}
                />
              )}
              {tab === "subscriptions" && (
                <SubscriptionsTab
                  recurringPayments={settings.recurringPayments}
                  billsPaid={billsPaid}
                  subscriptions={subscriptions}
                  lastStatementDay={lastStatementDay}
                  transactions={transactions}
                  today={today}
                  currentPeriodKey={currentKey}
                  hiddenNames={hiddenSubscriptions}
                  onHide={(name) => hide("excludedSubscriptions", name)}
                  onShow={(name) => show("excludedSubscriptions", name)}
                  onShowAll={() => showAll("excludedSubscriptions")}
                />
              )}
              {tab === "year" && (
                <YearTab
                  transactions={yearTxs}
                  paydayOfMonth={paydayOfMonth}
                  year={year}
                  currentKey={currentKey}
                  dataFrom={yearFrom}
                  today={today}
                  dueThisPeriod={dueThisPeriod}
                  onPeriodClick={(key) => { setPeriodKey(key); router.push("/dashboard"); }}
                />
              )}
              {tab === "goals" && (
                <GoalsTab progress={progress} onOpen={showGoal} onNew={() => setNewGoal(true)} />
              )}
            </>
          )}
        </TabPanel>
      </div>

      {openProgress && (
        <GoalPanel
          open={goalPanelOpen}
          key={openProgress.goal?.id ?? "unassigned"}
          goal={openProgress.goal}
          total={openProgress.total}
          otherNames={goalNames(openProgress.goal?.id)}
          today={today}
          onClose={() => setGoalPanelOpen(false)}
          onSave={async (fields) => {
            if (!openProgress.goal) return;
            await saveGoal(openProgress.goal.id, fields);
            notifySaved(`${fields.name} saved`);
          }}
          onDelete={() => { if (openProgress.goal) removeGoal(openProgress.goal).catch(() => {}); }}
        />
      )}

      <Panel open={newGoal} onClose={() => setNewGoal(false)} title="New goal" className="overflow-y-auto" mobileClassName="max-h-[92vh]">
        <GoalForm
          idPrefix="new-goal"
          otherNames={goalNames()}
          submitLabel="Create goal"
          onSubmit={async (fields) => { await createGoal(fields); setNewGoal(false); notifySaved(`${fields.name} created`); }}
          onCancel={() => setNewGoal(false)}
        />
      </Panel>

      {/* The tour's saved key is still "reports", from before this page was renamed. */}
      <AppTour pageKey="reports" slides={INSIGHTS_SLIDES} />
    </PageShell>
  );
}
