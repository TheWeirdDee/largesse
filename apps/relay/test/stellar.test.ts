import { budgetApproval, contractAddress, dollars, openBudget, WAIT_LEDGERS } from "@largesse/core";
import {
  Account,
  Asset,
  Contract,
  Keypair,
  rpc,
  SorobanDataBuilder,
  StrKey,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { expect, it, onTestFinished, vi } from "vitest";
import { messageOf } from "../src/errors.js";
import { StellarChain } from "../src/stellar.js";
import { CHANNEL_WASM, PASSPHRASE } from "./fake-chain.js";

const key = Keypair.random();
const testnet = () =>
  new StellarChain({
    port: 0,
    databasePath: "",
    allowedOrigins: [],
    addressHeader: null,
    passphrase: PASSPHRASE,
    rpcUrl: "https://rpc.test",
    asset: new Asset("USD", key.publicKey()),
    channelWasm: CHANNEL_WASM,
    partyWasm: CHANNEL_WASM,
    deployer: key,
    settler: key,
    faucet: key,
    pool: [key],
    grantsPerDay: 1,
    testCelebrant: key.publicKey(),
  });

it("asks the public server again when it stumbles over a harmless question", async () => {
  const chain = testnet();
  const ask = vi
    .spyOn(rpc.Server.prototype, "getLedgerEntries")
    // What the SDK throws when the server answers with an error.
    .mockRejectedValueOnce({ code: -32603, message: "internal error" })
    .mockResolvedValue({ entries: [], latestLedger: 1 });
  onTestFinished(() => ask.mockRestore());
  expect(await chain.holder(key.publicKey())).toMatchObject({ exists: false, dollars: null });
  expect(ask).toHaveBeenCalledTimes(2);
});

it("puts the server's own words in the log", () => {
  expect(messageOf({ code: -32603, message: "internal error" })).toBe("internal error");
  expect(messageOf(new Error("gone"))).toBe("gone");
  expect(messageOf({ code: 7 })).toBe('{"code":7}');
  expect(messageOf("odd")).toBe("odd");
});

it("settles a budget Stellar has archived, and brings it back in the same transaction", async () => {
  const [party, budget] = [1, 2].map((n) => StrKey.encodeContract(new Uint8Array(32).fill(n)));
  if (!party || !budget) throw new Error("Two contracts were expected");
  const { resources } = new SorobanDataBuilder()
    .setReadWrite([new Contract(party).getFootprint(), new Contract(budget).getFootprint()])
    .build();
  const archived = new xdr.SorobanTransactionData({
    ext: xdr.SorobanTransactionDataExt.resourceExt(
      new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [1] }),
    ),
    resources,
    resourceFee: 68_248n,
  });
  const account = vi
    .spyOn(rpc.Server.prototype, "getAccount")
    .mockResolvedValue(new Account(key.publicKey(), "1"));
  // The shape testnet answered with for a contract whose time had run out, on 27 December 2026.
  const simulate = vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockResolvedValue({
    _parsed: true,
    id: "1",
    latestLedger: 1,
    events: [],
    minResourceFee: "68248",
    transactionData: new SorobanDataBuilder(archived),
    result: { auth: [], retval: xdr.ScVal.scvVoid() },
  });
  onTestFinished(() => {
    account.mockRestore();
    simulate.mockRestore();
  });
  const { envelope } = await testnet().prepareClose(party, [
    { channel: budget, amount: 37n, signature: "00".repeat(64) },
  ]);
  const sent = TransactionBuilder.fromXDR(envelope, PASSPHRASE).toEnvelope().toXDR("hex");
  expect(sent).toContain(archived.toXDR("hex"));
});

/** A network that answers every simulation with this price and never gets a transaction. */
function priced(minResourceFee: string) {
  const spies = [
    vi
      .spyOn(rpc.Server.prototype, "getAccount")
      .mockResolvedValue(new Account(key.publicKey(), "1")),
    vi
      .spyOn(rpc.Server.prototype, "getLedgerEntries")
      .mockResolvedValue({ entries: [], latestLedger: 1 }),
    vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockResolvedValue({
      _parsed: true,
      id: "1",
      latestLedger: 1,
      events: [],
      minResourceFee,
      transactionData: new SorobanDataBuilder(),
      result: { auth: [], retval: xdr.ScVal.scvVoid() },
    }),
  ];
  const send = vi
    .spyOn(rpc.Server.prototype, "sendTransaction")
    .mockResolvedValue({ status: "ERROR", hash: "", latestLedger: 1, latestLedgerCloseTime: 1 });
  onTestFinished(() => {
    for (const spy of [...spies, send]) spy.mockRestore();
  });
  /** What was sent, as the kind of its only operation. */
  const sent = () => {
    const tx = send.mock.calls[0]?.[0];
    return tx && "operations" in tx ? tx.operations.map(({ type }) => type) : [];
  };
  return { send, sent };
}

const contractAt = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));

it("pays a wallet with a payment, and a passkey's account through the token", async () => {
  const wallet = priced("1000");
  await expect(testnet().giveDollars(key.publicKey(), dollars(250n))).rejects.toThrow();
  expect(wallet.sent()).toEqual(["payment"]);
  vi.restoreAllMocks();
  const passkey = priced("1000");
  await expect(testnet().giveDollars(contractAt(3), dollars(250n))).rejects.toThrow();
  expect(passkey.sent()).toEqual(["invokeHostFunction"]);
});

/** A budget as a guest's browser asks for it, with the approval still to be signed. */
function wanted() {
  const [funder, party] = [contractAt(3), contractAt(4)];
  const salt = new Uint8Array(32).fill(5);
  const deposit = dollars(50n);
  const commitmentKey = "ab".repeat(32);
  const token = new Asset("USD", key.publicKey()).contractId(PASSPHRASE);
  const terms = { token, funder, commitmentKey, to: party, deposit, waitLedgers: WAIT_LEDGERS };
  const channel = contractAddress(PASSPHRASE, funder, salt);
  const entry = budgetApproval(terms, openBudget(terms, CHANNEL_WASM, salt), channel);
  return { party, funder, commitmentKey, salt, deposit, approval: entry.toXDR("base64") };
}

it.each([
  ["was approved by somebody else", { funder: contractAt(9) }, "1000", "Approved by somebody else"],
  ["comes with nonsense for an approval", { approval: "AAAA" }, "1000", ""],
  ["costs more than we pay for", {}, "1000001", "It costs more than we pay for"],
])("sends nothing for a budget that %s", async (_, change, price, reason) => {
  const { send } = priced(price);
  const open = async () => testnet().openSponsoredBudget({ ...wanted(), ...change });
  await expect(open()).rejects.toThrow(reason);
  expect(send).not.toHaveBeenCalled();
});
