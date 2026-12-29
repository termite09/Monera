import { describe, it, expect } from "vitest";
import { needsChoices, needsRules, NEEDS_CHOICES_MAX } from "@/lib/needsChoices";
import { applyCategorizationRules } from "@/lib/categorizer";
import type { CategoryRule, Transaction } from "@/types";

let seq = 0;
const buy = (description: string, amount: number, t: Partial<Transaction> = {}): Transaction => ({
  id: `n${seq++}`, date: "2026-06-02", description, amount, type: "expense", currency: "EUR", category: "Uncategorized",
  source: "statement", categorySource: "auto", excluded: false, ...t,
});
/** As the app hands them over: rules applied, everything unsorted in Wants. */
const sorted = (txs: Transaction[], rules: CategoryRule[] = []) => applyCategorizationRules(txs, rules, {}, { savingsKeywords: ["eur savings"] });
const names = (txs: Transaction[], rules: CategoryRule[] = []) => needsChoices(sorted(txs, rules), rules).map((c) => c.name);

describe("needsChoices", () => {
  it("lists the places most was spent, biggest first, each once with its total", () => {
    const choices = needsChoices(sorted([buy("Lidl 1234 Nicosia", 30), buy("Zara", 45), buy("LIDL 99", 20)]), []);
    expect(choices).toEqual([
      { keyword: "lidl", name: "Lidl", total: 50 },
      { keyword: "zara", name: "Zara", total: 45 },
    ]);
  });

  it("stops at the first few, so it's quick to answer", () => {
    // Two-letter endings, so each is its own place.
    const many = Array.from({ length: 20 }, (_, i) => buy(`Shop ${String.fromCharCode(97 + i)}${String.fromCharCode(97 + i)}`, 100 - i));
    expect(needsChoices(sorted(many), [])).toHaveLength(NEEDS_CHOICES_MAX);
  });

  it("takes money back off, and drops a place refunded in full", () => {
    const txs = [buy("Gadget Store", 150), buy("Gadget Store", 150, { type: "income", refund: true, date: "2026-06-03" }), buy("Zara", 45)];
    expect(names(txs)).toEqual(["Zara"]);
  });

  it("leaves out savings, money in, left-out rows and places a rule already sorts", () => {
    const txs = [
      buy("To EUR Savings", 500), buy("Salary", 2000, { type: "income" }), buy("Hotel", 300, { excluded: true }),
      buy("Lidl", 50), buy("Zara", 45), buy("Wolt", 25),
    ];
    expect(names(txs, [{ keyword: "lidl", category: "Needs" }, { keyword: "wolt", category: "Wants" }])).toEqual(["Zara"]);
  });

  it("leaves out names too short to make a rule from", () => {
    expect(names([buy("A1 22", 80), buy("Zara", 45)])).toEqual(["Zara"]);
  });
});

describe("needsRules", () => {
  const categoryOf = (rules: CategoryRule[], description: string) => sorted([buy(description, 10)], rules)[0].category;

  it("makes a rule for each ticked place, for past and future spending", () => {
    const choices = needsChoices(sorted([buy("Lidl 1", 50), buy("Zara", 45)]), []);
    const rules = needsRules([], choices, new Set(["lidl"]));
    expect(rules).toEqual([{ keyword: "lidl", category: "Needs", spendingOnly: true }]);
    expect(categoryOf(rules, "LIDL 777 Limassol")).toBe("Needs");
    expect(categoryOf(rules, "Zara")).toBe("Wants");
  });

  it("keeps an unticked place out when a ticked name is part of it", () => {
    // Ticking "Uber" for getting to work mustn't take "Uber Eats" along.
    const choices = needsChoices(sorted([buy("Uber", 50), buy("Uber Eats", 45)]), []);
    const rules = needsRules([], choices, new Set(["uber"]));
    expect(categoryOf(rules, "Uber")).toBe("Needs");
    expect(categoryOf(rules, "Uber Eats")).toBe("Wants");
  });

  it("changes nothing with none ticked, and ignores a tick for a place no longer listed", () => {
    const before: CategoryRule[] = [{ keyword: "gym", category: "Wants" }];
    const choices = needsChoices(sorted([buy("Zara", 45)]), []);
    expect(needsRules(before, choices, new Set())).toBe(before);
    expect(needsRules(before, choices, new Set(["lidl"]))).toBe(before);
  });
});
