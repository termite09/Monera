import { test, expect } from "./support/fixtures";
import { account } from "./support/data";
import { TEST_USER } from "./support/session";
import { E2E_NOW } from "./support/env";

test.describe("on a phone", () => {
  test.beforeEach(async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: "Safe to spend: €612.01. Show details" })).toBeVisible();
  });

  test("the bottom bar moves between sections", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav).toBeVisible();
    await expect(page.getByRole("complementary")).toBeHidden();

    await nav.getByRole("link", { name: "Transactions" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Transactions" })).toHaveAttribute("aria-current", "page");

    await nav.getByRole("link", { name: "Insights" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Insights" })).toBeVisible();
  });

  test("changing section never waits for the server, even after the app has been open a while", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main" });
    // The other sections are fetched ahead, once the first page is up.
    const ahead = new Set<string>();
    page.on("response", (r) => {
      if (r.url().includes("_rsc=") && !r.request().headers()["next-router-prefetch"]) ahead.add(new URL(r.url()).pathname);
    });
    await page.reload();
    await expect.poll(() => [...ahead].sort()).toEqual(["/insights", "/settings", "/transactions", "/upload"]);
    await page.waitForTimeout(300); // the last answer is being read
    // From here on the server never answers a page request.
    await page.route(/[?&]_rsc=/, () => {});
    const visitAll = async () => {
      for (const name of ["Transactions", "Insights", "Statements", "Settings"]) {
        await nav.getByRole("link", { name }).click();
        await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 2000 });
      }
      await nav.getByRole("link", { name: "Dashboard" }).click();
      await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible({ timeout: 2000 });
    };
    await visitAll();
    await page.clock.setFixedTime(new Date(new Date(E2E_NOW).getTime() + 30 * 60_000));
    await visitAll();
  });

  test("adding a transaction opens as a bottom sheet", async ({ page }) => {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Transactions" }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Add transaction" });
    await expect(sheet).toBeVisible();
    // Anchored to the bottom edge once it has slid in.
    const bottomEdge = async () => {
      const box = await sheet.boundingBox();
      return box ? Math.round(box.y + box.height) : null;
    };
    await expect.poll(bottomEdge).toBe(page.viewportSize()!.height);
  });

  for (const width of [360, 412]) {
    test(`every month on the Year chart is wide enough to tap, ${width}px across`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/insights?tab=year");
      const months = page.getByRole("button", { name: /^Pay period / });
      await expect(months).toHaveCount(12);
      const boxes = await months.evaluateAll((els) => els.map((el) => {
        const label = document.createRange();
        label.selectNodeContents(el);
        return { width: el.getBoundingClientRect().width, label: label.getBoundingClientRect().width };
      }));
      for (const b of boxes) {
        expect(b.width).toBeGreaterThanOrEqual(24);
        // Room between the names, so they don't run together ("JanFebMar").
        expect(b.width - b.label).toBeGreaterThanOrEqual(2);
      }
    });
  }

  test("settings shows the account and a sign-out button", async ({ page }) => {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings" }).click();
    // The name only; the email is kept for hovering, not shown.
    const account = page.getByRole("main").getByText(TEST_USER.name);
    await expect(account).toBeVisible();
    await expect(account).toHaveAttribute("title", TEST_USER.email);
    await expect(page.getByText(TEST_USER.email)).toHaveCount(0);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("ticking a transaction shows the action bar", async ({ page }) => {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Transactions" }).click();
    await page.getByRole("checkbox", { name: "Select Zara, −€100.00" }).click();
    await expect(page.getByRole("region", { name: "Selected transactions" })).toBeInViewport();
  });

  test("carry over is one line, with the month it starts from in Month by month", async ({ page, drive }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    drive.clear(); // replaces the account set up before each test
    drive.seed(account({ settings: { carriedOver: { on: true, from: "2026-05" } } }));
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: "Safe to spend: €1,739.02. Show details" })).toBeVisible();
    const box = (await page.getByRole("checkbox", { name: "Carry over" }).boundingBox())!;
    const monthByMonth = page.getByRole("button", { name: "Month by month", exact: true });
    const link = (await monthByMonth.boundingBox())!;
    expect(Math.abs(box.y + box.height / 2 - (link.y + link.height / 2))).toBeLessThan(3);
    const since = page.getByRole("combobox", { name: "Carry over since" });
    await expect(since).toHaveCount(0);

    await monthByMonth.click();
    const months = page.getByRole("dialog", { name: "Month by month" });
    await expect(months.getByRole("listitem")).toHaveCount(1);
    await expect(since).toHaveValue("2026-05");
    await since.selectOption("2026-04");
    await expect(months.getByRole("listitem")).toHaveCount(2);
    await expect(months).toContainText("Carried over in all+€2,314.02");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Safe to spend: €2,926.03. Show details" })).toBeVisible();
  });

  test("the three figures share one card, in one size, and each still opens", async ({ page }) => {
    const names = ["Income: +€2,000.00", "Spent: €187.99", "Saved: €0.00"];
    const tiles = names.map((n) => page.getByRole("button", { name: `${n}. Show details` }));
    const sizes = await Promise.all(tiles.map((t) => t.locator("span").last().evaluate((el) => getComputedStyle(el).fontSize)));
    expect(new Set(sizes).size).toBe(1);
    for (const t of tiles) {
      await t.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });

  test("a circle says only what's due; the date is in Upcoming bills", async ({ page }) => {
    const due = page.getByRole("main").getByText(/^€800\.00 due/).first();
    await expect(due).toHaveText("€800.00 due", { useInnerText: true });
    await expect(page.getByText(/^Sat,? 20 Jun/)).toBeVisible();
  });

  test("the way back to today fits a small phone, with the full logo and the arrows staying put", async ({ page, drive }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    // Payday on the 24th: the longest labels, with both years in them.
    drive.clear(); // replaces the account set up before each test
    drive.seed(account({ settings: { paydayOfMonth: 24 } }));
    await page.goto("/dashboard");
    const next = page.getByRole("button", { name: "Next pay period" });
    await expect(next).toBeVisible();
    const right = async () => { const b = (await next.boundingBox())!; return b.x + b.width; };
    const before = await right();
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Previous pay period" }).click();
    await expect(page.getByText("24 Dec 2025 – 23 Jan 2026")).toBeVisible();
    const back = page.getByRole("button", { name: "Back to today: go to the current pay period" });
    await expect(back).toBeVisible();
    await expect(page.locator("header").getByText("Monera")).toBeInViewport({ ratio: 1 });
    expect(await right()).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await back.click();
    await expect(page.getByRole("button", { name: /^Safe to spend: / })).toBeVisible();
    await expect(back).toHaveCount(0);
  });
});
