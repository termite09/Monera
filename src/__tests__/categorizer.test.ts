import { describe, it, expect } from "vitest";
import { applyCategorizationRules } from "@/lib/categorizer";
import type { Transaction, CategoryRule } from "@/types";

const rules: CategoryRule[] = [
  { keyword: "lidl", category: "Needs" },
  { keyword: "netflix", category: "Wants" },
  { keyword: "to eur savings", category: "Savings" },
];

function makeTx(id: string, description: string, type: "expense" | "income" = "expense"): Transaction {
  return {
    id,
    date: "2024-06-01",
    description,
    amount: 10,
    type,
    currency: "EUR",
    category: "Uncategorized",
    source: "statement",
    categorySource: "auto",
    excluded: false,
  };
}

describe("applyCategorizationRules — matching", () => {
  const categoryOf = (description: string) => applyCategorizationRules([makeTx("1", description)], rules, {})[0].category;

  it("matches case-insensitively", () => {
    expect(categoryOf("LIDL Supermarket")).toBe("Needs");
    expect(categoryOf("Netflix Monthly")).toBe("Wants");
  });

  it("matches a keyword anywhere in the description", () => {
    expect(categoryOf("Transfer To EUR Savings Account")).toBe("Savings");
  });

  it("uses the first matching rule", () => {
    const [result] = applyCategorizationRules([makeTx("1", "Lidl Netflix")], rules, {});
    expect(result.category).toBe("Needs");
  });
});

describe("applyCategorizationRules", () => {
  it("categorizes expenses by keyword", () => {
    const txs = [makeTx("1", "Lidl Market")];
    const [result] = applyCategorizationRules(txs, rules, {});
    expect(result.category).toBe("Needs");
    expect(result.categorySource).toBe("auto");
  });

  it("falls back to Wants for unmatched expenses", () => {
    const txs = [makeTx("1", "Random Shop")];
    const [result] = applyCategorizationRules(txs, rules, {});
    expect(result.category).toBe("Wants");
  });

  it("falls back to Uncategorized for unmatched income", () => {
    const txs = [makeTx("1", "Salary payment", "income")];
    const [result] = applyCategorizationRules(txs, rules, {});
    expect(result.category).toBe("Uncategorized");
  });

  it("explicit override wins over rules", () => {
    const txs = [makeTx("1", "Lidl Market")];
    const [result] = applyCategorizationRules(txs, rules, { "1": "Savings" });
    expect(result.category).toBe("Savings");
    expect(result.categorySource).toBe("override");
  });

  it("manual transactions keep their category unchanged", () => {
    const tx: Transaction = { ...makeTx("1", "Barber"), source: "manual", categorySource: "manual", category: "Needs" };
    const [result] = applyCategorizationRules([tx], rules, {});
    expect(result.category).toBe("Needs");
    expect(result.categorySource).toBe("manual");
  });
});

describe("money in from other people, with no salary keywords set", () => {
  const deposit = (description: string, amount: number): Transaction => ({
    id: description, date: "2026-04-01", description, amount, type: "income", currency: "EUR",
    category: "Uncategorized", source: "statement", categorySource: "auto", excluded: false,
  });

  it("never treats pay as a repayment, judged against the pay the user expects", () => {
    const [pay, friend] = applyCategorizationRules(
      [deposit("Payment from Employer Ltd", 2100), deposit("Transfer from a friend", 15), { ...deposit("Bistro", 3000), type: "expense" }],
      [], {}, { repaymentsReduceSpending: true, expectedPay: 2000 }
    );
    expect(pay.category).toBe("Uncategorized");
    expect(friend.category).toBe("Wants");
  });

  it("works as before when no pay is expected", () => {
    const [big] = applyCategorizationRules([deposit("Transfer from a friend", 2100), { ...deposit("Trip", 4200), type: "expense" }], [], {}, { repaymentsReduceSpending: true });
    expect(big.category).toBe("Wants");
  });
});

describe("keyword rules and pay", () => {
  const shopRule: CategoryRule[] = [{ keyword: "acme", category: "Needs" }];
  const pay = (amount: number): Transaction => ({ ...makeTx("pay", "Payment from ACME LTD", "income"), amount });

  it("never turn pay that matches a pay keyword into money back for a purchase", () => {
    const [tx] = applyCategorizationRules([pay(2100)], shopRule, {}, { salaryKeywords: ["acme ltd"] });
    expect(tx.category).toBe("Uncategorized");
  });

  it("never turn a deposit the size of the user's pay into money back", () => {
    const [tx] = applyCategorizationRules([pay(2100)], shopRule, {}, { expectedPay: 2000 });
    expect(tx.category).toBe("Uncategorized");
  });

  it("still sort spending at the same shop", () => {
    const [tx] = applyCategorizationRules([makeTx("shop", "ACME store")], shopRule, {}, { salaryKeywords: ["acme ltd"] });
    expect(tx.category).toBe("Needs");
  });
});

describe("rules match the name as it's shown", () => {
  it("ignore the bullet and extra spaces in a description", () => {
    const [a, b] = applyCategorizationRules(
      [makeTx("a", "AMAZON•MKTPLACE"), makeTx("b", "TRATTORIA  ROMA")],
      [{ keyword: "amazonmktplace", category: "Needs" }, { keyword: "trattoria roma", category: "Needs" }],
      {}
    );
    expect([a.category, b.category]).toEqual(["Needs", "Needs"]);
  });

  it("a rule made from spending never sorts money coming in", () => {
    const deposit = { ...makeTx("in", "Apple top up", "income"), amount: 20 };
    const [tx] = applyCategorizationRules([deposit], [{ keyword: "apple", category: "Wants", spendingOnly: true }], {});
    expect(tx.category).toBe("Uncategorized");
  });
});
