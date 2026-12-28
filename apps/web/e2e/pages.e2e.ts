import { expect, test } from "@playwright/test";
import { look } from "./look";

/** Every page that needs no party, on every kind of screen: nothing sticks out, nothing is unreadable. */
const PAGES = [
  "/",
  "/demo",
  "/host",
  "/how",
  "/under-the-hood",
  "/evidence",
  "/recover",
  "/receive",
  "/credits",
  "/p/222222",
];
const SCREENS = [
  [320, 640],
  [375, 667],
  [390, 844],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
] as const;

for (const path of PAGES) {
  test(`${path} fits every screen`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(String(error)));
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      await page.goto(path, { waitUntil: "load" });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      if (wide > width) problems.push(`${width}: ${wide - width}px too wide`);
    }
    expect(problems).toEqual([]);
  });

  test(`${path} is accessible`, async ({ page }) => {
    // Without motion nothing is caught halfway through fading in.
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(path, { waitUntil: "load" });
      await page.waitForTimeout(1500);
      await look(page, `page${path.replaceAll("/", "-")}-${width}`);
    }
  });
}
