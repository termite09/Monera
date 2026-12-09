/**
 * Captures the landing-page screenshots from the real app with a made-up
 * account (see demo.ts). Run with `npm run screenshots`; not part of the e2e suite.
 */
import { test, expect, type Page } from "../e2e/support/fixtures";
import { demoAccount } from "./demo";

const THEMES = ["light", "dark"] as const;

async function openDashboard(page: Page, theme: (typeof THEMES)[number]) {
  await page.addInitScript((t) => localStorage.setItem("monera-theme", t), theme);
  await page.goto("/dashboard");
  // The weekday chart is the last thing to render.
  await expect(page.getByText(/Bills left out\./)).toBeVisible();
  await page.waitForTimeout(800);
}

/** Where the cards below the hero sit in the capture (device pixels), for the landing page's crop. */
async function cropBox(page: Page, scale: number) {
  const box = await page.evaluate(() => {
    const cards = [...document.querySelectorAll("main h2")].filter((h) => /Budget progress|Upcoming bills|Spending by day/.test(h.textContent ?? ""));
    const rects = cards.map((h) => (h.closest("[class*='rounded-xl']") ?? h).getBoundingClientRect());
    const x = Math.min(...rects.map((r) => r.left)), y = Math.min(...rects.map((r) => r.top));
    const right = Math.max(...rects.map((r) => r.right)), bottom = Math.max(...rects.map((r) => r.bottom));
    return { x, y, w: right - x, h: bottom - y };
  });
  const pad = 12;
  return { x: Math.round((box.x - pad) * scale), y: Math.round((box.y - pad) * scale), w: Math.round((box.w + 2 * pad) * scale), h: Math.round((box.h + 2 * pad) * scale) };
}

test.describe("desktop", () => {
  // The side menu (224px) plus the 1040px content column, so the capture has no empty strip.
  test.use({ viewport: { width: 1264, height: 1000 }, deviceScaleFactor: 2 });

  for (const theme of THEMES) {
    test(`dashboard ${theme}`, async ({ page, drive }) => {
      drive.seed(demoAccount());
      await openDashboard(page, theme);
      await page.screenshot({ path: `public/screenshot-dashboard${theme === "dark" ? "-dark" : ""}.png` });
      console.log(`desktop crop ${theme}`, JSON.stringify(await cropBox(page, 2)));
    });
  }
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  for (const theme of THEMES) {
    test(`dashboard ${theme}`, async ({ page, drive }) => {
      drive.seed(demoAccount());
      await openDashboard(page, theme);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `public/screenshot-dashboard-mobile${theme === "dark" ? "-dark" : ""}.png` });
      console.log(`mobile crop ${theme}`, JSON.stringify(await cropBox(page, 2)));
    });
  }
});
