import { describe, it, expect } from "vitest";
import { donutCenter } from "@/app/(auth)/dashboard/_components/BudgetDonut";

describe("donutCenter, Savings", () => {
  it("says Covered when transfers still due make up the rest of the target", () => {
    const c = donutCenter({ category: "Savings", spent: 46.26, allocated: 234.18, due: 189 });
    expect(c.covered).toBe(true);
    expect(c.display).toBe("Covered");
    expect(c.caption).toBeNull();
  });
  it("still shows what's left to save when what's due falls short", () => {
    const c = donutCenter({ category: "Savings", spent: 0, allocated: 400, due: 300 });
    expect(c.covered).toBe(false);
    expect(c.caption).toBe("to save");
  });
  it("isn't Covered once the money has moved (met), nor for a past period", () => {
    expect(donutCenter({ category: "Savings", spent: 300, allocated: 200, due: 50 }).covered).toBe(false);
    expect(donutCenter({ category: "Savings", spent: 50, allocated: 200, due: 200, past: true }).covered).toBe(false);
  });
});
