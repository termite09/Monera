import { describe, it, expect } from "vitest";
import { ruleKeywordFor, ruleNameFor, ruleReach, withRuleFor } from "@/lib/ruleChanges";
import { applyCategorizationRules } from "@/lib/categorizer";
import type { Category, CategoryRule, Transaction } from "@/types";

const raw = (id: string, description: string, over: Partial<Transaction> = {}): Transaction => ({
  id, date: "2026-06-10", description, amount: 10, type: "expense", currency: "EUR",
  category: "Uncategorized", source: "statement", categorySource: "auto", excluded: false, ...over,
});

const rows = [
  raw("a", "Carrefour 123"),
  raw("b", "Carrefour City"),
  raw("c", "Carrefour Market"), // pinned by the user below
  raw("d", "Carrefour", { type: "income", refund: true, amount: 10, date: "2026-06-11" }), // a refund follows rules
  raw("e", "Carrefour Payroll", { type: "income", amount: 1500 }), // money in: spending-only rules skip it
  raw("f", "Carrefour", { source: "manual", categorySource: "manual", category: "Wants" }), // your own entry
  raw("g", "Carrefour Express 9"), // an earlier, longer rule decides it
  raw("h", "Lidl"),
];
const overrides: Record<string, Category> = { c: "Needs" };
const rules: CategoryRule[] = [{ keyword: "carrefour express", category: "Needs" }];
const shown = applyCategorizationRules(rows, rules, overrides);

describe("how many other transactions a rule would decide", () => {
  it("skips pinned rows, own entries, pay and rows an earlier rule decides; counts refunds", () => {
    // From row a: b and the refund d.
    expect(ruleReach(shown, rules, ["carrefour"], ["a"])).toBe(2);
  });

  it("matches exactly the rows the categorizer then changes", () => {
    const before = applyCategorizationRules(rows, rules, overrides);
    const after = applyCategorizationRules(rows, withRuleFor(rules, "carrefour", "Savings", true), overrides);
    const changed = after.filter((t, i) => t.category !== before[i].category && t.id !== "a").length;
    expect(ruleReach(shown, rules, ["carrefour"], ["a"])).toBe(changed);
  });

  it("counts several names at once, and none without a keyword", () => {
    expect(ruleReach(shown, rules, ["carrefour", "lidl"], ["a"])).toBe(3);
    expect(ruleReach(shown, rules, [], [])).toBe(0);
  });
});

describe("a rule's name as shown", () => {
  it("keeps the case the transaction writes it in", () => {
    const description = "Φούρνοι Ζορπάς 1234 Λευκωσία";
    const keyword = ruleKeywordFor(description)!;
    expect(keyword).toBe("φούρνοι ζορπάς");
    expect(ruleNameFor(description, keyword)).toBe("Φούρνοι Ζορπάς");
    expect(ruleNameFor("LIDL • 42", "lidl")).toBe("LIDL");
  });

  it("falls back to the keyword when they don't line up", () => {
    expect(ruleNameFor("Something else", "lidl")).toBe("lidl");
  });
});
