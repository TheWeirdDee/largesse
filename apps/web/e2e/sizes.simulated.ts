import { expect, test } from "@playwright/test";
import { flick, openDemo } from "./play";

/** Small and awkward windows. On each, a visitor needs the notes and the host's switch together. */
const WINDOWS = [
  ["smallest phone", 320, 640],
  ["small phone", 375, 667],
  ["phone", 390, 844],
  ["phone on its side", 844, 390],
  ["tablet", 768, 1024],
  ["tablet on its side", 1024, 768],
] as const;

for (const [screen, width, height] of WINDOWS) {
  test(`the demo fits a ${screen}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/app/demo");
    await expect(page.getByRole("button", { name: "Open the demo party" })).toBeInViewport({
      ratio: 1,
    });
    await openDemo(page);
    await flick(page, 5);
    await expect(page.getByText("Landed in the hall")).toBeInViewport({ ratio: 1 });

    const host = page.getByRole("region", { name: "Host" });
    await expect(host.getByRole("button", { name: "End the party" })).toBeInViewport({ ratio: 1 });
    // The host's strip sticks to the bottom, so being in the window isn't enough.
    const strip = await host.boundingBox();
    for (const note of ["$1", "$5", "$20", "$100"]) {
      const label = page.locator("label", { hasText: new RegExp(`^\\${note}$`) });
      const box = await label.boundingBox();
      if (!strip || !box) throw new Error(`${note} isn't on the page`);
      const beside = box.x >= strip.x + strip.width;
      const above = box.y + box.height <= strip.y + 1;
      expect(beside || above, `${note} is clear of the host's strip`).toBe(true);
      expect(Math.min(box.width, box.height), `${note} is big enough to tap`).toBeGreaterThan(43);
    }
    await expect(page.getByText("Testnet", { exact: true }).last()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
