import { type Browser, expect, type Page } from "@playwright/test";

export const PHONE = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };

export async function device(browser: Browser, options = {}): Promise<Page> {
  const context = await browser.newContext(options);
  return context.newPage();
}

export async function flick(page: Page, note: number) {
  await page.getByRole("radio", { name: `$${note}`, exact: true }).check({ force: true });
  const stack = page.getByRole("button", { name: `Flick $${note}`, exact: true });
  await stack.click();
  if (note < 100) return;
  await expect(page.getByText(`That's a $${note} note.`)).toBeVisible();
  await stack.click();
}

/** What the party has accepted from this phone. Notes that are still waiting don't count. */
export const sprayed = (page: Page, amount: string) =>
  expect(
    page.locator("dt", { hasText: "Sprayed" }).locator("xpath=following-sibling::dd"),
  ).toHaveText(amount);

export const waiting = (page: Page, amount: string) =>
  expect(
    page.locator("dt", { hasText: "Not sent yet" }).locator("xpath=following-sibling::dd"),
  ).toHaveText(amount);

export async function openDemo(page: Page): Promise<string> {
  await page.goto("/app/demo");
  await page.getByRole("button", { name: "Open the demo party" }).click();
  await expect(page.getByText("Spraying as")).toBeVisible();
  return new URL(page.url()).hash.slice(1);
}

/** Joins a demo party with a budget that Largesse pays for. */
export async function joinDemo(page: Page, code: string, name: string) {
  await page.goto(`/p/${code}`);
  await page.getByRole("button", { name: "Join the party" }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Use a demo budget of $200" }).click();
  await expect(page.getByText("Flick it up, or tap")).toBeVisible();
}
