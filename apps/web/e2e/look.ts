import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/**
 * Checks the screen as it is now: nothing sticks out sideways and nothing breaks the accessibility
 * rules. With E2E_SHOTS set to a folder it keeps a picture as well.
 */
export async function look(page: Page, name: string) {
  const folder = process.env.E2E_SHOTS;
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` });
  const [wide, width] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  expect(wide, `${name} is too wide`).toBeLessThanOrEqual(width ?? 0);
  // The checker can't judge contrast over a texture, so it gets the plain colour underneath.
  const plain = await page.addStyleTag({ content: "* { background-image: none !important; }" });
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
  await plain.evaluate((style) => style.parentNode?.removeChild(style));
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(" ")}`),
    name,
  ).toEqual([]);
}
