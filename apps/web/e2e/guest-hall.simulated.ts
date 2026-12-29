import { type Browser, expect, type Page, test } from "@playwright/test";
import { listen, loudness } from "./ears";
import { look } from "./look";
import { device, flick, joinDemo, openDemo, PHONE, sprayed } from "./play";

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

/** The hall as a guest has it, and the page beside or underneath it. */
const hallOf = (page: Page) => page.getByRole("region", { name: "Live hall" });
const collected = (page: Page) => hallOf(page).locator(".figures").first();

/** A host's console, and a phone that has joined the party. */
async function party(browser: Browser, options: object = PHONE) {
  const host = await device(browser);
  const code = await openDemo(host);
  await host.goto(`/app/host/${code}`);
  await expect(host.getByText("Ready to spray", { exact: true })).toBeVisible();
  const guest = await device(browser, options);
  await joinDemo(guest, code, "Aunty Ronke");
  return { code, host, guest };
}

test("a guest on a phone sees the hall, their own notes and everybody else's", async ({
  browser,
}) => {
  const { code, guest } = await party(browser);
  let connections = 0;
  guest.on("websocket", () => connections++);
  await guest.reload();
  const hall = hallOf(guest);
  await expect(guest.getByText("Live", { exact: true })).toBeVisible();
  await expect(hall.getByText("Celebrating Bisi")).toBeVisible();
  await expect(hall.getByText("Who's spraying first?")).toBeVisible();
  await expect.poll(() => connections).toBe(1);

  await flick(guest, 20);
  await sprayed(guest, "$20");
  await expect(hall.getByText("You", { exact: true })).toBeVisible();
  await expect(collected(guest)).toHaveText(/\$20/);

  const other = await device(browser, PHONE);
  await joinDemo(other, code, "Cousin Femi");
  await flick(other, 5);
  await expect(hall.getByText("Cousin Femi").first()).toBeVisible();
  await expect(collected(guest)).toHaveText(/\$25/);
  // Nobody else reads "You" for this guest's note.
  await flick(guest, 1);
  await expect(hallOf(other).getByText("Aunty Ronke").first()).toBeVisible();
  await look(guest, "guest-hall-strip");

  // Opened over the whole screen it is the same hall, on the same connection.
  const canvas = await hall.locator("canvas").elementHandle();
  await hall.getByRole("button", { name: "Open the hall" }).click();
  const box = await hall.boundingBox();
  expect([box?.width, box?.height]).toEqual([390, 780]);
  await expect(hall.getByRole("list", { name: "Notes before that" })).toContainText("Cousin Femi");
  await flick(other, 5);
  await expect(collected(guest)).toHaveText(/\$31/);
  await look(guest, "guest-hall-open");
  await hall.getByRole("button", { name: "Back to spraying" }).click();
  expect(await hall.locator("canvas").evaluate((now, then) => now === then, canvas)).toBe(true);
  await sprayed(guest, "$21");
  await flick(guest, 5);
  await sprayed(guest, "$26");
  await expect(collected(guest)).toHaveText(/\$36/);
  expect(connections).toBe(1);
});

test("a flick with the finger still throws a note below the hall", async ({ browser }) => {
  const { guest } = await party(browser);
  await guest.getByRole("radio", { name: "$5", exact: true }).check({ force: true });
  const box = await guest.getByRole("button", { name: "Flick $5", exact: true }).boundingBox();
  if (!box) throw new Error("There are no notes");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await guest.mouse.move(x, y);
  await guest.mouse.down();
  await guest.mouse.move(x, y - 60, { steps: 4 });
  await guest.mouse.move(x, y - 190, { steps: 4 });
  await guest.mouse.up();
  await sprayed(guest, "$5");
  await expect(hallOf(guest).getByText("You", { exact: true })).toBeVisible();
});

for (const [screen, width, height] of [
  ["the smallest phone", 320, 568],
  ["a small phone", 360, 640],
  ["a phone with the browser's bars", 390, 664],
  ["a phone", 390, 844],
  ["a phone on its side", 844, 390],
  ["a small phone on its side", 667, 375],
  ["a tablet", 768, 1024],
  ["a laptop", 1366, 768],
] as const) {
  test(`the hall and everything for spraying fit ${screen}`, async ({ browser }) => {
    const { guest } = await party(browser, { viewport: { width, height } });
    await flick(guest, 5);
    const hall = hallOf(guest);
    await expect(collected(guest)).toHaveText(/\$5/);
    await expect(hall.getByText("You", { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(guest.getByText("Landed in the hall")).toBeInViewport({ ratio: 1 });
    await expect(guest.getByRole("button", { name: "Budget details" })).toBeInViewport({
      ratio: 1,
    });
    await expect(hall.getByRole("button", { name: "Open the hall" })).toBeInViewport({ ratio: 1 });
    const strip = await hall.boundingBox();
    if (!strip) throw new Error("There is no hall");
    for (const note of ["$1", "$5", "$20", "$100"]) {
      const label = guest.locator("label", { hasText: new RegExp(`^\\${note}$`) });
      await expect(label).toBeInViewport({ ratio: 1 });
      const box = await label.boundingBox();
      if (!box) throw new Error(`${note} isn't on the page`);
      expect(Math.min(box.width, box.height), `${note} is big enough`).toBeGreaterThan(43);
      expect(box.y >= strip.y + strip.height || box.x >= strip.x + strip.width).toBe(true);
    }
    await look(guest, `guest-hall-${width}x${height}`);
    await hall.getByRole("button", { name: "Open the hall" }).click();
    await expect(hall.getByText("You", { exact: true })).toBeInViewport({ ratio: 1 });
    const title = await hall.getByRole("heading", { name: "Bisi turns 60" }).evaluate((one) => ({
      wide: one.scrollWidth,
      room: one.clientWidth,
    }));
    expect(title.wide).toBeLessThanOrEqual(title.room);
    await look(guest, `guest-hall-${width}x${height}-open`);
    await guest.keyboard.press("Escape");
    await guest.context().setOffline(true);
    await expect(hall.getByText("Reconnecting")).toBeInViewport({ ratio: 1 });
    await look(guest, `guest-hall-${width}x${height}-offline`);
  });
}

test("the hall opens and closes from the keyboard, and keeps the focus", async ({ browser }) => {
  const { guest } = await party(browser);
  const hall = hallOf(guest);
  const open = hall.getByRole("button", { name: "Open the hall" });
  for (let i = 0; i < 6; i++) {
    await guest.keyboard.press("Tab");
    if (await open.evaluate((button) => button === document.activeElement)) break;
  }
  await expect(open).toBeFocused();
  await expect(open).toHaveAttribute("aria-expanded", "false");
  await guest.keyboard.press("Enter");
  await expect(hall.getByRole("button", { name: "Back to spraying" })).toBeFocused();
  // The notes underneath can't be reached while nobody can see them.
  await expect(guest.locator("main")).toHaveAttribute("inert", "");
  for (let i = 0; i < 4; i++) {
    await guest.keyboard.press("Tab");
    const inside = await guest.evaluate(() => !!document.activeElement?.closest("main"));
    expect(inside).toBe(false);
  }
  await guest.keyboard.press("Escape");
  await open.focus();
  await guest.keyboard.press("Enter");
  await guest.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await guest.getByRole("button", { name: "Flick $5", exact: true }).press("Enter");
  await sprayed(guest, "$5");
  await expect(hall.getByText("You", { exact: true })).toBeVisible();
});

test("with reduced motion the hall still tells who sprayed", async ({ browser }) => {
  const { guest } = await party(browser, { ...PHONE, reducedMotion: "reduce" });
  await flick(guest, 5);
  await expect(collected(guest)).toHaveText(/\$5/);
  await expect(hallOf(guest).getByText("You", { exact: true })).toBeVisible();
  await look(guest, "guest-hall-calm");
});

test("a phone that lost its connection says so, and catches up with the hall", async ({
  browser,
}) => {
  const { code, guest } = await party(browser);
  const other = await device(browser, PHONE);
  await joinDemo(other, code, "Cousin Femi");
  const hall = hallOf(guest);
  await guest.context().setOffline(true);
  await expect(hall.getByText("Reconnecting")).toBeVisible();
  await flick(guest, 5);
  await flick(other, 20);
  await sprayed(other, "$20");
  // Its own note hasn't been accepted, so the hall doesn't show it.
  await expect(hall.getByText("You", { exact: true })).toBeHidden();
  await expect(collected(guest)).toHaveText(/\$0/);
  await guest.context().setOffline(false);
  await sprayed(guest, "$5");
  await expect(hall.getByText("Reconnecting")).toBeHidden();
  await expect(hall.getByText("You", { exact: true })).toBeVisible();
  await expect(collected(guest)).toHaveText(/\$25/);
});

test("guests who spray at the same moment all see the same total", async ({ browser }) => {
  const { code, guest } = await party(browser);
  const guests = [guest];
  for (const name of ["Cousin Femi", "Uncle Dele", "Sister Bola"]) {
    const phone = await device(browser, PHONE);
    await joinDemo(phone, code, name);
    guests.push(phone);
  }
  for (let round = 0; round < 3; round++) {
    await Promise.all(guests.map((phone) => flick(phone, 5)));
  }
  await Promise.all(guests.map((phone) => sprayed(phone, "$15")));
  for (const phone of guests) await expect(collected(phone)).toHaveText(/\$60/);
});

test("a break, the counting and the thanks reach the hall on the phone", async ({ browser }) => {
  const { host, guest } = await party(browser);
  const hall = hallOf(guest);
  await flick(guest, 20);
  await sprayed(guest, "$20");
  await host.getByRole("button", { name: "Pause spraying" }).click();
  await expect(hall.getByText("Short break")).toBeVisible();
  await look(guest, "guest-hall-paused");
  await host.getByRole("button", { name: "Resume spraying" }).click();
  await expect(hall.getByText("Short break")).toBeHidden();

  await hall.getByRole("button", { name: "Open the hall" }).click();
  await host.getByRole("button", { name: "End the party" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "End the party" }).click();
  await expect(hall.getByText("Thank you from Bisi")).toBeVisible();
  await look(guest, "guest-hall-thanks-open");
  await hall.getByRole("button", { name: "Close the hall" }).click();
  await expect(guest.getByText("Came back to you")).toBeVisible();
  await look(guest, "guest-hall-thanks");
});

test("the hall on a phone is silent until its guest asks for sound", async ({ browser }) => {
  const { guest } = await party(browser);
  await listen(guest);
  await guest.reload();
  const hall = hallOf(guest);
  await flick(guest, 5);
  await sprayed(guest, "$5");
  expect(await loudness(guest)).toBe(0);
  await hall.getByRole("button", { name: "Sound off" }).click();
  await expect(hall.getByRole("button", { name: "Sound on" })).toBeVisible();
  await expect.poll(() => loudness(guest)).toBeGreaterThan(0.03);
  await hall.getByRole("button", { name: "Open the hall" }).click();
  await hall.getByRole("slider", { name: "Volume" }).fill("0");
  await expect.poll(() => loudness(guest)).toBeLessThan(0.001);
  await hall.getByRole("slider", { name: "Volume" }).fill("60");
  await expect.poll(() => loudness(guest)).toBeGreaterThan(0.02);
  // Closing the hall is no reason for the music to stop.
  await guest.keyboard.press("Escape");
  await expect.poll(() => loudness(guest)).toBeGreaterThan(0.02);
  await hall.getByRole("button", { name: "Sound on" }).click();
  await expect.poll(() => loudness(guest)).toBe(0);
});
