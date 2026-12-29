import { test, expect, type Page } from "./support/fixtures";
import { account, manualTransaction } from "./support/data";
import type { Settings } from "@/types";

/*
 * May (the last pay period) ended with €1,127.01 left: 2000 − 72.99 − 800 rent.
 * June's Safe to spend is €612.01 without it.
 */
const asked = (page: Page) => page.getByRole("dialog", { name: /^Carry over/ });
const safe = (page: Page, amount: string) => page.getByRole("button", { name: `Safe to spend: ${amount}. Show details` });
/** Opens how Total left was reached, in Safe to spend's details. */
const unfold = (page: Page) => page.getByRole("dialog").getByRole("button", { name: /^Total left/ }).click();
const stored = (drive: { appFile<T>(key: "settings"): T }) => drive.appFile<Settings>("settings").carryOver;
/** An account that was never asked. JSON drops the undefined, as in a real file from before this setting. */
const neverAsked = (extra: Parameters<typeof account>[0] = {}) => account({ ...extra, settings: { ...extra.settings, carryOver: undefined } });
/** Spent on 20 May: takes May to −€228.00. */
const overspend = manualTransaction({ id: "m-over", date: "2026-05-20", description: "Car repair", amount: 1355.01, category: "Needs" });

test.describe("carry over", () => {
  test("asks once; yes adds what was left, on its own line and in the sum", async ({ page, drive }) => {
    drive.seed(neverAsked());
    await page.goto("/dashboard");
    await expect(asked(page)).toContainText("Your last pay period, 1 May – 31 May, ended with €1,127.01 left.");
    await asked(page).getByRole("button", { name: "Yes, carry over" }).click();
    await expect(asked(page)).toBeHidden();
    await expect(safe(page, "€1,739.02")).toBeVisible();
    await expect(page.getByText("Total left €2,939.02", { exact: true })).toBeVisible();
    await expect.poll(() => stored(drive)).toEqual({ on: true, from: "2026-06" });

    await safe(page, "€1,739.02").click();
    await expect(page.getByRole("dialog", { name: "Safe to spend" })).toContainText("Left last period+ €1,127.01");
    await page.reload();
    await expect(safe(page, "€1,739.02")).toBeVisible();
    await expect(asked(page)).toHaveCount(0);
  });

  test("an overspend comes off, and the income stays the same", async ({ page, drive }) => {
    drive.seed(neverAsked({ manualTransactions: [overspend] }));
    await page.goto("/dashboard");
    await expect(page.getByRole("dialog", { name: "Carry over −€228.00?" })).toContainText("ended €228.00 overspent. Take it off what you can spend in this one?");
    await asked(page).getByRole("button", { name: "Yes, carry over" }).click();
    await expect(safe(page, "€384.01")).toBeVisible();
    await expect(page.getByText("Total left €1,584.01", { exact: true })).toBeVisible();
    // Yes to that covers this overspend: it isn't asked about again.
    await expect.poll(() => stored(drive)).toEqual({ on: true, from: "2026-06", overspent: { "2026-06": "take-off" } });
    await page.reload();
    await expect(safe(page, "€384.01")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Income: +€2,000.00. Show details" })).toBeVisible();
  });

  for (const [how, close] of [
    ["Escape", (page: Page) => page.keyboard.press("Escape")],
    ["a click outside", (page: Page) => page.mouse.click(20, 400)],
    ["the X", (page: Page) => asked(page).getByRole("button", { name: "Close" }).click()],
  ] as const) {
    test(`closing it with ${how} isn't an answer: it asks again next visit`, async ({ page, drive }) => {
      drive.seed(neverAsked());
      await page.goto("/dashboard");
      await expect(asked(page)).toBeVisible();
      await close(page);
      await expect(asked(page)).toBeHidden();
      // Moving between pages doesn't bring it straight back.
      await page.getByRole("link", { name: "Transactions" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
      await page.getByRole("link", { name: "Dashboard" }).click();
      await expect(safe(page, "€612.01")).toBeVisible();
      await expect(asked(page)).toHaveCount(0);
      expect(stored(drive)).toBeUndefined();
      await page.reload();
      await expect(asked(page)).toBeVisible();
    });
  }

  test("No thanks is an answer: nothing changes and it isn't asked again", async ({ page, drive }) => {
    drive.seed(neverAsked());
    await page.goto("/dashboard");
    await asked(page).getByRole("button", { name: "No thanks" }).click();
    await expect.poll(() => stored(drive)).toEqual({ on: false, declined: true });
    await page.reload();
    await expect(safe(page, "€612.01")).toBeVisible();
    await expect(asked(page)).toHaveCount(0);
  });

  test("asks once more where an earlier version took closing it for a no", async ({ page, drive }) => {
    drive.seed(account({ settings: { carryOver: { on: false } } }));
    await page.goto("/dashboard");
    await expect(asked(page)).toBeVisible();
  });

  test("asks about an overspend in the period it lands in, and the answer can be changed", async ({ page, drive }) => {
    drive.seed(account({ settings: { carryOver: { on: true, from: "2026-06" } }, manualTransactions: [overspend] }));
    await page.goto("/dashboard");
    const question = page.getByRole("dialog", { name: "You went €228.00 over last period" });
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");
    // Taken off until it's answered.
    await expect(safe(page, "€384.01")).toBeVisible();
    await page.reload();
    await question.getByRole("button", { name: "No, I covered it" }).click();
    await expect(safe(page, "€612.01")).toBeVisible();
    await expect(page.getByText("Total left €1,812.01", { exact: true })).toBeVisible();
    await expect.poll(() => stored(drive)).toEqual({ on: true, from: "2026-06", overspent: { "2026-06": "covered" } });
    await page.reload();
    await expect(safe(page, "€612.01")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await safe(page, "€612.01").click();
    await unfold(page);
    await page.getByRole("dialog").getByRole("button", { name: "Take it off" }).click();
    await expect(page.getByRole("dialog")).toContainText("Over last period− €228.00");
    await expect(page.getByRole("button", { name: "I covered last period from elsewhere" })).toBeVisible();
    await expect.poll(() => stored(drive)?.overspent).toEqual({ "2026-06": "take-off" });
  });

  test("already added by hand: not counted twice, and carried once that entry is deleted", async ({ page, drive }) => {
    const byHand = manualTransaction({ id: "m-hand", date: "2026-06-01", description: "From last month", amount: 228, category: "Needs" });
    drive.seed(neverAsked({ manualTransactions: [overspend, byHand] }));
    await page.goto("/dashboard");
    await expect(asked(page)).toContainText("You've already added that yourself, so it won't be counted again in this one.");
    await asked(page).getByRole("button", { name: "Yes, carry over" }).click();
    await expect.poll(() => stored(drive)).toMatchObject({ on: true, from: "2026-06" });
        await safe(page, "€384.01").click();
    await unfold(page);
    await expect(page.getByText(/You added the last pay period's amount yourself, so it isn't carried over too\./)).toBeVisible();

    // The entry goes: the same amount is carried instead, and no longer counts as spending.
    drive.changeAppFile<{ id: string }[]>("manualTransactions", (txs) => txs.filter((t) => t.id !== "m-hand"));
    await page.reload();
    await expect(safe(page, "€384.01")).toBeVisible();
    await expect(page.getByText("Total left €1,584.01", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Spent: €187.99. Show details" })).toBeVisible();
  });

  test("waits for the dashboard's tour", async ({ page, drive }) => {
    drive.seed(neverAsked({ settings: { tourPages: {} } }));
    await page.goto("/dashboard");
    await expect(page.getByRole("dialog", { name: "What you can spend" })).toBeVisible();
    await expect(asked(page)).toHaveCount(0);
  });

  test("isn't asked while the last period's statement is incomplete, and then adds nothing", async ({ page, drive }) => {
    const csv = account().statements[0].csv.split("\n").filter((l) => !/2026-0[34]-|2026-05-01/.test(l)).join("\n");
    drive.seed({ ...neverAsked(), statements: [{ name: "june.csv", csv }] });
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: /^Safe to spend: €/ })).toBeVisible();
    await expect(asked(page)).toHaveCount(0);

    drive.changeAppFile<Settings>("settings", (s) => ({ ...s, carryOver: { on: true, from: "2026-06" } }));
    await page.reload();
    await page.getByRole("button", { name: /^Safe to spend: €/ }).click();
    await unfold(page);
    await expect(page.getByText("The last pay period isn't carried over, because its statement or pay is missing.")).toBeVisible();
  });

  test("a past period's Left includes what it started with", async ({ page, drive }) => {
    drive.seed(account({ settings: { carryOver: { on: true, from: "2026-05" } } }));
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Previous pay period" }).click();
    // April: 2000 − 12.99 − 800 = 1,187.01, on top of May's own 1,127.01.
    await page.getByRole("button", { name: "Left this period: €2,314.02. Show details" }).click();
    await expect(page.getByRole("dialog", { name: "Left this period" })).toContainText("Carried over+ €1,187.01");
  });

  test("can be switched on and off in Basics", async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/settings");
    const box = page.getByRole("checkbox", { name: "Carry over to the next pay period" });
    await expect(box).toBeEnabled();
    await expect(box).not.toBeChecked();
    await box.check();
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => stored(drive)).toEqual({ on: true, from: "2026-06" });
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await box.uncheck();
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => stored(drive)).toEqual({ on: false, declined: true });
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
