import { test, expect, type Page } from "./support/fixtures";
import { account, STATEMENT_CSV } from "./support/data";
import type { Settings } from "@/types";

/**
 * Savings transfers as Revolut writes them: the main account's row and the
 * vault's mirror row, at the same second for opposite amounts.
 */
function vaultMove(date: string, name: string, amount: number): string {
  const time = `${date} 08:00:00`;
  return [
    `Transfer,Current,${time},${time},${name},${(-amount).toFixed(2)},0.00,EUR,COMPLETED,0.00`,
    `Transfer,Savings,${time},${time},From EUR,${amount.toFixed(2)},0.00,EUR,COMPLETED,0.00`,
  ].join("\n");
}

const STATEMENT = [
  STATEMENT_CSV,
  vaultMove("2026-05-14", "To Weddings", 50),
  vaultMove("2026-06-02", "To Travel", 80),
  vaultMove("2026-06-14", "To Weddings", 50),
].join("\n");

const withGoals = (settings: Partial<Settings> = {}) => ({
  ...account({ settings }),
  statements: [{ name: "revolut-2026-06.csv", csv: STATEMENT }],
});

async function openGoals(page: Page) {
  await page.goto("/insights?tab=goals");
  await expect(page.getByRole("tab", { name: "Goals" })).toHaveAttribute("aria-selected", "true");
}

async function openSavings(page: Page) {
  await page.goto("/transactions?category=Savings");
  await expect(page.getByRole("radio", { name: "Savings" })).toBeChecked();
}

test.describe("savings goals", () => {
  test("a new goal starts empty, and is saved to Drive", async ({ page, drive }) => {
    drive.seed(withGoals());
    await openGoals(page);
    await expect(page.getByRole("heading", { name: "Save for something specific" })).toBeVisible();

    await page.getByRole("button", { name: "New goal" }).click();
    const form = page.getByRole("dialog", { name: "New goal" });
    await form.getByLabel("Name").fill("Wedding");
    await form.getByLabel(/^Target/).fill("3000");
    await form.getByRole("button", { name: "Create goal" }).click();

    const card = page.getByRole("button", { name: /^Wedding/ });
    await expect(page.getByText("Wedding created", { exact: true })).toBeVisible();
    await expect(card).toContainText("€0.00");
    await expect(card).toContainText("of €3,000.00");
    await expect(card).toContainText("No transfers yet");
    // Savings in no goal are said, so the goals add up to what was saved.
    await expect(page.getByText("€180.00 of your savings isn't in a goal.")).toBeVisible();
    await expect.poll(() => drive.appFile<Settings>("settings").savingsGoals?.map((g) => [g.name, g.target])).toEqual([["Wedding", 3000]]);
  });

  test("a goal's name can't be empty or copy another goal's", async ({ page, drive }) => {
    drive.seed(withGoals({ savingsGoals: [{ id: "g-wedding", name: "Wedding" }] }));
    await openGoals(page);
    await page.getByRole("button", { name: "New goal" }).click();
    const form = page.getByRole("dialog", { name: "New goal" });
    await form.getByRole("button", { name: "Create goal" }).click();
    await expect(form.getByText("Give the goal a name")).toBeVisible();
    await form.getByLabel("Name").fill("wedding");
    await form.getByRole("button", { name: "Create goal" }).click();
    await expect(form.getByText("You already have a goal with this name")).toBeVisible();
  });

  test("adding a monthly transfer brings every one with its name, past and future, and can be undone", async ({ page, drive }) => {
    drive.seed(withGoals({ savingsGoals: [{ id: "g-wedding", name: "Wedding", target: 3000 }] }));
    await openSavings(page);
    await page.getByRole("button", { name: "Add To Weddings to a goal" }).click();
    const sheet = page.getByRole("dialog", { name: "Add To Weddings to a goal" });
    const every = sheet.getByRole("checkbox", { name: /Also every “To Weddings”/ });
    await expect(every).toBeChecked();
    await expect(sheet).toContainText("1 other transfer, and future ones.");
    await sheet.getByRole("button", { name: /^Wedding/ }).click();

    await expect(page.getByText("Every “To Weddings” added to Wedding")).toBeVisible();
    await expect(page.getByRole("button", { name: "Goal of To Weddings: Wedding. Change" })).toBeVisible();
    await expect.poll(() => drive.appFile<Settings>("settings").savingsGoals?.[0].keywords).toEqual(["to weddings"]);

    // May's transfer counts too, though it isn't on this period's list.
    await openGoals(page);
    const card = page.getByRole("button", { name: /^Wedding/ });
    await expect(card).toContainText("€100.00");
    await expect(card).toContainText("3% · 2 transfers");
    await expect(page.getByText("€80.00 of your savings isn't in a goal.")).toBeVisible();

    // Undo puts it back as it was.
    await openSavings(page);
    await page.getByRole("button", { name: "Goal of To Weddings: Wedding. Change" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Not in a goal" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: "Goal of To Weddings: Wedding. Change" })).toBeVisible();
    await expect.poll(() => drive.appFile<Settings>("settings").savingsGoals?.[0].keywords).toEqual(["to weddings"]);
  });

  test("a one-off transfer goes in a new goal on its own", async ({ page, drive }) => {
    drive.seed(withGoals());
    await openSavings(page);
    await page.getByRole("button", { name: "Add To Travel to a goal" }).click();
    const sheet = page.getByRole("dialog", { name: "Add To Travel to a goal" });
    await sheet.getByRole("checkbox", { name: /Also every “To Travel”/ }).uncheck();
    await sheet.getByRole("button", { name: "New goal" }).click();
    const form = page.getByRole("dialog", { name: "New goal" });
    await form.getByLabel("Name").fill("Holiday");
    await form.getByRole("button", { name: "Create and add" }).click();

    await expect(page.getByRole("button", { name: "Goal of To Travel: Holiday. Change" })).toBeVisible();
    await expect.poll(() => {
      const s = drive.appFile<Settings>("settings");
      const id = s.savingsGoals?.[0].id;
      return Object.values(s.goalLinks ?? {}).filter((g) => g === id).length + (s.savingsGoals?.[0].keywords?.length ?? 0);
    }).toBe(1);
  });

  test("a goal's details list every transfer and what was saved before; edit and delete with undo", async ({ page, drive }) => {
    drive.seed(withGoals({ savingsGoals: [{ id: "g-wedding", name: "Wedding", target: 3000, startAmount: 990, keywords: ["to weddings"] }] }));
    await openGoals(page);
    await page.getByRole("button", { name: /^Wedding/ }).click();
    const panel = page.getByRole("dialog", { name: "Wedding" });
    await expect(panel).toContainText("€1,090.00");
    await expect(panel).toContainText("of €3,000.00 · €1,910.00 to go");
    await expect(panel.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "36");
    await expect(panel.getByRole("listitem")).toHaveText([/14 Jun.*To Weddings.*€50\.00/, /14 May.*To Weddings.*€50\.00/, /Already saved.*€990\.00/]);

    await panel.getByRole("button", { name: "Edit goal" }).click();
    const edit = page.getByRole("dialog", { name: "Edit Wedding" });
    await edit.getByLabel(/^Target/).fill("2000");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("dialog", { name: "Wedding" })).toContainText("of €2,000.00 · €910.00 to go");
    await expect.poll(() => drive.appFile<Settings>("settings").savingsGoals?.[0].target).toBe(2000);

    await page.getByRole("dialog", { name: "Wedding" }).getByRole("button", { name: "Edit goal" }).click();
    await page.getByRole("dialog", { name: "Edit Wedding" }).getByRole("button", { name: "Delete goal" }).click();
    await expect(page.getByText("Wedding deleted")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Save for something specific" })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /^Wedding/ })).toContainText("€1,090.00");
    await expect.poll(() => drive.appFile<Settings>("settings").savingsGoals?.map((g) => g.keywords)).toEqual([["to weddings"]]);
  });

  test("the savings in no goal open their transfers", async ({ page, drive }) => {
    drive.seed(withGoals({ savingsGoals: [{ id: "g-wedding", name: "Wedding", keywords: ["to weddings"] }] }));
    await openGoals(page);
    await page.getByRole("button", { name: "Show" }).click();
    const panel = page.getByRole("dialog", { name: "Not in a goal" });
    await expect(panel).toContainText("€80.00");
    await expect(panel.getByRole("listitem")).toHaveText([/2 Jun.*To Travel.*€80\.00/]);
  });
});
