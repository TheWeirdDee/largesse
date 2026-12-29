import { expect, test } from "@playwright/test";
import { look } from "./look";

/** Reads the addresses off the menu, so a new page is looked at without anybody adding it here. */
test("every docs page fits a small phone and a laptop, and can be read by everybody", async ({
  page,
}) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await page.request.get("/docs/search.json");
  const entries: { href: string }[] = await response.json();
  const paths = [...new Set(entries.map(({ href }) => href.split("#")[0] ?? ""))];
  expect(paths.length).toBeGreaterThan(20);

  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  for (const [width, height] of [
    [320, 640],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      if (wide > width) problems.push(`${path} at ${width}: ${wide - width}px too wide`);
      await look(page, `docs${path.replaceAll("/", "-")}-${width}`);
    }
  }
  expect(problems).toEqual([]);
});

test("the docs are searched with the keyboard alone", async ({ page }) => {
  await page.goto("/docs");
  const box = page.getByRole("combobox", { name: "Search the docs" });
  // A quick machine presses the keys before the page has started to listen.
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(box).toBeFocused({ timeout: 500 });
  }).toPass();
  await box.fill("lost phone zebra");
  await expect(page.getByText('Nothing about "lost phone zebra"')).toBeVisible();
  await box.fill("speech");
  await expect(page.getByRole("option").first()).toBeVisible();
  await box.fill("what the server checks");
  await expect(page.getByRole("option").first()).toContainText("What the server checks");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/docs\/notes-without-fees#what-the-server-checks$/);
  await expect(box).toBeHidden();
  await expect(page.getByRole("heading", { name: /^What the server checks/ })).toBeInViewport();
});

test("on a phone the docs open from the line that says where you are", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs");
  await page.getByRole("button", { name: /Menu/ }).click();
  const menu = page.getByRole("dialog", { name: "Docs pages" });
  await menu.getByRole("link", { name: "Spray", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Now spray" })).toBeVisible();
  await expect(menu).toBeHidden();
  await page.getByRole("link", { name: /^Next/ }).click();
  await expect(page).toHaveURL(/\/docs\/get-your-change$/);
});
