"use client";

import { useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { LoadMore } from "@/components/ui/LoadMore";
import { GoalForm } from "@/components/goals/GoalForm";
import { cleanDescription, formatCurrency, formatShortDate } from "@/lib/format";
import { goalAmount, goalPercent, type GoalFields, type GoalTotal } from "@/lib/goals";
import { roundMoney } from "@/lib/utils";
import type { SavingsGoal } from "@/types";
import { GoalBar } from "./GoalBar";
import { SAVINGS_LIST } from "../_tabs/GoalsTab";

const PAGE = 30;

/**
 * One goal's details: what's saved, how far that is, and every transfer
 * behind it (money taken back out shows as a minus), plus what was saved
 * before the first statement. Edit changes the goal in place. With no goal,
 * it lists the savings that aren't in one.
 */
export function GoalPanel({ open, goal, total, otherNames, today, onClose, onSave, onDelete }: {
  open: boolean;
  /** Null for the savings in no goal. */
  goal: SavingsGoal | null;
  total: GoalTotal;
  /** The other goals' names, so an edit can't copy one. */
  otherNames: string[];
  today: string;
  onClose: () => void;
  onSave: (fields: GoalFields) => Promise<void>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const close = () => { setEditing(false); setShown(PAGE); onClose(); };

  const title = goal ? goal.name : "Not in a goal";
  const percent = goal ? goalPercent(goal, total.saved) : null;
  const toGo = goal?.target ? roundMoney(goal.target - total.saved) : 0;
  const start = goal?.startAmount ?? 0;
  const rows = total.items.slice(0, shown);

  return (
    <Panel open={open} onClose={close} title={editing ? `Edit ${title}` : title} className="overflow-y-auto" mobileClassName="max-h-[92vh]">
      {editing && goal ? (
        <GoalForm
          idPrefix="edit-goal"
          initial={goal}
          otherNames={otherNames}
          submitLabel="Save changes"
          onSubmit={async (fields) => { await onSave(fields); setEditing(false); }}
          onCancel={() => setEditing(false)}
          onDelete={() => { close(); onDelete(); }}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-3xl font-medium text-foreground font-mono tabular-nums leading-tight">{formatCurrency(total.saved)}</p>
            {goal?.target ? (
              <p className="text-sm text-muted-foreground">
                of {formatCurrency(goal.target)} · {toGo > 0 ? <>{formatCurrency(toGo)} to go</> : "target reached"}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{goal ? "Saved so far" : "Savings you haven't added to a goal"}</p>
            )}
            {goal && percent !== null && <GoalBar percent={percent} label={`${percent}% of the target`} className="mt-2" />}
          </div>

          {total.items.length === 0 && start === 0 ? (
            <p className="text-sm text-muted-foreground text-pretty">
              Nothing in this goal yet. In{" "}
              <Link href={SAVINGS_LIST} className="text-primary underline underline-offset-2">Transactions → Savings</Link>, tap “Add to goal” on a transfer.
            </p>
          ) : (
            <div>
              <ul className="border-t border-border" aria-label={goal ? `What's in ${goal.name}` : "Savings in no goal"}>
                {rows.map((t) => {
                  const amount = goalAmount(t);
                  const name = cleanDescription(t.description);
                  return (
                    <li key={t.id} className="flex items-baseline gap-3 py-2.5 border-b border-border text-sm">
                      <span className="w-14 shrink-0 text-[13px] text-muted-foreground tabular-nums">
                        {formatShortDate(t.date)}{t.date.slice(0, 4) !== today.slice(0, 4) && <> {t.date.slice(0, 4)}</>}
                      </span>
                      <span className="flex-1 min-w-0 wrap-break-word text-foreground">{name}</span>
                      <span className={amount < 0 ? "tabular-nums font-mono text-muted-foreground" : "tabular-nums font-mono text-foreground"}>
                        {amount < 0 ? "−" : ""}{formatCurrency(Math.abs(amount))}
                      </span>
                    </li>
                  );
                })}
                {start > 0 && shown >= total.items.length && (
                  <li className="flex items-baseline gap-3 py-2.5 border-b border-border text-sm">
                    <span className="w-14 shrink-0" aria-hidden />
                    <span className="flex-1 text-muted-foreground">Already saved</span>
                    <span className="tabular-nums font-mono text-foreground">{formatCurrency(start)}</span>
                  </li>
                )}
              </ul>
              <LoadMore remaining={total.items.length - rows.length} onClick={() => setShown((n) => n + PAGE)} />
            </div>
          )}

          {!goal && total.items.length > 0 && (
            <p className="text-xs text-muted-foreground text-pretty">
              To add these to a goal, open <Link href={SAVINGS_LIST} className="text-primary underline underline-offset-2">Transactions → Savings</Link> and tap “Add to goal”.
            </p>
          )}

          {goal && (
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setEditing(true)}>Edit goal</Button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
