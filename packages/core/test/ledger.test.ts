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
  const ISSUER = Keypair.random().publicKey();
  const dollar = new Asset("USD", ISSUER);
  const accountId = Keypair.fromPublicKey(FUNDER).xdrAccountId();
  const XLM = 10_000_000n;

  const account = (balance: bigint, numSubEntries = 0, ext?: xdr.AccountEntryExt): Entry => ({
    val: xdr.LedgerEntryData.account(
      new xdr.AccountEntry({
        accountId,
        balance,
        seqNum: 1n,
        numSubEntries,
        inflationDest: null,
        flags: 0,
        homeDomain: "",
        thresholds: new Uint8Array(4),
        signers: [],
        ext: ext ?? xdr.AccountEntryExt.v0(),
      }),
    ),
  });
  const trustline = (held: bigint, flags: number): Entry => ({
    val: xdr.LedgerEntryData.trustline(
      new xdr.TrustLineEntry({
        accountId,
        asset: dollar.toTrustLineXdrObject(),
        balance: held,
        limit: dollars(1000n),
        flags,
        ext: xdr.TrustLineEntryExt.v0(),
      }),
    ),
  });
  const read = (...entries: Entry[]) => readHolder(network(entries), FUNDER, dollar);

  it("says which of the things that stop an account it is", async () => {
    expect(await read()).toEqual({ state: "missing", exists: false, dollars: null, lumens: 0n });
    expect(await read(account(5n * XLM))).toEqual({
      state: "noTrustline",
      exists: true,
      dollars: null,
      lumens: 4n * XLM,
    });
    expect(await read(account(5n * XLM, 1), trustline(dollars(3n), 1))).toEqual({
      state: "ready",
      exists: true,
      dollars: dollars(3n),
      lumens: (35n * XLM) / 10n,
    });
    expect(await read(account(5n * XLM, 1), trustline(0n, 0))).toMatchObject({
      state: "unauthorized",
      dollars: null,
    });
  });

  it("knows an account that can't pay for adding the dollar", async () => {
    expect(await read(account((16n * XLM) / 10n))).toMatchObject({ state: "noTrustline" });
    expect(await read(account((16n * XLM) / 10n - 1n))).toMatchObject({ state: "poor" });
    expect(await read(account(XLM / 2n))).toMatchObject({ state: "poor", lumens: 0n });
  });

  it("counts what is promised in offers and what is kept for others", async () => {
    const sponsors = new xdr.AccountEntryExtensionV2({
      numSponsored: 1,
      numSponsoring: 3,
      signerSponsoringIDs: [],
      ext: xdr.AccountEntryExtensionV2Ext.v0(),
    });
    const more = new xdr.AccountEntryExtensionV1({
      liabilities: new xdr.Liabilities({ buying: 0n, selling: XLM }),
      ext: xdr.AccountEntryExtensionV1Ext.v2(sponsors),
    });
    // 10 held, 1 promised, and 2 + 1 + 3 - 1 halves kept.
    expect(await read(account(10n * XLM, 1, xdr.AccountEntryExt.v1(more)))).toMatchObject({
      lumens: (65n * XLM) / 10n,
    });
  });

  it("never takes the issuer for somebody who can be paid", async () => {
    const issuer = await readHolder(network([account(5n * XLM)]), ISSUER, dollar);
    expect(issuer).toMatchObject({ state: "issuer", dollars: null });
  });
});
