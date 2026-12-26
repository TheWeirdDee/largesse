import { type Browser, expect, type Page, test } from "@playwright/test";
import { NETWORK } from "../lib/network";
import { look } from "./look";
import { TestWallet } from "./wallet";

const PHONE = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };

async function device(browser: Browser, options = {}): Promise<Page> {
  const context = await browser.newContext(options);
  return context.newPage();
}

async function flick(page: Page, note: number) {
  await page.getByRole("radio", { name: `$${note}`, exact: true }).check({ force: true });
  await page.getByRole("button", { name: `Flick $${note}`, exact: true }).click();
}

const sprayed = (page: Page, amount: string) =>
  expect(
    page.locator("dt", { hasText: "Sprayed" }).locator("xpath=following-sibling::dd"),
  ).toHaveText(amount);

test("a host, a hall and two guests who pay for themselves", async ({ browser }) => {
  const host = await device(browser);
  await host.goto("/host");
  await look(host, "host-1-party");
  await host.getByLabel("Party name").fill("Ngozi weds Emeka");
  await host.getByLabel("Your name").fill("Uncle Chidi");
  await host.getByRole("button", { name: "Continue" }).click();

  await host.getByLabel("Celebrant's Stellar address").fill("not an address");
  await host.getByRole("button", { name: "Continue" }).click();
  await expect(host.getByText("That isn't a Stellar address.")).toBeVisible();
  await host.getByLabel("Celebrant's Stellar address").fill(new TestWallet().address);
  await expect(host.getByText("This account can't receive dollars yet.")).toBeVisible();
  await look(host, "host-2-celebrant");
  await host.getByRole("button", { name: "Use our test celebrant" }).click();
  await host.getByLabel("Celebrant's name").fill("Ngozi and Emeka");
  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
  await host.getByRole("button", { name: "Continue" }).click();

  await expect(host.getByText(NETWORK.testCelebrant)).toBeVisible();
  await look(host, "host-3-review");
  await host.getByRole("button", { name: "Create the party" }).click();
  await expect(host.getByRole("heading", { name: "Invite guests" })).toBeVisible();
  const code = /\/host\/([A-Z0-9]{6})$/.exec(host.url())?.[1];
  if (!code) throw new Error(`No party code in ${host.url()}`);
  await look(host, "host-4-invite");

  const hall = await device(browser, { viewport: { width: 1920, height: 1080 } });
  await hall.goto(`/hall/${code}`);
  await expect(hall.getByText("Who's spraying first?")).toBeVisible();
  await look(hall, "hall-1-waiting");

  const phones: Page[] = [];
  for (const [name, place] of [
    ["Aunty Ronke", "Houston"],
    ["Cousin Femi", ""],
  ] as const) {
    const wallet = new TestWallet();
    const phone = await device(browser, PHONE);
    await wallet.installIn(phone.context());
    await phone.goto(`/p/${code}`);
    await expect(phone.getByRole("button", { name: "Join the party" })).toBeVisible();
    await look(phone, "guest-1-invitation");
    await phone.getByRole("button", { name: "Join the party" }).click();
    await look(phone, "guest-2-name");
    await phone.getByLabel("Your name").fill(name);
    await phone.getByLabel("Where you are").fill(place);
    await phone.getByRole("button", { name: "Continue" }).click();
    await expect(phone.getByRole("button", { name: "Freighter" })).toBeVisible();
    await look(phone, "guest-3-wallet");
    await phone.getByRole("button", { name: "Freighter" }).click();
    await phone.getByRole("button", { name: "Set it up with free test dollars" }).click();
    await expect(phone.getByText("$250 available")).toBeVisible();

    wallet.declines = true;
    await phone.getByText("$20", { exact: true }).click();
    await phone.getByRole("button", { name: "Fund $20" }).click();
    await expect(phone.getByText("Your wallet declined.")).toBeVisible();
    await look(phone, "guest-4-budget");
    wallet.declines = false;
    await phone.getByRole("button", { name: "Fund $20" }).click();
    await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
    phones.push(phone);
  }
  const [ronke, femi] = phones;
  if (!ronke || !femi) throw new Error("Both guests should be in");

  await flick(ronke, 5);
  await flick(ronke, 1);
  await sprayed(ronke, "$6");
  await expect(hall.getByText("Aunty Ronke").first()).toBeVisible();
  await look(ronke, "guest-5-spraying");
  await look(hall, "hall-2-spraying");
  await flick(femi, 20);
  await expect(femi.getByText("You've sprayed your whole budget.")).toBeVisible();
  await look(femi, "guest-6-spent");
  await look(host, "host-5-console");

  // A refresh finds the same budget and the same total.
  await ronke.reload();
  await sprayed(ronke, "$6");

  // Notes thrown without a connection are kept, and land once.
  await ronke.context().setOffline(true);
  await flick(ronke, 5);
  await expect(ronke.getByText("Saved. It will land when you're back online.")).toBeVisible();
  await look(ronke, "guest-7-offline");
  await sprayed(ronke, "$6");
  await ronke.context().setOffline(false);
  await sprayed(ronke, "$11");

  await host.getByRole("button", { name: "Pause spraying" }).click();
  await expect(ronke.getByText("The host has paused spraying.")).toBeVisible();
  await expect(hall.getByText("Short break")).toBeVisible();
  await look(ronke, "guest-8-paused");
  await look(hall, "hall-3-paused");
  await host.getByRole("button", { name: "Resume spraying" }).click();
  await host.getByRole("button", { name: "Hide name: Cousin Femi" }).click();
  await expect(hall.getByText("A guest").first()).toBeVisible();

  await host.getByRole("button", { name: "End the party" }).click();
  await look(host, "host-6-ending");
  await host.getByRole("dialog").getByRole("button", { name: "End the party" }).click();
  await expect(host.getByText("$31 paid to Ngozi and Emeka in one transaction.")).toBeVisible();
  await expect(hall.getByText("Thank you from Ngozi and Emeka")).toBeVisible();
  await expect(ronke.getByText("Thank you for coming")).toBeVisible();
  await look(host, "host-7-settled");
  await look(hall, "hall-4-thanks");
  await look(ronke, "guest-9-thanks");

  await host.getByRole("link", { name: "Open the register" }).click();
  await expect(host.getByRole("cell", { name: "Matches" })).toHaveCount(2);
  await expect(host.getByRole("rowheader", { name: "A guest" })).toBeVisible();
  await look(host, "register-1440");
  await ronke.goto(`/r/${code}`);
  await expect(ronke.getByText("Matches").first()).toBeVisible();
  await look(ronke, "register-390");
  const download = host.waitForEvent("download");
  await host.getByRole("button", { name: "Save as CSV" }).click();
  expect((await download).suggestedFilename()).toBe(`largesse-${code}.csv`);
});

test("the demo party, start to finish on a phone", async ({ browser }) => {
  const phone = await device(browser, PHONE);
  await phone.goto("/demo");
  await phone.getByRole("button", { name: "Open the demo party" }).click();
  await expect(phone.getByText("You're spraying as")).toBeVisible();
  await expect(phone.getByRole("button", { name: "End the party" })).toBeDisabled();
  await flick(phone, 100);
  await sprayed(phone, "$100");
  await look(phone, "demo-2-spraying");
  await phone.getByText("Tunde", { exact: true }).first().click();
  await flick(phone, 20);
  await sprayed(phone, "$20");
  await phone.reload();
  await sprayed(phone, "$100");
  await phone.getByRole("button", { name: "End the party" }).click();
  await expect(phone.getByText("$120 paid to the celebrant in one transaction.")).toBeVisible();
  await look(phone, "demo-3-settled");
});

test("a phone that can't get through keeps its notes", async ({ browser }) => {
  const phone = await device(browser, PHONE);
  let reachable = true;
  await phone.context().routeWebSocket(/\/live$/, (socket) => {
    if (reachable) socket.connectToServer();
    else socket.close();
  });
  await phone.goto("/demo");
  await phone.getByRole("button", { name: "Open the demo party" }).click();
  await expect(phone.getByText("You're spraying as")).toBeVisible();
  const code = new URL(phone.url()).hash.slice(1);

  await phone.goto(`/p/${code}`);
  await phone.getByRole("button", { name: "Join the party" }).click();
  await phone.getByLabel("Your name").fill("Mama Tobi");
  await phone.getByRole("button", { name: "Continue" }).click();
  await phone.getByRole("button", { name: "Use a demo budget of $200" }).click();
  await flick(phone, 20);
  await sprayed(phone, "$20");

  reachable = false;
  await phone.reload();
  await expect(phone.getByText("Reconnecting")).toBeVisible();
  await flick(phone, 5);
  await expect(phone.getByText("Saved. It will land when you're back online.")).toBeVisible();
  await sprayed(phone, "$20");
  reachable = true;
  await sprayed(phone, "$25");
});

test("a code nobody has", async ({ page }) => {
  await page.goto("/p/ZZZZZZ");
  await expect(page.getByText("No party has that code.")).toBeVisible();
  await page.goto("/r/ZZZZZZ");
  await expect(page.getByText("No party has that code.")).toBeVisible();
  await page.goto("/host/ZZZZZZ");
  await expect(page.getByText("This page is for the host")).toBeVisible();
});
