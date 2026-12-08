import { describe, it, expect } from "vitest";
import { moneyText, parseMoney } from "@/app/(auth)/settings/_components/money";

describe("money fields", () => {
  it("show two decimals, and nothing for none", () => {
    expect(moneyText(2327.8)).toBe("2327.80");
    expect(moneyText(2000)).toBe("2000.00");
    expect(moneyText(0)).toBe("");
    expect(moneyText(undefined)).toBe("");
  });

  it("read amounts with a point or a comma, up to two decimals", () => {
    expect(parseMoney("2100")).toBe(2100);
    expect(parseMoney("2100.5")).toBe(2100.5);
    expect(parseMoney(" 2100,50 ")).toBe(2100.5);
    expect(parseMoney("2100.")).toBe(2100);
    expect(parseMoney("")).toBe(0);
  });

  it("say NaN for anything that isn't an amount", () => {
    for (const bad of ["abc", "-5", "1.234", "2,100.50", "1e3", "12a"]) expect(parseMoney(bad)).toBeNaN();
  });
});
