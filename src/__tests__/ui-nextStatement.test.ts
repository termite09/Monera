import { describe, it, expect } from "vitest";
import { nextStatement } from "@/components/statements/nextStatement";

describe("nextStatement", () => {
  it("points to the next payday when the latest statement reaches the last one", () => {
    expect(nextStatement("2026-12-06", 24, "2026-12-07")).toEqual({ due: false, payday: "2026-12-24" });
    expect(nextStatement("2026-11-26", 24, "2026-12-07")).toEqual({ due: false, payday: "2026-12-24" });
  });

  it("says one is due when the latest statement ends before the last payday", () => {
    expect(nextStatement("2026-11-20", 24, "2026-12-07")).toEqual({ due: true, payday: "2026-11-24" });
  });

  it("handles a payday late in the month and the year end", () => {
    expect(nextStatement("2026-12-31", 31, "2026-12-31")).toEqual({ due: false, payday: "2027-01-31" });
    expect(nextStatement("2026-12-30", 31, "2027-01-02")).toEqual({ due: true, payday: "2026-12-31" });
  });
});
