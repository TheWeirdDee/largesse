import { randomBytes } from "node:crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { Asset, Keypair, Operation, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "../lib/network";
import { look } from "./look";
import { device, flick, PHONE, sprayed } from "./play";
import { TestWallet } from "./wallet";

/**
 * Wallets in every state somebody can bring, on testnet, for the host and for a guest. What counts
 * is what Horizon says about the account afterwards, never what the page says.
 */
const RELAY = process.env.E2E_RELAY_URL ?? "http://localhost:8787";
const SCREENS = { desktop: {}, phone: PHONE };

interface Balance {
  balance: string;
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  is_authorized?: boolean;
}

/** The dollars an account holds according to Stellar's own Horizon. Null without a trustline. */
async function onLedger(address: string): Promise<{ exists: boolean; dollars: string | null }> {
  const reply = await fetch(`${NETWORK.horizonUrl}/accounts/${address}`);
  if (reply.status === 404) return { exists: false, dollars: null };
  const { balances }: { balances: Balance[] } = await reply.json();
  const held = balances.find(
    (one) => one.asset_code === NETWORK.assetCode && one.asset_issuer === NETWORK.assetIssuer,
  );
  return { exists: true, dollars: held?.is_authorized ? held.balance : null };
}

/** The transactions this wallet signed itself, for the record. */
async function record(what: string, address: string) {
  const reply = await fetch(`${NETWORK.horizonUrl}/accounts/${address}/operations?limit=20`);
  const { _embedded } = await reply.json();
  const operations: { type: string; transaction_hash: string }[] = _embedded.records;
  const steps = operations.map(({ type, transaction_hash: hash }) => ({ type, hash }));
  console.log(JSON.stringify({ what, address, ...(await onLedger(address)), steps }));
}

const friendbot = async (address: string) => {
  const reply = await fetch(`https://friendbot.stellar.org/?addr=${address}`);
  if (!reply.ok) throw new Error(`Friendbot answered ${reply.status}`);
};

async function addDollar(key: Keypair) {
  const server = new rpc.Server(NETWORK.rpcUrl);
  const asset = new Asset(NETWORK.assetCode, NETWORK.assetIssuer);
  const tx = new TransactionBuilder(await server.getAccount(key.publicKey()), {
    fee: "100000",
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimeout(60)
    .build();
  tx.sign(key);
  const { hash } = await server.sendTransaction(tx);
  expect((await server.pollTransaction(hash)).status).toBe("SUCCESS");
}

const STATES = {
  /** Never seen by the network. */
  fresh: { ready: async (_key: Keypair) => {}, approvals: 1 },
  activated: { ready: (key: Keypair) => friendbot(key.publicKey()), approvals: 1 },
  prepared: {
    ready: async (key: Keypair) => {
      await friendbot(key.publicKey());
      await addDollar(key);
    },
    approvals: 0,
  },
};

async function walletIn(state: (typeof STATES)[keyof typeof STATES]) {
  const key = Keypair.random();
  await state.ready(key);
  return new TestWallet(key);
}

async function atTheCelebrant(browser: Browser, screen: object, wallet?: TestWallet) {
  const host = await device(browser, screen);
  await wallet?.installIn(host.context());
  await host.goto("/app/host");
  await host.getByLabel("Party name").fill("Onboarding test");
  await host.getByLabel("Your name").fill("Largesse test");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByLabel("Celebrant's name").fill("Test celebrant");
  return host;
}

async function createParty(host: Page): Promise<string> {
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByRole("button", { name: "Create the party" }).click();
  await expect(host.getByRole("heading", { name: "Invite guests" })).toBeVisible();
  return /\/app\/host\/([A-Z0-9]{6})/.exec(host.url())?.[1] ?? "";
}

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

for (const [kind, screen] of Object.entries(SCREENS)) {
  for (const [name, state] of Object.entries(STATES)) {
    test(`host, ${kind}: a ${name} wallet on the same device`, async ({ browser }) => {
      const wallet = await walletIn(state);
      const host = await atTheCelebrant(browser, screen, wallet);
      await host.getByRole("button", { name: "The wallet is on this device" }).click();
      await host.getByRole("button", { name: "Freighter" }).click();
      await expect(host.getByText("This account can receive dollars.")).toBeVisible();
      await expect(host.getByLabel("Celebrant's Stellar address")).toHaveValue(wallet.address);
      expect(wallet.asked).toBe(state.approvals);
      expect(await onLedger(wallet.address)).toEqual({ exists: true, dollars: "0.0000000" });
      await record(`host ${kind} ${name}`, wallet.address);
    });

    test(`guest, ${kind}: a ${name} wallet, up to the first note`, async ({ browser, baseURL }) => {
      const wallet = await walletIn(state);
      const response = await fetch(`${RELAY}/parties`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: baseURL ?? "" },
        body: JSON.stringify({
          name: "Onboarding test",
          celebrantName: "Test celebrant",
          celebrantAddress: NETWORK.testCelebrant,
          hostName: "Largesse test",
          date: null,
          token: randomBytes(32).toString("hex"),
        }),
      });
      const { code } = await response.json();
      const guest = await device(browser, screen);
      await wallet.installIn(guest.context());
      await guest.goto(`/p/${code}`);
      await guest.getByRole("button", { name: "Join the party" }).click();
      await guest.getByLabel("Your name").fill("Aunty Ronke");
      await guest.getByRole("button", { name: "Continue" }).click();
      await guest.getByRole("button", { name: "Freighter" }).click();
      await guest.getByRole("button", { name: "Set it up with free test dollars" }).click();
      await expect(guest.getByText("$250 available")).toBeVisible();
      expect(wallet.asked).toBe(state.approvals);
      expect(await onLedger(wallet.address)).toEqual({ exists: true, dollars: "250.0000000" });
      await guest.getByText("$20", { exact: true }).click();
      await guest.getByRole("button", { name: "Fund $20" }).click();
      await expect(guest.getByText("Flick it up, or tap")).toBeVisible();
      expect(await onLedger(wallet.address)).toEqual({ exists: true, dollars: "230.0000000" });
      await flick(guest, 5);
      await sprayed(guest, "$5");
      await record(`guest ${kind} ${name}`, wallet.address);
    });
  }
}

test("a host sends the link, the celebrant sets up on a phone, and is paid", async ({
  browser,
}) => {
  const wallet = new TestWallet();
  const host = await atTheCelebrant(browser, {
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await host.getByLabel("Celebrant's Stellar address").fill(wallet.address);
  await expect(host.getByText("nobody has opened its testnet account yet")).toBeVisible();
  await host.getByRole("button", { name: "Copy a setup link for the celebrant" }).click();
  const link = await host.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain(`/app/receive#${wallet.address}`);

  const phone = await device(browser, PHONE);
  await wallet.installIn(phone.context());
  await phone.goto(link);
  wallet.declines = true;
  await phone.getByRole("button", { name: "Freighter" }).click();
  await expect(phone.getByText("Your wallet declined. Nothing left your account.")).toBeVisible();
  await expect(phone.getByText("Your testnet account is open. One step is left")).toBeVisible();
  await look(phone, "receive-declined");
  expect(await onLedger(wallet.address)).toEqual({ exists: true, dollars: null });
  wallet.declines = false;
  await phone.getByRole("button", { name: "Carry on" }).click();
  await expect(phone.getByText("Your account can receive dollars.")).toBeVisible();
  expect(await onLedger(wallet.address)).toEqual({ exists: true, dollars: "0.0000000" });

  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
  const code = await createParty(host);

  // The point of it all: what a guest sprays reaches the account that was just set up.
  const guest = await device(browser, PHONE);
  const payer = new TestWallet();
  await payer.installIn(guest.context());
  await guest.goto(`/p/${code}`);
  await guest.getByRole("button", { name: "Join the party" }).click();
  await guest.getByLabel("Your name").fill("Aunty Ronke");
  await guest.getByRole("button", { name: "Continue" }).click();
  await guest.getByRole("button", { name: "Freighter" }).click();
  await guest.getByRole("button", { name: "Set it up with free test dollars" }).click();
  await guest.getByText("$20", { exact: true }).click();
  await guest.getByRole("button", { name: "Fund $20" }).click();
  await flick(guest, 5);
  await sprayed(guest, "$5");
  await host.getByRole("button", { name: "End the party" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "End the party" }).click();
  await expect(host.getByText("$5 paid to Test celebrant in one transaction.")).toBeVisible();
  expect(await onLedger(wallet.address)).toEqual({ exists: true, dollars: "5.0000000" });
  expect(await onLedger(payer.address)).toEqual({ exists: true, dollars: "245.0000000" });
  await record(`link, party ${code}`, wallet.address);
});

test("a guest who declines and loses the connection picks up where they stopped", async ({
  browser,
  baseURL,
}) => {
  const wallet = new TestWallet();
  const host = await atTheCelebrant(browser, {});
  await host.getByRole("button", { name: "Use our test celebrant" }).click();
  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
  const code = await createParty(host);
  const phone = await device(browser, PHONE);
  await wallet.installIn(phone.context());
  await phone.goto(`${baseURL}/p/${code}`);
  await phone.getByRole("button", { name: "Join the party" }).click();
  await phone.getByLabel("Your name").fill("Aunty Ronke");
  await phone.getByRole("button", { name: "Continue" }).click();
  await phone.getByRole("button", { name: "Freighter" }).click();
  const setUp = phone.getByRole("button", { name: "Set it up with free test dollars" });
  wallet.declines = true;
  await setUp.click();
  await expect(phone.getByText("Your wallet declined.")).toBeVisible();
  await expect(phone.getByText("Your testnet account is open. One step is left")).toBeVisible();
  wallet.declines = false;

  // What a phone does to a page that is behind the wallet: the first copy never leaves it.
  let lost = 0;
  await phone.route(`${NETWORK.rpcUrl}/**`, (route) => {
    if (route.request().postData()?.includes('"sendTransaction"') && lost === 0) {
      lost++;
      return route.abort();
    }
    return route.continue();
  });
  await setUp.click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  expect(lost).toBe(1);
  expect(wallet.asked).toBe(2);
  expect(await onLedger(wallet.address)).toEqual({ exists: true, dollars: "250.0000000" });
  await record("guest interrupted", wallet.address);
});

test("the dollar's issuer is turned away as a celebrant", async ({ browser, baseURL }) => {
  const host = await atTheCelebrant(browser, PHONE);
  await host.getByLabel("Celebrant's Stellar address").fill(NETWORK.assetIssuer);
  await expect(host.getByText("This account issues the test dollar")).toBeVisible();
  await host.getByRole("button", { name: "Continue" }).click();
  await expect(host.getByRole("button", { name: "Create the party" })).toHaveCount(0);
  const response = await fetch(`${RELAY}/parties`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseURL ?? "" },
    body: JSON.stringify({
      name: "Issuer test",
      celebrantName: "Issuer",
      celebrantAddress: NETWORK.assetIssuer,
      hostName: "Largesse test",
      date: null,
      token: randomBytes(32).toString("hex"),
    }),
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "receive" });
});
