import { generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { contractAddress, hexToBytes, openPasskeyAccount } from "@largesse/core";
import { type Browser, expect, type Page, type Route, test } from "@playwright/test";
import { Account, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { NETWORK } from "../lib/network";
import { look } from "./look";
import { TestPasskeys } from "./passkey";
import { device, flick, PHONE, sprayed } from "./play";

/** See apps/relay/test/simulate.ts for what can be made to go wrong. */
const make = async (order: string) => {
  const response = await fetch(`http://127.0.0.1:8788/${order}`);
  if (!response.ok) throw new Error(`${order}: ${await response.text()}`);
  return response.text();
};
const opened = () => make("passkeys");

const RELAY = "http://localhost:8787";
const STORED = "largesse.passkey";
/** The ledger the pretend Stellar server is at. Tests move it on. */
let ledger = 1000;

test.beforeEach(async () => {
  ledger = 1000;
  await make("reset");
});
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

type Opening = Record<"sponsor" | "salt" | "credentialId" | "publicKey", string>;
/** What the pretend server sends to open an account. A dishonest one sends something else. */
type Sends = (asked: Opening) => xdr.Operation | null;
const honest: Sends = ({ sponsor, salt, ...passkey }) =>
  openPasskeyAccount(sponsor, passkey, hexToBytes(salt));

const applied = () =>
  new xdr.TransactionResult({
    feeCharged: 100n,
    result: xdr.TransactionResultResult.txSuccess([]),
    ext: xdr.TransactionResultExt.v0(),
  }).toXDR("base64");
const changes = () => xdr.TransactionMeta.operations([]).toXDR("base64");

/**
 * The browser asks Stellar itself which ledger it is at, what a budget holds, and which transaction
 * opened a passkey's account.
 */
async function stellar(page: Page, sends: Sends) {
  const sent = new Map<string, { contractId: string; envelopeXdr: string }>();
  page.on("request", (request) => {
    if (request.url() !== `${RELAY}/passkeys` || request.method() !== "POST") return;
    const asked: Opening = request.postDataJSON();
    const operation = sends(asked);
    if (!operation) return;
    const contractId = contractAddress(NETWORK.passphrase, asked.sponsor, hexToBytes(asked.salt));
    const options = { fee: "100", networkPassphrase: NETWORK.passphrase };
    const tx = new TransactionBuilder(new Account(asked.sponsor, "1"), options)
      .addOperation(operation)
      .setTimeout(300)
      .build();
    const hash = Buffer.from(tx.hash()).toString("hex");
    sent.set(hash, { contractId, envelopeXdr: tx.toXDR() });
  });
  const events = (contract: unknown) =>
    [...sent].flatMap(([txHash, { contractId }], i) =>
      contractId === contract
        ? {
            type: "contract",
            ledger,
            ledgerClosedAt: new Date(0).toISOString(),
            id: String(i),
            operationIndex: 0,
            transactionIndex: 0,
            contractId,
            txHash,
            topic: [xdr.ScVal.scvSymbol("signer_registered").toXDR("base64")],
            value: xdr.ScVal.scvVoid().toXDR("base64"),
          }
        : [],
    );
  await page.route(NETWORK.rpcUrl, async (route) => {
    const { id, method, params } = route.request().postDataJSON();
    const answers: Record<string, () => object> = {
      getHealth: () => ({
        status: "healthy",
        latestLedger: ledger,
        oldestLedger: 1,
        ledgerRetentionWindow: 1000,
      }),
      getEvents: () => ({
        events: events(params.filters[0].contractIds[0]),
        cursor: "",
        latestLedger: ledger,
      }),
      getTransaction: () => ({
        status: "SUCCESS",
        latestLedger: ledger,
        envelopeXdr: sent.get(params.hash)?.envelopeXdr,
        resultXdr: applied(),
        resultMetaXdr: changes(),
      }),
    };
    const result = answers[method]?.() ?? { entries: [], latestLedger: ledger };
    await route.fulfill({ json: { jsonrpc: "2.0", id, result } });
  });
}

async function phoneOf(browser: Browser, sends = honest) {
  const phone = await device(browser, PHONE);
  await stellar(phone, sends);
  return { phone, passkeys: await TestPasskeys.on(phone) };
}

async function newParty(celebrantAddress?: string, token = randomBytes(32).toString("hex")) {
  const address = celebrantAddress ?? (await make(""));
  const details = { name: "Mama turns 60", celebrantName: "Mama", hostName: "Kemi", date: null };
  const response = await fetch(`${RELAY}/parties`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...details, celebrantAddress: address, token }),
  });
  const { code } = await response.json();
  return String(code);
}

async function atTheBudget(page: Page, code: string) {
  await page.goto(`/p/${code}`);
  await page.getByRole("button", { name: "Join the party" }).click();
  await page.getByLabel("Your name").fill("Aunty Ronke");
  await page.getByRole("button", { name: "Continue" }).click();
}

const newPasskey = (page: Page) => page.getByRole("button", { name: "New passkey" });
const fund = (page: Page, amount = 50) =>
  page.getByRole("button", { name: `Fund $${amount}`, exact: true });

test("a guest with nothing at all sprays after two taps and two passkey prompts", async ({
  browser,
}) => {
  const { phone, passkeys } = await phoneOf(browser);
  const code = await newParty();
  await atTheBudget(phone, code);
  await expect(newPasskey(phone)).toBeVisible();
  await look(phone, "passkey-choices");
  await newPasskey(phone).click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  await look(phone, "passkey-ready");
  await fund(phone).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
  expect(await opened()).toBe("1 accounts, 1 budgets");
  expect(await passkeys.all()).toHaveLength(1);
  await flick(phone, 20);
  await sprayed(phone, "$20");

  // The seat is still theirs after a reload, without another prompt.
  await passkeys.refuse();
  await phone.reload();
  await sprayed(phone, "$20");
  await flick(phone, 5);
  await sprayed(phone, "$25");

  // Their own proof of it, with no key inside.
  await phone.getByRole("button", { name: "Budget details" }).click();
  await look(phone, "passkey-proof");
  const file = phone.waitForEvent("download");
  await phone.getByRole("button", { name: "Download your signed total" }).click();
  const stream = await (await file).createReadStream();
  let text = "";
  for await (const part of stream) text += part;
  expect(JSON.parse(text).totals).toEqual([
    expect.objectContaining({
      amount: "250000000",
      signature: expect.stringMatching(/^[0-9a-f]{128}$/),
    }),
  ]);
  const { key } = await phone.evaluate(
    (name) => JSON.parse(localStorage.getItem(name) ?? "{}"),
    `largesse.slip.${code}.me`,
  );
  expect(key).toMatch(/^S/);
  expect(text).not.toContain(key);
});

test("a server that keeps a key to the account for itself gets no money into it", async ({
  browser,
}) => {
  const itsOwn = { credentialId: "0102", publicKey: `04${"11".repeat(64)}` };
  const { phone } = await phoneOf(browser, (asked) => honest({ ...asked, ...itsOwn }));
  await atTheBudget(phone, await newParty());
  await newPasskey(phone).click();
  const warning = phone.getByText("wasn't opened for your passkey alone");
  await expect(warning).toBeInViewport();
  await look(phone, "passkey-not-yours");
  // The account looks fine and holds money, so the page has to refuse at every way in.
  await fund(phone).click();
  await expect(warning).toBeVisible();
  await expect(phone.getByText("Flick it up, or tap")).toHaveCount(0);
  await phone.reload();
  await atTheBudget(phone, await newParty());
  await phone.getByRole("button", { name: "Your passkey" }).click();
  await fund(phone).click();
  await expect(warning).toBeVisible();
  expect(await opened()).toBe("1 accounts, 0 budgets");

  // A celebrant isn't told that such an account is ready either.
  await phone.goto("/receive");
  await phone.getByRole("button", { name: "Your passkey" }).click();
  await expect(warning).toBeVisible();
  await expect(phone.getByText("Your account can receive dollars.")).toHaveCount(0);
});

test("an account whose opening Stellar doesn't show isn't used", async ({ browser }) => {
  test.slow();
  const { phone } = await phoneOf(browser, () => null);
  await phone.goto("/receive");
  await newPasskey(phone).click();
  await expect(phone.getByText("Stellar doesn't show us yet")).toBeVisible({ timeout: 30_000 });
  await expect(phone.getByText("Your account can receive dollars.")).toHaveCount(0);
});

test("a refused passkey opens nothing, and the guest can try again", async ({ browser }) => {
  const { phone, passkeys } = await phoneOf(browser);
  await passkeys.refuse();
  await atTheBudget(phone, await newParty());
  await newPasskey(phone).click();
  await expect(phone.getByText("No passkey was used, so nothing happened.")).toBeInViewport();
  await look(phone, "passkey-refused");
  expect(await opened()).toBe("0 accounts, 0 budgets");

  await passkeys.refuse(false);
  await newPasskey(phone).click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  // The budget can be refused too, and nothing leaves the account.
  await passkeys.refuse();
  await fund(phone).click();
  await expect(phone.getByText("No passkey was used, so nothing happened.")).toBeInViewport();
  await expect(phone.getByText("$250 available")).toBeVisible();
  expect(await opened()).toBe("1 accounts, 0 budgets");
});

test("an account whose opening was cut off is finished with the same passkey", async ({
  browser,
}) => {
  const { phone, passkeys } = await phoneOf(browser);
  const code = await newParty();
  await phone.route(`${RELAY}/passkeys`, (route) => route.abort());
  await atTheBudget(phone, code);
  await newPasskey(phone).click();
  await expect(phone.getByText("We couldn't reach the party server.")).toBeVisible();
  await expect(phone.getByText("its account isn't open yet")).toBeVisible();
  await look(phone, "passkey-unopened");

  await phone.unroute(`${RELAY}/passkeys`);
  await atTheBudget(phone, code);
  await phone.getByRole("button", { name: "Your passkey" }).click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  expect(await opened()).toBe("1 accounts, 0 budgets");
  expect(await passkeys.all()).toHaveLength(1);
});

test("a budget whose opening was cut off is never paid for twice", async ({ browser }) => {
  const { phone } = await phoneOf(browser);
  const code = await newParty();
  await atTheBudget(phone, code);
  await newPasskey(phone).click();
  await phone.route(`${RELAY}/parties/*/budgets`, (route) => route.abort());
  await fund(phone).click();
  await expect(phone.getByText("Don't fund again.")).toBeVisible();
  await expect(fund(phone)).toHaveCount(0);
  // Still the only offer after a reload, for as long as the approval could be used.
  await phone.reload();
  await phone.getByRole("button", { name: "Carry on spraying" }).click();
  await expect(phone.getByText("Don't fund again.")).toBeVisible();
  // Once it can't be, the budget never opened and the guest may start over.
  ledger += 100;
  await phone.getByRole("button", { name: "Check again" }).click();
  await expect(phone.getByText("The budget didn't open.")).toBeVisible();
  await phone.unroute(`${RELAY}/parties/*/budgets`);
  await phone.getByRole("button", { name: "Your passkey" }).click();
  await fund(phone).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
  expect(await opened()).toBe("1 accounts, 1 budgets");
});

test("an approval the network refuses leaves the guest where they were", async ({ browser }) => {
  const { phone } = await phoneOf(browser);
  await atTheBudget(phone, await newParty());
  await newPasskey(phone).click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  await make("refuseApprovals");
  await fund(phone).click();
  await expect(phone.getByText("The budget didn't open.")).toBeVisible();
  await expect(phone.getByText("$250 available")).toBeVisible();
  await make("heal");
  await fund(phone).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
});

test("two quick taps make one passkey and one budget", async ({ browser }) => {
  const { phone, passkeys } = await phoneOf(browser);
  await atTheBudget(phone, await newParty());
  await newPasskey(phone).dblclick();
  await expect(phone.getByText("$250 available")).toBeVisible();
  await fund(phone).dblclick();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
  expect(await passkeys.all()).toHaveLength(1);
  expect(await opened()).toBe("1 accounts, 1 budgets");
});

test("a celebrant without a wallet is ready with one prompt, and the host sees it", async ({
  browser,
}) => {
  const { phone } = await phoneOf(browser);
  await phone.goto("/receive");
  await newPasskey(phone).click();
  await expect(phone.getByText("Your account can receive dollars.")).toBeVisible();
  await look(phone, "passkey-celebrant");
  const address = await phone.evaluate(
    (name) => JSON.parse(localStorage.getItem(name) ?? "{}").address,
    STORED,
  );
  expect(address).toMatch(/^C[A-Z2-7]{55}$/);
  await expect(phone.getByText(address)).toBeVisible();

  const host = await device(browser);
  await host.goto("/host");
  await host.getByLabel("Party name").fill("Mama turns 60");
  await host.getByLabel("Your name").fill("Kemi");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByLabel("Celebrant's name").fill("Mama");
  await host.getByLabel("Celebrant's Stellar address").fill(address);
  await expect(host.getByText("This account can receive dollars.")).toBeVisible();
  await look(host, "passkey-host");
});

test("a browser without passkeys still offers every wallet", async ({ browser }) => {
  const phone = await device(browser, PHONE);
  await phone.addInitScript(() => Reflect.deleteProperty(window, "PublicKeyCredential"));
  await atTheBudget(phone, await newParty());
  await expect(phone.getByRole("button", { name: "Albedo" })).toBeVisible();
  await expect(phone.getByRole("button", { name: "xBull" })).toBeVisible();
  await expect(phone.getByRole("button", { name: /passkey/i })).toHaveCount(0);
});

test("a server that claims more than the phone signed gets nothing on top", async ({ browser }) => {
  const { phone } = await phoneOf(browser);
  const code = await newParty();
  await atTheBudget(phone, code);
  await newPasskey(phone).click();
  await fund(phone).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
  await flick(phone, 20);
  await sprayed(phone, "$20");
  // From here on the server says $45 wherever it means $20.
  await phone.routeWebSocket(/\/live$/, (page) => {
    const server = page.connectToServer();
    server.onMessage((text) => page.send(String(text).replaceAll('"200000000"', '"450000000"')));
  });
  await phone.reload();
  await expect(
    phone.getByText("The party server says you sprayed more than this phone signed."),
  ).toBeVisible();
  await expect(phone.getByRole("button", { name: /^Flick \$/ })).toBeDisabled();
  await look(phone, "disputed");
  // The guest's own file goes on saying what they signed.
  await phone.getByRole("button", { name: "Budget details" }).click();
  const file = phone.waitForEvent("download");
  await phone.getByRole("button", { name: "Download your signed total" }).click();
  const path = await (await file).path();
  expect(JSON.parse(readFileSync(path, "utf8")).totals[0].amount).toBe("200000000");
});

test("a passkey that is gone, or was never ours, says so and leaves other ways in", async ({
  browser,
}) => {
  const { phone, passkeys } = await phoneOf(browser);
  // On a device that remembers nothing, somebody picks a passkey without an account.
  await passkeys.add({
    credentialId: randomBytes(16).toString("base64"),
    privateKey: generateKeyPairSync("ec", { namedCurve: "P-256" })
      .privateKey.export({ format: "der", type: "pkcs8" })
      .toString("base64"),
    rpId: "localhost",
    userHandle: randomBytes(32).toString("base64"),
    signCount: 0,
  });
  await atTheBudget(phone, await newParty());
  await phone.getByRole("button", { name: "A passkey you made here before" }).click();
  await expect(phone.getByText("That passkey has no account here.")).toBeVisible();
  await newPasskey(phone).click();
  await expect(phone.getByText("$250 available")).toBeVisible();

  // The browser still remembers this one, but its owner deleted it from the device.
  await passkeys.forget();
  await fund(phone).click();
  await expect(phone.getByText("No passkey was used, so nothing happened.")).toBeVisible();
  expect(await opened()).toBe("1 accounts, 0 budgets");
  await phone.getByRole("button", { name: "Change wallet" }).click();
  await expect(phone.getByRole("button", { name: "Albedo" })).toBeVisible();
  await newPasskey(phone).click();
  await fund(phone).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
});

test("when nobody can pay the fees any more, nothing is funded and the page says when", async ({
  browser,
}) => {
  const { phone } = await phoneOf(browser);
  const busy = (route: Route) =>
    route.fulfill({
      status: 503,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "retry-after",
        "retry-after": "3600",
      },
      json: { error: "busy" },
    });
  await atTheBudget(phone, await newParty());
  await newPasskey(phone).click();
  await expect(phone.getByText("$250 available")).toBeVisible();
  await phone.route(`${RELAY}/parties/*/budgets`, busy);
  await fund(phone).click();
  await expect(phone.getByText("We can't pay the fee for another budget right now.")).toBeVisible();
  await look(phone, "passkey-no-sponsor");
  await phone.unroute(`${RELAY}/parties/*/budgets`);
  await fund(phone).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
  expect(await opened()).toBe("1 accounts, 1 budgets");
});

test("the receipt follows every dollar, and doesn't guess what the wallet holds", async ({
  browser,
}) => {
  const { phone } = await phoneOf(browser);
  const token = randomBytes(32).toString("hex");
  const code = await newParty(undefined, token);
  await atTheBudget(phone, code);
  await newPasskey(phone).click();
  await fund(phone).click();
  await expect(phone.getByText("Flick it up, or tap")).toBeVisible();
  await flick(phone, 20);
  await sprayed(phone, "$20");
  await phone.route(NETWORK.rpcUrl, (route) => route.abort());
  const ended = await fetch(`${RELAY}/parties/${code}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ do: "end" }),
  });
  expect(ended.ok).toBe(true);
  await expect(phone.getByText("Settled. We read these amounts from Stellar.")).toBeVisible();
  for (const [name, amount] of [
    ["You put in", "$50"],
    ["You sprayed", "$20"],
    ["Paid to Mama", "$20"],
    ["Came back to you", "$30"],
    ["Still in your budget", "$0"],
  ] as const) {
    await expect(
      phone.locator("dt", { hasText: name }).locator("xpath=following-sibling::dd"),
    ).toHaveText(amount);
  }
  await expect(phone.getByText("We couldn't reach Stellar to read your wallet.")).toBeVisible();
  await look(phone, "receipt");
});

test("nobody pays into a party that has no room for them", async ({ browser }) => {
  const { phone } = await phoneOf(browser);
  const code = await newParty();
  await make(`fill/${code}`);
  await atTheBudget(phone, code);
  await expect(phone.getByText("This party is full")).toBeVisible();
  await expect(newPasskey(phone)).toHaveCount(0);
  await expect(phone.getByRole("button", { name: "Albedo" })).toHaveCount(0);

  // One place is left when this guest starts, and gone when their budget is open.
  const { phone: late } = await phoneOf(browser);
  const other = await newParty();
  await make(`fill/${other}-1`);
  await atTheBudget(late, other);
  await newPasskey(late).click();
  await expect(late.getByText("$250 available")).toBeVisible();
  await late.route(`${RELAY}/parties/*/guests`, async (route) => {
    await make(`fill/${other}`);
    await route.continue();
  });
  await fund(late).click();
  await expect(late.getByText("The last place went to somebody else")).toBeVisible();
  await expect(late.getByRole("link", { name: "Take the budget back" })).toBeVisible();
});
