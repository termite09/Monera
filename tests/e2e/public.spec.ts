import { signedOutTest as test, test as signedInTest, expect, alerts } from "./support/fixtures";
import { demoAccount } from "../screenshots/demo";

test.describe("public pages", () => {
  test("landing page introduces Monera and links to sign-in", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Monera/);
    await expect(page.getByRole("heading", { level: 1, name: "Know what's safe to spend until payday." })).toBeVisible();
    await page.getByRole("link", { name: "See what's safe to spend" }).first().click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("sign-in page offers Google sign-in", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in to Monera", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(alerts(page)).toHaveCount(0);
  });

  test("sign-in page explains an expired session", async ({ page }) => {
    await page.goto("/login?error=SessionExpired");
    await expect(alerts(page)).toHaveText("Your session expired. Please sign in again.");
  });

  test("privacy policy and terms load", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeVisible();
  });

  for (const path of ["/dashboard", "/transactions", "/insights", "/upload", "/settings"]) {
    test(`${path} sends signed-out visitors to sign-in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test("robots.txt keeps the app private", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.ok()).toBe(true);
    expect(await res.text()).toContain("Disallow");
  });

  test("pages send a strict Content-Security-Policy", async ({ request }) => {
    const res = await request.get("/privacy");
    const csp = res.headers()["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toContain("unsafe-eval");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
  });
});

signedInTest("the landing page's example says what the app says for the same account", async ({ page, drive, context }) => {
  // The figures on the landing page are the demo account's (see demo.ts), written out by hand.
  drive.seed(demoAccount());
  await page.goto("/dashboard");
  const hero = page.getByRole("button", { name: /^Safe to spend: / });
  await expect(hero).toBeVisible();
  const amounts = async (text: string) => text.match(/€[\d,]+\.\d{2}/g) ?? [];
  const app = await amounts(await hero.innerText());
  expect(app).toHaveLength(4); // what's safe, for bills, to save, and all that's left

  await context.clearCookies();
  await page.goto("/");
  const example = page.getByRole("figure", { name: "An example of what Monera shows" });
  await expect(example).toBeVisible();
  expect((await amounts(await example.innerText())).slice(0, 4)).toEqual(app);
});

test("the comparison table can be scrolled from the keyboard on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const table = page.getByRole("region", { name: "How Monera compares" });
  await table.focus();
  await expect(table).toBeFocused();
});
