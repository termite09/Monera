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
