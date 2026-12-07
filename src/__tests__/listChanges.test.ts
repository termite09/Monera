import { describe, it, expect } from "vitest";
import { applyListChange } from "@/lib/utils";
import { applyRuleChange } from "@/lib/ruleChanges";

describe("saving an edited list over the latest copy", () => {
  it("keeps keywords another device added, and applies this edit", () => {
    // Loaded ["acme"], added "bonus"; meanwhile another device added "northwind".
    expect(applyListChange(["acme", "northwind"], ["acme"], ["acme", "bonus"])).toEqual(["acme", "northwind", "bonus"]);
  });

  it("removes what was removed here, even if the latest copy still has it", () => {
    expect(applyListChange(["acme", "northwind"], ["acme"], [])).toEqual(["northwind"]);
  });

  it("never adds a keyword twice", () => {
    expect(applyListChange(["acme", "bonus"], ["acme"], ["acme", "bonus"])).toEqual(["acme", "bonus"]);
  });
});

describe("saving edited rules over the latest copy", () => {
  const r = (keyword: string, category: "Needs" | "Wants" | "Savings" = "Wants") => ({ keyword, category });

  it("keeps a rule another device added while this one adds its own", () => {
    const merged = applyRuleChange([r("lidl", "Needs"), r("wolt")], [r("lidl", "Needs")], [r("zara"), r("lidl", "Needs")]);
    expect(merged).toEqual([r("zara"), r("lidl", "Needs"), r("wolt")]);
  });

  it("applies a category change and a removal, leaving other rules alone", () => {
    const latest = [r("lidl", "Needs"), r("wolt"), r("gym", "Wants")];
    const before = [r("lidl", "Needs"), r("wolt")];
    const after = [r("lidl", "Wants")];
    expect(applyRuleChange(latest, before, after)).toEqual([r("lidl", "Wants"), r("gym", "Wants")]);
  });

  it("treats a renamed keyword as the old one removed and the new one added", () => {
    expect(applyRuleChange([r("netflx")], [r("netflx")], [r("netflix")])).toEqual([r("netflix")]);
  });
});

describe("the keyword for a rule made from a transaction", () => {
  it("keeps the shop's name and drops what changes", async () => {
    const { ruleKeywordFor } = await import("@/lib/ruleChanges");
    expect(ruleKeywordFor("LIDL 1234 NICOSIA")).toBe("lidl");
    expect(ruleKeywordFor("Trattoria Roma")).toBe("trattoria roma");
    expect(ruleKeywordFor("Netflix")).toBe("netflix");
  });

  it("offers no rule when too little would be left", async () => {
    const { ruleKeywordFor } = await import("@/lib/ruleChanges");
    expect(ruleKeywordFor("123456")).toBeNull();
    expect(ruleKeywordFor("BP 4471")).toBeNull();
  });
});

describe("placing a rule made from a transaction", () => {
  const r = (keyword: string, category: "Needs" | "Wants" | "Savings" = "Wants") => ({ keyword, category });

  it("keeps a longer, more specific rule ahead of a new short one", async () => {
    const { withRuleFor } = await import("@/lib/ruleChanges");
    expect(withRuleFor([r("uber eats"), r("lidl", "Needs")], "uber", "Needs", true).map((x) => x.keyword)).toEqual(["uber eats", "uber", "lidl"]);
  });

  it("otherwise goes to the top, and an existing rule for the word keeps its place", async () => {
    const { withRuleFor } = await import("@/lib/ruleChanges");
    expect(withRuleFor([r("lidl", "Needs")], "wolt", "Needs").map((x) => x.keyword)).toEqual(["wolt", "lidl"]);
    expect(withRuleFor([r("lidl", "Needs"), r("wolt")], "wolt", "Needs")).toEqual([r("lidl", "Needs"), r("wolt", "Needs")]);
  });

  it("is saved where it was placed, even onto a list changed elsewhere", () => {
    const before = [r("uber eats"), r("lidl", "Needs")];
    const after = [r("uber eats"), r("uber", "Needs"), r("lidl", "Needs")];
    const latest = [r("gym"), r("uber eats"), r("lidl", "Needs")];
    expect(applyRuleChange(latest, before, after).map((x) => x.keyword)).toEqual(["gym", "uber eats", "uber", "lidl"]);
  });
});
