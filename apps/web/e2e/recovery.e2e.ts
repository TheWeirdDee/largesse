import { contractAddress, dollars, openBudget } from "@largesse/core";
import { expect, test } from "@playwright/test";
import { Asset, Keypair, Operation, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "../lib/network";
import { TestWallet } from "./wallet";

const RELAY = process.env.E2E_RELAY_URL ?? "http://localhost:8787";
const server = new rpc.Server(NETWORK.rpcUrl);

const askForDollars = async (address: string, origin: string) => {
  const response = await fetch(`${RELAY}/accounts/${address}/dollars`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(`No test dollars: ${response.status}`);
};

type Op = ReturnType<typeof Operation.changeTrust>;
async function send(wallet: TestWallet, operation: Op, contract: boolean) {
  const draft = new TransactionBuilder(await server.getAccount(wallet.address), {
    fee: "100000",
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(operation)
    .setTimeout(60)
    .build();
  const ready = contract ? await server.prepareTransaction(draft) : draft;
  const signed = TransactionBuilder.fromXDR(wallet.sign(ready.toXDR()), NETWORK.passphrase);
  const { hash } = await server.sendTransaction(signed);
  const result = await server.pollTransaction(hash, { attempts: 40 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(result.status);
}

test("a budget comes back without the party server", async ({ page, baseURL }) => {
  const wallet = new TestWallet();
  await askForDollars(wallet.address, baseURL ?? "");
  const dollar = new Asset(NETWORK.assetCode, NETWORK.assetIssuer);
  await send(wallet, Operation.changeTrust({ asset: dollar }), false);
  await askForDollars(wallet.address, baseURL ?? "");

  // The same budget a guest opens, with a wait of about a minute where a party's is 12 hours.
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const terms = {
    token: NETWORK.token,
    funder: wallet.address,
    commitmentKey: Buffer.from(Keypair.random().rawPublicKey()).toString("hex"),
    to: NETWORK.testCelebrant,
    deposit: dollars(20n),
    waitLedgers: 10,
  };
  await send(wallet, openBudget(terms, NETWORK.channelWasm, salt), true);
  const budget = contractAddress(NETWORK.passphrase, wallet.address, salt);

  const calls: string[] = [];
  await page.route(`${RELAY}/**`, (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  const stranger = new TestWallet();
  await stranger.installIn(page.context());
  await page.goto(`/app/recover?budget=${budget}`);
  await expect(page.getByText("Open. You can ask for it back now.")).toBeVisible();
  await page.getByRole("button", { name: "Freighter" }).click();
  await expect(page.getByText("That isn't the wallet that funded this budget.")).toBeVisible();

  const context = await page.context().browser()?.newContext();
  if (!context) throw new Error("No second browser");
  await wallet.installIn(context);
  const mine = await context.newPage();
  await mine.route(`${RELAY}/**`, (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  // Nothing but the wallet: no slip in this browser, no address and no party server.
  await mine.goto("/app/recover");
  await mine.getByRole("button", { name: "Freighter" }).click();
  await expect(mine.getByText("Budgets this wallet paid for")).toBeVisible();
  await mine.getByRole("button", { name: "Open $20" }).click();
  await mine.getByRole("button", { name: "Ask for it back" }).click();
  await expect(mine.getByText("Your request is on Stellar.")).toBeVisible();
  await expect(mine.getByText(/You can take it back in about \d+ minute/)).toBeVisible();

  await expect(async () => {
    await mine.goto(`/app/recover?budget=${budget}`);
    await expect(mine.getByText("Ready to take back.")).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 120_000 });
  await mine.getByRole("button", { name: "Freighter" }).click();
  await mine.getByRole("button", { name: "Take back $20" }).click();
  await expect(mine.getByText("$20 is back in your wallet.")).toBeVisible();
  await expect(mine.getByText("This budget is empty.")).toBeVisible();
  expect(calls).toEqual([]);
});
