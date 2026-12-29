import { test, expect, type Page } from "./support/fixtures";
import { account, revolutCsv, STATEMENT_CSV } from "./support/data";
import { TEST_USER } from "./support/session";

test.describe("dashboard", () => {
  test.beforeEach(async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible();
  });

  test("answers what's safe to spend before payday", async ({ page }) => {
    await expect(page.getByText("Today · Monday 15 June")).toBeVisible();
    // Safe to spend leaves the €400 still to save out: 1,012.01 − 400 = 612.01, and 612.01 ÷ 16 days = 38.25.
    await expect(page.getByRole("button", { name: "Safe to spend: €612.01. Show details" })).toBeVisible();
    // The card keeps to the figure, with all that's left under it; the rest is in its details.
    await expect(page.getByText("Total left €1,812.01", { exact: true })).toBeVisible();
    await expect(page.getByText(/a day until/)).toHaveCount(0);
    await page.getByRole("button", { name: /^Safe to spend: / }).click();
    await expect(page.getByText("About €38.25 a day until 1 Jul.")).toBeVisible();
    // The export's last row is a top-up on 14 Jun, so it reaches that day.
  });

  test("the sidebar shows who is signed in, by name only", async ({ page }) => {
    const sidebar = page.locator("aside");
    await expect(sidebar.getByText(TEST_USER.name)).toBeVisible();
    await expect(sidebar.getByText(TEST_USER.email)).toHaveCount(0);
  });

  test("shows income, spending and savings for the pay period", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Income: +€2,000.00. Show details" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Spent: €187.99. Show details" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Saved: €0.00. Show details" })).toBeVisible();
  });

  test("budget circles show what's left in each budget after bills due", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Needs: €150.00 left of €1,000.00, after €800.00 in bills due. Show transactions" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Wants: €462.01 left of €600.00. Show transactions" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Savings: €0.00 saved of a €400.00 target, €400.00 still to save. Show transactions" })).toBeVisible();
    // Needs left + Wants left = Safe to spend: 150 + 462.01 = 612.01. The ticks say what they are and when.
    await expect(page.getByText("€800.00 due 20 Jun", { exact: true })).toBeVisible();
  });

  test("lists the bills still to come", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Upcoming bills" })).toBeVisible();
    await expect(page.getByText("€800.00 due by payday, 1 Jul")).toBeVisible();
    await expect(page.getByText("Regular bill")).toBeVisible();
    await expect(page.getByText("Sat 20 Jun")).toBeVisible();
  });

  test("explains safe to spend from what's left, with the rest folded", async ({ page }) => {
    await page.getByRole("button", { name: /^Safe to spend: / }).click();
    const sheet = page.getByRole("dialog", { name: "Safe to spend" });
    const total = sheet.getByRole("button", { name: /^Total left/ });
    // Two things come off the total the card shows, and the result matches the card.
    await expect(total).toContainText("€1,812.01");
    await expect(sheet).toContainText("Bills to come− €800.00Set aside to save− €400.00Safe to spend€612.01");
    await expect(sheet.getByText("Spent", { exact: true })).toBeHidden();
    // How that total was reached.
    await total.click();
    await expect(total).toHaveAttribute("aria-expanded", "true");
    await expect(sheet.getByText("Pay", { exact: true })).toBeVisible();
    await expect(sheet.getByText("− €187.99")).toBeVisible();
    await expect(sheet.getByText("Statement up to 14 Jun.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test("opens the transactions behind each figure", async ({ page }) => {
    await page.getByRole("button", { name: /^Income: / }).click();
    const income = page.getByRole("dialog", { name: "Income this period" });
    await expect(income.getByText("Salary ACME Ltd")).toBeVisible();
    await expect(income.getByText("Pay", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /^Wants: / }).click();
    const expenses = page.getByRole("dialog", { name: "Spent this period" });
    await expect(expenses.getByText("Zara")).toBeVisible();
    await expect(expenses.getByText("Wolt")).toBeVisible();
    await expect(expenses.getByText("Lidl")).toBeHidden(); // Needs stays collapsed
    await page.keyboard.press("Escape");
  });

  test("shows spending by weekday, with bills left out, and what was bought", async ({ page }) => {
    // Opens on the whole pay period. Friday is top only because of one payment (Zara),
    // so the card says that instead of calling it a habit.
    await expect(page.getByText("One payment makes Friday the top day: €100.00 on 12 Jun. Bills left out.", { exact: true })).toBeVisible();
    await expect(page.getByText(/cost you the most/)).toHaveCount(0);
    await expect(page.getByText("Your statement ends 14 Jun.")).toHaveCount(0);

    // Netflix (a regular monthly charge) is left out: Friday is Zara's €100 only.
    await page.getByRole("button", { name: "Friday: €100.00 spent. Show transactions" }).click();
    const sheet = page.getByRole("dialog", { name: "Fri spending" });
    await expect(sheet.getByText("Zara")).toBeVisible();
    await expect(sheet.getByText("Netflix")).toHaveCount(0);
    await expect(sheet.getByText("Net spent")).toBeVisible();
  });

  test("a week after the statement ends says nothing is imported yet, not no spending", async ({ page }) => {
    await expect(page.getByRole("radio", { name: "Month" })).toHaveCount(0);
    await page.getByRole("radio", { name: "Week" }).click();
    await expect(page.getByText("Nothing imported for these days yet")).toBeVisible();
    await expect(page.getByText("No spending this week")).toHaveCount(0);
  });

  test("the Needs circle counts rent still due, and says under it when it's due", async ({ page }) => {
    await expect(page.getByRole("button", { name: /^Needs: €150\.00 left of €1,000\.00, after €800\.00 in bills due/ })).toBeVisible();
    await expect(page.getByText("€800.00 due 20 Jun", { exact: true })).toHaveCount(1);
    await page.getByRole("button", { name: /^Needs: / }).click();
    await expect(page.getByRole("dialog").getByText("€800.00 more due before payday")).toBeVisible();
  });

  test("past pay periods show what was left instead", async ({ page }) => {
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByText("Past pay period · ended Sunday 31 May")).toBeVisible();
    // May: 2000 in, 72.99 spent, 800 rent → 1,127.01 left.
    await expect(page.getByRole("button", { name: "Left this period: €1,127.01. Show details" })).toBeVisible();
    await expect(page.getByText("This pay period has ended.")).toBeVisible();
    // A savings target missed in a period that's over is "short", not still "to target".
    await expect(page.getByRole("button", { name: "Savings: €0.00 saved of a €400.00 target, €400.00 short. Show transactions" })).toBeVisible();
    await expect(page.getByText("short", { exact: true })).toBeVisible();
  });

  test("future pay periods say they haven't started", async ({ page }) => {
    await page.getByRole("button", { name: "Next pay period" }).click();
    await expect(page.getByText("Upcoming pay period · starts Wednesday 1 July")).toBeVisible();
    // The plan: expected pay − €812.99 in bills (rent, and Netflix expected on 5 Jul) − €400 kept for savings.
    // A plain tile, not a button that opens nothing.
    await expect(page.getByRole("group", { name: "Planned to spend: €787.01" })).toBeVisible();
    await expect(page.getByText("Your pay, minus €812.99 in bills and €400.00 kept for savings.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Planned to spend/ })).toHaveCount(0);
    // Nothing has happened yet: dashes, not €0.00, and the circles show the budget.
    await expect(page.getByRole("button", { name: "Spent. Show details" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Saved. Show details" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Needs: €1,000.00 budget. Show transactions" })).toBeVisible();
    // Its bills and expected subscriptions are listed, by the same rule as the running period.
    await expect(page.getByText("€812.99 due this pay period")).toBeVisible();
    await expect(page.getByText("Netflix")).toBeVisible();
    await page.getByRole("button", { name: "Spent. Show details" }).click();
    await expect(page.getByRole("dialog").getByText("This pay period hasn't started yet")).toBeAttached();
    await expect(page.getByRole("dialog").getByText("€800.00 due this period")).toBeVisible();
  });

  test("a past period the statement only partly covers says so", async ({ page }) => {
    // The statement starts on 5 March, so March is missing its first days.
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByText("Past pay period · ended Tuesday 31 March")).toBeVisible();
    await expect(page.getByText("Statement covers only 5 Mar – 31 Mar")).toBeVisible();
    // A fully covered past period has no such note.
    await page.getByRole("button", { name: "Next pay period" }).click();
    await expect(page.getByText(/Statement covers only/)).toHaveCount(0);
  });
});

test.describe("dashboard states", () => {
  test("opens on today's period even when the latest statement ends before it", async ({ page, drive }) => {
    const data = account();
    drive.seed({ ...data, statements: [{ name: "old.csv", csv: data.statements[0].csv.split("\n").filter((l) => !l.includes("2026-06")).join("\n") }] });
    await page.goto("/dashboard");
    // The statement ends 10 May: today's period asks for its statement and says where the data stops.
    await expect(page.getByText("Today · Monday 15 June")).toBeVisible();
    await expect(page.getByText(/Add this pay period's statement to see what's safe to spend/)).toBeVisible();
    await expect(page.getByText("Your latest statement ends 10 May.")).toBeVisible();
    // With no statement, Spent's panel shows a dash like its card, not €0.00.
    await page.getByRole("button", { name: "Spent. Show details" }).click();
    await expect(page.getByRole("dialog").getByText("No statement for this period yet")).toBeAttached();
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "Add this period's statement" }).click();
    await expect(page).toHaveURL(/\/upload$/);
  });

  test("an old statement says spending since isn't counted yet", async ({ page, drive }) => {
    const data = account();
    // The statement stops on 5 June; today is 15 June.
    const early = data.statements[0].csv.split("\n").filter((l) => !/2026-06-(1\d|0[6-9])/.test(l)).join("\n");
    drive.seed({ ...data, statements: [{ name: "early.csv", csv: early }] });
    await page.goto("/dashboard");
    await expect(page.getByText("Spending after 5 Jun isn't counted yet: add a newer statement.")).toBeVisible();
  });

  test("a past period with no statement shows a dash, not invented figures", async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/dashboard");
    // The statement starts in March: February has none.
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByText("No statement covers this pay period, so there's nothing to add up.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Income. Show details" })).toBeVisible();

    // Each panel shows the same dash as its card, with no pay still "expected" for a period that ended.
    await page.getByRole("button", { name: "Income. Show details" }).click();
    const income = page.getByRole("dialog", { name: "Income this period" });
    await expect(income.getByText("No statement for this period yet")).toBeAttached();
    await expect(income.getByText("Pay", { exact: true })).toHaveCount(0);
    await expect(income.getByText("No statement covers this pay period.")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Spent. Show details" }).click();
    const spent = page.getByRole("dialog", { name: "Spent this period" });
    await expect(spent.getByText("No statement for this period yet")).toBeAttached();
    await expect(spent.getByText("€0.00")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Saved. Show details" }).click();
    const saved = page.getByRole("dialog", { name: "Savings this period" });
    await expect(saved.getByText("No statement for this period yet")).toBeAttached();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("button", { name: "Needs: €1,000.00 budget, no statement yet. Show transactions" })).toBeVisible();
  });

  test("an account with no data is guided to import", async ({ page, drive }) => {
    const data = account({ settings: { recurringPayments: [] } });
    drive.seed({ ...data, statements: [] });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Add your first statement" })).toBeVisible();
    await page.getByRole("link", { name: "Add your statement" }).click();
    await expect(page).toHaveURL(/\/upload$/);
  });

  test("asks to confirm a deposit taken as pay, and remembers the answer", async ({ page, drive }) => {
    drive.seed(account({ settings: { salaryKeywords: [] } }));
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeVisible();
    await page.getByRole("button", { name: "Yes, that's my pay" }).click();
    await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeHidden();
    await expect.poll(() => drive.appFile<{ salaryKeywords: string[] }>("settings").salaryKeywords).toEqual(["salary acme ltd"]);
  });

  test("shows the guided tour once, and remembers it was seen", async ({ page, drive }) => {
    drive.seed(account({ settings: { tourPages: {} } }));
    await page.goto("/dashboard");
    const tour = page.getByRole("dialog", { name: "What you can spend" });
    await expect(tour).toBeVisible();
    await tour.getByRole("button", { name: "Next" }).click();
    await page.getByRole("dialog", { name: "Your budget at a glance" }).getByRole("button", { name: "Next" }).click();
    await page.getByRole("dialog", { name: "When you spend" }).getByRole("button", { name: "Got it" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect.poll(() => drive.appFile<{ tourPages: Record<string, boolean> }>("settings").tourPages.dashboard).toBe(true);
  });
});

test("a savings transfer still due counts on the Savings circle, so the circles add up to Safe to spend", async ({ page, drive }) => {
  const rent = { id: "rent", name: "Rent", amount: 800, dayOfMonth: 20, category: "Needs" as const };
  const plan = { id: "plan", name: "Savings plan", amount: 300, dayOfMonth: 25, category: "Savings" as const };
  drive.seed(account({ settings: { recurringPayments: [rent, plan] } }));
  await page.goto("/dashboard");
  // 2000 − 187.99 spent − 800 rent − 300 to savings − 100 still to save = 612.01 = Needs 150 + Wants 462.01.
  await expect(page.getByRole("button", { name: "Safe to spend: €612.01. Show details" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Needs: €150.00 left of €1,000.00, after €800.00 in bills due. Show transactions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Wants: €462.01 left of €600.00. Show transactions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Savings: €0.00 saved of a €400.00 target, €100.00 still to save, €300.00 more due. Show transactions" })).toBeVisible();
  // One "still to save" figure everywhere: €400 target − €300 due = €100.
  await expect(page.getByRole("button", { name: /^Savings: / }).getByText("€100.00")).toBeVisible();
  await expect(page.getByText("Regular bill · Savings")).toBeVisible();
  await page.getByRole("button", { name: /^Safe to spend: / }).click();
  await expect(page.getByRole("dialog").getByText("− €100.00")).toBeVisible();
  await expect(page.getByText("About €38.25 a day until 1 Jul.")).toBeVisible();
});

test("with no pay known, bills still due are listed and nothing shows red", async ({ page, drive }) => {
  const data = account({ settings: { defaultIncome: 0 } });
  // No pay in June's statement, and no top-up.
  const csv = data.statements[0].csv.split("\n").filter((l) => !l.includes("2026-06-01") && !l.includes("Top-up")).join("\n");
  drive.seed({ ...data, statements: [{ name: "no-pay.csv", csv }] });
  await page.goto("/dashboard");
  await expect(page.getByText("Add your pay in Settings to see what's safe to spend before payday.")).toBeVisible();
  await expect(page.getByText("€800.00 due by payday, 1 Jul")).toBeVisible();
  await page.getByRole("button", { name: /^Needs: / }).click();
  await expect(page.getByRole("dialog").getByText("€800.00 more due before payday")).toBeVisible();
  await page.keyboard.press("Escape");
  // The tile takes you to where pay is entered.
  await page.getByRole("button", { name: "Safe to spend. Add your pay" }).click();
  await expect(page).toHaveURL(/\/settings\?tab=basics$/);
});

test("with no pay entered, a deposit is only a guess until confirmed", async ({ page, drive }) => {
  drive.seed(account({ settings: { defaultIncome: 0, salaryKeywords: [] } }));
  await page.goto("/dashboard");
  // No figure from a guess, and no red: just the question.
  await expect(page.getByRole("button", { name: "Safe to spend. Add your pay" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Is this your pay?" })).toBeVisible();
  await expect(page.getByText(/Say yes to count it as your pay/)).toBeVisible();
  await page.getByRole("button", { name: "Yes, that's my pay" }).click();
  await expect(page.getByRole("button", { name: "Safe to spend: €612.01. Show details" })).toBeVisible();
});

test("leaves out transactions in another currency, and says so", async ({ page, drive }) => {
  const seeded = account();
  // A GBP account's statement next to the EUR one: its amounts can't be added to euros.
  seeded.statements.push({ name: "revolut-gbp.csv", csv: revolutCsv([["Card Payment", "2026-06-11", "Pret", -8.5]]).replaceAll(",EUR,", ",GBP,") });
  drive.seed(seeded);
  await page.goto("/dashboard");
  await expect(page.getByText("1 transaction in GBP isn't counted. Monera counts only EUR, your main currency.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Spent: €187.99. Show details" })).toBeVisible();
});

test("a bill that tips a budget over is shown as due, not as spent", async ({ page, drive }) => {
  // Needs 40% of €2,000 = €800: €50 spent plus €800 rent still to pay is €50 over.
  drive.seed(account({ settings: { defaultBudgetRule: { needs: 40, wants: 40, savings: 20 } } }));
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Needs: €50.00 over a €800.00 budget, after €800.00 in bills due. Show transactions" })).toBeVisible();
  await expect(page.getByText("over after bills")).toBeVisible();
});

test.describe("missing statements", () => {
  const H = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
  // Ends with €1,950.00 on 2 Jun; the next one starts from €1,825.00 on 10 Jun, so money moved in between.
  const early = [H,
    "Transfer,Current,2026-06-01 08:00:00,2026-06-01 08:00:01,Salary ACME Ltd,2000.00,0.00,EUR,COMPLETED,2000.00",
    "Card Payment,Current,2026-06-02 09:00:00,2026-06-02 09:05:00,Lidl,-50.00,0.00,EUR,COMPLETED,1950.00",
  ].join("\n");
  const late = [H,
    "Card Payment,Current,2026-06-10 09:00:00,2026-06-10 09:05:00,Wolt,-25.00,0.00,EUR,COMPLETED,1800.00",
    "Card Payment,Current,2026-06-12 09:00:00,2026-06-12 09:05:00,Zara,-100.00,0.00,EUR,COMPLETED,1700.00",
  ].join("\n");

  test("a gap where money moved is named on the dashboard and the Statements page", async ({ page, drive }) => {
    drive.seed({ ...account(), statements: [{ name: "early.csv", csv: early }, { name: "late.csv", csv: late }] });
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Missing statement" })).toContainText("Missing 3 Jun – 9 Jun:");
    await page.getByRole("link", { name: "Add a statement" }).click();
    await expect(page).toHaveURL(/\/upload$/);
    await expect(page.getByRole("heading", { name: "Missing 3 Jun – 9 Jun" })).toBeVisible();
  });

  test("statements that cover everything say so, and the dashboard shows no warning", async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/upload");
    await expect(page.getByText("Up to date: 5 Mar – 14 Jun 2026, no gaps.")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible();
    await expect(page.getByRole("region", { name: "Missing statement" })).toHaveCount(0);
  });
});

test("says how much moved to other currencies, without counting it", async ({ page, drive }) => {
  const exchange = revolutCsv([["Exchange", "2026-06-08", "Exchanged to GBP", -400]]).split("\n").slice(1).join("\n");
  drive.seed({ ...account(), statements: [{ name: "revolut-2026-06.csv", csv: `${STATEMENT_CSV}\n${exchange}` }] });
  await page.goto("/dashboard");
  await expect(page.getByText("€400.00 moved to other currencies this pay period isn't counted.")).toBeVisible();
  // Safe to spend is unchanged: the exchange is neither spending nor income.
  await expect(page.getByRole("button", { name: "Safe to spend: €612.01. Show details" })).toBeVisible();
});

test("extra money is on top: it's in what's left, and changes no budget", async ({ page, drive }) => {
  const gift = "Transfer,Current,2026-06-08 09:00:00,2026-06-08 09:00:01,Transfer from Maria,100.00,0.00,EUR,COMPLETED,0.00";
  drive.seed({ ...account(), statements: [{ name: "june.csv", csv: `${STATEMENT_CSV}\n${gift}` }] });
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Safe to spend: €712.01. Show details" })).toBeVisible();
  await expect(page.getByText("Total left €1,912.01", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Needs: €150\.00 left of €1,000\.00/ })).toBeVisible();
  await page.getByRole("button", { name: /^Safe to spend: / }).click();
  await expect(page.getByRole("dialog")).toContainText("Extra+ €100.00");
});

test("pay entered in Settings isn't called a guess: it may never be in a statement", async ({ page, drive }) => {
  // Paid into another bank: no salary in the export.
  const csv = STATEMENT_CSV.split("\n").filter((l) => !l.includes("Salary")).join("\n");
  drive.seed({ ...account({ settings: { salaryKeywords: [] } }), statements: [{ name: "june.csv", csv }] });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Income: +€2,000.00. Show details" }).click();
  const income = page.getByRole("dialog", { name: "Income this period" });
  await expect(income).toContainText("PayFrom Settings → Basics€2,000.00");
  await expect(income).not.toContainText(/~|yet|[Ee]xpected/);
});

test.describe("back to the current pay period", () => {
  const today = (page: Page) => page.getByRole("button", { name: "Today: go to the current pay period" });

  test("Today shows only on another period, and goes straight back from past or future", async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible();
    await expect(today(page)).toHaveCount(0);
    const previous = page.getByRole("button", { name: "Previous pay period" });
    const before = await previous.boundingBox();
    for (let i = 0; i < 3; i++) await previous.click();
    await expect(page.getByText("Past pay period · ended Tuesday 31 March")).toBeVisible();
    // The arrows don't move, so stepping on doesn't miss.
    expect(await previous.boundingBox()).toEqual(before);
    await today(page).click();
    await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible();
    await expect(today(page)).toHaveCount(0);
    await expect(previous).toBeFocused();
    await page.getByRole("button", { name: "Next pay period" }).click();
    await expect(today(page)).toBeVisible();
  });

  test("works on the other pages, and asks first over unsaved Period edits", async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/transactions");
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByText("May 2026")).toBeVisible();
    await today(page).click();
    await expect(page.getByText("June 2026")).toBeVisible();

    await page.goto("/settings?tab=period");
    await page.getByRole("button", { name: "Previous pay period" }).click();
    await page.getByLabel(/^Pay this period/).fill("2500");
    await today(page).click();
    await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  });
});
