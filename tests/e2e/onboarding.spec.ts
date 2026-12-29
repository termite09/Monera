import { test, expect, alerts } from "./support/fixtures";
import type { Page } from "./support/fixtures";
import { STATEMENT_CSV } from "./support/data";

/** From the pay step, past "Which of these are Needs?" with nothing ticked, to the split. */
async function continueToSplit(page: Page) {
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Which of these are Needs?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
}

type StoredSettings = {
  onboarded: boolean;
  paydayOfMonth: number;
  defaultIncome: number;
  defaultBudgetRule: { needs: number; wants: number; savings: number };
};

test.describe("first run", () => {
  test.beforeEach(async ({ page }) => {
    // An empty Drive: the app creates its folder, then asks the setup questions.
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "When do you get paid?" })).toBeVisible();
  });

  test("creates the Monera folder in the user's Drive", async ({ drive }) => {
    expect(drive.folders().sort()).toEqual(["Monera", "app-data", "revolut-exports"]);
    expect(drive.appFile<StoredSettings>("settings").onboarded).toBe(false);
  });

  test("hides the navigation until setup is done", async ({ page }) => {
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  });

  test("walks through payday, a first statement, its pay, the Needs and the split", async ({ page, drive }) => {
    await expect(page.getByText("Step 1 of 5")).toBeVisible();
    const next = page.getByRole("button", { name: "Continue" });
    await expect(next).toBeDisabled();
    await page.getByLabel("Day of the month").fill("40");
    await expect(page.getByText("Enter a day between 1 and 31.")).toBeVisible();
    await page.getByLabel("Day of the month").fill("25");
    await expect(page.getByText("Your pay periods will start on the 25th.")).toBeVisible();
    await next.click();

    // The statement comes second, with how to export it already showing.
    await expect(page.getByRole("heading", { name: "Add your first statement" })).toBeVisible();
    await expect(page.getByText("Open the Revolut app and go to the account you want.")).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({ name: "revolut.csv", mimeType: "text/csv", buffer: Buffer.from(STATEMENT_CSV) });
    // A check before anything is saved, like the Statements page.
    await expect(page.getByText(/^Found 12 transactions, /)).toBeVisible();
    expect(drive.statements()).toEqual([]);
    await page.getByRole("button", { name: "Add to Monera" }).click();

    // Straight on to pay, asked about the deposit it found rather than from scratch.
    await expect(page.getByText("Added 12 transactions.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeVisible();
    await expect(page.getByText("We found €2,000.00 from Salary ACME Ltd on 1 Jun.")).toBeVisible();
    await expect(next).toBeDisabled();
    await page.getByLabel("Yes, that's my pay").check();
    await next.click();

    // The places most was spent, biggest first, none ticked.
    await expect(page.getByRole("heading", { name: "Which of these are Needs?" })).toBeVisible();
    await expect(page.getByText("Step 4 of 5")).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(4);
    await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await expect(page.getByRole("checkbox").first()).toHaveAccessibleName("Zara €100.00");
    await page.getByRole("checkbox", { name: "Lidl €90.00" }).check();
    // Nothing is saved until setup finishes, and the tick survives going back.
    expect(drive.appFile("categoryRules")).toEqual([]);
    await next.click();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("checkbox", { name: "Lidl €90.00" })).toBeChecked();
    await next.click();

    await expect(page.getByRole("heading", { name: "How would you like to split your pay?" })).toBeVisible();
    await expect(page.getByText("Adds up to 100% of your €2,000.00 pay")).toBeVisible();
    await expect(page.getByText("€1,000.00")).toBeVisible(); // 50% Needs
    const done = page.getByRole("button", { name: "Go to my dashboard" });
    await page.getByLabel("Wants").fill("40");
    await expect(page.getByText("Adds up to 110%. It needs to be 100%.")).toBeVisible();
    await expect(done).toBeDisabled();
    await page.getByLabel("Wants").fill("30");
    await done.click();

    await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    // Pay was confirmed during setup, so the dashboard doesn't ask again.
    await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeHidden();
    // The first dashboard already has the two budgets right: groceries in Needs, the rest in Wants.
    await expect(page.getByRole("button", { name: /^Needs: .*€950\.00 left/ })).toBeVisible();
    expect(drive.appFile<{ rules: object[] }>("categoryRules").rules).toEqual([{ keyword: "lidl", category: "Needs", spendingOnly: true }]);
    // Tours wait for the next visit, so the first look isn't covered.
    await expect(page.getByRole("dialog")).toBeHidden();

    await expect.poll(() => drive.appFile<StoredSettings>("settings").onboarded).toBe(true);
    const settings = drive.appFile<StoredSettings & { salaryKeywords: string[] }>("settings");
    expect(settings).toMatchObject({
      onboarded: true,
      paydayOfMonth: 25,
      defaultIncome: 2000,
      defaultBudgetRule: { needs: 50, wants: 30, savings: 20 },
    });
    expect(settings.salaryKeywords).toContain("salary acme ltd");
    // New users start with friends' money coming off spending.
    expect(settings).toMatchObject({ repaymentsReduceSpending: true });
    expect(drive.statements().map((s) => s.name)).toEqual(["revolut.csv"]);
  });

  test("when the deposit found isn't their pay, they type it instead", async ({ page, drive }) => {
    await page.getByLabel("Day of the month").fill("25");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: "revolut.csv", mimeType: "text/csv", buffer: Buffer.from(STATEMENT_CSV) });
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await page.getByLabel("No, I'll enter my pay").check();
    await page.getByLabel("Pay per period").fill("2400");
    await continueToSplit(page);
    await expect(page.getByText("Adds up to 100% of your €2,400.00 pay")).toBeVisible();
    await page.getByRole("button", { name: "Go to my dashboard" }).click();
    await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").defaultIncome).toBe(2400);
    // The "No" is remembered: the dashboard doesn't take that deposit for pay or ask again.
    await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeHidden();
    expect(drive.appFile<{ notPayIds?: string[] }>("settings").notPayIds).toHaveLength(1);
    expect(drive.appFile<{ salaryKeywords: string[] }>("settings").salaryKeywords).not.toContain("salary acme ltd");
  });

  test("a deposit declined at setup isn't counted as early pay just before payday", async ({ page }) => {
    // Payday the 3rd: the €2,000 on 1 Jun lands two days early, where real pay would count from the 3rd.
    await page.getByLabel("Day of the month").fill("3");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: "revolut.csv", mimeType: "text/csv", buffer: Buffer.from(STATEMENT_CSV) });
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await page.getByLabel("No, I'll enter my pay").check();
    await page.getByLabel("Pay per period").fill("2400");
    await continueToSplit(page);
    await page.getByRole("button", { name: "Go to my dashboard" }).click();
    const income = page.getByRole("button", { name: /^Income/ });
    await expect(income).toBeVisible();
    // Not the declined €2,000 moved in as pay, alone or on top of the €2,400 typed.
    await expect(income).not.toHaveAccessibleName(/2,000\.00|4,400\.00/);
  });

  test("offers to move payday to the day pay arrived, and confirms it", async ({ page, drive }) => {
    await page.getByLabel("Day of the month").fill("25");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: "revolut.csv", mimeType: "text/csv", buffer: Buffer.from(STATEMENT_CSV) });
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await page.getByLabel("Yes, that's my pay").check();
    await expect(page.getByText("This arrived on the 1st.")).toBeVisible();
    await page.getByRole("button", { name: "Make the 1st your payday" }).click();
    const confirmed = page.getByRole("status").filter({ hasText: "Payday changed to the 1st." });
    await expect(confirmed).toBeVisible();
    await expect(confirmed).toBeFocused();
    await continueToSplit(page);
    await page.getByRole("button", { name: "Go to my dashboard" }).click();
    await expect.poll(() => drive.appFile<StoredSettings>("settings").paydayOfMonth).toBe(1);
  });

  test("pay a couple of days before payday, as at a month end, needs no new payday", async ({ page }) => {
    // Pay on 1 Jun, payday the 3rd: early pay, not a different payday.
    await page.getByLabel("Day of the month").fill("3");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: "revolut.csv", mimeType: "text/csv", buffer: Buffer.from(STATEMENT_CSV) });
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await page.getByLabel("Yes, that's my pay").check();
    await expect(page.getByRole("button", { name: /your payday$/ })).toHaveCount(0);
  });

  test("keeps the chosen file when saving it fails, so it can be tried again", async ({ page, drive }) => {
    const upload = /upload\/drive\/v3\/files\?.*uploadType=multipart/;
    await page.route(upload, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await page.getByLabel("Day of the month").fill("1");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: "revolut.csv", mimeType: "text/csv", buffer: Buffer.from(STATEMENT_CSV) });
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await expect(alerts(page)).toHaveText("Google Drive couldn't save this just now. Please try again.");
    await expect(page.getByText(/^Found 12 transactions/)).toBeVisible();
    expect(drive.statements()).toEqual([]);

    await page.unroute(upload);
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await expect(page.getByText("Added 12 transactions.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeVisible();
  });

  test("a first statement from an earlier month shows that month, not an empty dashboard", async ({ page }) => {
    await page.getByLabel("Day of the month").fill("1");
    await page.getByRole("button", { name: "Continue" }).click();
    const mayOnly = STATEMENT_CSV.split("\n").filter((line) => !line.includes("2026-06")).join("\n");
    await page.locator('input[type="file"]').setInputFiles({ name: "may.csv", mimeType: "text/csv", buffer: Buffer.from(mayOnly) });
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await page.getByLabel("Yes, that's my pay").check();
    await continueToSplit(page);
    await page.getByRole("button", { name: "Go to my dashboard" }).click();
    await expect(page.getByText("Past pay period · ended Sunday 31 May")).toBeVisible();
  });

  test("choosing another file at the check saves nothing", async ({ page, drive }) => {
    await page.getByLabel("Day of the month").fill("1");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: "wrong.csv", mimeType: "text/csv", buffer: Buffer.from(STATEMENT_CSV) });
    await expect(page.getByText(/^Found 12 transactions/)).toBeVisible();
    // Skipping would drop the chosen file, so it waits for an answer to the check.
    await expect(page.getByRole("button", { name: "I'll add one later" })).toBeHidden();
    // It opens the file picker straight away; closing it leaves the start of the step.
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Choose another" }).click();
    await chooser;
    await expect(page.getByRole("button", { name: "I'll add one later" })).toBeVisible();
    await expect(page.getByText(/^Found /)).toBeHidden();
    await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
    expect(drive.statements()).toEqual([]);
  });

  test("can go back a step", async ({ page }) => {
    await page.getByLabel("Day of the month").fill("10");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByLabel("Day of the month")).toHaveValue("10");
  });

  test("can skip the statement and add one later", async ({ page }) => {
    await page.getByLabel("Day of the month").fill("1");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "I'll add one later" }).click();
    // No statement, so pay is asked for directly.
    await expect(page.getByRole("heading", { name: "How much do you get paid?" })).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    // And nothing to sort, so that step is left out.
    await expect(page.getByRole("heading", { name: "How would you like to split your pay?" })).toBeVisible();
    await expect(page.getByText("Step 4 of 4")).toBeVisible();
    await page.getByRole("button", { name: "Go to my dashboard" }).click();
    // The dashboard says what a statement unlocks and how to get one.
    await expect(page.getByRole("heading", { name: "Add your first statement" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Add your statement" })).toBeVisible();
    await expect(page.getByText("How do I export from Revolut?")).toBeVisible();
  });
});

test("setup finds pay sent to Revolut from another bank", async ({ page }) => {
  // Revolut calls it a top-up, named "Payment from …".
  const csv = STATEMENT_CSV.replaceAll(/Transfer,Current,(.*?),Salary ACME Ltd/g, "Topup,Current,$1,Payment from ACME Ltd");
  await page.goto("/dashboard");
  await page.getByLabel("Day of the month").fill("1");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "revolut.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Add to Monera" }).click();
  await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeVisible();
  await expect(page.getByText("We found €2,000.00 from ACME Ltd on 1 Jun.")).toBeVisible();
});
