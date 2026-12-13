"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { GoalForm } from "@/components/goals/GoalForm";
import { formatCurrency, plural } from "@/lib/format";
import type { GoalFields, GoalsProgress } from "@/lib/goals";
import type { SavingsGoal } from "@/types";

/**
 * Puts one savings transfer in a goal, or in none. For a statement transfer it
 * can also put every transfer with the same name there, past and future (on
 * by default: savings to one vault are usually for one goal). "New goal"
 * makes one here and puts the transfer in it.
 */
export function GoalSheet({ open, title, current, progress, sameName, reach, onPick, onCreate, onClose }: {
  open: boolean;
  title: string;
  /** The goal the transfer is in now, or null. */
  current: string | null;
  progress: GoalsProgress;
  /** The transfer's name as a rule would match it, and as it reads; null when it can't make one. */
  sameName: { keyword: string; name: string } | null;
  /** How many other transfers have that name. */
  reach: number;
  onPick: (goal: Pick<SavingsGoal, "id" | "name"> | null, everySameName: boolean) => void;
  onCreate: (fields: GoalFields, everySameName: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [everySameName, setEveryName] = useState(true);
  const [creating, setCreating] = useState(false);
  const all = !!sameName && everySameName;
  const close = () => { setCreating(false); onClose(); };

  return (
    <Panel open={open} onClose={close} title={creating ? "New goal" : title} className="overflow-y-auto" mobileClassName="max-h-[92vh]">
      {creating ? (
        <GoalForm
          idPrefix="sheet-goal"
          otherNames={progress.goals.map((g) => g.goal.name)}
          submitLabel={all ? "Create and add all" : "Create and add"}
          onSubmit={async (fields) => { await onCreate(fields, all); setCreating(false); }}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <>
          {sameName && (
            <label className="mb-3 flex items-start gap-3 px-3 py-3 rounded-lg border border-border cursor-pointer">
              <input
                type="checkbox"
                checked={everySameName}
                onChange={(e) => setEveryName(e.target.checked)}
                className="size-4 mt-0.5 shrink-0 cursor-pointer accent-primary"
              />
              <span className="text-sm text-foreground">
                Also every <span className="font-medium">“{sameName.name}”</span>
                <span className="block text-xs text-muted-foreground mt-0.5">
                  {reach > 0 ? `${plural(reach, "other transfer")}, and future ones.` : "Future ones too."}
                </span>
              </span>
            </label>
          )}
          <div className="flex flex-col gap-1">
            {progress.goals.map(({ goal, total }) => (
              <button
                key={goal.id}
                type="button"
                aria-current={current === goal.id ? "true" : undefined}
                onClick={() => onPick(goal, all)}
                className="flex items-baseline gap-3 px-3 py-3 rounded-lg hover:bg-secondary transition-colors text-left aria-[current=true]:ring-1 aria-[current=true]:ring-primary"
              >
                <span className="text-sm font-medium flex-1 min-w-0 wrap-break-word">{goal.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                  {current === goal.id ? "Current" : <>{formatCurrency(total.saved)}{goal.target ? ` of ${formatCurrency(goal.target)}` : ""}</>}
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex items-center gap-2 px-3 py-3 rounded-lg hover:bg-secondary transition-colors text-left text-sm font-medium text-primary"
            >
              <Plus size={16} aria-hidden /> New goal
            </button>
            {current !== null && (
              <button
                type="button"
                onClick={() => onPick(null, all)}
                className="px-3 py-3 rounded-lg hover:bg-secondary transition-colors text-left text-sm text-muted-foreground"
              >
                Not in a goal
              </button>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
