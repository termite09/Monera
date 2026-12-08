import { describe, it, expect } from "vitest";
import { selectedPeriod } from "@/app/(auth)/insights/_components/YearBar";

const year = (y: number, emptyFrom = 13) =>
  Array.from({ length: 12 }, (_, i) => ({ periodKey: `${y}-${String(i + 1).padStart(2, "0")}`, empty: i + 1 >= emptyFrom }));

describe("the month the Year chart shows on touch", () => {
  it("is the one tapped", () => {
    expect(selectedPeriod(year(2026), "2026-03", "2026-12")).toBe("2026-03");
  });

  it("forgets a month tapped in another year, so a bar still shows as chosen", () => {
    // Tapped March 2026, then went back to 2025: the running period isn't in 2025, so its latest month with spending.
    expect(selectedPeriod(year(2025, 11), "2026-03", "2026-12")).toBe("2025-10");
  });

  it("is the running period until one is tapped", () => {
    expect(selectedPeriod(year(2026), null, "2026-12")).toBe("2026-12");
  });

  it("is nothing when the year has nothing in it", () => {
    expect(selectedPeriod(year(2024, 1), "2026-03", "2026-12")).toBeNull();
  });
});
