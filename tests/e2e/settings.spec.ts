import { test, expect, type Page } from "./support/fixtures";
import { account } from "./support/data";

type StoredSettings = {
  paydayOfMonth: number;
  defaultIncome?: number;
  selfTransferKeywords: string[];
  repaymentsReduceSpending?: boolean;
  monthlyBudgets: Record<string, { income: number }>;
  recurringPayments: { name: string; amount: number; dayOfMonth: number; category: string; startMonth?: string }[];
};

/** A form field on the open tab. Every tab's form stays in the page (hidden), so labels repeat. */
const field = (page: Page, label: string | RegExp, options?: { exact?: boolean }) =>
  page.getByLabel(label, options).filter({ visible: true });

async function open(page: Page, query = "") {
  await page.goto(`/settings${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
}

test.describe("settings", () => {
  test.beforeEach(async ({ drive }) => {
    drive.seed(account());
  });

  test("basics: changing payday saves to Drive", async ({ page, drive }) => {
    await open(page);
    const payday = field(page, "Payday (day of the month)");
    await expect(payday).toHaveValue("1");
    await payday.fill("25");
    await expect(page.getByText("In shorter months, the last day.")).toHaveCount(0);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").paydayOfMonth).toBe(25);
  });

  test("basics: after changing payday the dashboard still shows today's pay period", async ({ page }) => {
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByText("Today · Monday 15 June")).toBeVisible();
    await expect(page.getByText("25 May – 24 Jun", { exact: true })).toBeVisible();
  });

  test("saving says so, and the message goes once something else is edited", async ({ page }) => {
    await open(page);
    const payday = field(page, "Payday (day of the month)");
    await payday.fill("25");
    await page.getByRole("button", { name: "Save" }).click();
    const saved = page.getByText("Basics saved", { exact: true });
    await expect(saved).toBeVisible();
    await expect(page.getByRole("button", { name: "Saved" })).toHaveCount(0);
    await payday.fill("26");
    await expect(saved).toHaveCount(0);

    await payday.fill("25");
    await page.getByRole("tab", { name: "Period" }).click();
    await field(page, /^Pay this period/).fill("2100");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved for 25 May – 24 Jun", { exact: true })).toBeVisible();
  });

  test("leaving with unsaved changes asks first", async ({ page, drive }) => {
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    const ask = page.getByRole("dialog", { name: "Leave without saving?" });
    await expect(ask).toBeVisible();

    await ask.getByRole("button", { name: "Stay" }).click();
    await expect(ask).toBeHidden();
    await expect(field(page, "Payday (day of the month)")).toHaveValue("25");

    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await page.getByRole("dialog", { name: "Leave without saving?" }).getByRole("button", { name: "Leave" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect(drive.appFile<StoredSettings>("settings").paydayOfMonth).toBe(1);
  });

  test("leaving after saving doesn't ask", async ({ page }) => {
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("unsaved edits survive switching tabs", async ({ page }) => {
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("tab", { name: "Bills" }).click();
    await expect(page.getByRole("heading", { name: "Bills" })).toBeVisible();
    await page.getByRole("tab", { name: "Basics" }).click();
    await expect(field(page, "Payday (day of the month)")).toHaveValue("25");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("a settings save that fails says so", async ({ page }) => {
    await open(page);
    await page.route(/upload\/drive\/v3\/files\/.+uploadType=media/, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Couldn't save to Drive. Try again.")).toBeVisible();
    // What was typed stays, so Save can be pressed again.
    await expect(field(page, "Payday (day of the month)")).toHaveValue("25");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("basics: the budget split must add up to 100%", async ({ page }) => {
    await open(page);
    await field(page, /^Needs %/).fill("60");
    await expect(page.getByText("Adds up to 110%")).toBeVisible();
    await expect(page.getByText(". It needs to be 100%.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await field(page, /^Wants %/).fill("20");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("basics: the save bar only shows once something changes", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
    await field(page, "Payday (day of the month)").fill("25");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
    await field(page, "Payday (day of the month)").fill("1");
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
  });

  test("basics: pay shows two decimals, and an amount that isn't one says so", async ({ page }) => {
    await open(page);
    const pay = field(page, /^Pay per period/);
    await expect(pay).toHaveValue("2000.00");
    await expect(pay).toHaveAttribute("type", "text");
    await pay.fill("20o0");
    await expect(page.getByText("Enter an amount, like 2100 or 2100.50.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await pay.fill("2100,50");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("basics: only pay and budget, each on a line with no help until it's needed", async ({ page }) => {
    await open(page);
    await expect(field(page, /^Needs %/)).toHaveAccessibleDescription("€1,000.00 Rent, groceries, bills, transport");
    await expect(page.getByText(/^Adds up to/).filter({ visible: true })).toHaveCount(0);
    await field(page, "Payday (day of the month)").fill("31");
    await expect(page.getByText("In shorter months, the last day.")).toBeVisible();
    // The rest has its own tabs.
    await expect(page.getByRole("link", { name: /folder in Drive/ })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Words in your statements" })).toBeHidden();
  });

  test("rules: each list of statement words says one thing, with more behind its info button", async ({ page }) => {
    await open(page, "?tab=rules");
    const more = page.getByText("Matching payments count as your pay, replacing the amount from Basics.");
    await expect(more).toBeHidden();
    await page.getByRole("button", { name: "More about Your pay" }).click();
    await expect(more).toBeVisible();
  });

  test("period: the split shows Basics' values as hints until changed", async ({ page }) => {
    await open(page, "?tab=period");
    await expect(field(page, /^Needs %/)).toHaveValue("");
    await expect(field(page, /^Needs %/)).toHaveAccessibleDescription("€1,000.00 Basics: 50%");
    await expect(page.getByText(/^Adds up to/).filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  });

  test("rules: words for your own transfers save as you add and remove them, with undo", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    const input = page.getByRole("textbox", { name: "Add to Your own transfers" });
    const saved = () => drive.appFile<StoredSettings>("settings").selfTransferKeywords;
    await input.fill("Alex Tester");
    await input.press("Enter");
    await expect.poll(saved).toEqual(["alex tester"]);
    await expect(input).toHaveValue("");
    await page.getByRole("button", { name: "Remove alex tester" }).click();
    await expect.poll(saved).toEqual([]);
    await page.getByRole("listitem").filter({ hasText: "Removed “alex tester”" }).getByRole("button", { name: "Undo" }).click();
    await expect.poll(saved).toEqual(["alex tester"]);
  });

  test("rules: a statement word that fails to save comes back to try again", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    const input = page.getByRole("textbox", { name: "Add to Your pay" });
    await expect(page.getByRole("button", { name: "Remove acme" })).toBeVisible();
    await page.route(/upload\/drive\/v3\/files\//, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await input.fill("globex");
    await input.press("Enter");
    await expect(input).toHaveValue("globex");
    await expect(page.getByRole("button", { name: "Remove globex" })).toHaveCount(0);
    expect(drive.appFile<{ salaryKeywords: string[] }>("settings").salaryKeywords).toEqual(["acme"]);
  });

  test("basics: money from friends can pay back spending instead of counting as income", async ({ page, drive }) => {
    await open(page);
    const option = page.getByRole("checkbox", { name: "Money from friends pays back my spending" });
    await expect(option).not.toBeChecked();
    await option.check();
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").repaymentsReduceSpending).toBe(true);
  });

  test("period: one pay period can have its own pay", async ({ page, drive }) => {
    await open(page);
    await page.getByRole("tab", { name: "Period" }).click();
    await expect(page.getByText("Same as Basics. Change anything here for this period only.")).toBeVisible();
    await expect(page.getByRole("heading", { name: /June 2026/ })).toBeVisible();
    await field(page, /^Pay this period/).fill("2500");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Set for this period only.")).toBeVisible();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").monthlyBudgets["2026-06"]?.income).toBe(2500);
    // Only the pay was changed, so the split isn't copied in: it keeps following Basics.
    expect(drive.appFile<StoredSettings>("settings").monthlyBudgets["2026-06"]).toEqual({ month: "2026-06", income: 2500 });

    // And back to Basics, with Undo.
    await page.getByRole("button", { name: "Use Basics again" }).click();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").monthlyBudgets["2026-06"]).toBeUndefined();
    await expect(page.getByText("Same as Basics. Change anything here for this period only.")).toBeVisible();
  });

  test("period: old links to the monthly tab still work", async ({ page }) => {
    await open(page, "?tab=monthly");
    await expect(page.getByRole("tab", { name: "Period" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "This pay period" })).toBeVisible();
  });

  test("bills: editing a bill saves it straight away, with undo", async ({ page, drive }) => {
    await open(page, "?tab=bills");
    await expect(page.getByRole("button", { name: "Save bills" })).toHaveCount(0);
    await page.getByRole("button", { name: "Edit Rent" }).click();
    await field(page, /^Amount/).first().fill("850");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    // The row and the pay period's total both show the new amount.
    await expect(page.getByText("€850.00", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("€850.00 set aside this pay period")).toBeVisible();
    await expect(page.getByText("Saved Rent")).toBeVisible();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").recurringPayments[0].amount).toBe(850);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").recurringPayments[0].amount).toBe(800);
  });

  test("bills: removing one saves straight away, and undo brings it back", async ({ page, drive }) => {
    await open(page, "?tab=bills");
    await page.getByRole("button", { name: "Remove Rent" }).click();
    await expect(page.getByText("No bills yet")).toBeVisible();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").recurringPayments).toEqual([]);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: "Edit Rent" })).toBeVisible();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").recurringPayments.map((b) => b.name)).toEqual(["Rent"]);
  });

  test("rules: add and edit in place, each saved as you go", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    await expect(page.getByText("1 rule", { exact: true })).toBeVisible();

    await field(page, "Word in the name").fill("Wolt");
    await field(page, "Category", { exact: true }).selectOption("Needs");
    await page.getByRole("button", { name: "Add rule" }).click();
    await expect(page.getByText("2 rules", { exact: true })).toBeVisible();
    await expect.poll(() => drive.appFile<{ rules: unknown[] }>("categoryRules").rules).toEqual([
      { keyword: "wolt", category: "Needs" }, { keyword: "lidl", category: "Needs" },
    ]);

    // A rule reads as plain text; tapping it edits it. Typing keeps focus.
    await page.getByRole("button", { name: "Edit rule wolt" }).click();
    const keyword = page.getByRole("textbox", { name: "Word for the “wolt” rule" });
    await expect(keyword).toHaveValue("wolt");
    await keyword.click();
    await keyword.press("End");
    await keyword.pressSequentially(" delivery");
    await expect(keyword).toBeFocused();
    await expect(keyword).toHaveValue("wolt delivery");
    await expect(page.getByRole("button", { name: "Save rules" })).toHaveCount(0);

    // A keyword saves once you leave the field.
    await keyword.press("Tab");
    await expect.poll(() => drive.appFile("categoryRules")).toEqual({
      v: 1,
      customized: true,
      rules: [{ keyword: "wolt delivery", category: "Needs" }, { keyword: "lidl", category: "Needs" }],
    });
  });

  test("rules: a keyword can only have one rule", async ({ page }) => {
    await open(page, "?tab=rules");
    await field(page, "Word in the name").fill("lidl");
    await page.getByRole("button", { name: "Add rule" }).click();
    await expect(page.getByText("There’s already a rule for this word.")).toBeVisible();
  });

  test("rules: remove several at once", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    // With one rule there's nothing to pick between.
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveCount(0);
    await field(page, "Word in the name").fill("wolt");
    await page.getByRole("button", { name: "Add rule" }).click();
    await expect(page.getByText("2 rules", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("button", { name: "Select all" }).click();
    await page.getByRole("button", { name: "Remove 2" }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText("No rules yet")).toBeVisible();
    await expect.poll(() => drive.appFile<{ rules: unknown[] }>("categoryRules").rules).toEqual([]);

    await page.getByRole("listitem").filter({ hasText: "Removed 2 rules" }).getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("2 rules", { exact: true })).toBeVisible();
    await expect.poll(() => drive.appFile<{ rules: unknown[] }>("categoryRules").rules).toEqual([
      { keyword: "wolt", category: "Wants" }, { keyword: "lidl", category: "Needs" },
    ]);
  });

  test("rules: remove only the ticked rules a filter shows, and say how many", async ({ page, drive }) => {
    const words = ["aldi", "lidl", "rewe", "netflix", "spotify", "wolt"];
    drive.clear(); // replaces the account set up before each test
    drive.seed({ ...account(), rules: { v: 1, customized: true, rules: words.map((keyword, i) => ({ keyword, category: i < 3 ? "Needs" : "Wants" })) } });
    await open(page, "?tab=rules");
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("button", { name: "Select all" }).click();
    await page.getByRole("combobox", { name: "Filter rules by category" }).selectOption("Needs");
    await expect(page.getByText("3 rules selected")).toBeVisible();
    await page.getByRole("button", { name: "Remove 3" }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["netflix", "spotify", "wolt"]);
  });

  test("rules: a failed save is undone on screen and can be tried again", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    await page.route(/upload\/drive\/v3\/files\/.+uploadType=media/, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await field(page, "Word in the name").fill("wolt");
    await page.getByRole("button", { name: "Add rule" }).click();
    await expect(page.getByText("Couldn't save to Drive. Try again.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit rule wolt" })).toHaveCount(0);
    await expect(page.getByText("1 rule", { exact: true })).toBeVisible();
    // Nothing claims it was added, and the typed word is back, ready to try again.
    await expect(page.getByText("Added a rule for “wolt”")).toHaveCount(0);
    await expect(field(page, "Word in the name")).toHaveValue("wolt");

    await page.unroute(/upload\/drive\/v3\/files\/.+uploadType=media/);
    await page.getByRole("button", { name: "Add rule" }).click();
    await expect(page.getByText("Added a rule for “wolt”")).toBeVisible();
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["wolt", "lidl"]);
  });

  test("rules: the list shows a rule added on another device", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    await expect(page.getByText("1 rule", { exact: true })).toBeVisible();
    drive.changeAppFile<{ rules: object[] }>("categoryRules", (f) => ({ ...f, rules: [{ keyword: "netflix", category: "Wants" }, ...f.rules] }));
    // Coming back to the app re-reads Drive.
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("button", { name: "Edit rule netflix" })).toBeVisible();
    await expect(page.getByText("2 rules", { exact: true })).toBeVisible();
  });

  test("rules: Escape puts the word back; Enter saves it once", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    await page.getByRole("button", { name: "Edit rule lidl" }).click();
    const keyword = page.getByRole("textbox", { name: "Word for the “lidl” rule" });
    await keyword.fill("aldi");
    await keyword.press("Escape");
    await expect(page.getByRole("button", { name: "Edit rule lidl" })).toBeFocused();

    await page.getByRole("button", { name: "Edit rule lidl" }).click();
    await keyword.fill("aldi");
    await keyword.press("Enter");
    await expect(page.getByRole("button", { name: "Edit rule aldi" })).toBeFocused();
    await expect(page.getByText("Renamed “lidl” to “aldi”")).toHaveCount(1);
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["aldi"]);
  });

  test("rules: a new word goes after a longer rule containing it, so it doesn't take over", async ({ page, drive }) => {
    drive.clear(); // replaces the account set up before each test
    drive.seed({ ...account(), rules: { v: 1, customized: true, rules: [{ keyword: "uber eats", category: "Wants" }] } });
    await open(page, "?tab=rules");
    await field(page, "Word in the name").fill("uber");
    await field(page, "Category", { exact: true }).selectOption("Needs");
    await page.getByRole("button", { name: "Add rule" }).click();
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["uber eats", "uber"]);
  });

  test("bills: a bill that fails to save comes back in the form", async ({ page }) => {
    await open(page, "?tab=bills");
    await page.route(/upload\/drive\/v3\/files\/.+uploadType=media/, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await page.getByRole("button", { name: "Add a bill" }).click();
    await field(page, "Name").fill("Gym");
    await field(page, /^Amount/).fill("30");
    await field(page, "Day of month").fill("3");
    await page.getByRole("button", { name: "Add bill" }).click();
    await expect(page.getByText("Couldn't save to Drive. Try again.")).toBeVisible();
    await expect(page.getByText("Added Gym")).toHaveCount(0);
    await expect(field(page, "Name")).toHaveValue("Gym");
    await expect(field(page, /^Amount/)).toHaveValue("30");
  });

  test("rules: a typed rule word that isn't added asks before leaving", async ({ page }) => {
    await open(page, "?tab=rules");
    await field(page, "Word in the name").fill("wolt");
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });

  test("rules: an empty list says so", async ({ page, drive }) => {
    drive.clear(); // replaces the account set up before each test
    drive.seed({ ...account(), rules: { v: 1, customized: true, rules: [] } });
    await open(page, "?tab=rules");
    await expect(page.getByText("No rules yet")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Search rules" })).toHaveCount(0);
  });

  test("rules: undo after removing brings it back", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    await page.getByRole("button", { name: "Remove lidl" }).click();
    await expect(page.getByText("No rules yet")).toBeVisible();
    // Focus moves on to adding a rule rather than being lost.
    await expect(field(page, "Word in the name")).toBeFocused();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("1 rule", { exact: true })).toBeVisible();
    await expect.poll(() => drive.appFile<{ rules: unknown[] }>("categoryRules").rules).toEqual([{ keyword: "lidl", category: "Needs" }]);
  });

  test("links to the Monera folder in Drive", async ({ page }) => {
    await open(page, "?tab=app");
    await expect(page.getByRole("link", { name: "Open my Monera folder in Drive" })).toHaveAttribute(
      "href",
      /^https:\/\/drive\.google\.com\/drive\/folders\/file\d+$/
    );
  });

  test("saving Basics keeps a change another device made meanwhile", async ({ page, drive }) => {
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    // Another device saves a new pay before this one saves.
    drive.changeAppFile<StoredSettings>("settings", (s) => ({ ...s, defaultIncome: 2600 }));
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").paydayOfMonth).toBe(25);
    expect(drive.appFile<StoredSettings>("settings").defaultIncome).toBe(2600);
  });

  test("saving Basics doesn't leave Period with unsaved changes", async ({ page }) => {
    await open(page);
    await field(page, /^Wants %/).fill("20");
    await field(page, /^Savings %/).fill("30");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await page.getByRole("tab", { name: "Period" }).click();
    await expect(page.getByText("Unsaved changes")).toBeHidden();
    // Period has no split of its own, so it shows Basics' as hints.
    await expect(field(page, /^Savings %/).last()).toHaveValue("");
    await expect(field(page, /^Savings %/).last()).toHaveAccessibleDescription("€600.00 Basics: 30%");
    // Nothing unsaved, so leaving doesn't ask.
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("a statement word typed but not added asks before leaving", async ({ page }) => {
    await open(page, "?tab=rules");
    await page.getByRole("textbox", { name: "Add to Your own transfers" }).fill("Alex Tester");
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });

  test("the browser's Back button with unsaved changes asks first", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("complementary").getByRole("link", { name: "Settings" }).click();
    await field(page, "Payday (day of the month)").fill("25");
    await page.goBack();
    const ask = page.getByRole("dialog", { name: "Leave without saving?" });
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(field(page, "Payday (day of the month)")).toHaveValue("25");

    await page.goBack();
    await page.getByRole("dialog", { name: "Leave without saving?" }).getByRole("button", { name: "Leave" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("after switching tabs and saving, Back goes straight back", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("complementary").getByRole("link", { name: "Settings" }).click();
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("tab", { name: "Rules" }).click();
    await page.getByRole("tab", { name: "Basics" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("Back after switching tabs with unsaved changes still asks first", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("complementary").getByRole("link", { name: "Settings" }).click();
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("tab", { name: "Bills" }).click();
    await expect(page).toHaveURL(/tab=bills/);
    await page.goBack();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });

  test("period: unsaved edits cleared because the period moved say so", async ({ page }) => {
    await open(page, "?tab=period");
    await field(page, /^Pay this period/).fill("2500");
    await page.getByRole("tab", { name: "Basics" }).click();
    // A payday on the 20th makes 20 May – 19 Jun the running period.
    await field(page, "Payday (day of the month)").fill("20");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await page.getByRole("tab", { name: "Period" }).click();
    await expect(page.getByText("The pay period changed, so the unsaved changes for the last one were cleared.")).toBeVisible();
    await expect(field(page, /^Pay this period/)).toHaveValue("");
    // New edits replace the note: it was about the old ones.
    await field(page, /^Pay this period/).fill("2400");
    await expect(page.getByText("The pay period changed, so the unsaved changes for the last one were cleared.")).toBeHidden();
  });

  test("after saving, Back goes straight back", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("complementary").getByRole("link", { name: "Settings" }).click();
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("replaying the guide with unsaved changes asks first", async ({ page }) => {
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("tab", { name: "App" }).click();
    await page.getByRole("button", { name: "Replay app guide" }).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });

  test("bills: focus follows editing and removing", async ({ page }) => {
    await open(page, "?tab=bills");
    await page.getByRole("button", { name: "Edit Rent" }).click();
    await expect(field(page, "Name").first()).toBeFocused();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("button", { name: "Edit Rent" })).toBeFocused();
    await page.getByRole("button", { name: "Remove Rent" }).click();
    // No bills left: on to adding one.
    await expect(field(page, "Name", { exact: true })).toBeFocused();
  });

  test("bills: a half-filled bill asks before leaving", async ({ page }) => {
    await open(page, "?tab=bills");
    await page.getByRole("button", { name: "Add a bill" }).click();
    await field(page, "Name").fill("Gym");
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });

  test("period: switching period with only Basics edits doesn't ask, and keeps them", async ({ page }) => {
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("tab", { name: "Period" }).click();
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeHidden();
    await expect(page.getByRole("heading", { name: /May 2026/ })).toBeVisible();
    await page.getByRole("tab", { name: "Basics" }).click();
    await expect(field(page, "Payday (day of the month)")).toHaveValue("25");
  });

  test("period: switching period with unsaved Period edits asks first", async ({ page }) => {
    await open(page);
    await page.getByRole("tab", { name: "Period" }).click();
    await field(page, /^Pay this period/).fill("2500");
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });

  test("period: changing only the split keeps the period's own pay, and an empty pay stays empty", async ({ page, drive }) => {
    drive.clear(); // replaces the account set up before each test
    drive.seed(account({ settings: { monthlyBudgets: { "2026-06": { month: "2026-06", income: 2500 } as never } } }));
    await open(page, "?tab=period");
    await expect(field(page, /^Pay this period/)).toHaveValue("2500.00");
    await field(page, /^Needs %/).last().fill("60");
    await field(page, /^Wants %/).last().fill("20");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => drive.appFile<{ monthlyBudgets: Record<string, object> }>("settings").monthlyBudgets["2026-06"]).toEqual(
      expect.objectContaining({ income: 2500, budgetRule: expect.objectContaining({ needs: 60, wants: 20 }) })
    );

    await field(page, /^Pay this period/).fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => drive.appFile<{ monthlyBudgets: Record<string, { income: number }> }>("settings").monthlyBudgets["2026-06"].income).toBe(0);
    await expect(field(page, /^Pay this period/)).toHaveValue("");
  });

  test("leaving through a link after choosing Leave needs one Back to return", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("complementary").getByRole("link", { name: "Settings" }).click();
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("complementary").getByRole("link", { name: "Transactions" }).click();
    await page.getByRole("dialog", { name: "Leave without saving?" }).getByRole("button", { name: "Leave" }).click();
    await expect(page).toHaveURL(/\/transactions/);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings/);
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("bills: a bill that can't be added says why", async ({ page }) => {
    await open(page, "?tab=bills");
    await page.getByRole("button", { name: "Add a bill" }).click();
    await page.getByRole("button", { name: "Add bill" }).click();
    await expect(page.getByText("Enter a name.")).toBeVisible();
    await expect(page.getByText("Enter an amount above 0, like 45 or 45.50.")).toBeVisible();
    await expect(page.getByText("Enter a day from 1 to 31.")).toBeVisible();
  });

  test("rules: renaming to a word another rule has is refused", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    await field(page, "Word in the name").fill("wolt");
    await page.getByRole("button", { name: "Add rule" }).click();
    await expect(page.getByText("2 rules", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Edit rule wolt" }).click();
    const keyword = page.getByRole("textbox", { name: "Word for the “wolt” rule" });
    await keyword.fill("LIDL");
    await keyword.press("Enter");
    await expect(page.getByText("There’s already a rule for that word, so the rename was undone.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit rule wolt" })).toBeFocused();
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["wolt", "lidl"]);
  });

  test("replaying the guide after choosing Leave needs one Back to return", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("complementary").getByRole("link", { name: "Settings" }).click();
    await field(page, "Payday (day of the month)").fill("25");
    await page.getByRole("tab", { name: "App" }).click();
    await page.getByRole("button", { name: "Replay app guide" }).click();
    await page.getByRole("dialog", { name: "Leave without saving?" }).getByRole("button", { name: "Leave" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings/);
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("signing out with unsaved changes asks first", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    // The account row with Sign out sits at the top of Settings on phones.
    await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).click();
    const ask = page.getByRole("dialog", { name: "Leave without saving?" });
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(field(page, "Payday (day of the month)")).toHaveValue("25");
  });

  test("the sidebar's Sign out asks first too, and Leave signs out", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    await field(page, "Payday (day of the month)").fill("25");
    const sidebarSignOut = page.getByRole("complementary").getByRole("button", { name: "Sign out" });
    await sidebarSignOut.click();
    const ask = page.getByRole("dialog", { name: "Leave without saving?" });
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(field(page, "Payday (day of the month)")).toHaveValue("25");

    await sidebarSignOut.click();
    await ask.getByRole("button", { name: "Leave" }).click();
    await expect(page).not.toHaveURL(/\/settings/);
  });

  test("rules: a rename that fails to save comes back to try again", async ({ page, drive }) => {
    await open(page, "?tab=rules");
    await page.route(/upload\/drive\/v3\/files\/.+uploadType=media/, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await page.getByRole("button", { name: "Edit rule lidl" }).click();
    const keyword = page.getByRole("textbox", { name: "Word for the “lidl” rule" });
    await keyword.fill("aldi");
    await keyword.press("Enter");
    await expect(page.getByText("Couldn't save to Drive. Try again.")).toBeVisible();
    await expect(keyword).toHaveValue("aldi");
    await expect(keyword).toBeFocused();
    await page.unroute(/upload\/drive\/v3\/files\/.+uploadType=media/);
    await keyword.press("Enter");
    await expect.poll(() => drive.appFile<{ rules: { keyword: string }[] }>("categoryRules").rules.map((r) => r.keyword)).toEqual(["aldi"]);
  });

  test("bills: changing only From period counts as unsaved", async ({ page }) => {
    await open(page, "?tab=bills");
    await page.getByRole("button", { name: "Add a bill" }).click();
    await page.getByText("More options").click();
    await page.getByRole("group", { name: "From period" }).last().getByRole("combobox", { name: "Year" }).selectOption("2025");
    await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });

  test("replaying the guide shows the dashboard tour again", async ({ page, drive }) => {
    await open(page);
    await page.getByRole("tab", { name: "App" }).click();
    await page.getByRole("button", { name: "Replay app guide" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("dialog", { name: "What you can spend" })).toBeVisible();
    expect(drive.appFile<{ tourPages: object }>("settings").tourPages).toEqual({});
  });
});

test("bills: a new bill starts in the pay period running today", async ({ page, drive }) => {
  // Payday on the 25th: on 15 June the running period is the one that started 25 May.
  drive.seed(account({ settings: { paydayOfMonth: 25 } }));
  await open(page, "?tab=bills");
  // The form opens on demand once there are bills; the dates sit under More options.
  await page.getByRole("button", { name: "Add a bill" }).click();
  await page.getByText("More options").click();

  const startPicker = page.getByRole("group", { name: "From period" }).last();
  await expect(startPicker.getByRole("combobox", { name: "Month" })).toHaveValue("05");
  await expect(startPicker.getByRole("combobox", { name: "Year" })).toHaveValue("2026");

  await field(page, "Name").fill("Gym");
  await field(page, /^Amount/).fill("30");
  await field(page, "Day of month").fill("3");
  await page.getByRole("button", { name: "Add bill" }).click();
  await expect(page.getByText("On the 3rd · Needs · from May 2026")).toBeVisible();
  await expect.poll(() => drive.appFile<StoredSettings>("settings").recurringPayments.find((b) => b.name === "Gym")).toEqual(
    expect.objectContaining({ amount: 30, dayOfMonth: 3, startMonth: "2026-05" })
  );
});

test("signing out returns to sign-in and ends the session", async ({ page, drive }) => {
  drive.seed(account());
  await page.goto("/dashboard");
  await page.getByRole("complementary").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});

test("Appearance: Dark applies straight away and is kept on this device", async ({ page, drive }) => {
  drive.seed(account());
  await page.goto("/settings?tab=app");
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
