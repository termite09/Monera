"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { notifyUndo } from "@/lib/notify";
import { PageShell } from "@/components/layout/PageShell";
import { Header } from "@/components/layout/Header";
import { ErrorState } from "@/components/layout/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { AppTour } from "@/components/onboarding/AppTour";
import { useAppData } from "@/contexts/AppDataContext";
import { useToday } from "@/hooks/useToday";
import { latestStatementDay } from "@/lib/coverage";
import { buildPeriodInsights, detectSubscriptions, groupByMerchant, isHiddenName, withoutHidden } from "@/lib/insights";
import { addMonths, getCurrentPeriodKey, getPeriodRange, inRange, parseDateStr, toDateStr } from "@/lib/periods";
import { addOnce, roundMoney } from "@/lib/utils";
import { Segmented, TabPanel } from "@/components/ui/segmented";

import { MerchantsTab } from "./_tabs/MerchantsTab";
import { SubscriptionsTab } from "./_tabs/SubscriptionsTab";
import { YearTab } from "./_tabs/YearTab";

const INSIGHTS_SLIDES = [
  {
    title: "Your insights",
    body: "Merchants shows where your money went this period, and how that compares with the last.",
  },
  {
    title: "Dig into the detail",
    body: "Bills & subscriptions lists your bills and the regular charges Monera found. Year shows the whole year by pay period.",
  },
];

type InsightsTab = "merchants" | "subscriptions" | "year";

const INSIGHTS_TABS: { value: InsightsTab; label: string }[] = [
  { value: "merchants", label: "Merchants" },
  { value: "subscriptions", label: "Bills & subscriptions" },
  { value: "year", label: "Year" },
];

const isInsightsTab = (v: string | null): v is InsightsTab => INSIGHTS_TABS.some((t) => t.value === v);

export default function InsightsPage() {
  const { periodKey, setPeriodKey, transactions, bills, billsStart, coverage, settings, isLoading, txError, refetch, updateSettings } = useAppData();
  const { paydayOfMonth } = settings;
  const router = useRouter();
  const searchParams = useSearchParams();
  const today = useToday();
  const [tab, setTab] = useState<InsightsTab>(() => {
    const t = searchParams.get("tab");
    return isInsightsTab(t) ? t : "merchants";
  });
  // Kept here, not in the Year tab, so the header can show it.
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));

  // Recurring bills for BOTH this and the previous period, so the "vs last
  // period" comparison sees last period's bills too. Only what has happened counts.
  const currentTxs = useMemo(() => {
    const from = getPeriodRange(addMonths(periodKey, -1), paydayOfMonth).from;
    const to = getPeriodRange(periodKey, paydayOfMonth).to;
    return [...transactions, ...bills(from, to)].filter((tx) => tx.date <= today);
  }, [transactions, bills, periodKey, paydayOfMonth, today]);

  // The chosen year's pay periods, with their bills; only what has happened so far.
  const yearTxs = useMemo(() => {
    const from = getPeriodRange(`${year}-01`, paydayOfMonth).from;
    const to = getPeriodRange(`${year}-12`, paydayOfMonth).to;
    return [...transactions, ...bills(from, to)].filter((tx) => tx.date <= today);
  }, [transactions, bills, year, paydayOfMonth, today]);

  // Spending bills still to come in the running pay period, for the Year chart's takeaway.
  const dueThisPeriod = useMemo(() => {
    const tomorrow = parseDateStr(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const { to } = getPeriodRange(getCurrentPeriodKey(paydayOfMonth), paydayOfMonth);
    const due = bills(toDateStr(tomorrow), to).filter((t) => !t.excluded && t.category !== "Savings");
    return roundMoney(due.reduce((s, t) => s + t.amount, 0));
  }, [bills, today, paydayOfMonth]);

  // Every bill charged so far, for "paid since" on Subscriptions: charges the
  // statement also shows count too, since this is the bill's own history.
  const billsPaid = useMemo(() => bills(billsStart, today, { evenIfInStatement: true }), [bills, billsStart, today]);

  const insights = useMemo(
    () => {
      // "So far" means as far as the statements go: when they end before today,
      // last period is compared up to that day, not up to today, or the days
      // not imported yet would read as money not spent.
      const latest = latestStatementDay(transactions, coverage);
      const { from } = getPeriodRange(periodKey, paydayOfMonth);
      const upTo = latest && latest >= from && latest < today ? latest : today;
      // Bills are known up to today either way, so they're compared up to today.
      return buildPeriodInsights(currentTxs, periodKey, paydayOfMonth, parseDateStr(upTo), parseDateStr(today));
    },
    [currentTxs, periodKey, paydayOfMonth, today, transactions, coverage]
  );

  // Where the money went this period: spending only (savings moves aren't shops).
  const allMerchants = useMemo(() => {
    const range = getPeriodRange(periodKey, paydayOfMonth);
    const spending = currentTxs.filter(
      (tx) => !tx.excluded && tx.type === "expense" && tx.category !== "Savings" && inRange(tx.date, range)
    );
    return groupByMerchant(spending);
  }, [currentTxs, periodKey, paydayOfMonth]);
  const hiddenMerchants = useMemo(() => settings.hiddenMerchants ?? [], [settings.hiddenMerchants]);
  const merchants = useMemo(() => withoutHidden(allMerchants, hiddenMerchants), [allMerchants, hiddenMerchants]);
  // Merchant rows are charges; "spent" takes refunds off. The gap is shown so the two add up.
  const charged = roundMoney(allMerchants.reduce((s, m) => s + m.total, 0));
  const refunded = roundMoney(charged - insights.spending);

  // Subscriptions span all history, not just the selected period.
  const allSubscriptions = useMemo(() => detectSubscriptions(transactions), [transactions]);
  const subscriptions = useMemo(
    () => withoutHidden(allSubscriptions, settings.excludedSubscriptions ?? []),
    [allSubscriptions, settings.excludedSubscriptions]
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
  // Only the hidden ones that would otherwise be listed.
  const hiddenSubscriptions = allSubscriptions.filter((s) => !subscriptions.includes(s)).map((s) => s.name);

  return (
    <PageShell>
      {/* Merchants steps through pay periods, Year through years, Subscriptions through neither. */}
      <Header
        periodKey={periodKey}
        onPeriodChange={setPeriodKey}
        paydayOfMonth={paydayOfMonth}
        isLoading={isLoading}
        showPeriod={tab === "merchants"}
        yearNav={tab === "year" ? { year, onChange: setYear } : undefined}
      />

      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-4 pt-5 md:max-w-[1040px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-foreground">Insights</h1>

        {txError && <ErrorState message={txError} onRetry={refetch} />}

        <Segmented
          items={INSIGHTS_TABS}
          value={tab}
          onChange={setTab}
          label="Insights sections"
          idPrefix="insights"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-secondary"
          itemClassName="h-10 rounded-md text-xs sm:text-sm"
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
                  charged={charged}
                  refunded={refunded}
                  prevSpending={insights.prevSpending}
                  comparedToSamePoint={insights.comparedToSamePoint}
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
                  transactions={transactions}
                  today={today}
                  currentPeriodKey={getCurrentPeriodKey(paydayOfMonth)}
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
                  dueThisPeriod={dueThisPeriod}
                  onPeriodClick={(key) => { setPeriodKey(key); router.push("/dashboard"); }}
                />
              )}
            </>
          )}
        </TabPanel>
      </div>

      {/* The tour's saved key is still "reports", from before this page was renamed. */}
      <AppTour pageKey="reports" slides={INSIGHTS_SLIDES} />
    </PageShell>
  );
}
