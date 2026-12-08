import { describe, it, expect } from "vitest";
import { withoutQuery } from "@/app/PageAnalytics";

describe("analytics URLs", () => {
  it("drops query strings and fragments", () => {
    expect(withoutQuery({ type: "pageview", url: "https://mymonera.com/transactions?from=2026-01-01&to=2026-01-31" }).url).toBe("https://mymonera.com/transactions");
    expect(withoutQuery({ type: "pageview", url: "https://mymonera.com/privacy#analytics" }).url).toBe("https://mymonera.com/privacy");
    expect(withoutQuery({ type: "pageview", url: "https://mymonera.com/insights#x?y" }).url).toBe("https://mymonera.com/insights");
  });

  it("keeps plain URLs and the rest of the event", () => {
    expect(withoutQuery({ type: "pageview", url: "https://mymonera.com/dashboard" })).toEqual({ type: "pageview", url: "https://mymonera.com/dashboard" });
  });
});
