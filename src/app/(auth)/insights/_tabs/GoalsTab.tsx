"use client";

import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatCurrency, plural } from "@/lib/format";
import { goalPercent, type GoalsProgress } from "@/lib/goals";
import { GoalBar } from "../_components/GoalBar";

/** Where savings transfers are added to a goal. */
export const SAVINGS_LIST = "/transactions?category=Savings";

/**
 * Insights → Goals: what's saved for each goal across every pay period, and
 * the savings in none. Each total opens the transfers behind it.
 */
export function GoalsTab({ progress, onOpen, onNew }: {
  progress: GoalsProgress;
  /** Opens a goal's details, or (null) the savings in no goal. */
  onOpen: (goalId: string | null) => void;
  onNew: () => void;
}) {
  const { goals, unassigned } = progress;

  if (goals.length === 0) {
    return (
      <Card>
        <CardContent className="p-5 flex flex-col items-start gap-3">
          <h2 className="text-lg font-semibold text-foreground">Save for something specific</h2>
          <p className="text-sm text-muted-foreground max-w-[60ch] text-pretty">
            Make a goal, like a wedding or a holiday. Then add your savings transfers to it from{" "}
            <Link href={SAVINGS_LIST} className="text-primary underline underline-offset-2">Transactions → Savings</Link>, and see it grow from one pay period to the next.
          </p>
          <Button onClick={onNew} className="mt-1"><Plus size={16} aria-hidden /> New goal</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Your goals">
        {goals.map(({ goal, total }) => {
          const percent = goalPercent(goal, total.saved);
          const count = total.items.length;
          return (
            <li key={goal.id} className="flex">
              <button
                type="button"
                onClick={() => onOpen(goal.id)}
                className="flex-1 text-left rounded-xl border border-border bg-card p-4 flex flex-col gap-1 hover:bg-secondary/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground wrap-break-word min-w-0">{goal.name}</span>
                  <ChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
                </span>
                <span className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-xl sm:text-2xl font-medium text-foreground font-mono tabular-nums leading-tight">{formatCurrency(total.saved)}</span>
                  {goal.target && <span className="text-sm text-muted-foreground">of {formatCurrency(goal.target)}</span>}
                </span>
                {/* The percentage is said in words below; the bar only shows it. */}
                {percent !== null && <GoalBar percent={percent} className="mt-1.5" />}
                <span className="text-xs text-muted-foreground mt-1">
                  {percent !== null && <>{percent}% · </>}
                  {count === 0 ? "No transfers yet" : plural(count, "transfer")}
                </span>
              </button>
            </li>
          );
        })}
        <li className="flex">
          <button
            type="button"
            onClick={onNew}
            className="flex-1 min-h-24 rounded-xl border border-dashed border-border text-sm font-medium text-primary inline-flex items-center justify-center gap-1.5 hover:bg-secondary/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={16} aria-hidden /> New goal
          </button>
        </li>
      </ul>

      {unassigned.saved > 0 && (
        <p className="text-xs text-muted-foreground px-1">
          <span className="font-mono tabular-nums">{formatCurrency(unassigned.saved)}</span> of your savings isn&apos;t in a goal.{" "}
          <button type="button" onClick={() => onOpen(null)} className="tap-area text-primary underline underline-offset-2">Show</button>
        </p>
      )}
    </div>
  );
}
