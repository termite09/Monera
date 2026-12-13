"use client";

import { useCallback, useMemo } from "react";
import { useAppData } from "@/contexts/AppDataContext";
import { notifyUndo } from "@/lib/notify";
import { plural } from "@/lib/format";
import {
  NO_GOAL, addGoal, deleteGoal, editGoal, goalForUndo, goalsProgress, linkToGoal, newGoalId, restoreGoal, undoLinkToGoal,
  type DeletedGoal, type GoalFields, type GoalLinkChange,
} from "@/lib/goals";
import type { SavingsGoal, Transaction } from "@/types";

const NO_GOALS: SavingsGoal[] = [];
const NO_LINKS: Record<string, string> = {};

/**
 * The user's savings goals and what's in them, and every change to them.
 * Each change saves onto the latest settings and, where it removes or moves
 * something, offers an undo that puts back exactly what was there.
 */
export function useGoals() {
  const { settings, updateSettings, transactions, bills, billsStart, today } = useAppData();
  const goals = settings.savingsGoals ?? NO_GOALS;
  const links = settings.goalLinks ?? NO_LINKS;

  // Statement rows and regular bills paid so far: savings paid as a bill counts too.
  const progress = useMemo(
    () => goalsProgress([...transactions, ...bills(billsStart, today)], goals, links, today),
    [transactions, bills, billsStart, today, goals, links]
  );

  /** Creates a goal and resolves with its id. */
  const createGoal = useCallback(async (fields: GoalFields): Promise<string> => {
    const id = newGoalId();
    await updateSettings((s) => addGoal(s, { id, name: fields.name, ...(fields.target ? { target: fields.target } : {}), ...(fields.startAmount ? { startAmount: fields.startAmount } : {}) }));
    return id;
  }, [updateSettings]);

  const saveGoal = useCallback((id: string, fields: GoalFields) => updateSettings((s) => editGoal(s, id, fields)), [updateSettings]);

  const removeGoal = useCallback(async (goal: SavingsGoal) => {
    let deleted: DeletedGoal | null = null;
    await updateSettings((s) => {
      deleted = goalForUndo(s, goal.id);
      return deleteGoal(s, goal.id);
    });
    notifyUndo(`${goal.name} deleted`, () => {
      if (deleted) updateSettings((s) => restoreGoal(s, deleted as DeletedGoal)).catch(() => {});
    }, "The transfers in it are still in your savings.");
  }, [updateSettings]);

  /**
   * Puts transactions in a goal (null for none). With `keyword`, every
   * transfer with that name (shown as `keywordName`) follows. Offers an undo.
   */
  const linkGoal = useCallback(async (txs: Transaction[], goal: Pick<SavingsGoal, "id" | "name"> | null, keyword?: string, keywordName?: string) => {
    const goalId = goal?.id ?? NO_GOAL;
    let change: GoalLinkChange | null = null;
    await updateSettings((s) => {
      const result = linkToGoal(s, txs, goalId, keyword);
      change = result.change;
      return result.settings;
    });
    const what = keyword ? `Every “${keywordName ?? keyword}”` : txs.length === 1 ? "Transfer" : plural(txs.length, "transfer");
    const message = goal ? `${what} added to ${goal.name}` : `${what} taken out of goals`;
    notifyUndo(message, () => {
      if (change) updateSettings((s) => undoLinkToGoal(s, change as GoalLinkChange)).catch(() => {});
    });
  }, [updateSettings]);

  return { goals, links, progress, createGoal, saveGoal, removeGoal, linkGoal };
}
