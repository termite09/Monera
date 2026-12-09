/**
 * Makes the app icons and favicon from the logo in src/lib/logo.ts.
 * Run with `npm run screenshots -- icons` after changing the logo; not part of the e2e suite.
 */
import { writeFileSync } from "node:fs";
import { test } from "@playwright/test";
import { logoIconSvg } from "../../src/lib/logo";

async function renderPng(page: import("@playwright/test").Page, size: number, rounded = false): Promise<Buffer> {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${logoIconSvg(size, rounded)}</body></html>`);
  return page.locator("svg").screenshot({ omitBackground: true });
}

/** An .ico file holding PNG images (supported by every current browser). Next needs them with transparency, hence the rounded corners. */
function ico(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(images.length, 4);
  const entries: Buffer[] = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4); // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

test("app icons and favicon", async ({ page }) => {
  for (const [file, size] of [["icon-512.png", 512], ["icon-192.png", 192], ["apple-touch-icon.png", 180]] as const) {
    writeFileSync(`public/${file}`, await renderPng(page, size));
  }
  const favicon = [];
  for (const size of [16, 32, 48]) favicon.push({ size, png: await renderPng(page, size, true) });
  writeFileSync("src/app/favicon.ico", ico(favicon));
});
