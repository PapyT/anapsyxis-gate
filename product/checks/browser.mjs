import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {}),
  headless: true,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://127.0.0.1:4173");
await page.getByRole("button", { name: "Explore the demo workspace" }).click();
await page.getByRole("heading", { name: "Bring everyone together." }).waitFor();
await page.getByRole("button", { name: "Registrations" }).click();
await page.getByRole("button", { name: "Register group" }).click();
await page.locator('select[name="branch_id"]').selectOption("branch-1");
await page.locator('input[name="contact_name"]').fill("Pilot Contact");
await page.locator('textarea[name="names"]').fill("Pilot Attendee");
await page
  .getByRole("button", { name: "Save registration", exact: true })
  .click();
await page
  .getByRole("cell", { name: "Pilot Attendee", exact: false })
  .waitFor();
await page.getByRole("button", { name: /Payments/ }).click();
await page.getByRole("button", { name: "Record payment" }).click();
await page
  .locator('select[name="order_id"]')
  .selectOption({ label: "Pilot Contact · ₦5,000" });
await page.locator('input[name="amount"]').fill("5000");
await page.locator('input[name="reference"]').fill("PILOT-001");
await page
  .locator('textarea[name="note"]')
  .fill("Fictional transfer for browser validation");
await page.getByRole("button", { name: "Save payment", exact: true }).click();
const row = page.getByRole("row").filter({ hasText: "PILOT-001" });
page.once("dialog", (d) =>
  d.accept("Matched bank statement amount and reference"),
);
await row.getByRole("button", { name: "Approve", exact: true }).click();
await row.getByText("approved", { exact: true }).waitFor();
await page.getByRole("button", { name: /^.*Check-in$/ }).click();
await page
  .getByRole("textbox", { name: "Find attendee" })
  .fill("Pilot Attendee");
await page.getByRole("button").filter({ hasText: "Pilot Attendee" }).click();
await page
  .getByRole("button", { name: "Confirm check-in", exact: true })
  .click();
await page
  .getByRole("status")
  .filter({ hasText: "Check-in confirmed." })
  .waitFor();
await page.getByRole("button", { name: "Overview" }).click();
if (process.env.REVIEW_SCREENSHOTS)
  await page.screenshot({
    path: "/tmp/anapsyxis-desktop-review.png",
    fullPage: true,
  });
await page.setViewportSize({ width: 390, height: 844 });
if (process.env.REVIEW_SCREENSHOTS)
  await page.screenshot({
    path: "/tmp/anapsyxis-mobile-review.png",
    fullPage: true,
  });
assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  true,
  "Mobile page must not overflow horizontally",
);
await page.getByRole("button", { name: "Registrations" }).click();
await page
  .getByRole("row")
  .filter({ hasText: "Pilot Attendee" })
  .getByRole("button", { name: "Ticket" })
  .click();
await page.locator(".ticket img").waitFor();
assert.ok(await page.locator(".ticket img").getAttribute("src"));
await page.getByRole("button", { name: "Close ticket" }).click();
await page.getByRole("button", { name: /^.*Check-in$/ }).click();
await page.locator(".scanner-body select").selectOption("2027-04-16");
await page
  .getByRole("textbox", { name: "Find attendee" })
  .fill("Pilot Attendee");
await context.setOffline(true);
await page.getByRole("button").filter({ hasText: "Pilot Attendee" }).click();
await page
  .getByRole("button", { name: "Confirm provisional admission" })
  .click();
await page
  .getByRole("status")
  .filter({ hasText: "Saved on this device" })
  .waitFor();
assert.equal(
  await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("retreat-v1:demo:demo:queue") || "[]")
        .length,
  ),
  1,
);
await context.setOffline(false);
await page.getByRole("button", { name: /1 pending.*Sync/ }).click();
await page
  .getByRole("status")
  .filter({ hasText: "1 scan(s) synced. 0 need review." })
  .waitFor();
assert.deepEqual(errors, []);
console.log(
  "PASS: demo registration, manual payment approval, check-in, ticket QR generation, responsive layout, offline queue and reconnect sync, no browser runtime errors.",
);
await browser.close();
