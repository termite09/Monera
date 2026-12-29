import type { ComponentProps, ReactNode } from "react";
import { Panel } from "@/components/ui/panel";
import { formatDate } from "@/lib/format";
import type { useDashboardData } from "../useDashboardData";
import type { DayPick } from "../_components/SpendingByDayCard";
import { IncomeSheet } from "./IncomeSheet";
import { ExpensesSheet } from "./ExpensesSheet";
import { SavingsSheet } from "./SavingsSheet";
import { RemainingSheet } from "./RemainingSheet";
import { SafeToSpendSheet, type CarryNote } from "./SafeToSpendSheet";
import { WeekdaySheet } from "./WeekdaySheet";

export type SheetKind = "income" | "expenses" | "savings" | "remaining" | "weekday" | "safe";

/** The panel behind every tappable figure on the dashboard: the transactions and the sum behind it. */
export function DrillDown({ sheet, onClose, dash, sentence, overspend = null, carryNote = null, configuredIncome, dayPick, expandedCat, setExpandedCat, goTo }: {
  sheet: SheetKind | null;
  onClose: () => void;
  dash: ReturnType<typeof useDashboardData>;
  /** What Safe to spend comes to (see safeSentence). */
  sentence?: ReactNode;
  overspend?: ComponentProps<typeof SafeToSpendSheet>["overspend"];
  /** Why nothing was carried over although it's on (see SafeToSpendSheet). */
  carryNote?: CarryNote;
  /** This period's own pay from Settings, if set. */
  configuredIncome: number;
  dayPick: DayPick | null;
  expandedCat: "Needs" | "Wants" | null;
  setExpandedCat: (cat: "Needs" | "Wants" | null) => void;
  /** Closes the panel and opens another page. */
  goTo: (href: string) => void;
}) {
  const { budget, safeInfo, periodIncomeTxs, periodExpenseTxs, periodSavingsTxs, noStatement, dueBy, figures, timing } = dash;
  // The panels show the cards' own figures, so the two never disagree.
  const noneLabel = timing === "future" ? "This pay period hasn't started yet" : undefined;
  const { summary, budgetAllocations, uncategorizedExpense } = budget;
  return (
    <Panel
      open={sheet !== null}
      onClose={onClose}
      className="flex flex-col overflow-hidden pt-3 pb-4 px-4"
      desktopClassName="md:px-6 md:pt-5"
      mobileClassName="max-h-[60vh]"
    >
      {sheet === "income" && (
        <IncomeSheet
          total={figures.income}
          salaryBasis={budget.salaryBasis}
          salaryFromStatement={budget.salaryFromStatement}
          salaryTxIds={budget.salaryTxIds}
          configuredIncome={configuredIncome}
          periodIncomeTxs={periodIncomeTxs}
          paidBackExtra={budget.paidBackExtra}
          onManage={() => goTo("/transactions")}
          onSettings={(tab) => goTo(`/settings?tab=${tab}`)}
        />
      )}
      {sheet === "expenses" && (
        <ExpensesSheet
          summary={summary}
          total={figures.spent}
          noneLabel={noneLabel}
          uncategorizedExpense={uncategorizedExpense}
          periodExpenseTxs={periodExpenseTxs}
          expandedCat={expandedCat}
          setExpandedCat={setExpandedCat}
          onSort={() => goTo("/transactions?category=Uncategorized")}
          // No pay known: no budgets to measure against, as on the circles.
          budget={safeInfo.reason === "no-income" ? { Needs: 0, Wants: 0 } : { Needs: budgetAllocations.needs, Wants: budgetAllocations.wants }}
          due={noStatement ? { Needs: 0, Wants: 0 } : { Needs: dueBy.Needs, Wants: dueBy.Wants }}
          upcoming={timing === "future"}
        />
      )}
      {sheet === "savings" && (
        <SavingsSheet total={figures.saved} noneLabel={noneLabel} periodSavingsTxs={periodSavingsTxs} onSettings={() => goTo("/settings?tab=basics")} />
      )}
      {sheet === "remaining" && (
        <RemainingSheet
          summary={summary}
          salaryUsed={budget.salaryUsed}
          additionalIncome={budget.additionalIncome}
          carriedOver={dash.carriedOver}
          onReview={() => goTo("/transactions")}
        />
      )}
      {sheet === "safe" && <SafeToSpendSheet safeInfo={safeInfo} spend={dash.spend} extra={budget.additionalIncome} sentence={sentence} statementEnds={dash.latestImported} overspend={overspend} carryNote={carryNote} />}
      {sheet === "weekday" && dayPick && (
        <WeekdaySheet
          point={dayPick.point}
          transactions={dayPick.transactions}
          rangeLabel={dayPick.rangeLabel}
          title={dayPick.point.dateStr ? `${dayPick.point.day} · ${formatDate(dayPick.point.dateStr)}` : `${dayPick.point.day} spending`}
        />
      )}
    </Panel>
  );
}
