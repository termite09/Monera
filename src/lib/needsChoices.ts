import type { CategoryRule, Transaction } from "@/types";
import { cleanDescription, matchingKey } from "@/lib/format";
import { groupByMerchant } from "@/lib/insights";
import { ruleKeywordFor, ruleNameFor, withRuleFor } from "@/lib/ruleChanges";
import { roundMoney } from "@/lib/utils";

/**
 * Setup's "Which of these are Needs?": spending Monera can't sort counts as
 * Wants, so without this a new user's groceries and bills would show as Wants
 * over budget. They know which is which, so they're asked, never guessed for.
 */

/** Enough to sort most of what was spent, few enough to answer at a glance. */
export const NEEDS_CHOICES_MAX = 8;

/** A place the user can call a Need. */
export interface NeedsChoice {
  /** The word its rule would match on. */
  keyword: string;
  name: string;
  /** What was spent there in the statements, less money back. */
  total: number;
}

/** The places most was spent that nothing sorts yet, biggest first. */
export function needsChoices(transactions: Transaction[], rules: CategoryRule[]): NeedsChoice[] {
  const words = rules.map((r) => r.keyword.toLowerCase());
  const unsorted = transactions.filter((t) => {
    if (t.source !== "statement" || t.excluded || t.category !== "Wants" || t.categorySource !== "auto") return false;
    const name = matchingKey(t.description);
    return !words.some((w) => name.includes(w));
  });
  const choices = new Map<string, NeedsChoice>();
  for (const place of groupByMerchant(unsorted.filter((t) => t.type === "expense"), unsorted.filter((t) => t.refund))) {
    const { description } = place.transactions[0];
    const keyword = ruleKeywordFor(description);
    if (!keyword) continue;
    // Branches of one shop share its rule, so they're one choice.
    const choice = choices.get(keyword);
    if (choice) choice.total = roundMoney(choice.total + place.total);
    else choices.set(keyword, { keyword, name: cleanDescription(ruleNameFor(description, keyword)), total: place.total });
  }
  return [...choices.values()].filter((c) => c.total > 0).sort((a, b) => b.total - a.total).slice(0, NEEDS_CHOICES_MAX);
}

/**
 * The rules with one for each ticked place (by keyword), the same rules moving
 * a transaction to Needs makes. A listed place left unticked stays in Wants
 * even when a ticked word is part of its name ("Uber" and "Uber Eats").
 */
export function needsRules(rules: CategoryRule[], choices: NeedsChoice[], ticked: ReadonlySet<string>): CategoryRule[] {
  const needs = choices.filter((c) => ticked.has(c.keyword));
  const caughtUp = choices.filter((c) => !ticked.has(c.keyword) && needs.some((n) => c.keyword.includes(n.keyword)));
  const withNeeds = needs.reduce((list, c) => withRuleFor(list, c.keyword, "Needs", true), rules);
  return caughtUp.reduce((list, c) => withRuleFor(list, c.keyword, "Wants", true), withNeeds);
}
