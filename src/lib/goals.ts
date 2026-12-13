import type { SavingsGoal, Settings, Transaction } from "@/types";
import { matchingKey } from "@/lib/format";
import { roundMoney } from "@/lib/utils";

/**
 * Savings goals: what the user is saving for, across every pay period.
 *
 * Only money in Savings counts, so a goal never counts anything twice: a gift
 * counts once it's moved into a vault and that move is put in the goal. Money
 * moved in adds to a goal; money taken back out comes off. A transaction is in
 * at most one goal: the one it was put in by hand, else the first goal whose
 * names match it (statement rows only, as with category rules).
 */

/** A goal id that keeps a transaction out of every goal. */
export const NO_GOAL = "";

/** Longest goal name: it has to fit on a card and in a row. */
export const GOAL_NAME_MAX = 40;

/** Counts towards goals: in Savings, not left out, and already happened. */
export function countsForGoals(tx: Transaction, today: string): boolean {
  return tx.category === "Savings" && !tx.excluded && tx.date <= today;
}

/** What a transaction adds to a goal: money moved in adds, money taken back out comes off. */
export const goalAmount = (tx: Transaction): number => (tx.type === "expense" ? tx.amount : -tx.amount);

/** The goal a transaction was put in by hand, under its id or one it had in another export. */
function linkFor(tx: Transaction, links: Record<string, string>): string | undefined {
  if (tx.id in links) return links[tx.id];
  for (const id of tx.aliases ?? []) if (id in links) return links[id];
  return undefined;
}

/**
 * The vault part of a goal's name: Revolut writes money into a vault as "To
 * Weddings" and back out as "From Weddings", so both follow one goal.
 */
const vaultName = (keyword: string): string => {
  const core = keyword.replace(/^(?:to|from)\s+/, "");
  // Never so short that it would catch unrelated savings.
  return core.replace(/[^\p{L}]/gu, "").length >= 3 ? core : keyword;
};

/** Whether a statement transfer's name matches a goal's name, in either direction. */
export function matchesGoalName(description: string, keyword: string): boolean {
  return matchingKey(description).includes(vaultName(keyword));
}

/** The goal a Savings transaction is in, or null for none. */
export function goalIdOf(tx: Transaction, goals: SavingsGoal[], links: Record<string, string>): string | null {
  const link = linkFor(tx, links);
  // Put in by hand (or kept out): a goal deleted since counts as none.
  if (link !== undefined) return goals.some((g) => g.id === link) ? link : null;
  if (tx.source !== "statement") return null;
  return goals.find((g) => g.keywords?.some((k) => matchesGoalName(tx.description, k)))?.id ?? null;
}

export interface GoalTotal {
  /** What's saved: the starting amount plus everything in the goal, never below zero. */
  saved: number;
  /** The transactions behind it, newest first. */
  items: Transaction[];
}

export interface GoalsProgress {
  /** One per goal, in the goals' order. */
  goals: { goal: SavingsGoal; total: GoalTotal }[];
  /** Savings in no goal. */
  unassigned: GoalTotal;
}

/** Every goal's total, and the savings in none, from `transactions` up to `today`. */
export function goalsProgress(
  transactions: Transaction[],
  goals: SavingsGoal[],
  links: Record<string, string>,
  today: string
): GoalsProgress {
  const byGoal = new Map<string | null, Transaction[]>();
  for (const tx of transactions) {
    if (!countsForGoals(tx, today)) continue;
    const id = goalIdOf(tx, goals, links);
    const list = byGoal.get(id);
    if (list) list.push(tx);
    else byGoal.set(id, [tx]);
  }
  const total = (items: Transaction[] = [], start = 0): GoalTotal => ({
    saved: roundMoney(Math.max(0, start + items.reduce((s, t) => s + goalAmount(t), 0))),
    items: [...items].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
  });
  return {
    goals: goals.map((goal) => ({ goal, total: total(byGoal.get(goal.id), goal.startAmount ?? 0) })),
    unassigned: total(byGoal.get(null)),
  };
}

/** How far along a goal is, 0–100, or null when it has no target. */
export function goalPercent(goal: SavingsGoal, saved: number): number | null {
  if (!goal.target || goal.target <= 0) return null;
  return Math.min(100, Math.floor((saved / goal.target) * 100));
}

// --- Changes to settings. Each takes the latest settings and returns new ones,
// so a change made on another device meanwhile is kept.

/** What a goal form gives: a name and the optional amounts. */
export type GoalFields = Pick<SavingsGoal, "name" | "target" | "startAmount">;

/** Settings with a new goal added at the end. */
export function addGoal(s: Settings, goal: SavingsGoal): Settings {
  return { ...s, savingsGoals: [...(s.savingsGoals ?? []), goal] };
}

/** Settings with a goal's name and amounts changed; its names and links stay. */
export function editGoal(s: Settings, id: string, fields: GoalFields): Settings {
  return {
    ...s,
    savingsGoals: (s.savingsGoals ?? []).map((g) => (g.id === id ? withAmounts({ ...g, name: fields.name }, fields) : g)),
  };
}

/** The goal with only the amounts that were given (an empty field removes one). */
function withAmounts(goal: SavingsGoal, fields: GoalFields): SavingsGoal {
  const { target: _t, startAmount: _s, ...rest } = goal;
  return {
    ...rest,
    ...(fields.target ? { target: fields.target } : {}),
    ...(fields.startAmount ? { startAmount: fields.startAmount } : {}),
  };
}

/** Settings without a goal, and without the links that put transactions in it. */
export function deleteGoal(s: Settings, id: string): Settings {
  const links = Object.fromEntries(Object.entries(s.goalLinks ?? {}).filter(([, goalId]) => goalId !== id));
  return { ...s, savingsGoals: (s.savingsGoals ?? []).filter((g) => g.id !== id), goalLinks: links };
}

/** A deleted goal and everything that was in it, for putting it back exactly. */
export interface DeletedGoal {
  goal: SavingsGoal;
  index: number;
  links: Record<string, string>;
}

/** What deleting a goal removes, read before deleting it. */
export function goalForUndo(s: Settings, id: string): DeletedGoal | null {
  const goals = s.savingsGoals ?? [];
  const index = goals.findIndex((g) => g.id === id);
  if (index < 0) return null;
  const links = Object.fromEntries(Object.entries(s.goalLinks ?? {}).filter(([, goalId]) => goalId === id));
  return { goal: goals[index], index, links };
}

/** Settings with a deleted goal back in its place, with its links. */
export function restoreGoal(s: Settings, deleted: DeletedGoal): Settings {
  const goals = (s.savingsGoals ?? []).filter((g) => g.id !== deleted.goal.id);
  goals.splice(Math.min(deleted.index, goals.length), 0, deleted.goal);
  return { ...s, savingsGoals: goals, goalLinks: { ...(s.goalLinks ?? {}), ...deleted.links } };
}

/**
 * What putting transactions in a goal changes, so it can be undone: each
 * transaction's own link before, and which goal held the name before.
 */
export interface GoalLinkChange {
  links: Record<string, string | undefined>;
  keyword?: { value: string; goalId: string | null };
}

/** Every id a transaction is saved under: its own and those it had in other exports. */
const idsOf = (tx: Transaction) => [tx.id, ...(tx.aliases ?? [])];

/** Which goal holds a name, if any. */
const goalWithKeyword = (goals: SavingsGoal[], keyword: string) => goals.find((g) => g.keywords?.includes(keyword))?.id ?? null;

/** A name moved to one goal (or to none), taken off any goal that had it. */
function withKeywordIn(goals: SavingsGoal[], keyword: string, goalId: string | null): SavingsGoal[] {
  return goals.map((g) => {
    const had = g.keywords ?? [];
    const has = had.includes(keyword);
    // Already as it should be: the same goal object back.
    if (has === (g.id === goalId)) return g;
    const keywords = has ? had.filter((k) => k !== keyword) : [...had, keyword];
    const { keywords: _k, ...rest } = g;
    return keywords.length ? { ...rest, keywords } : rest;
  });
}

/**
 * Puts transactions in a goal (or, with NO_GOAL, in none). With `keyword`,
 * every statement transfer with that name follows too, past and future: the
 * name moves to that goal, and these rows lose any goal set by hand so they
 * follow it. Without, each row is put there by hand. Returns the new settings
 * and what it changed, for undo.
 */
export function linkToGoal(
  s: Settings,
  txs: Transaction[],
  goalId: string,
  keyword?: string
): { settings: Settings; change: GoalLinkChange } {
  const before = s.goalLinks ?? {};
  const links = { ...before };
  const change: GoalLinkChange = { links: {} };
  for (const tx of txs) {
    for (const id of idsOf(tx)) {
      if (!(id in change.links)) change.links[id] = before[id];
      delete links[id];
    }
    // By hand, or kept out of a goal the name would put it in.
    if (!keyword) links[tx.id] = goalId;
    else if (goalId === NO_GOAL) links[tx.id] = NO_GOAL;
  }
  let goals = s.savingsGoals ?? [];
  if (keyword) {
    change.keyword = { value: keyword, goalId: goalWithKeyword(goals, keyword) };
    goals = withKeywordIn(goals, keyword, goalId === NO_GOAL ? null : goalId);
  }
  return { settings: { ...s, savingsGoals: goals, goalLinks: links }, change };
}

/** Settings with a linkToGoal change put back: those rows' links, and the name in the goal that had it. */
export function undoLinkToGoal(s: Settings, change: GoalLinkChange): Settings {
  const links = { ...(s.goalLinks ?? {}) };
  for (const [id, goalId] of Object.entries(change.links)) {
    if (goalId === undefined) delete links[id];
    else links[id] = goalId;
  }
  const goals = change.keyword ? withKeywordIn(s.savingsGoals ?? [], change.keyword.value, change.keyword.goalId) : s.savingsGoals;
  return { ...s, savingsGoals: goals, goalLinks: links };
}

/** A new goal's id: random, so two devices never make the same one. */
export function newGoalId(): string {
  return `goal-${crypto.randomUUID()}`;
}
