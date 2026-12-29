import { randomBytes } from "node:crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { Keypair, Networks, xdr } from "@stellar/stellar-sdk";
import { NETWORK } from "../lib/network";
import { look } from "./look";
import { device, PHONE } from "./play";
import { TestWallet } from "./wallet";

/** What an account can lack, on a pretend ledger that can be told to lack it. */
const make = async (order: string) => {
  const response = await fetch(`http://127.0.0.1:8788/${order}`);
  if (!response.ok) throw new Error(`${order}: ${await response.text()}`);
  return response.text();
};

const DESKTOP = {};
const SCREENS = { desktop: DESKTOP, phone: PHONE };
const ADDRESS = "Celebrant's Stellar address";

test.beforeEach(() => make("reset"));
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

async function atTheCelebrant(browser: Browser, screen: object, wallet?: TestWallet) {
  const host = await device(browser, screen);
  await wallet?.installIn(host.context());
  await host.goto("/app/host");
  await host.getByLabel("Party name").fill("Mama turns 60");
  await host.getByLabel("Your name").fill("Kemi");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByLabel("Celebrant's name").fill("Mama");
  return host;
}

/** Horizon isn't part of the pretend ledger. This is all the page asks it. */
const horizonSays = (page: Page, balances: object[]) =>
  page.route(`${NETWORK.horizonUrl}/accounts/*`, (route) => route.fulfill({ json: { balances } }));

const STATES = {
  missing: "nobody has opened its testnet account yet",
  poor: "This account has too few test lumens",
  noTrustline: "it can't hold the test dollar yet",
  unauthorized: "This account isn't allowed to hold the test dollar",
  issuer: "This account issues the test dollar, so it can't be a celebrant",
} as const;

for (const [kind, screen] of Object.entries(SCREENS)) {
  test(`a host on a ${kind} is told what the account lacks`, async ({ browser }) => {
    const host = await atTheCelebrant(browser, screen);
    await horizonSays(host, []);
    await expect(host.getByText("Don't have the address, or no wallet yet?")).toBeVisible();
    await look(host, `host-${kind}-no-address`);
    for (const [state, sentence] of Object.entries(STATES)) {
      const { address } = new TestWallet();
      await make(`${state}/${address}`);
      await host.getByLabel(ADDRESS).fill(address);
      await expect(host.getByText(sentence)).toBeVisible();
      // Only an account that can be helped gets a link of its own.
      const helped = state !== "issuer" && state !== "unauthorized";
      const link = host.getByRole("button", { name: "Copy a setup link for the celebrant" });
      await expect(link).toHaveCount(helped ? 1 : 0);
      await host.getByRole("button", { name: "Continue" }).click();
      await expect(host.getByText("Who's being sprayed?")).toBeVisible();
      await look(host, `host-${kind}-${state}`);
    }
    await expect(host.getByText(NETWORK.assetIssuer)).toHaveCount(0);
  });
}

test("a host hears that the dollar an account holds is another one", async ({ browser }) => {
  const host = await atTheCelebrant(browser, PHONE);
  const { address } = new TestWallet();
  await horizonSays(host, [{ asset_code: "USD", asset_issuer: new TestWallet().address }]);
  await make(`noTrustline/${address}`);
  await host.getByLabel(ADDRESS).fill(address);
  await expect(host.getByText("This account holds a dollar from someone else")).toBeVisible();
});

test("a host whose check failed can check again", async ({ browser }) => {
  const host = await atTheCelebrant(browser, PHONE);
  await make("silence");
  await host.getByLabel(ADDRESS).fill(NETWORK.testCelebrant);
  await expect(host.getByText("We couldn't check that account.")).toBeVisible({ timeout: 30_000 });
  await make("heal");
  await make(`ready/${NETWORK.testCelebrant}`);
  await host.getByRole("button", { name: "Try again" }).click();
  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
});

test("the host's page notices when the celebrant is done, and survives a reload", async ({
  browser,
}) => {
  const host = await atTheCelebrant(browser, PHONE);
  await horizonSays(host, []);
  const { address } = new TestWallet();
  await make(`missing/${address}`);
  await host.getByLabel(ADDRESS).fill(address);
  await expect(host.getByText(STATES.missing)).toBeVisible();
  await make(`ready/${address}`);
  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
  await host.reload();
  await expect(host.getByLabel("Party name")).toHaveValue("Mama turns 60");
  await host.getByRole("button", { name: "Continue" }).click();
  await expect(host.getByLabel(ADDRESS)).toHaveValue(address);
});

test("a wallet other than the celebrant's never replaces the address by itself", async ({
  browser,
}) => {
  const wallet = new TestWallet();
  const host = await atTheCelebrant(browser, PHONE, wallet);
  await horizonSays(host, []);
  const { address } = new TestWallet();
  await make(`noTrustline/${address}`);
  await make(`ready/${wallet.address}`);
  await host.getByLabel(ADDRESS).fill(address);
  await host.getByRole("button", { name: "The wallet is on this device" }).click();
  await host.getByRole("button", { name: "Freighter" }).click();
  await expect(host.getByText(/^This wallet is .* but the party is set to pay/)).toBeVisible();
  await expect(host.getByLabel(ADDRESS)).toHaveValue(address);
  await look(host, "host-phone-stranger");
  await host.getByRole("button", { name: /^Prepare .* instead$/ }).click();
  await expect(host.getByLabel(ADDRESS)).toHaveValue(wallet.address);
  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
  expect(wallet.asked).toBe(0);
});

for (const [kind, screen] of Object.entries(SCREENS)) {
  test(`the setup link on a ${kind}`, async ({ browser }) => {
    const wallet = new TestWallet();
    const page = await device(browser, screen);
    await wallet.installIn(page.context());
    await horizonSays(page, []);

    const wrong = wallet.address.endsWith("A") ? "B" : "A";
    await page.goto(`/app/receive#${wallet.address.slice(0, -1)}${wrong}`);
    await expect(page.getByText("This link is damaged.")).toBeVisible();

    await make(`missing/${wallet.address}`);
    await page.goto(`/app/receive#${wallet.address}`);
    await expect(page.getByText(wallet.address)).toBeVisible();
    await expect(page.getByRole("button", { name: "Freighter" })).toBeVisible();
    await look(page, `receive-${kind}-wallets`);

    await make(`ready/${wallet.address}`);
    await expect(page.getByText("Your account can receive dollars.")).toBeVisible();
    await expect(page.getByText("The host's page shows it too")).toBeVisible();
    await look(page, `receive-${kind}-ready`);

    // Without an address in the link, the celebrant is told to send theirs.
    await page.goto("/app/receive");
    await page.getByRole("button", { name: "Freighter" }).click();
    await expect(page.getByRole("button", { name: "Copy your address" })).toBeVisible();
    await expect(page.getByText(wallet.address)).toBeVisible();
    await look(page, `receive-${kind}-send-address`);
  });
}

/** An open account, the way a Stellar server hands it out. */
function accountEntry(address: string) {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
  const entry = new xdr.AccountEntry({
    accountId,
    balance: 50_000_000n,
    seqNum: 41n,
    numSubEntries: 0,
    inflationDest: null,
    flags: 0,
    homeDomain: "",
    thresholds: new Uint8Array(4),
    signers: [],
    ext: xdr.AccountEntryExt.v0(),
  });
  return {
    latestLedger: 1,
    entries: [
      {
        key: key.toXDR("base64"),
        xdr: xdr.LedgerEntryData.account(entry).toXDR("base64"),
        lastModifiedLedgerSeq: 1,
      },
    ],
  };
}

test("a wallet on another network is caught before it is asked for anything", async ({
  browser,
}) => {
  const wallet = new TestWallet();
  const phone = await device(browser, PHONE);
  await wallet.installIn(phone.context());
  await phone.goto("/app/receive");
  wallet.network = Networks.PUBLIC;
  await phone.getByRole("button", { name: "Freighter" }).click();
  await expect(phone.getByText("Your wallet is on another network")).toBeInViewport();
  await expect(phone.getByText("pick Test Net from the network list")).toBeVisible();
  await look(phone, "wrong-network");
  // Switched, connected, and switched away again before the approval.
  await make(`noTrustline/${wallet.address}`);
  await phone.route(NETWORK.rpcUrl, async (route) => {
    wallet.network = Networks.PUBLIC;
    const { id } = route.request().postDataJSON();
    await route.fulfill({ json: { jsonrpc: "2.0", id, result: accountEntry(wallet.address) } });
  });
  wallet.network = NETWORK.passphrase;
  await phone.getByRole("button", { name: "Freighter" }).click();
  await expect(phone.getByText("Your wallet is on another network")).toBeInViewport();
  expect(wallet.asked).toBe(0);
});

test("a guest whose setup stops halfway sees how far it got", async ({ browser }) => {
  const celebrantAddress = await make("");
  const response = await fetch("http://localhost:8787/parties", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Mama turns 60",
      celebrantName: "Mama",
      hostName: "Kemi",
      date: null,
      celebrantAddress,
      token: randomBytes(32).toString("hex"),
    }),
  });
  const { code } = await response.json();
  const wallet = new TestWallet();
  const phone = await device(browser, PHONE);
  await wallet.installIn(phone.context());
  await make(`missing/${wallet.address}`);
  // The account is opened, and then Stellar can't be reached for the next step.
  await phone.route(`${NETWORK.rpcUrl}/**`, (route) => route.abort());
  await phone.goto(`/p/${code}`);
  await phone.getByRole("button", { name: "Join the party" }).click();
  await phone.getByLabel("Your name").fill("Aunty Ronke");
  await phone.getByRole("button", { name: "Continue" }).click();
  await phone.getByRole("button", { name: "Freighter" }).click();
  await expect(phone.getByText("This wallet has no testnet account yet.")).toBeVisible();
  await phone.getByRole("button", { name: "Set it up with free test dollars" }).click();
  await expect(phone.getByText("Stellar didn't answer")).toBeVisible();
  await expect(phone.getByText("Your testnet account is open. One step is left")).toBeVisible();
  await expect(phone.getByText("This wallet has no testnet account yet.")).toHaveCount(0);
  await expect(phone.getByText("The budget didn't open.")).toHaveCount(0);
  await look(phone, "guest-setup-halfway");
});
