import { expect, test } from "@playwright/test";
import { parts, steps } from "../content/architecture";
import { look } from "./look";
import { PAGES, SCREENS } from "./screens";

/** The front page's story, and the drawing and slider under the hood, by mouse and by keyboard. */
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** The most screens somebody should have to scroll. It was 22 and 27 before the owner said so. */
for (const [kind, size, most] of [
  ["laptop", WIDE, 8],
  ["phone", PHONE, 11.5],
] as const) {
  test(`the front page tells the whole story in a few screens, ${kind}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByText("Largesse lets guests abroad spray dollars")).toBeInViewport();
    await expect(page.getByRole("link", { name: "Try the demo" }).first()).toBeVisible();
    await expect(page.locator("main h2")).toHaveText([
      "A transfer arrives. You don't.",
      "How it works",
      "Your hand. Their hall.",
      "Your budget has two ways out.",
      "Who it's for",
      "Why Stellar?",
      "Make every celebration feel closer.",
    ]);
    // Parts nobody has scrolled to yet only have a guessed height.
    await page.addStyleTag({ content: "* { content-visibility: visible !important; }" });
    const tall = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(tall / size.height).toBeLessThanOrEqual(most);
    await look(page, `front-${kind}`);
  });
}

test("how it works moves on while scrolling, until somebody picks a step", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto("/");
  const step = (name: string) => page.getByRole("button", { name, exact: true });
  const steps = page.getByRole("heading", { name: "How it works" });
  await steps.scrollIntoViewIfNeeded();
  await expect(step("The host sends the invitation")).toHaveAttribute("aria-pressed", "true");
  await expect(async () => {
    await page.mouse.wheel(0, 60);
    await expect(step("You spray")).toHaveAttribute("aria-pressed", "true", { timeout: 200 });
  }).toPass();
  await step("You set a budget").click();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(500);
  await expect(step("You set a budget")).toHaveAttribute("aria-pressed", "true");
});

test("on a phone how it works is swiped sideways, and the paper follows", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/");
  const title = page.getByRole("heading", { name: "How it works" });
  await title.evaluate((element) => element.scrollIntoView());
  const section = page.locator("section").filter({ has: title });
  const part = (name: string) => section.getByRole("button", { name, exact: true });
  const card = section.getByText("Kemi invites you to");
  await expect(part("Invitation")).toHaveAttribute("aria-pressed", "true");
  await expect(card).toBeVisible();

  // Sideways over the picture, as a thumb would. It comes to rest on a step by itself.
  const picture = await section.getByText("Mama turns 60").first().boundingBox();
  if (!picture) throw new Error("There is no picture to swipe over");
  await page.mouse.move(picture.x + 20, picture.y + 20);
  await expect(async () => {
    await page.mouse.wheel(260, 0);
    await expect(part("Budget")).toHaveAttribute("aria-pressed", "true", { timeout: 300 });
  }).toPass();
  await expect(section.getByRole("heading", { name: "You set a budget" })).toBeInViewport();
  await page.waitForTimeout(700);
  const [heading, paper] = [await title.boundingBox(), await card.boundingBox()];
  expect(paper?.y).toBeGreaterThan((heading?.y ?? 0) + (heading?.height ?? 0));

  await section.getByRole("button", { name: "Next step" }).click();
  await expect(part("The hall")).toHaveAttribute("aria-pressed", "true");
  await part("Register").click();
  await expect(section.getByRole("heading", { name: "The party settles" })).toBeInViewport({
    ratio: 1,
  });
  await expect(section.getByRole("button", { name: "Next step" })).toBeDisabled();
  await look(page, "front-swiped");
});

test("an old link to the drawing still leads there", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto("/#under-the-hood");
  await page.locator("#under-the-hood").getByRole("link", { name: "Look under the hood" }).click();
  await expect(page).toHaveURL(/\/under-the-hood$/);
});

test("no page is wider than the screen it is on", async ({ page }) => {
  const problems: string[] = [];
  for (const path of PAGES) {
    await page.goto(path);
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      if (wide > width) problems.push(`${path} at ${width}: ${wide - width}px too wide`);
    }
  }
  expect(problems).toEqual([]);
});

for (const [kind, size] of Object.entries({ wide: WIDE, phone: PHONE })) {
  test(`every step under the hood says who sends what, ${kind}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/under-the-hood");
    const hood = page.locator("#steps");
    for (const [i, step] of steps.entries()) {
      await expect(hood.getByRole("heading", { name: step.title, exact: true })).toBeVisible();
      await expect(hood.getByText(step.text)).toBeVisible();
      for (const { label } of step.hops) {
        await expect(
          hood.getByText(label, { exact: true }).filter({ visible: true }).first(),
        ).toBeVisible();
      }
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, step.title).toBeLessThanOrEqual(size.width);
      if (i < steps.length - 1) await hood.getByRole("button", { name: "Next" }).click();
    }
    await expect(hood.getByRole("button", { name: "Next" })).toBeDisabled();
    await hood.scrollIntoViewIfNeeded();
    await look(page, `hood-${kind}`);
  });
}

test("every part explains itself and links to its code", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto("/under-the-hood");
  const hood = page.locator("#steps");
  for (const { name, text, code } of Object.values(parts)) {
    const part = hood.getByRole("button", { name }).filter({ visible: true });
    await part.focus();
    await page.keyboard.press("Enter");
    await expect(part).toHaveAttribute("aria-pressed", "true");
    await expect(hood.getByText(text)).toBeVisible();
    await expect(hood.getByRole("link", { name: /See the code/ })).toHaveAttribute(
      "href",
      new RegExp(`${code}$`),
    );
  }
});

test("it plays by itself only when asked, can be stopped, and ends", async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(WIDE);
  await page.goto("/under-the-hood");
  const hood = page.locator("#steps");
  const at = (step: number) =>
    expect(hood.getByText(`Step ${step} of ${steps.length}`, { exact: true })).toBeVisible();
  await page.clock.runFor(30_000);
  await at(1);

  await hood.getByRole("button", { name: "Play", exact: true }).click();
  await page.clock.runFor(6_500);
  await at(2);
  await hood.getByRole("button", { name: "Pause", exact: true }).click();
  await page.clock.runFor(30_000);
  await at(2);

  await hood.getByRole("button", { name: "Play", exact: true }).click();
  for (let i = 0; i < 40; i++) await page.clock.runFor(2_000);
  await at(steps.length);
  await hood.getByRole("button", { name: "Play again" }).click();
  await at(1);
});

test("fifty notes cost fifty approvals with a payment link, and one here", async ({ page }) => {
  await page.goto("/under-the-hood");
  const slider = page.getByRole("slider", { name: /Notes you spray tonight/ });
  const approvals = page.getByRole("row", { name: /Times you approve/ });
  await expect(approvals).toContainText("501");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(approvals.getByRole("cell")).toHaveText(["1", "1"]);
  await page.keyboard.press("ArrowRight");
  await expect(approvals.getByRole("cell")).toHaveText(["2", "1"]);
});

test("the app has its own bar and no footer, and what people read has the footer", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  for (const path of [...PAGES, "/nowhere"]) {
    await page.goto(path);
    const isApp = path === "/app" || path.startsWith("/app/");
    const hasNeither = path.startsWith("/docs") || path.startsWith("/p/");
    await expect(page.getByRole("contentinfo"), path).toHaveCount(isApp || hasNeither ? 0 : 1);
    await expect(page.getByRole("navigation", { name: "Largesse" }), path).toHaveCount(
      isApp ? 1 : 0,
    );
  }
});

test("addresses from before the app moved still lead to it", async ({ page }) => {
  for (const [old, now] of [
    ["/join", "/app"],
    ["/demo", "/app/demo"],
    ["/host", "/app/host"],
    ["/host/222222#key", "/app/host/222222#key"],
    ["/recover?budget=CABC", "/app/recover?budget=CABC"],
    ["/receive#GABC", "/app/receive#GABC"],
    ["/r/222222", "/app/r/222222"],
  ] as const) {
    await page.goto(old);
    const { pathname, search, hash } = new URL(page.url());
    expect(pathname + search + hash).toBe(now);
  }
});

test("the first page of the app takes a code, and leads to everything else", async ({ page }) => {
  await page.goto("/app");
  const main = page.getByRole("main");
  for (const [name, path] of [
    ["Try the demo", "/app/demo"],
    ["Start a party", "/app/host"],
    ["Take back a budget", "/app/recover"],
    ["Get paid", "/app/receive"],
  ] as const) {
    await expect(main.getByRole("link", { name })).toHaveAttribute("href", path);
  }
  await page.getByLabel("Have a party code?").fill("222222");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/p\/222222$/);
});

test("the menu and the footer lead to every section they name", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto("/how");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Why Stellar" })
    .click();
  await expect(page.getByRole("heading", { name: "Why Stellar?" })).toBeInViewport();
  for (const [link, heading] of [
    ["Under the hood", "A party, step by step"],
    ["How it could earn", "How it could earn its keep"],
  ] as const) {
    await page.goto("/how");
    await page.getByRole("contentinfo").getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeInViewport();
  }
});
