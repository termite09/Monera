import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "./support/fixtures";
import { account, manualTransaction, revolutCsv, STATEMENT_CSV } from "./support/data";

// The list's figure line: "Spent €187.99 · 4 transactions · …".
const summary = (page: Page) => page.locator("p").filter({ hasText: /^(Spent|Received|Saved|In minus out) \S+( after \S+ (in refunds|paid back))? · \d+ transactions?/ });

async function open(page: Page) {
  await page.goto("/transactions");
  await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
  await expect(summary(page)).toBeVisible();
}

test.describe("transactions list", () => {
  test.beforeEach(async ({ page, drive }) => {
    drive.seed(account());
    await open(page);
  });

  test("shows this pay period's spending, with bills still to come marked", async ({ page }) => {
    // Rent (20 Jun) is listed but not counted until it happens.
    await expect(summary(page)).toHaveText("Spent €187.99 · 4 transactions · 1 upcoming, not counted yet");
    for (const name of ["Zara", "Wolt", "Netflix", "Lidl", "Rent"]) {
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    }
    await expect(page.getByText("Upcoming", { exact: true })).toBeVisible();
    // Declined payments and top-ups never make it in.
    await expect(page.getByText("Declined shop")).toHaveCount(0);
  });

  test("a bill can be left out for one period, and safe to spend counts it", async ({ page, drive }) => {
    await page.getByRole("checkbox", { name: "Select Rent, −€800.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Leave out" }).click();
    await expect.poll(() => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length).toBe(1);
    await page.goto("/dashboard");
    // €612.01 + the €800 rent no longer due.
    await expect(page.getByRole("button", { name: "Safe to spend: €1,412.01. Show details" })).toBeVisible();
  });

  test("searches descriptions, with / as a shortcut", async ({ page }) => {
    await page.locator("body").press("/");
    await expect(page.getByRole("searchbox", { name: "Search transactions" })).toBeFocused();
    await page.keyboard.type("wolt");
    await expect(summary(page)).toHaveText("Spent €25.00 · 1 transaction");
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(summary(page)).toHaveText("Spent €187.99 · 4 transactions · 1 upcoming, not counted yet");
  });

  test("switches between expenses, income and everything", async ({ page }) => {
    await page.getByRole("radio", { name: "Income" }).click();
    await expect(summary(page)).toHaveText("Received €2,000.00 · 1 transaction");
    await expect(page.getByText("Salary ACME Ltd")).toBeVisible();

    await page.getByRole("radio", { name: "All" }).click();
    await expect(summary(page)).toHaveText("In minus out €1,812.01 · 5 transactions · 1 upcoming, not counted yet");
    // Pay says what it is in the category column.
    await expect(page.getByRole("row").filter({ hasText: "Salary ACME Ltd" })).toContainText("Pay");

    await page.getByRole("radio", { name: "Savings" }).click();
    // Nothing to sum: no "0 transactions · Saved €0.00", just the empty list.
    await expect(summary(page)).toHaveCount(0);
    await expect(page.getByText("No transactions found")).toBeVisible();
  });

  test("filters by category", async ({ page }) => {
    await page.getByRole("combobox", { name: "Filter by category" }).selectOption("Needs");
    await expect(summary(page)).toHaveText("Spent €50.00 · 1 transaction · 1 upcoming, not counted yet");
    await expect(page.getByText("Lidl", { exact: true })).toBeVisible();
    await expect(page.getByText("Zara", { exact: true })).toHaveCount(0);
  });

  test("a custom date range reaches back into earlier periods", async ({ page }) => {
    await page.getByRole("radio", { name: "Custom" }).click();
    await expect(page.getByRole("textbox", { name: "From date" })).toHaveValue("2026-06-01");
    await expect(page.getByRole("textbox", { name: "To date" })).toHaveValue("2026-06-30");
    await page.getByRole("textbox", { name: "From date" }).fill("2026-05-01");
    await expect(page.getByText("1 May – 30 Jun")).toBeVisible();
    // May adds Lidl 40, Netflix 12.99, Wolt 20 and May's rent 800.
    await expect(summary(page)).toHaveText("Spent €1,060.98 · 8 transactions · 1 upcoming, not counted yet");
  });

  test("sorts by amount both ways", async ({ page }) => {
    // Read from the amounts column: bill rows (Rent) have no tick box.
    const firstAmount = () => page.getByText(/^[−+]€[\d,.]+$/).first();
    await page.getByRole("button", { name: /^Sort by amount/ }).click();
    // Largest first on the first click: that's what people sort by amount for.
    await expect(firstAmount()).toHaveText("−€800.00");
    await page.getByRole("button", { name: /^Sort by amount/ }).click();
    await expect(firstAmount()).toHaveText("−€12.99");
  });

  test("moves one transaction to another category, with undo", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Category of Wolt: Wants. Change" }).click();
    const dialog = page.getByRole("dialog", { name: "Move Wolt to…" });
    // Just this one: no rule.
    await dialog.getByRole("checkbox", { name: /Do the same for every “Wolt”/ }).uncheck();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await expect(page.getByRole("button", { name: "Category of Wolt: Needs. Change" })).toBeVisible();
    await expect(page.getByText("Moved Wolt to Needs")).toBeVisible();
    await expect.poll(() => Object.values(drive.appFile<Record<string, string>>("categoryOverrides"))).toEqual(["Needs"]);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: "Category of Wolt: Wants. Change" })).toBeVisible();
    // Back to automatic, not pinned to the category it showed.
    await expect.poll(() => drive.appFile<Record<string, string>>("categoryOverrides")).toEqual({});
  });

  test("moves several ticked transactions at once", async ({ page, drive }) => {
    await page.getByRole("checkbox", { name: "Select Wolt, −€25.00" }).click();
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    const bar = page.getByRole("region", { name: "Selected transactions" });
    await expect(bar.getByText("2 selected")).toBeVisible();
    await bar.getByRole("button", { name: "Move to…" }).click();
    const dialog = page.getByRole("dialog", { name: "Move 2 to…" });
    await dialog.getByRole("checkbox", { name: /Do the same for every/ }).uncheck(); // just these two
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await expect(page.getByText("Moved 2 to Needs")).toBeVisible();
    await expect.poll(() => Object.keys(drive.appFile("categoryOverrides") as object).length).toBe(2);
  });

  test("shift-click ticks a run of rows", async ({ page }) => {
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("checkbox", { name: "Select Lidl, −€50.00" }).click({ modifiers: ["Shift"] });
    // Zara, Wolt, Netflix, Lidl (newest first).
    await expect(page.getByRole("region", { name: "Selected transactions" }).getByText("4 selected")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Selected transactions" })).toBeHidden();
  });

  test("leaving a transaction out removes it from the total, and undo counts it again", async ({ page, drive }) => {
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Leave out" }).click();
    await expect(summary(page)).toHaveText("Spent €87.99 · 4 transactions · 1 upcoming, not counted yet");
    await expect.poll(() => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length).toBe(1);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(summary(page)).toHaveText("Spent €187.99 · 4 transactions · 1 upcoming, not counted yet");
    await expect.poll(() => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length).toBe(0);
  });

  test("reset puts a changed transaction back how the statement had it", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Category of Zara: Wants. Change" }).click();
    const dialog = page.getByRole("dialog", { name: "Move Zara to…" });
    await dialog.getByRole("checkbox", { name: /Do the same for every/ }).uncheck(); // this one only, no rule
    await dialog.getByRole("button", { name: /^Savings/ }).click();
    await expect(page.getByText("Zara", { exact: true })).toBeHidden(); // Savings sit on their own list

    await page.getByRole("radio", { name: "Savings" }).click();
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Back to automatic" }).click();
    await expect.poll(() => Object.keys(drive.appFile("categoryOverrides") as object).length).toBe(0);
    await expect(page.getByText("Zara", { exact: true })).toBeHidden();
  });

  test("adds a transaction dated today", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add transaction" });
    await expect(dialog.getByLabel("Date")).toHaveValue("2026-06-15");
    await dialog.getByLabel("Description").fill("Coffee");
    await dialog.getByLabel(/^Amount/).fill("3.50");
    await dialog.getByRole("button", { name: "Add transaction" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText("Coffee", { exact: true })).toBeVisible();
    await expect(summary(page)).toHaveText("Spent €191.49 · 5 transactions · 1 upcoming, not counted yet");
    await expect.poll(() => drive.appFile<{ description: string }[]>("manualTransactions")).toEqual([
      expect.objectContaining({ description: "Coffee", amount: 3.5, date: "2026-06-15", currency: "EUR", category: "Wants" }),
    ]);

    // Says it's done, with a way back.
    await expect(page.getByText("Added Coffee", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => drive.appFile("manualTransactions")).toEqual([]);
  });

  test("checks the form before adding", async ({ page }) => {
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add transaction" });
    await dialog.getByRole("button", { name: "Add transaction" }).click();
    await expect(dialog.getByText("Description is required")).toBeVisible();
    await expect(dialog.getByText("Amount is required")).toBeVisible();
    await dialog.getByLabel(/^Amount/).fill("-5");
    await dialog.getByRole("button", { name: "Add transaction" }).click();
    await expect(dialog.getByText("Enter a valid amount greater than 0")).toBeVisible();
  });

  test("tells you when a new transaction couldn't be saved", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add transaction" });
    await dialog.getByLabel("Description").fill("Coffee");
    await dialog.getByLabel(/^Amount/).fill("3.50");
    await page.route(/upload\/drive\/v3\/files\/.+uploadType=media/, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await dialog.getByRole("button", { name: "Add transaction" }).click();
    await expect(page.getByText("Couldn't save your change to Drive. Reload to see what was saved.")).toBeVisible();
    // The form stays open with what was typed, so it can be tried again.
    await expect(dialog.getByLabel("Description")).toHaveValue("Coffee");
    expect(drive.appFile<unknown[]>("manualTransactions")).toEqual([]);
  });

  test("moving one transaction can make a rule, so every one with that name follows", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Category of Wolt: Wants. Change" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Move Wolt to…" });
    await expect(dialog.getByRole("checkbox", { name: /Do the same for every “Wolt”/ })).toBeChecked();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await expect(page.getByText("Moved Wolt to Needs, and every “Wolt” (past and future)")).toBeVisible();
    // Every Wolt follows, not just the one tapped.
    await expect(page.getByRole("button", { name: "Category of Wolt: Wants. Change" })).toHaveCount(0);
    await expect.poll(() => drive.appFile<{ rules: { keyword: string; category: string }[] }>("categoryRules").rules[0]).toEqual({ keyword: "wolt", category: "Needs", spendingOnly: true });

    // The row follows the rule; no separate override pins it.
    await expect.poll(() => drive.appFile<Record<string, string>>("categoryOverrides")).toEqual({});

    // Undo takes the rule away as well as the move.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["lidl"]);
    await expect(page.getByRole("button", { name: "Category of Wolt: Needs. Change" })).toHaveCount(0);
  });

  test("Back to automatic can be undone", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Category of Wolt: Wants. Change" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Move Wolt to…" });
    await dialog.getByRole("checkbox", { name: /Do the same for every/ }).uncheck();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await expect.poll(() => Object.values(drive.appFile<Record<string, string>>("categoryOverrides"))).toEqual(["Needs"]);

    await page.getByRole("checkbox", { name: /^Select Wolt/ }).first().click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Back to automatic" }).click();
    await expect.poll(() => drive.appFile<Record<string, string>>("categoryOverrides")).toEqual({});
    await page.locator("[data-sonner-toast]").filter({ hasText: "Back to automatic" }).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => Object.values(drive.appFile<Record<string, string>>("categoryOverrides"))).toEqual(["Needs"]);
  });

  test("moving ticked rows can make a rule for each name", async ({ page, drive }) => {
    await page.getByRole("checkbox", { name: /^Select Zara/ }).click();
    await page.getByRole("checkbox", { name: /^Select Wolt/ }).first().click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: /Move to/ }).click();
    const dialog = page.getByRole("dialog", { name: "Move 2 to…" });
    // Several rows: the rule starts unticked, as it can re-file many others.
    const rule = dialog.getByRole("checkbox", { name: /Do the same for every “Zara” and “Wolt”/ });
    await expect(rule).not.toBeChecked();
    // The rule says how many others it would also move (May's Wolt).
    await expect(dialog.getByText("Also applies to 1 other transaction, and future ones.", { exact: false })).toBeVisible();
    await rule.check();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword).sort()).toEqual(["lidl", "wolt", "zara"]);
    await expect.poll(() => drive.appFile<Record<string, string>>("categoryOverrides")).toEqual({});

    // Undo takes both rules away again.
    await page.locator("[data-sonner-toast]").filter({ hasText: "Moved 2 to Needs" }).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["lidl"]);
    await expect(page.getByRole("button", { name: "Category of Zara: Wants. Change" })).toBeVisible();
  });

  test("undoing Leave out on a mixed selection keeps what was already left out", async ({ page, drive }) => {
    const leftOut = () => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length;
    const bar = page.getByRole("region", { name: "Selected transactions" });
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await bar.getByRole("button", { name: "Leave out" }).click();
    await expect.poll(leftOut).toBe(1);

    // Ticking the next row keeps the pending Undo.
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Left out Zara" }).getByRole("button", { name: "Undo" })).toBeVisible();

    await page.getByRole("checkbox", { name: "Select Wolt, −€25.00" }).click();
    await bar.getByRole("button", { name: "Leave out" }).click();
    await expect.poll(leftOut).toBe(2);
    await expect(summary(page)).toHaveText("Spent €62.99 · 4 transactions · 1 upcoming, not counted yet");

    await page.locator("[data-sonner-toast]").filter({ hasText: "Left out 2 transactions" }).getByRole("button", { name: "Undo" }).click();
    // Wolt counts again; Zara stays left out, as it was before.
    await expect.poll(leftOut).toBe(1);
    await expect(summary(page)).toHaveText("Spent €87.99 · 4 transactions · 1 upcoming, not counted yet");
  });

  test("undoing Count again on a mixed selection leaves out only what was left out", async ({ page, drive }) => {
    const leftOut = () => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length;
    const bar = page.getByRole("region", { name: "Selected transactions" });
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await bar.getByRole("button", { name: "Leave out" }).click();
    await expect.poll(leftOut).toBe(1);

    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("checkbox", { name: "Select Wolt, −€25.00" }).click();
    await bar.getByRole("button", { name: "Count again" }).click();
    await expect.poll(leftOut).toBe(0);

    await page.locator("[data-sonner-toast]").filter({ hasText: "Counted 2 transactions again" }).getByRole("button", { name: "Undo" }).click();
    await expect.poll(leftOut).toBe(1);
    await expect(summary(page)).toHaveText("Spent €87.99 · 4 transactions · 1 upcoming, not counted yet");
  });

  test("a rule's reach counts the other transactions it would decide", async ({ page }) => {
    // Netflix was charged in March, April, May and June.
    await page.getByRole("button", { name: "Category of Netflix: Wants. Change" }).click();
    await expect(page.getByRole("dialog", { name: "Move Netflix to…" }).getByText("Also applies to 3 other transactions, and future ones.")).toBeVisible();
  });

  test("a rule's reach leaves out rows you set yourself", async ({ page }) => {
    await page.getByRole("radio", { name: "Custom" }).click();
    await page.getByRole("textbox", { name: "From date" }).fill("2026-05-01");
    // Pin May's Wolt (the older row) on its own.
    await page.getByRole("button", { name: "Category of Wolt: Wants. Change" }).last().click();
    const may = page.getByRole("dialog", { name: "Move Wolt to…" });
    await may.getByRole("checkbox", { name: /Do the same for every/ }).uncheck();
    await may.getByRole("button", { name: /^Needs/ }).click();
    await expect(page.getByRole("button", { name: "Category of Wolt: Needs. Change" })).toBeVisible();

    await page.getByRole("button", { name: "Category of Wolt: Wants. Change" }).click();
    const june = page.getByRole("dialog", { name: "Move Wolt to…" });
    await expect(june.getByText("Past and future statements.")).toBeVisible();
    await expect(june.getByText(/Also applies to/)).toHaveCount(0);
  });

  test("says why ticked rows can't make a rule", async ({ page }) => {
    await page.getByRole("checkbox", { name: "Select Rent, −€800.00" }).click();
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Move to…" }).click();
    const dialog = page.getByRole("dialog", { name: "Move 2 to…" });
    await expect(dialog.getByText("Bills and your own entries can't make rules.")).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: /Do the same for every/ })).toHaveCount(0);
  });

  test("Esc closes the Move sheet without clearing the ticks", async ({ page }) => {
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("checkbox", { name: "Select Wolt, −€25.00" }).click();
    const bar = page.getByRole("region", { name: "Selected transactions" });
    await bar.getByRole("button", { name: "Move to…" }).click();
    const dialog = page.getByRole("dialog", { name: "Move 2 to…" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(bar.getByText("2 selected")).toBeVisible();
    // A second Esc, with nothing open, clears them.
    await page.keyboard.press("Escape");
    await expect(bar).toBeHidden();
  });

  test("the Undo toast sits above the action bar, not under it", async ({ page }) => {
    const bar = page.getByRole("region", { name: "Selected transactions" });
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await bar.getByRole("button", { name: "Leave out" }).click();
    await page.getByRole("checkbox", { name: "Select Wolt, −€25.00" }).click();
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Left out Zara" });
    await expect(toast).toBeVisible();
    await expect.poll(async () => {
      const [t, b] = [await toast.boundingBox(), await bar.boundingBox()];
      return !!t && !!b && t.y + t.height <= b.y;
    }).toBe(true);
  });

  test("the last row can be scrolled out from under the action bar", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    const bar = page.getByRole("region", { name: "Selected transactions" });
    await expect(bar).toBeVisible();
    await page.mouse.wheel(0, 5000);
    const lastRow = page.getByRole("row").last();
    await expect.poll(async () => {
      const [r, b] = [await lastRow.boundingBox(), await bar.boundingBox()];
      return !!r && !!b && r.y + r.height <= b.y;
    }).toBe(true);
  });

  test("after a bulk action, focus goes back to the page, not lost", async ({ page }) => {
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Leave out" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeFocused();

    await page.getByRole("checkbox", { name: "Select Wolt, −€25.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Move to…" }).click();
    const dialog = page.getByRole("dialog", { name: "Move 1 to…" });
    await dialog.getByRole("checkbox", { name: /Do the same for every/ }).uncheck();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    // One row is named in the undo.
    await expect(page.getByText("Moved Wolt to Needs")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeFocused();
  });

  test("a bulk Move that can't be saved keeps the ticks", async ({ page }) => {
    await page.route(/upload\/drive\/v3\/files\/.+uploadType=media/, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("checkbox", { name: "Select Wolt, −€25.00" }).click();
    const bar = page.getByRole("region", { name: "Selected transactions" });
    await bar.getByRole("button", { name: "Move to…" }).click();
    const dialog = page.getByRole("dialog", { name: "Move 2 to…" });
    await dialog.getByRole("checkbox", { name: /Do the same for every/ }).uncheck();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await expect(page.getByText("Couldn't save your change to Drive. Reload to see what was saved.")).toBeVisible();
    await expect(bar.getByText("2 selected")).toBeVisible();
  });

  test("Back to automatic on one row names it", async ({ page }) => {
    await page.getByRole("button", { name: "Category of Zara: Wants. Change" }).click();
    const dialog = page.getByRole("dialog", { name: "Move Zara to…" });
    await dialog.getByRole("checkbox", { name: /Do the same for every/ }).uncheck();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Back to automatic" }).click();
    await expect(page.getByText("Back to automatic for Zara")).toBeVisible();
  });

  test("a search that found something can be widened to every date", async ({ page }) => {
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("netflix");
    await expect(summary(page)).toHaveText("Spent €12.99 · 1 transaction");
    await page.getByRole("button", { name: "Search all dates" }).click();
    // March to June.
    await expect(summary(page)).toHaveText("Spent €51.96 · 4 transactions");
    // Already every date: not offered again.
    await expect(page.getByRole("button", { name: "Search all dates" })).toHaveCount(0);
    // The top bar and the date toggle both say so.
    await expect(page.locator("header").getByText("All dates", { exact: true })).toBeVisible();
    await expect(page.getByRole("radio", { name: "All dates" })).toBeChecked();

    // It's part of the search: clearing it goes back to the pay period, arrows and all.
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(summary(page)).toHaveText("Spent €187.99 · 4 transactions · 1 upcoming, not counted yet");
    await expect(page.getByRole("button", { name: "Previous pay period" })).toBeVisible();
    // And Custom starts from that period, not from every date.
    await page.getByRole("radio", { name: "Custom" }).click();
    await expect(page.getByRole("textbox", { name: "From date" })).toHaveValue("2026-06-01");
  });

  test("typing a search keeps the date range in place", async ({ page }) => {
    const range = page.getByRole("radiogroup", { name: "Date range" });
    const before = await range.boundingBox();
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("wolt");
    await expect(range).toBeVisible();
    expect(await range.boundingBox()).toEqual(before);
  });

  test("a single row's Move remembers the rule choice; several rows start unticked", async ({ page }) => {
    await page.getByRole("button", { name: "Category of Zara: Wants. Change" }).click();
    let dialog = page.getByRole("dialog", { name: "Move Zara to…" });
    await dialog.getByRole("checkbox", { name: /Do the same for every “Zara”/ }).uncheck();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Category of Wolt: Wants. Change" }).click();
    dialog = page.getByRole("dialog", { name: "Move Wolt to…" });
    await expect(dialog.getByRole("checkbox", { name: /Do the same for every “Wolt”/ })).not.toBeChecked();
  });

  test("Search all dates isn't offered again once it has searched them all", async ({ page }) => {
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("ikea");
    await page.getByRole("button", { name: "Search all dates" }).click();
    await expect(page.getByText(/No matches in 5 Mar – /)).toBeVisible();
    // No "0 transactions · Spent €0.00" above an empty list.
    await expect(summary(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Search all dates" })).toHaveCount(0);
  });

  test("a search hidden by the list says which list has it", async ({ page }) => {
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("salary");
    await expect(page.getByText("No matches in Spending")).toBeVisible();
    await page.getByRole("button", { name: "Show 1 in Income" }).click();
    await expect(summary(page)).toHaveText("Received €2,000.00 · 1 transaction");
  });

  test("a search with no matches says which dates it covered, and can search them all", async ({ page }) => {
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("zara");
    await expect(page.getByText("No matches in 1 May – 31 May")).toBeVisible();
    await page.getByRole("button", { name: "Search all dates" }).click();
    await expect(summary(page)).toHaveText("Spent €100.00 · 1 transaction");
    await expect(page.getByText("Zara", { exact: true })).toBeVisible();
  });

  test("ticks don't follow you to another pay period", async ({ page }) => {
    await page.getByRole("checkbox", { name: /^Select Zara/ }).click();
    await expect(page.getByRole("region", { name: "Selected transactions" })).toBeVisible();
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByRole("region", { name: "Selected transactions" })).toBeHidden();
  });

  test("a category change that can't be saved says so and changes back", async ({ page }) => {
    await page.route(/upload\/drive\/v3\/files\/.+uploadType=media/, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await page.getByRole("button", { name: "Category of Wolt: Wants. Change" }).click();
    await page.getByRole("dialog", { name: "Move Wolt to…" }).getByRole("button", { name: /^Needs/ }).click();
    await expect(page.getByText("Couldn't save your change to Drive. Reload to see what was saved.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Category of Wolt: Wants. Change" })).toBeVisible();
  });
});

test.describe("your own transactions", () => {
  test.beforeEach(async ({ page, drive }) => {
    drive.seed(account({
      manualTransactions: [manualTransaction({ id: "barber", date: "2026-06-08", description: "Barber", amount: 15, category: "Needs" })],
    }));
    await open(page);
  });

  test("can be edited", async ({ page, drive }) => {
    await expect(page.getByText("Added by you")).toBeVisible();
    await page.getByRole("button", { name: "Edit Barber" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit transaction" });
    await expect(dialog.getByLabel("Description")).toHaveValue("Barber");
    await dialog.getByLabel(/^Amount/).fill("20");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("checkbox", { name: "Select Barber, −€20.00" })).toBeVisible();
    await expect.poll(() => drive.appFile<{ amount: number }[]>("manualTransactions")[0].amount).toBe(20);

    await expect(page.getByText("Saved Barber", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => drive.appFile<{ amount: number; category: string }[]>("manualTransactions")[0]).toMatchObject({ amount: 15, category: "Needs" });
  });

  test("can be deleted, and the delete undone", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Delete Barber", exact: true }).click();
    await page.getByRole("button", { name: "Confirm delete Barber" }).click();
    await expect(page.getByText("Barber", { exact: true })).toBeHidden();
    await expect.poll(() => drive.appFile<unknown[]>("manualTransactions").length).toBe(0);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Barber", { exact: true })).toBeVisible();
    await expect.poll(() => drive.appFile<unknown[]>("manualTransactions").length).toBe(1);
  });
});

test.describe("export", () => {
  test("downloads what's on screen as a CSV that's safe to open in Excel", async ({ page, drive }) => {
    drive.seed(account({
      manualTransactions: [manualTransaction({ id: "f", date: "2026-06-09", description: "=SUM(A1:A9)", amount: 5, category: "Wants" })],
    }));
    await open(page);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("monera-transactions-2026-06.csv");

    const lines = (await readFile((await file.path())!, "utf8")).split("\n");
    expect(lines[0]).toBe("\uFEFFDate,Description,Type,Category,Amount,Notes,Left out"); // UTF-8 mark first, for Excel
    expect(lines).toContain("2026-06-12,Zara,Expense,Wants,-100.00,,");
    expect(lines).toContain("2026-06-09,'=SUM(A1:A9),Expense,Wants,-5.00,,");
    // Rent hasn't happened yet, so it isn't exported.
    expect(lines.some((l) => l.includes("Rent"))).toBe(false);
  });
});

test.describe("refunds", () => {
  test.beforeEach(async ({ page, drive }) => {
    // June also has a €150 purchase that was refunded the next day.
    const refunded = revolutCsv([
      ["Card Payment", "2026-06-11", "Gadget Store", -150],
      ["Card Refund", "2026-06-12", "Gadget Store", 150],
    ]).split("\n").slice(1).join("\n");
    drive.seed({ ...account(), statements: [{ name: "revolut-2026-06.csv", csv: `${STATEMENT_CSV}\n${refunded}` }] });
    await open(page);
  });

  test("leaving out a refunded purchase says the refund still counts, and offers to leave it out too", async ({ page, drive }) => {
    await page.getByRole("checkbox", { name: "Select Gadget Store, −€150.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Leave out" }).click();

    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Left out Gadget Store" });
    await expect(toast).toContainText("Its €150.00 refund still counts.");
    await expect(toast.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect.poll(() => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length).toBe(1);

    await toast.getByRole("button", { name: "Leave out refund" }).click();
    await expect.poll(() => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length).toBe(2);

    // That toast replaced the first one, so its Undo puts back both halves.
    await page.locator("[data-sonner-toast]").filter({ hasText: "Left out Gadget Store too" }).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => drive.appFile<string[]>("excludedTransactions").filter((id) => !id.startsWith("all:")).length).toBe(0);
  });

  test("the Spending total takes refunds off, matching the dashboard's Spent", async ({ page }) => {
    // June spending is €187.99; the €150 purchase and its refund cancel out.
    await expect(page.getByText("after €150.00 in refunds")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Select Gadget Store, +€150.00" })).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: "Spent: €187.99. Show details" })).toBeVisible();
  });

  test("leaving out something without a refund shows the usual undo", async ({ page }) => {
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Leave out" }).click();
    // One row is named, with or without a refund partner.
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Left out Zara" });
    await expect(toast.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(toast.getByRole("button", { name: /^Leave out/ })).toHaveCount(0);
  });

  test("the CSV keeps a refund in its purchase's category, with a Type column", async ({ page }) => {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const lines = (await readFile((await (await download).path())!, "utf8")).split("\n");
    expect(lines).toContain("2026-06-12,Gadget Store,Refund,Wants,150.00,,");
    expect(lines).toContain("2026-06-11,Gadget Store,Expense,Wants,-150.00,,");
  });

  test("Move to… counts only the rows that move (money back follows its purchase)", async ({ page }) => {
    await page.getByRole("checkbox", { name: "Select Gadget Store, −€150.00" }).click();
    await page.getByRole("checkbox", { name: "Select Gadget Store, +€150.00" }).click();
    await page.getByRole("region", { name: "Selected transactions" }).getByRole("button", { name: "Move to…" }).click();
    await expect(page.getByRole("dialog", { name: "Move 1 to…" })).toBeVisible();
  });
});

test.describe("money from friends", () => {
  // A €40 dinner, with €10 and €20 sent back.
  const dinner = revolutCsv([
    ["Card Payment", "2026-06-13", "Trattoria Roma", -40],
    ["Transfer", "2026-06-14", "Transfer from Nikos", 10],
    ["Transfer", "2026-06-14", "Transfer from Maria", 20],
  ]).split("\n").slice(1).join("\n");
  const seed = (on: boolean) => ({ ...account({ settings: { repaymentsReduceSpending: on } }), statements: [{ name: "june.csv", csv: `${STATEMENT_CSV}\n${dinner}` }] });
  const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

  test("a shared dinner costs only your part, and a gift can be told apart", async ({ page, drive }) => {
    drive.seed(seed(true));
    await page.goto("/transactions");
    // 187.99 + 40 − 10 − 20.
    await expect(summary(page)).toContainText("Spent €197.99");
    await expect(summary(page)).toContainText("after €30.00 paid back");
    await row(page, "Transfer from Maria").getByRole("button", { name: "Transfer from Maria counts as: Paid back. Change" }).filter({ visible: true }).click();
    const sheet = page.getByRole("dialog", { name: "What was the €20.00 from Maria?" });
    await sheet.getByRole("button", { name: /^Extra/ }).click();
    await expect(page.getByText("Transfer from Maria counts as extra")).toBeVisible();
    await expect(summary(page)).toContainText("Spent €217.99");
    await page.getByRole("radio", { name: "Income" }).click();
    await expect(row(page, "Transfer from Maria")).toContainText("Extra");
    // Pay isn't up for choosing.
    await expect(row(page, "Salary ACME Ltd").getByRole("button")).toHaveCount(0);

    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("radio", { name: "Spending" }).click();
    await expect(summary(page)).toContainText("Spent €197.99");
    await expect.poll(() => drive.appFile("categoryOverrides")).toEqual({});
  });

  test("a gift isn't taken for paid back: nothing that big was bought", async ({ page, drive }) => {
    const gift = revolutCsv([["Transfer", "2026-06-14", "Transfer from Nikos", 150]]).split("\n")[1];
    drive.seed({ ...seed(true), statements: [{ name: "june.csv", csv: `${STATEMENT_CSV}\n${dinner}\n${gift}` }] });
    await page.goto("/dashboard");
    // The two shares of the dinner still come off; the €150 is on top.
    await expect(page.getByRole("button", { name: "Spent: €197.99. Show details" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Income: +€2,150.00. Show details" })).toBeVisible();
  });

  test("with the setting off it's extra, and one payment can still be marked paid back", async ({ page, drive }) => {
    drive.seed(seed(false));
    await page.goto("/transactions");
    await expect(summary(page)).toContainText("Spent €227.99");
    await page.getByRole("radio", { name: "Income" }).click();
    await row(page, "Transfer from Nikos").getByRole("button", { name: /counts as: Extra/ }).filter({ visible: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Paid back/ }).click();
    await expect(page.getByText("Transfer from Nikos comes off your spending")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: "Spent: €217.99. Show details" })).toBeVisible();
  });
});
