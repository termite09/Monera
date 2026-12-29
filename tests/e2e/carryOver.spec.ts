import { test, expect, type Page } from "./support/fixtures";
import { account, manualTransaction } from "./support/data";
import type { Settings } from "@/types";

/*
 * Past pay periods with a whole statement: April and May (March starts on the 5th).
 *   April    2000 − 800 rent − 12.99          = 1,187.01 left
 *   May      2000 − 800 rent − 40 − 32.99     = 1,127.01 left
 * Nothing was saved in either, of a €400 target. June's Safe to spend is €612.01.
 */
const safe = (page: Page, amount: string) => page.getByRole("button", { name: `Safe to spend: ${amount}. Show details` });
const box = (page: Page) => page.getByRole("checkbox", { name: "Carry over" });
const since = (page: Page) => page.getByRole("combobox", { name: "Carry over since" });
const circle = (page: Page, name: RegExp) => page.getByRole("button", { name });
const stored = (drive: { appFile<T>(key: "settings"): T }) => drive.appFile<Settings>("settings").carriedOver;

test.describe("carry over", () => {
  test("ticking adds past months to Safe to spend and the circles; unticking puts everything back", async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/dashboard");
    await expect(safe(page, "€612.01")).toBeVisible();
    await expect(box(page)).not.toBeChecked();
    await expect(since(page)).toHaveCount(0);

    await box(page).check();
    // It starts from last month, and Needs and Savings stay this month's own.
    await expect(since(page)).toHaveValue("2026-05");
    await expect(safe(page, "€1,739.02")).toBeVisible();
    await expect(circle(page, /^Needs: €150\.00 left of €1,000\.00/)).toBeVisible();
    await expect(circle(page, /^Wants: €1,589\.02 left of €1,727\.01/)).toBeVisible();
    await expect(circle(page, /^Savings: €0\.00 saved of a €400\.00 target, €400\.00 still to save/)).toBeVisible();
    // This month's own figures don't change.
    await expect(page.getByRole("button", { name: "Spent: €187.99. Show details" })).toBeVisible();
    await expect.poll(() => stored(drive)).toEqual({ on: true, from: "2026-05" });

    await since(page).selectOption("2026-04");
    await expect(safe(page, "€2,926.03")).toBeVisible();
    await page.reload();
    await expect(safe(page, "€2,926.03")).toBeVisible();

    await box(page).uncheck();
    await expect(safe(page, "€612.01")).toBeVisible();
    await expect(circle(page, /^Needs: €150\.00 left of €1,000\.00/)).toBeVisible();
    await expect(circle(page, /^Wants: €462\.01 left of €600\.00/)).toBeVisible();
    // The month picked is remembered for next time.
    await expect.poll(() => stored(drive)).toEqual({ on: false, from: "2026-04" });
  });

  test("month by month says what each carried over and saved", async ({ page, drive }) => {
    drive.seed(account({ settings: { carriedOver: { on: true, from: "2026-04" } } }));
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Month by month", exact: true }).click();
    const months = page.getByRole("dialog", { name: "Month by month" });
    await expect(months).toContainText("Carried over in all+€2,314.02");
    const rows = months.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveText("May 2026Left+€1,127.01Saved€0.000% of €400.00 target");
    await expect(rows.last()).toContainText("April 2026Left+€1,187.01");
    await page.keyboard.press("Escape");
    // Wants and Savings open the months, which list both; Needs opens its transactions.
    await circle(page, /^Savings: /).click();
    await expect(months).toBeVisible();
    await page.keyboard.press("Escape");
    await circle(page, /^Needs: .*Show transactions/).click();
    await expect(months).toHaveCount(0);
    await expect(page.getByRole("dialog")).toContainText("Lidl");
  });

  test("overspending comes off, in red, and can leave no Wants budget at all", async ({ page, drive }) => {
    const spree = manualTransaction({ id: "m-over", date: "2026-05-20", description: "Trip", amount: 2000, category: "Wants" });
    drive.seed(account({ settings: { carriedOver: { on: true, from: "2026-05" } }, manualTransactions: [spree] }));
    await page.goto("/dashboard");
    // 612.01 + 1,127.01 − 2000.
    await expect(page.getByRole("button", { name: "Safe to spend: −€260.98. Show details" })).toBeVisible();
    await expect(circle(page, /^Wants: €410\.98 over, counting past months/)).toBeVisible();
    await page.getByRole("button", { name: /^Safe to spend: / }).click();
    await expect(page.getByText("You overspent €872.99 in past months, more than this one has left.")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: /^Total left/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Overspent in past months− €872.99");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Month by month", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("listitem")).toContainText("Overspent−€872.99");
  });

  test("the latest months come first, with older ones a tap away", async ({ page, drive }) => {
    const H = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
    const months = ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
    const csv = [H, ...months.map((m) => `Transfer,Current,${m}-01 09:00:00,${m}-01 09:05:00,Salary ACME Ltd,2000.00,0.00,EUR,COMPLETED,0.00`)].join("\n");
    drive.seed({ ...account({ settings: { carriedOver: { on: true, from: "2025-08" } } }), statements: [{ name: "year.csv", csv }] });
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Month by month", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Month by month" });
    await expect(sheet.getByRole("listitem")).toHaveCount(6);
    await expect(sheet.getByRole("listitem").first()).toContainText("May 2026");
    await sheet.getByRole("button", { name: "Load more (4 remaining)" }).click();
    await expect(sheet.getByRole("listitem")).toHaveCount(10);
    await expect(sheet.getByRole("listitem").last()).toContainText("August 2025");
  });

  test("a month without a whole statement can't be picked, and one skipped is said", async ({ page, drive }) => {
    drive.seed(account({ settings: { carriedOver: { on: true, from: "2026-03" } } }));
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Month by month", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("listitem")).toHaveCount(2);
    await expect(page.getByRole("dialog")).toContainText("1 month not counted: a statement or pay is missing.");
  });

  test("isn't offered with no past month to carry, nor on a past period, which keeps its own figures", async ({ page, drive }) => {
    const csv = account().statements[0].csv.split("\n").filter((l) => !/2026-0[345]-/.test(l)).join("\n");
    drive.seed({ ...account(), statements: [{ name: "june.csv", csv }] });
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: /^Safe to spend: €/ })).toBeVisible();
    await expect(box(page)).toHaveCount(0);

    drive.clear();
    drive.seed(account({ settings: { carriedOver: { on: true, from: "2026-04" } } }));
    await page.reload();
    await expect(box(page)).toBeChecked();
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByRole("button", { name: "Left this period: €1,127.01. Show details" })).toBeVisible();
    await expect(box(page)).toHaveCount(0);
    await expect(circle(page, /^Wants: €567\.01 left of €600\.00/)).toBeVisible();
  });

  test("says what it does, and nobody starts with it on: the old setting and its questions are gone", async ({ page, drive }) => {
    drive.seed(account({ settings: { carryOver: { on: true, from: "2026-05" } } as never }));
    await page.goto("/dashboard");
    await expect(safe(page, "€612.01")).toBeVisible();
    await expect(box(page)).not.toBeChecked();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "More info" }).first().click();
    await expect(page.getByRole("tooltip")).toContainText("Adds the money you had left in past months, or takes off what you overspent");
    await page.goto("/settings");
    await expect(page.getByRole("checkbox", { name: /Money from friends/ })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Carry over/ })).toHaveCount(0);
  });
});

test.describe("budget split amounts", () => {
  test("Basics shows each share of the pay, as it's typed", async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/settings");
    const needs = page.getByLabel("Needs %").filter({ visible: true });
    await expect(needs).toHaveAccessibleDescription(/€1,000\.00/);
    await needs.fill("40");
    await expect(needs).toHaveAccessibleDescription(/€800\.00/);
    await page.getByLabel(/^Pay per period/).fill("");
    await expect(needs).not.toHaveAccessibleDescription(/€/);
  });

  test("the dashboard shows the split, and Change opens it for the period on screen", async ({ page, drive }) => {
    drive.seed(account({ settings: { monthlyBudgets: { "2026-05": { month: "2026-05", income: 1000, budgetRule: { needs: 60, wants: 30, savings: 10 } } } } }));
    await page.goto("/dashboard");
    await expect(page.getByText("50 / 30 / 20")).toBeVisible();
    await expect(page.getByText("this period only")).toHaveCount(0);
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByText("60 / 30 / 10")).toBeVisible();
    await expect(page.getByText("this period only")).toBeVisible();
    await page.getByRole("link", { name: "Change this pay period's split" }).click();
    await expect(page.getByRole("heading", { name: /May 2026/ })).toBeVisible();
    // That period's own pay, not the usual one.
    await expect(page.getByLabel("Needs %").filter({ visible: true })).toHaveAccessibleDescription(/€600\.00.*Basics: 50%/);
  });
});
