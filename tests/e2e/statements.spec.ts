import * as XLSX from "xlsx";
import { test, expect, alerts, type Page } from "./support/fixtures";
import { account, revolutCsv, STATEMENT_CSV } from "./support/data";
import { TEST_USER } from "./support/session";

const NEW_STATEMENT = revolutCsv([
  ["Card Payment", "2026-06-14", "Cafe Nero", -4.5],
  ["Card Payment", "2026-06-15", "Bakery", -3],
]);

const csvFile = (name: string, csv: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(csv) });
const chooseFile = (page: Page, file: Parameters<Page["setInputFiles"]>[1]) =>
  page.locator('input[type="file"]').setInputFiles(file);

test.describe("statements", () => {
  test.beforeEach(async ({ page, drive }) => {
    drive.seed(account());
    await page.goto("/upload");
    await expect(page.getByTitle("revolut-2026-06.csv")).toBeVisible();
  });

  test("previews a statement, then adds it to Drive and the dashboard", async ({ page, drive }) => {
    await chooseFile(page, csvFile("june-extra.csv", NEW_STATEMENT));
    await expect(page.getByText("Found 2 transactions, 14 Jun – 15 Jun 2026")).toBeVisible();
    expect(drive.statements()).toHaveLength(1); // nothing saved before confirming

    await page.getByRole("button", { name: "Add to Monera" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Added 2 transactions." })).toBeVisible();
    await expect(page.getByTitle("june-extra.csv")).toBeVisible();
    expect(drive.statements().map((s) => s.name)).toContain("june-extra.csv");

    // The nudge to add bills from other accounts.
    await expect(page.getByRole("link", { name: "Add bills" })).toHaveAttribute("href", "/settings?tab=bills");

    await page.getByRole("link", { name: "Transactions" }).click();
    await expect(page.getByText("Cafe Nero")).toBeVisible();
  });

  test("lists each statement by the days it covers", async ({ page }) => {
    // Its rows settle from 5 Mar to 14 Jun; the day it was added goes underneath, and
    // the file name (often random on iPhones) only in the tooltip.
    const row = page.getByTitle("revolut-2026-06.csv");
    await expect(row.getByText("5 Mar – 14 Jun 2026", { exact: true })).toBeVisible();
    await expect(row.getByText(/^Added /)).toBeVisible();
    await expect(page.getByText("revolut-2026-06.csv")).toHaveCount(0);
  });

  test("cancelling the preview saves nothing", async ({ page, drive }) => {
    await chooseFile(page, csvFile("june-extra.csv", NEW_STATEMENT));
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText(/^Found /)).toBeHidden();
    expect(drive.statements()).toHaveLength(1);
  });

  test("converts an Excel statement to CSV", async ({ page, drive }) => {
    const rows = NEW_STATEMENT.split("\n").map((line) => line.split(","));
    const sheet = XLSX.utils.aoa_to_sheet(rows.map((r, i) => (i === 0 ? r : r.map((v, j) => (j === 5 ? Number(v) : v)))));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Statement");
    const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;

    await chooseFile(page, { name: "statement.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
    await expect(page.getByText("Found 2 transactions")).toBeVisible();
    await expect(page.getByText("statement.csv")).toBeVisible();
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await expect.poll(() => drive.statements().map((s) => s.name)).toContain("statement.csv");
  });

  test("explains a file with no transactions in it", async ({ page }) => {
    await chooseFile(page, csvFile("notes.csv", "hello\nworld"));
    await expect(alerts(page)).toHaveText("We couldn't find any transactions in this file. Is it a statement export from your bank?");
  });

  test("turns away files that are far too big", async ({ page }) => {
    await chooseFile(page, { name: "huge.csv", mimeType: "text/csv", buffer: Buffer.alloc(26 * 1024 * 1024, "a") });
    await expect(alerts(page)).toContainText("This file is 26.0 MB. The limit is 25 MB");
  });

  test("adding the same statement twice doesn't count anything twice", async ({ page, drive }) => {
    await chooseFile(page, csvFile("copy-of-june.csv", STATEMENT_CSV));
    await expect(page.getByText("All already in Monera, so nothing new to add.")).toBeVisible();
    // Nothing to add, so no second copy in Drive: "Done" just closes the check.
    await expect(page.getByRole("button", { name: "Add to Monera" })).toHaveCount(0);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/^Found /)).toBeHidden();
    expect(drive.statements()).toHaveLength(1);

    await page.getByRole("link", { name: "Transactions" }).click();
    await expect(page.locator("p").filter({ hasText: /^Spent \S+ · \d+ transactions?/ })).toHaveText("Spent €187.99 · 4 transactions · 1 upcoming, not counted yet");
  });

  test("says when a statement's rows are in a currency Monera doesn't count", async ({ page }) => {
    const gbp = NEW_STATEMENT.replace(/,EUR,/g, ",GBP,");
    await chooseFile(page, csvFile("gbp.csv", gbp));
    await expect(page.getByText("These are in GBP. Monera only counts EUR, so they won't be added to your figures.")).toBeVisible();
  });

  test("keeps the chosen file when saving it fails, so it can be tried again", async ({ page, drive }) => {
    const upload = /upload\/drive\/v3\/files\?.*uploadType=multipart/;
    await page.route(upload, (route) => route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" } }));
    await chooseFile(page, csvFile("june-extra.csv", NEW_STATEMENT));
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await expect(alerts(page)).toBeVisible();
    await expect(page.getByText("Found 2 transactions")).toBeVisible();
    expect(drive.statements()).toHaveLength(1);

    await page.unroute(upload);
    await page.getByRole("button", { name: "Add to Monera" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Added 2 transactions." })).toBeVisible();
    expect(drive.statements().map((s) => s.name)).toContain("june-extra.csv");
  });

  test("removes a statement after confirming", async ({ page, drive }) => {
    await page.getByRole("button", { name: "Remove statement 5 Mar – 14 Jun 2026" }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText("No statements added yet")).toBeVisible();
    // Moved to the Drive bin, not deleted, so it can be restored; no "Add bills" nudge after a removal.
    await expect(page.getByRole("link", { name: "Add bills" })).toHaveCount(0);
    await expect(page.getByText("Statement removed. It's in your Google Drive bin if you need it back.")).toBeVisible();
    expect(drive.statements()).toHaveLength(0);
  });

  test("says when the next statement is worth adding", async ({ page }) => {
    // Payday the 1st, today 15 Jun, and the statement reaches 14 Jun.
    await expect(page.getByText("Next statement after 1 Jul")).toBeVisible();
  });

  test("explains how to export from Revolut", async ({ page }) => {
    await page.getByText("How do I export from Revolut?").click();
    await expect(page.getByText("Choose Excel or CSV as the format.")).toBeVisible();
  });
});

test("shows the newest 5 statements, and 5 more each time", async ({ page, drive }) => {
  const base = account();
  // Seeded oldest first, so old-1 is the oldest and old-6 the newest.
  const older = Array.from({ length: 6 }, (_, i) => ({ name: `old-${i + 1}.csv`, csv: STATEMENT_CSV }));
  drive.seed({ ...base, statements: [...older, ...base.statements] });
  await page.goto("/upload");
  await expect(page.getByTitle("revolut-2026-06.csv")).toBeVisible();
  await expect(page.getByTitle("old-3.csv")).toBeVisible();
  await expect(page.getByTitle("old-2.csv")).toBeHidden();

  await page.getByRole("button", { name: "Load more (2 remaining)" }).click();
  await expect(page.getByTitle("old-1.csv")).toBeVisible();
  await expect(page.getByRole("button", { name: /Load more/ })).toBeHidden();
});

test("reads an export in another language like the English one", async ({ page, drive }) => {
  drive.seed(account());
  await page.goto("/upload");
  const spanish = [
    "Tipo,Producto,Fecha de inicio,Fecha de finalización,Descripción,Importe,Comisión,Divisa,State,Saldo",
    "Pago con tarjeta,Actual,2026-06-14 09:00:00,2026-06-14 09:05:00,Mercadona,-20.00,0.00,EUR,COMPLETADO,0.00",
    // Already there from the English export, under the same start time.
    "Pago con tarjeta,Actual,2026-06-12 09:00:00,2026-06-12 09:05:00,Zara,-100.00,0.00,EUR,COMPLETADO,0.00",
  ].join("\n");
  await chooseFile(page, csvFile("junio.csv", spanish));
  await expect(page.getByText("Found 2 transactions, 12 Jun – 14 Jun 2026. 1 new")).toBeVisible();
});

test("says what to do with an export in a language it can't read", async ({ page, drive }) => {
  drive.seed(account());
  await page.goto("/upload");
  const dutch = "Soort,Rekening,Begonnen op,Voltooid op,Omschrijving,Bedrag,Kosten,Munt,Staat,Stand\nKaartbetaling,Huidig,2026-06-14 09:00:00,2026-06-14 09:05:00,Winkel,-20.00,0.00,EUR,VOLTOOID,0.00";
  await chooseFile(page, csvFile("juni.csv", dutch));
  await expect(page.getByText("Set the Revolut app to English, export it again and add that file.")).toBeVisible();
});

test("money sent from another bank counts as income, but not the user's own", async ({ page, drive }) => {
  const csv = [
    STATEMENT_CSV,
    "Topup,Current,2026-06-13 10:00:00,2026-06-13 10:00:01,Payment from Freelance Client,300.00,0.00,EUR,COMPLETED,0.00",
    `Topup,Current,2026-06-13 11:00:00,2026-06-13 11:00:01,Payment from ${TEST_USER.name.toUpperCase()},700.00,0.00,EUR,COMPLETED,0.00`,
  ].join("\n");
  drive.seed({ ...account(), statements: [{ name: "june.csv", csv }] });
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: /^Income: .*€2,300\.00/ })).toBeVisible();
});
