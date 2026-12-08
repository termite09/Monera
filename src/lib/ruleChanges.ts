import type { CategoryRule, Transaction } from "@/types";
import { cleanDescription } from "@/lib/format";

/**
 * Applies an edit of the rules list (from `before` to `after`) to the latest
 * saved list, so rules added or changed on another device meanwhile are kept.
 * Rules are told apart by keyword: one removed here is removed; one added or
 * moved to another category here is set there. A new rule goes where it was
 * put here: just before the rule that follows it (at the end if none does).
 * A renamed keyword is the old one removed and the new one added.
 */
export function applyRuleChange(latest: CategoryRule[], before: CategoryRule[], after: CategoryRule[]): CategoryRule[] {
  const afterKeys = new Set(after.map((r) => r.keyword));
  const removed = new Set(before.filter((r) => !afterKeys.has(r.keyword)).map((r) => r.keyword));
  const changed = after.filter((r) => !before.some((b) => b.keyword === r.keyword && b.category === r.category));
  const next = latest.filter((r) => !removed.has(r.keyword)).map((r) => changed.find((c) => c.keyword === r.keyword) ?? r);
  // New rules, last first, each placed before the rule that follows it here.
  const added = changed.filter((c) => !next.some((r) => r.keyword === c.keyword));
  for (const rule of [...added].reverse()) {
    const after_ = after.slice(after.indexOf(rule) + 1).map((r) => r.keyword);
    const at = next.findIndex((r) => after_.includes(r.keyword));
    if (at === -1) next.push(rule);
    else next.splice(at, 0, rule);
  }
  return next;
}

/**
 * The rules with one for `keyword` set to `category`. An existing rule for the
 * word keeps its place. A new one goes after any longer, more specific rule
 * containing the word ("uber eats" stays ahead of a new "uber"), otherwise to
 * the top, so it wins for the transaction it was made from.
 */
export function withRuleFor(rules: CategoryRule[], keyword: string, category: CategoryRule["category"], spendingOnly = false): CategoryRule[] {
  if (rules.some((r) => r.keyword === keyword)) return rules.map((r) => (r.keyword === keyword ? { ...r, category } : r));
  const rule: CategoryRule = spendingOnly ? { keyword, category, spendingOnly } : { keyword, category };
  let at = 0;
  rules.forEach((r, i) => { if (r.keyword !== keyword && r.keyword.includes(keyword)) at = i + 1; });
  return [...rules.slice(0, at), rule, ...rules.slice(at)];
}

/**
 * The keyword a rule made from one transaction uses: its description in lower
 * case, up to the first word holding a digit (a branch number, a date or a
 * reference that changes), so it matches the same shop next time.
 * "LIDL 1234 NICOSIA" → "lidl"; "Trattoria Roma" → "trattoria roma".
 * Null when too little is left to be useful (under 3 letters).
 */
export function ruleKeywordFor(description: string): string | null {
  const words = description.replace(/•/g, "").toLowerCase().split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  for (const w of words) {
    if (/\d/.test(w)) break;
    kept.push(w);
  }
  const keyword = kept.join(" ").trim();
  return keyword.replace(/[^\p{L}]/gu, "").length >= 3 ? keyword : null;
}

/**
 * The rule's words as the transaction writes them, for showing: "Φούρνοι
 * Ζορπάς" rather than the lower-case keyword "φούρνοι ζορπάς". Falls back to
 * the keyword when the two don't line up.
 */
export function ruleNameFor(description: string, keyword: string): string {
  const words = description.replace(/•/g, "").split(/\s+/).filter(Boolean);
  const name = words.slice(0, keyword.split(" ").length).join(" ");
  return name.toLowerCase() === keyword ? name : keyword;
}

/**
 * How many of `transactions` (besides `except`, the rows being moved) rules for
 * `keywords` would decide, as the categorizer would apply them: statement rows
 * only, not ones pinned by the user's own choice, not pay or other money in
 * (spending-only rules skip it; refunds do follow), and only where no rule
 * placed ahead of the new one already matches.
 */
export function ruleReach(transactions: Transaction[], rules: CategoryRule[], keywords: string[], except: Iterable<string> = []): number {
  if (keywords.length === 0) return 0;
  // Where the new rules would sit; the category doesn't change the order.
  const ordered = keywords.reduce((list, k) => withRuleFor(list, k, "Wants", true), rules)
    .map((r) => ({ keyword: r.keyword.toLowerCase(), spendingOnly: !!r.spendingOnly }));
  const ours = new Set(keywords);
  const skip = new Set(except);
  return transactions.filter((t) => {
    if (skip.has(t.id) || t.source !== "statement" || t.categorySource === "override" || t.categorySource === "manual") return false;
    if (t.type === "income" && !t.refund) return false;
    const name = cleanDescription(t.description).toLowerCase();
    const first = ordered.find((r) => name.includes(r.keyword));
    return !!first && ours.has(first.keyword);
  }).length;
}
