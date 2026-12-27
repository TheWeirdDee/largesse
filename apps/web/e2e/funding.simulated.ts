import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { look } from "./look";
import { device, PHONE } from "./play";

/** A party where guests bring their own wallet, at the step where they choose one. */
async function atTheWallets(page: Page, beforeWallets: () => Promise<unknown> = async () => {}) {
  const celebrantAddress = await (await fetch("http://127.0.0.1:8788/")).text();
  const token = randomBytes(32).toString("hex");
  const details = { name: "Mama turns 60", celebrantName: "Mama", hostName: "Kemi", date: null };
  const response = await fetch("http://localhost:8787/parties", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...details, celebrantAddress, token }),
  });
  const { code } = await response.json();
  await page.goto(`/p/${code}`);
  await page.getByRole("button", { name: "Join the party" }).click();
  await page.getByLabel("Your name").fill("Aunty Ronke");
  await beforeWallets();
  await page.getByRole("button", { name: "Continue" }).click();
}

for (const wallet of ["Albedo", "xBull"]) {
  test(`a guest whose browser blocks ${wallet}'s window is told so`, async ({ browser }) => {
    const phone = await device(browser, PHONE);
    // What a browser does with a window it blocks.
    await phone.addInitScript(() => {
      window.open = () => null;
    });
    await atTheWallets(phone);
    await phone.getByRole("button", { name: wallet }).click();
    await expect(phone.getByText("No wallet opened.")).toBeInViewport({ ratio: 1 });
    // Nothing is stuck: the wallets are there to try again.
    await expect(phone.getByRole("button", { name: wallet })).toBeEnabled();
    await look(phone, `funding-blocked-${wallet}`);
  });
}

test("a browser that can't keep a budget is never asked for money", async ({ browser }) => {
  const phone = await device(browser, PHONE);
  await phone.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await atTheWallets(phone);
  await expect(phone.getByText("This browser can't keep a budget safe.")).toBeVisible();
  await expect(phone.getByRole("button", { name: "Copy the invitation link" })).toBeVisible();
  await expect(phone.getByRole("button", { name: "Albedo" })).toHaveCount(0);
  await expect(phone.getByRole("button", { name: /^Fund/ })).toHaveCount(0);
  await look(phone, "funding-forgetful");
});

test("a guest who closes the wallet's window can try again", async ({ browser }) => {
  const phone = await device(browser, PHONE);
  await phone.addInitScript(() => {
    window.open = () => Object.assign(Object.create(null), { closed: true, close: () => {} });
  });
  await atTheWallets(phone);
  await phone.getByRole("button", { name: "Albedo" }).click();
  await expect(
    phone.getByText("The wallet closed before it answered. Nothing left your account."),
  ).toBeInViewport();
  await expect(phone.getByRole("button", { name: "Albedo" })).toBeEnabled();
});

test("wallets that don't load can be loaded again", async ({ browser }) => {
  const phone = await device(browser, PHONE);
  const scripts = "**/_next/static/chunks/**";
  await atTheWallets(phone, () => phone.route(scripts, (route) => route.abort()));
  await expect(phone.getByText("The wallets didn't load.")).toBeVisible();
  await look(phone, "funding-wallets-broken");
  await phone.unroute(scripts);
  await phone.getByRole("button", { name: "Try again" }).click();
  await phone.getByRole("button", { name: "Join the party" }).click();
  await phone.getByLabel("Your name").fill("Aunty Ronke");
  await phone.getByRole("button", { name: "Continue" }).click();
  await expect(phone.getByRole("button", { name: "Albedo" })).toBeVisible();
});
