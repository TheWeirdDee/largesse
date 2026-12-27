import { Address, Asset, Keypair, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { contractAddress, dollars, hexToBytes, readBudgets, readHolder } from "../src/index.js";

const PASSPHRASE = "Test SDF Network ; September 2015";
const contract = (fill: number) => StrKey.encodeContract(new Uint8Array(32).fill(fill));
const [TOKEN, CHANNEL, PARTY, OTHER] = [contract(1), contract(2), contract(3), contract(4)];
const FUNDER = Keypair.random().publicKey();
const WASM = "ab".repeat(32);
const KEY = "cd".repeat(32);

type Entry = { val: xdr.LedgerEntryData };
/** Answers with whatever entries it was given, as the network does for the ones that exist. */
const network = (entries: Entry[], latestLedger = 1000) => {
  const asked: number[] = [];
  return {
    asked,
    getLedgerEntries: async (...keys: xdr.LedgerKey[]) => {
      asked.push(keys.length);
      return { entries, latestLedger } as never;
    },
  };
};

const data = (holder: string, key: xdr.ScVal, val: xdr.ScVal): Entry => ({
  val: xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(),
      contract: Address.fromString(holder).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
      val,
    }),
  ),
});

const stored: Record<string, xdr.ScVal> = {
  CommitmentKey: xdr.ScVal.scvBytes(hexToBytes(KEY)),
  RefundWaitingPeriod: xdr.ScVal.scvU32(8640),
  Token: Address.fromString(TOKEN).toScVal(),
  From: Address.fromString(FUNDER).toScVal(),
  To: Address.fromString(PARTY).toScVal(),
};

const budget = (channel: string, values: Record<string, xdr.ScVal>) =>
  data(
    channel,
    xdr.ScVal.scvLedgerKeyContractInstance(),
    xdr.ScVal.scvContractInstance(
      new xdr.ScContractInstance({
        executable: xdr.ContractExecutable.contractExecutableWasm(new xdr.Hash(hexToBytes(WASM))),
        storage: Object.entries(values).map(
          ([name, val]) =>
            new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name)]), val }),
        ),
      }),
    ),
  );

const balance = (channel: string, amount: bigint) =>
  data(
    TOKEN,
    xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Balance"), Address.fromString(channel).toScVal()]),
    nativeToScVal(
      { amount, authorized: true, clawback: false },
      { type: { amount: ["symbol", "i128"], authorized: ["symbol"], clawback: ["symbol"] } },
    ),
  );

describe("contract addresses", () => {
  it("matches the address the Stellar CLI gives for the same deployer and salt", () => {
    const deployer = "GDB4E5HOPWMUJGVDGX7J7Y4VSK6MWAUE2HB2XHH6XN5M5XK3C2ZGLSOT";
    expect(contractAddress(PASSPHRASE, deployer, new Uint8Array(32).fill(1))).toBe(
      "CAMRAU4XLAKB2IUDYG6PAJCETABPLWKC2QOPUYBGNYAQFNHBBYXHPR4C",
    );
  });
});

describe("reading budgets", () => {
  it("reads the terms, the code and the balance of a fresh budget", async () => {
    const server = network([budget(CHANNEL, stored), balance(CHANNEL, dollars(20n))]);
    const { budgets, latestLedger } = await readBudgets(server, TOKEN, [CHANNEL]);
    expect(latestLedger).toBe(1000);
    expect(budgets.get(CHANNEL)).toEqual({
      channel: CHANNEL,
      wasm: WASM,
      token: TOKEN,
      funder: FUNDER,
      commitmentKey: KEY,
      to: PARTY,
      waitLedgers: 8640,
      withdrawn: 0n,
      closesAt: null,
      balance: dollars(20n),
    });
  });

  it("sees a payout and a guest who has started to leave", async () => {
    const leaving = {
      ...stored,
      WithdrawnAmount: nativeToScVal(dollars(7n), { type: "i128" }),
      CloseEffectiveAtLedger: xdr.ScVal.scvU32(9640),
    };
    const { budgets } = await readBudgets(network([budget(CHANNEL, leaving)]), TOKEN, [CHANNEL]);
    expect(budgets.get(CHANNEL)).toMatchObject({
      withdrawn: dollars(7n),
      closesAt: 9640,
      balance: 0n,
    });
  });

  it("leaves out contracts that don't store what a budget stores", async () => {
    const { To: _, ...incomplete } = stored;
    const server = network([budget(CHANNEL, stored), budget(OTHER, incomplete)]);
    const { budgets } = await readBudgets(server, TOKEN, [CHANNEL, OTHER]);
    expect([...budgets.keys()]).toEqual([CHANNEL]);
  });

  it("tells an empty contract from one the ledger has no balance for", async () => {
    const server = network([
      budget(CHANNEL, stored),
      balance(PARTY, dollars(3n)),
      balance(OTHER, 0n),
    ]);
    const { balances } = await readBudgets(server, TOKEN, [CHANNEL, PARTY, OTHER]);
    expect(balances.has(CHANNEL)).toBe(false);
    expect(balances.get(PARTY)).toBe(dollars(3n));
    expect(balances.get(OTHER)).toBe(0n);
  });

  it("splits a big party into requests the network accepts", async () => {
    const server = network([]);
    await readBudgets(server, TOKEN, Array(130).fill(CHANNEL));
    expect(server.asked).toEqual([200, 60]);
  });
});

describe("reading an account", () => {
  const dollar = new Asset("USD", Keypair.random().publicKey());

  it("tells a missing account from one without the dollar", async () => {
    expect(await readHolder(network([]), FUNDER, dollar)).toEqual({ exists: false, dollars: null });
  });
});
