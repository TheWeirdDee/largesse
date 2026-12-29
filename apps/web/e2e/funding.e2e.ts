import { randomBytes } from "node:crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { NETWORK } from "../lib/network";
import { look } from "./look";
import { device, flick, PHONE, sprayed } from "./play";
import { TestWallet } from "./wallet";

/** Budgets whose opening is cut off halfway, with real transactions on testnet. */
const RELAY = process.env.E2E_RELAY_URL ?? "http://localhost:8787";

async function post(path: string, body: object, origin: string, token?: string) {
  const response = await fetch(RELAY + path, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: ${await response.text()}`);
  return response.json();
}

/** A guest with a new wallet that holds test dollars, one tap away from funding $20. */
async function readyToFund(browser: Browser, origin: string) {
  const token = randomBytes(32).toString("hex");
  const { code } = await post(
    "/parties",
    {
      name: "Interrupted funding test",
      celebrantName: "Test celebrant",
      celebrantAddress: NETWORK.testCelebrant,
      hostName: "Largesse test",
      date: null,
      token,
    },
    origin,
  );
  const wallet = new TestWallet();
  const phone = await device(browser, PHONE);
  await wallet.installIn(phone.context());
  await phone.goto(`/p/${code}`);
  await phone.getByRole("button", { name: "Join the party" }).click();
  await phone.getByLabel("Your name").fill("Aunty Ronke");
  await phone.getByRole("button", { name: "Continue" }).click();
  await phone.getByRole("button", { name: "Freighter" }).click();
  await phone.getByRole("button", { name: "Set it up with free test dollars" }).click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  await phone.getByText("$20", { exact: true }).click();
  return { code, token, wallet, phone };
}

const fund = (phone: Page) => phone.getByRole("button", { name: "Fund $20" }).click();

test("a budget whose slip can't be kept is never sent to Stellar", async ({ browser, baseURL }) => {
  const { wallet, phone } = await readyToFund(browser, baseURL ?? "");
  let sent = 0;
  phone.on("request", (request) => {
    if (request.postData()?.includes('"sendTransaction"')) sent++;
  });
  // The storage fills up between the check and the slip.
  await phone.evaluate(() => {
    const keep = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, text) {
      if (name.startsWith("largesse.slip.")) throw new DOMException("Full", "QuotaExceededError");
      keep.call(this, name, text);
    };
  });
  const signatures = wallet.asked;
  await fund(phone);
  await expect(phone.getByText("This browser can't keep a budget safe.")).toBeVisible();
  expect(wallet.asked).toBe(signatures + 1);
  expect(sent).toBe(0);
});

test("a page closed while Stellar confirms finds its budget again", async ({
  browser,
  baseURL,
}) => {
  const { wallet, phone } = await readyToFund(browser, baseURL ?? "");
  await fund(phone);
  await expect(phone.getByText("Waiting for Stellar to confirm")).toBeVisible();
  await phone.reload();
  await expect(phone.getByText("You already have a $20 budget at this party.")).toBeVisible();
  await look(phone, "funding-interrupted");
  const signatures = wallet.asked;
  // It may take a moment more to confirm. Asking early has to be harmless, and once the guest is in
  // there is nothing left to ask.
  const ask = phone.getByRole("button", { name: /Carry on spraying|Check again/ });
  await expect(async () => {
    if (await ask.isVisible()) await ask.click({ timeout: 2000 });
    await expect(phone.getByText("Flick it up, or tap")).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 90_000 });
  await flick(phone, 5);
  await sprayed(phone, "$5");
  expect(wallet.asked).toBe(signatures);
});

test("a server that's away after the funding is asked again, without paying twice", async ({
  browser,
  baseURL,
}) => {
  const { wallet, phone } = await readyToFund(browser, baseURL ?? "");
  const joining = /\/parties\/\w+\/guests$/;
  await phone.route(joining, (route) => route.abort());
  await fund(phone);
  await expect(
    phone.getByText("Your budget is open on Stellar, but the party server hasn't checked it yet."),
  ).toBeVisible();
  await look(phone, "funding-unchecked");
  const signatures = wallet.asked;
  await phone.unroute(joining);
  await phone.getByRole("button", { name: "Check again" }).click();
  await flick(phone, 5);
  await sprayed(phone, "$5");
  expect(wallet.asked).toBe(signatures);
});

test("a payment whose answer was lost comes back in full when the party has ended", async ({
  browser,
  baseURL,
}) => {
  const { code, token, phone } = await readyToFund(browser, baseURL ?? "");
  const joining = /\/parties\/\w+\/guests$/;
  await phone.route(joining, (route) => route.abort());
  await fund(phone);
  // The server is told that the party is over before the phone gets through to it.
  await expect(phone.getByRole("button", { name: "Check again" })).toBeVisible();
  await post(`/parties/${code}`, { do: "end" }, baseURL ?? "", token);
  await phone.unroute(joining);
  await phone.reload();
  await expect(phone.getByText("Came back to you")).toBeVisible({ timeout: 120_000 });
  await look(phone, "funding-too-late");
});

test("a party that ends while the wallet is open takes nobody's money", async ({
  browser,
  baseURL,
}) => {
  const { code, token, wallet, phone } = await readyToFund(browser, baseURL ?? "");
  let sent = 0;
  phone.on("request", (request) => {
    if (request.postData()?.includes('"sendTransaction"')) sent++;
  });
  // First the guest changes their mind, and their place is free again.
  wallet.declines = true;
  await fund(phone);
  await expect(phone.getByText("Your wallet declined.")).toBeVisible();
  wallet.declines = false;
  const signatures = wallet.asked;
  wallet.meanwhile = async () => {
    await post(`/parties/${code}`, { do: "end" }, baseURL ?? "", token);
  };
  await fund(phone);
  await expect.poll(() => wallet.asked).toBe(signatures + 1);
  await expect(phone.getByText(/The party ended before you paid/)).toBeVisible();
  await look(phone, "funding-ended-meanwhile");
  expect(sent).toBe(0);
});
