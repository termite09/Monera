import type { CategoryRule } from "@/types";

/**
 * Applies an edit of the rules list (from `before` to `after`) to the latest
 * saved list, so rules added or changed on another device meanwhile are kept.
 * Rules are told apart by keyword: one removed here is removed; one added or
 * moved to another category here is set there (new ones go first, as the form
 * shows them). A renamed keyword is the old one removed and the new one added.
 */
export function applyRuleChange(latest: CategoryRule[], before: CategoryRule[], after: CategoryRule[]): CategoryRule[] {
  const afterKeys = new Set(after.map((r) => r.keyword));
  const removed = new Set(before.filter((r) => !afterKeys.has(r.keyword)).map((r) => r.keyword));
  const changed = after.filter((r) => !before.some((b) => b.keyword === r.keyword && b.category === r.category));
  const next = latest.filter((r) => !removed.has(r.keyword)).map((r) => changed.find((c) => c.keyword === r.keyword) ?? r);
  const added = changed.filter((c) => !next.some((r) => r.keyword === c.keyword));
  return [...added, ...next];
}
