import type { CategoryRule } from "@/types";

/** A rule on screen. The id is local only: it keeps a row (its focus, its tick) stable while its keyword changes. */
export interface DraftRule extends CategoryRule {
  id: number;
}

let nextId = 0;
export const withId = (rule: CategoryRule): DraftRule => ({ ...rule, id: nextId++ });

/** The rules without their on-screen ids; everything else kept (a rule's spending-only flag included). */
export const plainRules = (list: DraftRule[]): CategoryRule[] => list.map(({ id: _id, ...rule }) => rule);

export const sameRules = (a: CategoryRule[], b: CategoryRule[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The saved rules as rows, reusing the id of a row already showing the same
 * keyword, so a refresh from Drive doesn't move focus or drop a tick.
 */
export function rowsFor(rules: CategoryRule[], shown: DraftRule[]): DraftRule[] {
  const ids = new Map(shown.map((r) => [r.keyword, r.id]));
  return rules.map((rule) => {
    const id = ids.get(rule.keyword);
    return id === undefined ? withId(rule) : { ...rule, id };
  });
}

/**
 * The rows for `before` after a change to `shown` failed to save. Rows keep
 * their ids by keyword, and a renamed row (a word only on screen, paired in
 * order with a word only in `before`) keeps its id too, so its focus and tick
 * stay put.
 */
export function rowsBack(before: CategoryRule[], shown: DraftRule[]): DraftRule[] {
  const kept = new Set(before.map((r) => r.keyword));
  const onScreenOnly = shown.filter((r) => !kept.has(r.keyword));
  const showing = new Map(shown.map((r) => [r.keyword, r.id]));
  return before.map((rule) => {
    const id = showing.get(rule.keyword) ?? onScreenOnly.shift()?.id;
    return id === undefined ? withId(rule) : { ...rule, id };
  });
}
