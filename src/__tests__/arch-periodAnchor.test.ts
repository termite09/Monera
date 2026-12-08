import { describe, it, expect } from "vitest";
import { initialAnchor, nextAnchor, type AnchorInputs, type PeriodAnchor } from "@/hooks/usePeriodAnchor";

/** Runs nextAnchor until it settles, as rendering does. */
function settle(anchor: PeriodAnchor, periodKey: string, inputs: AnchorInputs) {
  for (let i = 0; i < 5; i++) {
    const step = nextAnchor(anchor, periodKey, inputs);
    if (!step) return { anchor, periodKey };
    ({ anchor, periodKey } = step);
  }
  throw new Error("never settled");
}

const base: AnchorInputs = { today: "2026-12-08", paydayOfMonth: 1, latestStatementDate: null, statementsLoaded: false, settingsLoaded: false };

describe("the pay period on screen", () => {
  it("nothing to do once in step (rendering settles)", () => {
    expect(nextAnchor(initialAnchor("2026-12-08", 1), "2026-12", base)).toBeNull();
  });

  it("keeps showing now when the payday loads, using the same day as everything else", () => {
    // Payday 25 on 8 Dec: the running period started 25 Nov.
    const r = settle(initialAnchor("2026-12-08", 1), "2026-12", { ...base, paydayOfMonth: 25, settingsLoaded: true });
    expect(r.periodKey).toBe("2026-11");
  });

  it("leaves a period the user picked alone when the payday changes", () => {
    const r = settle(initialAnchor("2026-12-08", 1), "2026-09", { ...base, paydayOfMonth: 25, settingsLoaded: true });
    expect(r.periodKey).toBe("2026-09");
  });

  it("moves on when payday passes while the app stays open", () => {
    let s = settle(initialAnchor("2026-12-24", 25), "2026-11", { ...base, today: "2026-12-24", paydayOfMonth: 25 });
    expect(s.periodKey).toBe("2026-11");
    s = settle(s.anchor, s.periodKey, { ...base, today: "2026-12-25", paydayOfMonth: 25 });
    expect(s.periodKey).toBe("2026-12");
  });

  it("the first load is recorded, not acted on; a statement added later moves to the period it covers", () => {
    const loaded = { ...base, settingsLoaded: true, statementsLoaded: true, latestStatementDate: "2026-10-20" };
    let s = settle(initialAnchor("2026-12-08", 1), "2026-12", loaded);
    expect(s.periodKey).toBe("2026-12");
    s = settle(s.anchor, s.periodKey, { ...loaded, latestStatementDate: "2026-11-30" });
    expect(s.periodKey).toBe("2026-11");
  });

  it("an added statement that covers the running period leaves it", () => {
    const loaded = { ...base, settingsLoaded: true, statementsLoaded: true, latestStatementDate: null };
    let s = settle(initialAnchor("2026-12-08", 1), "2026-12", loaded);
    s = settle(s.anchor, s.periodKey, { ...loaded, latestStatementDate: "2026-12-05" });
    expect(s.periodKey).toBe("2026-12");
  });
});
