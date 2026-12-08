import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WeekdayChart, chartTop } from "@/app/(auth)/dashboard/_components/WeekdayChart";
import type { WeekdayPoint } from "@/lib/weekday";

const point = (day: string, amount: number, p: Partial<WeekdayPoint> = {}): WeekdayPoint => ({
  day, amount, spent: amount, refunded: 0, future: false, isMax: false, largest: amount, largestDate: null, dateStr: null, ...p,
} as WeekdayPoint);
const week = [point("Mon", 10), point("Tue", 0), point("Wed", 20), point("Thu", 5), point("Fri", 100, { isMax: true }), point("Sat", 0, { future: true }), point("Sun", 0, { future: true })];

describe("chartTop", () => {
  it("rounds the tallest bar up to a tidy scale, as the old chart library did", () => {
    expect(chartTop(100)).toBe(100);
    expect(chartTop(87.3)).toBe(100);
    expect(chartTop(1234)).toBeCloseTo(1400);
    expect(chartTop(0)).toBe(1);
  });
});

describe("WeekdayChart", () => {
  it("names each past day's button by its figure, and leaves later days unclickable", () => {
    const html = renderToStaticMarkup(createElement(WeekdayChart, { data: week, onDayClick: vi.fn(), emptyLabel: "No spending this week", highlightMax: true }));
    expect(html).toContain('aria-label="Friday: €100.00 spent. Show transactions"');
    expect(html).toContain('aria-label="Tuesday: €0.00 spent. Show transactions"');
    expect(html).not.toContain('aria-label="Saturday');
    expect(html).toContain('<span class="sr-only">Saturday: €0.00 spent</span>');
    expect(html).not.toMatch(/recharts/);
  });

  it("says so when every bar is empty", () => {
    const html = renderToStaticMarkup(createElement(WeekdayChart, { data: week.map((p) => ({ ...p, amount: 0, isMax: false })), emptyLabel: "No spending this period" }));
    expect(html).toContain("No spending this period");
    expect(html).not.toContain("<button");
  });
});
