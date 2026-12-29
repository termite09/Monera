import { Category, CategoryRule, Transaction } from "@/types";
import { pairRefunds } from "@/lib/refunds";
import { paidBackIds } from "@/lib/paidBack";
import { isDeclinedPay, matchesPayKeyword } from "@/lib/earlyPay";
import { matchingKey } from "@/lib/format";
import { keywordPattern } from "@/lib/transfers";

export interface CategorizeOptions {
  /** Money moved to savings or investments ("To EUR Savings…", "To investment account"): counted as Savings. */
  savingsKeywords?: string[];
  /** Money in from other people that looks like their share of a purchase (see paidBackIds) comes off Wants instead of counting as income. */
  repaymentsReduceSpending?: boolean;
  /** Descriptions identifying pay, which always stays income. */
  salaryKeywords?: string[];
  /**
   * The pay the user expects each period, or 0 when unknown. A deposit of at
   * least half of it is pay, never a repayment, even with no salary keywords.
   */
  expectedPay?: number;
  /** Deposits the user said aren't their pay: sorted like any other money in. */
  notPayIds?: string[];
}


/** A deposit big enough to be the user's pay: at least half of what they expect to earn. */
function looksLikePay(tx: Transaction, expectedPay = 0): boolean {
  return expectedPay > 0 && tx.amount >= expectedPay * 0.5;
}

/**
 * Pay, by the user's pay keywords or its size, unless the user said it isn't
 * pay. Keyword rules are for shops and bills: a rule like "acme" for a shop
 * must never turn "Payment from ACME LTD" into money back for a purchase,
 * which would take it out of Income. Wider than early pay's isPay on purpose:
 * a big deposit is kept as income even when it doesn't match a pay keyword.
 */
function isPayLike(tx: Transaction, options: CategorizeOptions, notPay: ReadonlySet<string>): boolean {
  return (
    tx.type === "income" &&
    !tx.refund &&
    !isDeclinedPay(tx, notPay) &&
    (matchesPayKeyword(tx, options.salaryKeywords ?? []) || looksLikePay(tx, options.expectedPay))
  );
}

/** The user's saved category for a transaction, under its id or one it had in another export. */
function overrideFor(tx: Transaction, overrides: Record<string, Category>): Category | undefined {
  return overrides[tx.id] ?? tx.aliases?.map((id) => overrides[id]).find(Boolean);
}

/**
 * Applies category overrides and keyword rules. An explicit override always
 * wins; manual entries keep the category the user picked; otherwise the first
 * matching rule decides (never for pay: see isPayLike), then:
 *  - money moved to savings or investments counts as Savings (a vault move
 *    recognised by its mirror row, or a description holding a savings keyword
 *    as whole words, as when dropping the vault's mirror: see transfers.ts);
 *  - a refund takes the category of the purchase it pays back (the latest
 *    purchase of the same amount before it), so it nets against that spending
 *    instead of counting as income;
 *  - money in from other people that looks like their share of a purchase
 *    comes off Wants, when the user has said so;
 *  - other income stays Uncategorized (salary must never pollute a spending
 *    category) and other spending falls back to Wants.
 */
export function applyCategorizationRules(
  transactions: Transaction[],
  rules: CategoryRule[],
  overrides: Record<string, Category>,
  options: CategorizeOptions = {}
): Transaction[] {
  // Lowercase rule keywords once per call instead of once per transaction.
  const lowered = rules.map((r) => ({ keyword: r.keyword.toLowerCase(), category: r.category, spendingOnly: !!r.spendingOnly }));
  const savings = keywordPattern(options.savingsKeywords ?? []);
  const notPay = new Set(options.notPayIds ?? []);

  // Money in from people, to be told apart once spending is known.
  const fromPeople: Transaction[] = [];
  const firstPass = transactions.map((tx): Transaction => {
    const override = overrideFor(tx, overrides);
    if (override) return { ...tx, category: override, categorySource: "override" };
    if (tx.categorySource === "manual") return tx;

    // Matched on the name with no "•" and single spaces, in lower case (matchingKey): never on how it is shown.
    const description = matchingKey(tx.description);
    const moneyIn = tx.type === "income" && !tx.refund;
    const matched = isPayLike(tx, options, notPay)
      ? undefined
      : lowered.find((r) => description.includes(r.keyword) && !(r.spendingOnly && moneyIn))?.category;
    if (matched) return { ...tx, category: matched, categorySource: "auto" };

    let category: Category;
    if (tx.type === "expense") category = tx.savingsMove || !!savings?.test(description) ? "Savings" : "Wants";
    else if (tx.refund) category = "Uncategorized"; // settled below, once purchases are known
    else {
      category = "Uncategorized";
      if (options.repaymentsReduceSpending && tx.source === "statement" && !isPayLike(tx, options, notPay)) fromPeople.push(tx);
    }
    return { ...tx, category, categorySource: "auto" };
  });

  // Refunds: same category as the purchase they pay back (the shared pairing,
  // which skips left-out purchases), or Wants when it can't be found.
  const purchases = firstPass.filter((t) => t.type === "expense");
  // A left-out refund doesn't count, so it mustn't use up a purchase a counted refund needs.
  const pending = firstPass.filter((tx) => tx.refund && !tx.excluded && tx.categorySource === "auto" && tx.category === "Uncategorized");
  const paired = pairRefunds(pending, purchases);
  const paidBack = fromPeople.length ? paidBackIds(fromPeople, purchases) : new Set<string>();
  return firstPass.map((tx) => {
    if (tx.categorySource === "auto" && !tx.refund && tx.type === "income" && paidBack.has(tx.id)) return { ...tx, category: "Wants" };
    if (!tx.refund || tx.categorySource !== "auto" || tx.category !== "Uncategorized") return tx;
    return { ...tx, category: paired.get(tx.id)?.category ?? "Wants" };
  });
}
