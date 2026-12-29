import { readFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { look } from "./look";
import { device, flick, joinDemo, openDemo, PHONE, sprayed, waiting } from "./play";

/** See apps/relay/test/simulate.ts for what can be made to go wrong. */
const make = async (order: string) => {
  const response = await fetch(`http://127.0.0.1:8788/${order}`);
  if (!response.ok) throw new Error(`${order}: ${await response.text()}`);
  return response.text();
};

test.beforeEach(() => make("reset"));
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const endParty = async (host: Page) => {
  await host.getByRole("button", { name: "End the party" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "End the party" }).click();
};

interface Night {
  code: string;
  host: Page;
  phone: Page;
  /** The guest's id at the party. */
  guest: string;
}

/** A host's console, and a guest on a phone of their own who has sprayed $20. */
async function night(browser: Browser): Promise<Night> {
  const host = await device(browser);
  const code = await openDemo(host);
  await host.goto(`/app/host/${code}`);
  await expect(host.getByText("Ready to spray", { exact: true })).toBeVisible();
  const phone = await device(browser, PHONE);
  await joinDemo(phone, code, "Aunty Ronke");
  await flick(phone, 20);
  await sprayed(phone, "$20");
  const guest = await phone.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}").guest,
    `largesse.slip.${code}.me`,
  );
  return { code, host, phone, guest };
}

/** Makes the budget one the guest paid for, which is how the app treats it from then on. */
const ownBudget = (page: Page, code: string) =>
  page.evaluate((key) => {
    const slip = JSON.parse(localStorage.getItem(key) ?? "{}");
    localStorage.setItem(key, JSON.stringify({ ...slip, demo: false }));
  }, `largesse.slip.${code}.me`);

test("a refund that bounces keeps the party open until the money is back", async ({ browser }) => {
  const { code, host, phone, guest } = await night(browser);
  await ownBudget(phone, code);
  await phone.reload();
  await sprayed(phone, "$20");
  const hall = await device(browser, { viewport: { width: 1920, height: 1080 } });
  await hall.goto(`/hall/${code}`);

  await make(`bounce/${guest}`);
  await endParty(host);
  await expect(host.getByText(/\$180 is still in the demo budgets/)).toBeVisible();
  await expect(host.getByText("Partly settled")).toBeVisible();
  await expect(host.getByText("$180 refund waiting")).toBeVisible();
  await look(host, "trouble-refund-console");

  await expect(hall.getByText("Bisi is paid. A refund is still on its way.")).toBeVisible();
  await expect(hall.getByText("Thank you from Bisi")).toBeHidden();
  await look(hall, "trouble-refund-hall");

  await expect(phone.getByText("Still in your budget")).toBeVisible();
  await expect(phone.getByText(/Your wallet couldn't take the rest back/)).toBeVisible();
  await expect(phone.getByRole("link", { name: "Take the budget back" })).toHaveAttribute(
    "href",
    /^\/app\/recover\?budget=C/,
  );
  await look(phone, "trouble-refund-receipt");

  await host.goto(`/app/r/${code}`);
  const row = host.getByRole("row", { name: /Aunty Ronke/ });
  await expect(row).toContainText("Refund waiting, $180");
  await expect(row).not.toContainText("Complete");
  const books = host.locator("section", { hasText: "Where every dollar went" });
  await expect(books).toContainText("Put into budgets$600");
  await expect(books).toContainText("Collected for the celebrant$20");
  await expect(books).toContainText("Returned to guests$400");
  await expect(books).toContainText("Still in guest budgets$180");
  await expect(books).toContainText("It adds up.");
  await look(host, "trouble-refund-register");
  await phone.goto(`/app/r/${code}`);
  await expect(phone.getByText("Refund waiting, $180")).toBeVisible();
  await look(phone, "trouble-refund-register-phone");

  // The guest's wallet can take the dollar again, and the server notices by itself.
  await make("heal");
  await make(`recheck/${code}`);
  await expect(row).toContainText("Complete");
  await expect(books).toContainText("Returned to guests$580");
  await expect(books).toContainText("Still in guest budgets$0");
  await expect(hall.getByText("Thank you from Bisi")).toBeVisible();
  await phone.goto(`/p/${code}`);
  await expect(phone.getByText("$180")).toBeVisible();
  await expect(
    phone.locator("dt", { hasText: "Still in your budget" }).locator("xpath=following-sibling::dd"),
  ).toHaveText("$0");
});

test("money the celebrant's account can't take isn't shown as received", async ({ browser }) => {
  const { code, host, phone } = await night(browser);
  await make("holdPayouts");
  await endParty(host);
  await expect(host.getByText(/Bisi's account couldn't take \$20/)).toBeVisible();
  // The guest's own refund is back, but nobody may tell them that Bisi has been paid.
  await expect(phone.getByText("Collected for Bisi")).toBeVisible();
  await expect(phone.getByText(/We haven't seen this reach Bisi's account yet/)).toBeVisible();
  await expect(phone.getByText("Paid to Bisi")).toBeHidden();
  await look(phone, "trouble-held-receipt");

  await host.goto(`/app/r/${code}`);
  const row = host.getByRole("row", { name: /Aunty Ronke/ });
  await expect(row).toContainText("Payout waiting");
  await expect(row).not.toContainText("Complete");
  const books = host.locator("section", { hasText: "Where every dollar went" });
  await expect(books).toContainText("Collected for the celebrant$20");
  await expect(books).toContainText("Reached Bisi's account$0");
  await expect(books).toContainText("Kept by the party contract for now$20");
  await look(host, "trouble-held-register");

  await make("heal");
  await make(`recheck/${code}`);
  await expect(books).toContainText("Reached Bisi's account$20");
  await expect(books).not.toContainText("Kept by the party contract");
  await expect(row).toContainText("Complete");
  await expect(phone.getByText("Paid to Bisi")).toBeVisible();
  await expect(phone.getByText(/We haven't seen this reach/)).toBeHidden();
});

test("a payout nobody can see yet isn't called paid", async ({ browser }) => {
  const { code, host, phone } = await night(browser);
  const hall = await device(browser, { viewport: { width: 1920, height: 1080 } });
  await hall.goto(`/hall/${code}`);
  await make(`hideParty/${code}`);
  await endParty(host);
  await expect(
    host.getByText(/We can't see yet whether \$20 reached Bisi's account/),
  ).toBeVisible();
  await expect(host.getByText("Partly settled")).toBeVisible();
  await expect(hall.getByText("Checking that Bisi has the money")).toBeVisible();
  await expect(phone.getByText("Paid to Bisi")).toBeHidden();
  await look(host, "trouble-unseen-console");

  await make("heal");
  await make(`recheck/${code}`);
  await expect(host.getByText("$20 paid to Bisi in one transaction.")).toBeVisible();
  await expect(hall.getByText("Thank you from Bisi")).toBeVisible();
  await expect(phone.getByText("Paid to Bisi")).toBeVisible();
});

test("money that was sprayed and never collected is named", async ({ browser }) => {
  const { code, host, guest } = await night(browser);
  await make(`empty/${guest}`);
  await endParty(host);
  const missing = host.getByText(/\$20 of what was sprayed wasn't collected/);
  await expect(missing).toBeVisible();
  await look(host, "trouble-short-console");
  await host.goto(`/app/r/${code}`);
  await expect(missing).toBeVisible();
  const row = host.getByRole("row", { name: /Aunty Ronke/ });
  await expect(row).toContainText("Doesn't match");
  await look(host, "trouble-short-register");
});

test("a party that ends while the network is down settles once it's back", async ({ browser }) => {
  const { host, phone } = await night(browser);
  await make("silence");
  await endParty(host);
  await expect(host.getByText("Sending the final totals to Stellar")).toBeVisible();
  await expect(phone.getByText("The party is settling")).toBeVisible();
  await look(phone, "trouble-settling-receipt");
  await host.waitForTimeout(4000);
  await expect(host.getByText("Settled", { exact: true })).toBeHidden();
  await make("heal");
  await expect(host.getByText("$20 paid to Bisi in one transaction.")).toBeVisible({
    timeout: 45_000,
  });
  await expect(phone.getByText("Thank you for coming")).toBeVisible();
});

test("a pause holds back the notes of a phone that was away", async ({ browser }) => {
  const { host, phone } = await night(browser);
  await phone.context().setOffline(true);
  await flick(phone, 5);
  await flick(phone, 1);
  await expect(phone.getByText("Saved on this phone. It hasn't reached the party")).toBeVisible();
  await waiting(phone, "$6");
  await sprayed(phone, "$20");
  await look(phone, "trouble-offline");

  await host.getByRole("button", { name: "Pause spraying" }).click();
  await expect(host.getByText("Nobody can spray until you resume.")).toBeVisible();
  await phone.context().setOffline(false);
  await expect(phone.getByText("Saved on this phone until the host carries on.")).toBeVisible();
  await waiting(phone, "$6");
  await sprayed(phone, "$20");
  await look(phone, "trouble-paused");

  // Not even a refresh loses them.
  await phone.reload();
  await waiting(phone, "$6");
  await host.getByRole("button", { name: "Resume spraying" }).click();
  await sprayed(phone, "$26");
});

test("notes that never arrived are named on the receipt, and not charged", async ({ browser }) => {
  const { code, host, phone } = await night(browser);
  await phone.context().setOffline(true);
  await flick(phone, 5);
  await waiting(phone, "$5");
  await endParty(host);
  await expect(host.getByText("$20 paid to Bisi in one transaction.")).toBeVisible();
  await phone.context().setOffline(false);
  await expect(phone.getByText("Thank you for coming")).toBeVisible();
  await expect(phone.getByText("$5 never reached the party")).toBeVisible();
  await look(phone, "trouble-undelivered");
  await phone.reload();
  await expect(phone.getByText("$5 never reached the party")).toBeVisible();
  await host.goto(`/app/r/${code}`);
  const row = host.getByRole("row", { name: /Aunty Ronke/ });
  await expect(row).toContainText("Complete");
  await expect(row).toContainText("$20");
});

test("a lost receipt from the server doesn't count a note twice", async ({ browser }) => {
  const host = await device(browser);
  const code = await openDemo(host);
  const phone = await device(browser, PHONE);
  let deaf = false;
  await phone.context().routeWebSocket(/\/live$/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      if (!deaf) socket.send(message);
    });
  });
  await joinDemo(phone, code, "Mama Tobi");
  await flick(phone, 5);
  await sprayed(phone, "$5");
  deaf = true;
  await flick(phone, 20);
  await expect(host.getByText("Mama Tobi").first()).toBeVisible();
  await expect(phone.getByText("Sending")).toBeVisible();
  await sprayed(phone, "$5");
  await phone.reload();
  deaf = false;
  await phone.reload();
  await sprayed(phone, "$25");
  await flick(phone, 1);
  await sprayed(phone, "$26");
});

test("a browser that can't keep a budget slip says so", async ({ browser }) => {
  const host = await device(browser);
  const code = await openDemo(host);
  const token = await host.evaluate((key) => localStorage.getItem(key), `largesse.host.${code}`);
  const page = await device(browser, PHONE);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  // Spraying still works for as long as the page is open.
  await joinDemo(page, code, "Uncle Bayo");
  await expect(page.getByText("This browser won't remember you.")).toBeVisible();
  await flick(page, 5);
  await sprayed(page, "$5");
  // Nothing is called saved that isn't.
  await page.context().setOffline(true);
  await flick(page, 1);
  await waiting(page, "$1");
  await expect(page.getByText("Not sent yet, and this browser can't save it.")).toBeVisible();
  await expect(page.getByText("Saved on this phone")).toHaveCount(0);
  await look(page, "trouble-unsaved-note");
  await page.context().setOffline(false);
  await sprayed(page, "$6");

  await page.goto(`/app/host/${code}#${token}`);
  await expect(page.getByText("This browser won't remember that you're the host.")).toBeVisible();
  await look(page, "trouble-host-forgetful");
  await page.reload();
  await expect(page.getByRole("button", { name: "End the party" })).toBeVisible();
});

test("a phone that fills up during the party says so and loses no note", async ({ browser }) => {
  const { phone } = await night(browser);
  await phone.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await phone.context().setOffline(true);
  await flick(phone, 5);
  await expect(phone.getByText("Not sent yet, and this browser can't save it.")).toBeVisible();
  await phone.context().setOffline(false);
  await sprayed(phone, "$25");
  // The older slip is still there, and the server knows the rest.
  await phone.reload();
  await sprayed(phone, "$25");
});

test("a phone whose storage was cleared charges nothing twice and leads to the budget", async ({
  browser,
}) => {
  const { code, host, phone } = await night(browser);
  const channel = await phone.evaluate((key) => {
    const slip = JSON.parse(localStorage.getItem(key) ?? "{}");
    localStorage.clear();
    return slip.channel;
  }, `largesse.slip.${code}.me`);
  await phone.reload();
  await expect(phone.getByRole("button", { name: "Join the party" })).toBeVisible();
  await endParty(host);
  await expect(host.getByText("$20 paid to Bisi in one transaction.")).toBeVisible();
  await phone.goto(`/app/r/${code}`);
  await expect(phone.locator(`a[href*="${channel}"]`).first()).toBeAttached();
});

test("the host sees whose phones are connected", async ({ browser }) => {
  const { host, phone } = await night(browser);
  const row = host.getByRole("listitem").filter({ hasText: "Aunty Ronke" }).first();
  await expect(row).toContainText("Phone connected");
  await look(host, "host-console-live");
  await phone.close();
  await expect(row).toContainText("Phone away");
});

test("the host can keep what every guest signed", async ({ browser }) => {
  const { host } = await night(browser);
  const button = host.getByRole("button", { name: "Download signed totals" });
  await button.scrollIntoViewIfNeeded();
  await look(host, "host-console-totals");
  const [saved] = await Promise.all([host.waitForEvent("download"), button.click()]);
  expect(saved.suggestedFilename()).toMatch(/^largesse-\w{6}-signed-totals\.json$/);
  const { totals } = JSON.parse(readFileSync(await saved.path(), "utf8"));
  expect(totals).toEqual([
    {
      channel: expect.stringMatching(/^C\w{55}$/),
      amount: "200000000",
      signature: expect.stringMatching(/^[0-9a-f]{128}$/),
    },
  ]);
});

test("one careless tap never sprays the biggest note", async ({ browser }) => {
  const phone = await device(browser, PHONE);
  await openDemo(phone);
  await phone.getByRole("radio", { name: "$100", exact: true }).check({ force: true });
  const stack = phone.getByRole("button", { name: "Flick $100", exact: true });
  await stack.click();
  await expect(phone.getByText("That's a $100 note. Tap again to spray it")).toBeVisible();
  // Left alone, it forgets about the tap.
  await expect(phone.getByText("That's a $100 note.")).toBeHidden();
  await stack.click();
  await expect(phone.getByText("That's a $100 note.")).toBeVisible();
  await sprayed(phone, "$0");
  await stack.click();
  await sprayed(phone, "$100");
  // Small notes go with one tap, and a throw is never questioned.
  await phone.getByRole("radio", { name: "$20", exact: true }).check({ force: true });
  await phone.getByRole("button", { name: "Flick $20", exact: true }).click();
  await sprayed(phone, "$120");
});

/** Presses Tab until this has the focus, as somebody without a mouse has to. */
async function tabTo(page: Page, name: string) {
  const wanted = page.getByRole("button", { name, exact: true });
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(wanted).toBeFocused({ timeout: 50 });
  }).toPass({ timeout: 10_000, intervals: [0] });
}

test("a whole party with nothing but a keyboard, and without motion", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/app/demo");
  await tabTo(page, "Open the demo party");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Spraying as")).toBeVisible();
  await tabTo(page, "Flick $5");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await sprayed(page, "$10");
  // Arrow keys choose another note.
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowRight");
  await tabTo(page, "Flick $20");
  await page.keyboard.press("Enter");
  await sprayed(page, "$30");
  await tabTo(page, "End the party");
  await page.keyboard.press("Enter");
  await expect(page.getByText("The party is settled")).toBeVisible();
  await context.close();
});

test("the question before a party ends keeps the keyboard, and Escape leaves", async ({
  browser,
}) => {
  const host = await device(browser);
  const code = await openDemo(host);
  await host.goto(`/app/host/${code}`);
  const end = host.getByRole("button", { name: "End the party" });
  await end.focus();
  await host.keyboard.press("Enter");
  const dialog = host.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await host.keyboard.press("Tab");
    const behind = await host.evaluate(
      () => document.activeElement !== document.body && !document.activeElement?.closest("dialog"),
    );
    expect(behind).toBe(false);
  }
  await host.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(end).toBeFocused();
});
