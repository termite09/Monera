import { describe, it, expect } from "vitest";
import { plainRules, rowsBack, rowsFor, sameRules, withId } from "@/app/(auth)/settings/_components/rulesList";

describe("rules list on screen", () => {
  it("a refresh keeps the ids of rows already showing, so focus and ticks stay put", () => {
    const shown = [withId({ keyword: "lidl", category: "Needs" }), withId({ keyword: "wolt", category: "Wants" })];
    const rows = rowsFor([{ keyword: "netflix", category: "Wants" }, { keyword: "wolt", category: "Needs" }, { keyword: "lidl", category: "Needs" }], shown);
    expect(rows.map((r) => r.keyword)).toEqual(["netflix", "wolt", "lidl"]);
    expect(rows[1].id).toBe(shown[1].id);
    expect(rows[1].category).toBe("Needs");
    expect(rows[2].id).toBe(shown[0].id);
    expect([shown[0].id, shown[1].id]).not.toContain(rows[0].id);
  });

  it("drops the on-screen id but keeps everything else", () => {
    const rows = [withId({ keyword: "uber", category: "Wants", spendingOnly: true })];
    expect(plainRules(rows)).toEqual([{ keyword: "uber", category: "Wants", spendingOnly: true }]);
  });

  it("tells changed lists apart, order included", () => {
    const a = [{ keyword: "a", category: "Needs" as const }, { keyword: "b", category: "Wants" as const }];
    expect(sameRules(a, [...a])).toBe(true);
    expect(sameRules(a, [...a].reverse())).toBe(false);
  });
});

describe("rowsBack (after a failed save)", () => {
  it("a failed rename keeps the row's id, with the old word back", () => {
    const shown = [withId({ keyword: "aldi", category: "Needs" }), withId({ keyword: "wolt", category: "Wants" })];
    const rows = rowsBack([{ keyword: "lidl", category: "Needs" }, { keyword: "wolt", category: "Wants" }], shown);
    expect(rows.map((r) => r.keyword)).toEqual(["lidl", "wolt"]);
    expect(rows.map((r) => r.id)).toEqual([shown[0].id, shown[1].id]);
  });

  it("a failed add drops the row; a failed removal brings the rule back", () => {
    const shown = [withId({ keyword: "new", category: "Wants" }), withId({ keyword: "lidl", category: "Needs" })];
    expect(rowsBack([{ keyword: "lidl", category: "Needs" }], shown)).toEqual([{ keyword: "lidl", category: "Needs", id: shown[1].id }]);
    const back = rowsBack([{ keyword: "gone", category: "Wants" }, { keyword: "lidl", category: "Needs" }], [shown[1]]);
    expect(back.map((r) => r.keyword)).toEqual(["gone", "lidl"]);
    expect(back[1].id).toBe(shown[1].id);
  });
});
