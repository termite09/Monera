import { test, expect, type Page } from "./support/fixtures";
import { account, revolutCsv, STATEMENT_CSV } from "./support/data";

async function openTab(page: Page, tab: string) {
  await page.getByRole("tab", { name: tab }).click();
  await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
}

test.describe("insights", () => {
  test.beforeEach(async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/insights");
    await expect(page.getByRole("heading", { level: 1, name: "Insights" })).toBeVisible();
  });

  test("merchants opens first and compares with last period up to the same day", async ({ page }) => {
    await expect(page.getByRole("tab", { name: "Merchants" })).toHaveAttribute("aria-selected", "true");
    // May 1–15: Lidl 40, Netflix 12.99, Wolt 20 = 72.99. June 1–15: 187.99.
    await expect(page.getByText("€187.99 spent so far · €115.00 more than this time last period")).toBeVisible();
  });

  test("when the statement ends before today, last period is compared only up to that day", async ({ page, drive }) => {
    // The statement stops on 5 June; today is 15 June.
    const [header, ...rows] = STATEMENT_CSV.split("\n");
    const toFifth = [header, ...rows.filter((row) => row.split(",")[2].slice(0, 10) <= "2026-06-05")].join("\n");
    drive.clear(); // replaces the account set up before each test
    drive.seed({ ...account(), statements: [{ name: "revolut-2026-06.csv", csv: toFifth }] });
    await page.goto("/insights");
    // 1–5 June: Lidl 50 + Netflix 12.99. 1–5 May: Lidl 40 + Netflix 12.99. (Up to 15 May would add Wolt 20.)
    await expect(page.getByText("€62.99 spent so far · €10.00 more than this time last period")).toBeVisible();
  });

  test("a refund comes off the place it paid back, though Revolut names it differently", async ({ page, drive }) => {
    // Seeded here so other specs' figures stay as they are. Bought and refunded in June.
    const refunded = revolutCsv([
      ["Card Payment", "2026-06-11", "www.gadgets.example*Nicosia", -150],
      ["Card Refund", "2026-06-12", "Refund from Gadgets", 150],
    ]).split("\n").slice(1).join("\n");
    drive.clear(); // replaces the account set up before each test
    drive.seed({ ...account(), statements: [{ name: "revolut-2026-06.csv", csv: `${STATEMENT_CSV}\n${refunded}` }] });
    await page.goto("/insights");
    // Spending is unchanged, and the rows add up to it without a "money back" note.
    await expect(page.getByText("€187.99 spent so far · €115.00 more than this time last period")).toBeVisible();
    await expect(page.getByText("money back")).toBeHidden();
    const gadgets = page.getByRole("button", { name: /^www\.gadgets\.example/ });
    await expect(gadgets).toContainText("after €150.00 back");
    await expect(gadgets).toContainText("€0.00");
    // Zara still tops the list.
    await expect(page.getByRole("button", { expanded: false }).filter({ hasText: /€/ }).first()).toHaveText(/^Zara/);
  });

  test("the old Overview address opens Merchants", async ({ page }) => {
    await page.goto("/insights?tab=overview");
    await expect(page.getByRole("tab", { name: "Merchants" })).toHaveAttribute("aria-selected", "true");
  });

  test("merchants shows where the money went, and hides a place without changing totals", async ({ page, drive }) => {
    await openTab(page, "Merchants");
    const places = page.getByRole("button", { expanded: false }).filter({ hasText: /€/ });
    await expect(places).toHaveText([/^Zara.*€100\.00/, /^Lidl.*€50\.00/, /^Wolt.*€25\.00/, /^Netflix.*€12\.99/]);

    await page.getByRole("button", { name: /^Zara/ }).click();
    // This year's charges leave the year off.
    await expect(page.getByText("12 Jun", { exact: true })).toBeVisible();

    // Hiding (from the opened place) says it doesn't change totals, keeps focus on the list, and can be undone at once.
    await page.getByRole("button", { name: /^Lidl/ }).click();
    await page.getByRole("button", { name: "Hide from this list: Lidl" }).click();
    await expect(page.getByRole("button", { name: /^Lidl/ })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Where your money went" })).toBeFocused();
    await expect(page.getByText("It still counts in your spending totals.")).toBeVisible();
    await expect.poll(() => drive.appFile<{ hiddenMerchants: string[] }>("settings").hiddenMerchants).toEqual(["Lidl"]);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /^Lidl/ })).toBeVisible();
    await expect.poll(() => drive.appFile<{ hiddenMerchants: string[] }>("settings").hiddenMerchants).toEqual([]);

    // Later, a hidden place comes back on its own from the Hidden list.
    await page.getByRole("button", { name: /^Lidl/ }).click();
    await page.getByRole("button", { name: "Hide from this list: Lidl" }).click();
    await page.getByRole("button", { name: "Hidden (1)" }).click();
    await page.getByRole("button", { name: "Show Lidl again" }).click();
    await expect(page.getByRole("button", { name: /^Lidl/ })).toBeVisible();
  });

  test("subscriptions lists your bills and the regular charges Monera found", async ({ page, drive }) => {
    await openTab(page, "Bills & subs");
    await expect(page.getByText("Due on the 20th")).toBeVisible();
    await expect(page.getByText("€2,400.00 paid since Mar")).toBeVisible(); // rent, Mar–May

    const netflix = page.getByRole("button", { name: /^Netflix Last charged/ });
    await expect(netflix).toContainText("Last charged 5 Jun");
    await expect(netflix).toContainText("€12.99 a month");
    await expect(netflix).toContainText("€51.96 paid since Mar 2026");
    await netflix.click();
    await expect(page.getByText("5 Mar", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Netflix isn't a subscription — hide it" }).click();
    await expect(page.getByText("No other subscriptions found.")).toBeVisible();
    await expect.poll(() => drive.appFile<{ excludedSubscriptions: string[] }>("settings").excludedSubscriptions).toEqual(["Netflix"]);
  });

  test("a bill the statement also shows still counts every charge in paid since", async ({ page, drive }) => {
    drive.clear(); // replaces the account set up before each test
    drive.seed(account({ settings: { recurringPayments: [
      { id: "rent", name: "Rent", amount: 800, dayOfMonth: 20, category: "Needs" },
      { id: "plan", name: "Netflix plan", amount: 12.99, dayOfMonth: 5, category: "Wants" },
    ] } }));
    await page.goto("/insights");
    await openTab(page, "Bills & subs");
    // Charged in the statement on the 5th of Mar, Apr, May and Jun: counted once in budgets, but all four were paid.
    const bill = page.locator("div.py-2\\.5").filter({ hasText: "Netflix plan" });
    await expect(bill).toContainText("€51.96 paid since Mar 2026");
    // The Netflix subscription is that bill, so it isn't listed, and isn't under "Hidden" either: the user never hid it.
    await expect(page.getByRole("button", { name: /^Netflix\b/ })).toBeHidden();
    await expect(page.getByRole("button", { name: /^Hidden \(/ })).toBeHidden();
  });

  test("year shows spent and saved by pay period and opens one on the dashboard", async ({ page }) => {
    await openTab(page, "Year");
    // Netflix Mar–Jun, May and June shopping, and rent for Mar–May (June's isn't due yet).
    await expect(page.getByText("€2,686.96")).toBeVisible();
    await expect(page.getByText("Spent this year").locator("..")).toContainText("€2,686.96");
    // The statements start in March, so the year totals say so, once.
    await expect(page.getByText("Counted from 5 Mar 2026, when your statements start.")).toBeVisible();
    // The chart says what it shows, and why June's bar is short.
    await expect(page.getByText("Most spent: May 2026, €872.99. This period so far: €187.99, plus €800.00 still due.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pay period June 2026: €187\.99 spent, €0\.00 saved so far/ })).toBeVisible();
    await page.getByRole("button", { name: /^Pay period May 2026: €872\.99 spent, €0\.00 saved\./ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("Past pay period · ended Sunday 31 May")).toBeVisible();
  });

  test("the period arrows only show where they apply", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Previous pay period" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous year" })).toBeHidden();
    await openTab(page, "Year");
    await expect(page.getByRole("button", { name: "Previous pay period" })).toBeHidden();
    // Year swaps them for year arrows in the same place.
    await expect(page.getByText("2026", { exact: true })).toBeVisible();
    // The statements start in 2026 and it's still 2026: nothing to step to either way, so no €0.00 years.
    await expect(page.getByRole("button", { name: "Previous year" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Next year" })).toBeDisabled();

    // Bills & subscriptions covers every period: the bar says so instead of sitting empty.
    await openTab(page, "Bills & subs");
    await expect(page.getByRole("button", { name: "Previous year" })).toBeHidden();
    await expect(page.getByText("All pay periods", { exact: true })).toBeVisible();
  });
});

test("the old year overview address opens the Year tab", async ({ page, drive }) => {
  drive.seed(account());
  await page.goto("/year-overview");
  await expect(page).toHaveURL(/\/insights\?tab=year$/);
  await expect(page.getByRole("tab", { name: "Year" })).toHaveAttribute("aria-selected", "true");
});

test("the Year chart's drawing isn't a stop for the keyboard: its months are", async ({ page, drive }) => {
  drive.seed(account());
  await page.goto("/insights?tab=year");
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  // Hidden from screen readers, so focus landing in it would say nothing.
  await expect(page.locator('[aria-hidden="true"] [tabindex="0"]')).toHaveCount(0);
});
