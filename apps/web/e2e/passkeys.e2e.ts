import {
  type Approval,
  approvalChallenge,
  approve,
  budgetApproval,
  bytesToHex,
  contractAddress,
  dollars,
  openBudget,
  readPasskeyHolder,
  withApproval,
} from "@largesse/core";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { Keypair, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "../lib/network";
import { look } from "./look";
import { TestPasskeys } from "./passkey";
import { device, flick, PHONE, sprayed } from "./play";
import { TestWallet } from "./wallet";

/**
 * People with nothing but a passkey, on testnet. The passkeys come from Chromium's own stand-in for
 * a fingerprint reader. What counts is what Stellar says an account holds, never what a page says.
 */
const RELAY = process.env.E2E_RELAY_URL ?? "http://localhost:8787";
const server = new rpc.Server(NETWORK.rpcUrl);

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const holds = async (address: string) =>
  (await readPasskeyHolder(server, address, NETWORK.token)).dollars;

interface Stored {
  address: string;
  credentialId: string;
  publicKey: string;
}
const passkeyOf = (page: Page): Promise<Stored> =>
  page.evaluate(() => JSON.parse(localStorage.getItem("largesse.passkey") ?? "{}"));

async function phoneOf(browser: Browser) {
  const phone = await device(browser, PHONE);
  return { phone, passkeys: await TestPasskeys.on(phone) };
}

/** The passkey's owner on another device of theirs, with no way to reach the party server. */
async function elsewhere(browser: Browser, passkeys: TestPasskeys) {
  const { phone, passkeys: here } = await phoneOf(browser);
  await passkeys.copyTo(here);
  const calls: string[] = [];
  await phone.route(`${RELAY}/**`, (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  return { phone, calls };
}

const before = (page: Page) => page.getByRole("button", { name: "A passkey you made here before" });

async function saved(page: Page, button: string) {
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const chunks: Buffer[] = [];
  for await (const chunk of await (await file).createReadStream()) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString();
}

test("a party of people who never had a wallet, down to the last dollar", {
  tag: "@wallet",
}, async ({ browser }) => {
  const celebrant = await phoneOf(browser);
  await celebrant.phone.goto("/app/receive");
  await celebrant.phone.getByRole("button", { name: "New passkey" }).click();
  await expect(celebrant.phone.getByText("Your account can receive dollars.")).toBeVisible();
  const { address: paid } = await passkeyOf(celebrant.phone);

  const host = await device(browser);
  await host.goto("/app/host");
  await host.getByLabel("Party name").fill("Ngozi weds Emeka");
  await host.getByLabel("Your name").fill("Uncle Chidi");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByLabel("Celebrant's name").fill("Ngozi and Emeka");
  await host.getByLabel("Celebrant's Stellar address").fill(paid);
  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByRole("button", { name: "Create the party" }).click();
  await expect(host.getByRole("heading", { name: "Invite guests" })).toBeVisible();
  const code = /\/app\/host\/([A-Z0-9]{6})$/.exec(host.url())?.[1] ?? "";

  // One guest has nothing, and the other brings a wallet. They're paid out in one settlement.
  const { phone } = await phoneOf(browser);
  const wallet = new TestWallet();
  const other = await device(browser, PHONE);
  await wallet.installIn(other.context());
  for (const [page, name] of [
    [phone, "Aunty Ronke"],
    [other, "Cousin Femi"],
  ] as const) {
    await page.goto(`/p/${code}`);
    await page.getByRole("button", { name: "Join the party" }).click();
    await page.getByLabel("Your name").fill(name);
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await phone.getByRole("button", { name: "New passkey" }).click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  await phone.getByRole("button", { name: "Fund $50" }).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
  await other.getByRole("button", { name: "Freighter" }).click();
  await other.getByRole("button", { name: "Set it up with free test dollars" }).click();
  await expect(other.getByText("$250 available")).toBeVisible();
  await other.getByRole("button", { name: "Fund $50" }).click();
  await expect(other.getByText("Flick it up, or tap")).toBeVisible();

  const { address: guest } = await passkeyOf(phone);
  expect(await holds(guest)).toBe(dollars(200n));
  for (const note of [20, 5, 5]) await flick(phone, note);
  await sprayed(phone, "$30");
  await phone.reload();
  await sprayed(phone, "$30");
  for (const note of [5, 1, 1]) await flick(phone, note);
  await sprayed(phone, "$37");
  await flick(other, 5);
  await sprayed(other, "$5");
  await phone.getByRole("button", { name: "Budget details" }).click();
  const mine = JSON.parse(await saved(phone, "Download your signed total"));
  expect(mine.totals[0].amount).toBe(String(dollars(37n)));
  const all = JSON.parse(await saved(host, "Download signed totals"));
  // The guest needn't take anybody's word: what the host holds is what the guest signed.
  expect(all.totals).toContainEqual(mine.totals[0]);

  await host.getByRole("button", { name: "End the party" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "End the party" }).click();
  await expect(host.getByText("$42 paid to Ngozi and Emeka in one transaction.")).toBeVisible();
  expect(await holds(paid)).toBe(dollars(42n));
  expect(await holds(guest)).toBe(dollars(213n));
  await phone.reload();
  await expect(phone.getByText("Thank you for coming")).toBeVisible();
  await expect(phone.getByText("Your wallet holds $213 now")).toBeVisible();
  await look(phone, "passkey-farewell");
  const after = JSON.parse(await saved(phone, "Download your signed total"));
  expect(after).toEqual(mine);

  // The celebrant takes the money out of the passkey's account without our server.
  const { phone: away, calls } = await elsewhere(browser, celebrant.passkeys);
  await away.goto("/app/recover");
  await before(away).click();
  await expect(away.getByText("$42 in your passkey's account")).toBeVisible();
  await look(away, "passkey-purse");
  await away.getByLabel("Where to").fill(new TestWallet().address);
  await away.getByRole("button", { name: "Move $42" }).click();
  await expect(away.getByText("That address can't take test dollars.")).toBeVisible();
  expect(await holds(paid)).toBe(dollars(42n));
  await away.getByLabel("Where to").fill(wallet.address);
  await away.getByRole("button", { name: "Move $42" }).click();
  await expect(away.getByText("$42 moved to")).toBeVisible();
  expect(await holds(paid)).toBe(0n);
  expect(calls).toEqual([]);

  const register = await (await fetch(`${RELAY}/parties/${code}`)).json();
  console.log(
    JSON.stringify({
      code,
      party: register.contract,
      celebrant: paid,
      guest,
      settlement: register.settlement.hashes,
      opened: register.guests.map(({ openHash }: { openHash: string }) => openHash),
      moved: await away.getByRole("link", { name: "transaction" }).first().getAttribute("href"),
    }),
  );
  console.log(`GUEST ${JSON.stringify(mine)}`);
  console.log(`HOST ${JSON.stringify(all)}`);
});

/** Has the browser's passkey approve something the app itself has no button for. */
const approvalIn = async (page: Page, challenge: Uint8Array, id: string): Promise<Approval> => {
  const given = await page.evaluate(
    async ([asked, credential]) => {
      const bytes = (hex: string) =>
        Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
      const answer = await navigator.credentials.get({
        publicKey: {
          challenge: bytes(asked),
          allowCredentials: [{ type: "public-key", id: bytes(credential) }],
          userVerification: "required",
        },
      });
      if (!(answer instanceof PublicKeyCredential)) throw new Error("No answer");
      const { response } = answer;
      if (!(response instanceof AuthenticatorAssertionResponse)) throw new Error("No assertion");
      return [response.authenticatorData, response.clientDataJSON, response.signature].map(
        (buffer) => Array.from(new Uint8Array(buffer)),
      );
    },
    [bytesToHex(challenge), id] as const,
  );
  const [authenticatorData = [], clientData = [], signature = []] = given;
  return {
    authenticatorData: Uint8Array.from(authenticatorData),
    clientData: Uint8Array.from(clientData),
    signature: Uint8Array.from(signature),
  };
};

test("a passkey takes its budget back on another device, without the party server", async ({
  browser,
  baseURL,
}) => {
  const { phone, passkeys } = await phoneOf(browser);
  await phone.goto("/app/receive");
  await phone.getByRole("button", { name: "New passkey" }).click();
  await expect(phone.getByText("Your account can receive dollars.")).toBeVisible();
  const passkey = await passkeyOf(phone);
  const { address: funder } = passkey;
  const grant = await fetch(`${RELAY}/accounts/${funder}/dollars`, {
    method: "POST",
    headers: { origin: baseURL ?? "", "content-type": "application/json" },
    body: "{}",
  });
  expect(grant.ok).toBe(true);

  // The same budget the app opens, with a wait of about a minute where a party's is 12 hours.
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const terms = {
    token: NETWORK.token,
    funder,
    commitmentKey: bytesToHex(Keypair.random().rawPublicKey()),
    to: NETWORK.testCelebrant,
    deposit: dollars(20n),
    waitLedgers: 10,
  };
  const budget = contractAddress(NETWORK.passphrase, funder, salt);
  const operation = openBudget(terms, NETWORK.channelWasm, salt);
  const wanted = budgetApproval(terms, operation, budget);
  const until = (await server.getLatestLedger()).sequence + 36;
  const approval = await approvalIn(
    phone,
    approvalChallenge(NETWORK.passphrase, wanted, until),
    passkey.credentialId,
  );
  const payer = Keypair.random();
  const filled = await fetch(`https://friendbot.stellar.org/?addr=${payer.publicKey()}`);
  expect(filled.ok).toBe(true);
  const draft = new TransactionBuilder(await server.getAccount(payer.publicKey()), {
    fee: "100000",
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(withApproval(operation, approve(wanted, until, passkey, approval)))
    .setTimeout(60)
    .build();
  const ready = await server.prepareTransaction(draft);
  ready.sign(payer);
  const { hash } = await server.sendTransaction(ready);
  const opened = await server.pollTransaction(hash, { attempts: 40 });
  expect(opened.status).toBe(rpc.Api.GetTransactionStatus.SUCCESS);
  expect(await holds(funder)).toBe(dollars(230n));

  // Nothing but the passkey: no slip, no address and no party server.
  const { phone: away, calls } = await elsewhere(browser, passkeys);
  await away.goto("/app/recover");
  await before(away).click();
  await away.getByRole("button", { name: "Open $20" }).click();
  await away.getByRole("button", { name: "Ask for it back" }).click();
  await expect(away.getByText("Your request is on Stellar.")).toBeVisible();
  await expect(async () => {
    await away.goto(`/app/recover?budget=${budget}`);
    await expect(away.getByText("Ready to take back.")).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 120_000 });
  await before(away).click();
  await away.getByRole("button", { name: "Take back $20" }).click();
  await expect(away.getByText("$20 is back in your wallet.")).toBeVisible();
  expect(await holds(funder)).toBe(dollars(250n));
  expect(calls).toEqual([]);
  console.log(
    JSON.stringify({
      funder,
      budget,
      opened: hash,
      refunded: await away.getByRole("link", { name: "transaction" }).first().getAttribute("href"),
    }),
  );
});
