import {
  Address,
  Contract,
  Keypair,
  rpc,
  SorobanDataBuilder,
  StrKey,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NETWORK } from "../network";
import {
  askBack,
  budgetsOf,
  neverOpened,
  prepareContract,
  prepareTrustline,
  submit,
  takeBack,
} from "./budgets";

const SIGNED_AT = 1_800_000_000;
const MINUTE = 60;
const { FAILED, NOT_FOUND, SUCCESS } = rpc.Api.GetTransactionStatus;

/** What a Stellar server says about a transaction, by its own clock. */
function answers(status: rpc.Api.GetTransactionStatus, latest: number, oldest: number) {
  vi.spyOn(rpc.Server.prototype, "getTransaction").mockImplementation(async (hash) =>
    // Only the fields the app reads are here.
    Object.assign(Object.create(null), {
      status,
      txHash: hash,
      latestLedgerCloseTime: latest,
      oldestLedgerCloseTime: oldest,
    }),
  );
}

afterEach(() => vi.restoreAllMocks());

describe("whether an opening can still happen", () => {
  const WEEK_AGO = SIGNED_AT - 7 * 24 * 60 * MINUTE;
  it.each([
    ["it was applied", SUCCESS, SIGNED_AT + 60 * MINUTE, WEEK_AGO, false],
    ["it was applied and failed", FAILED, SIGNED_AT + MINUTE, WEEK_AGO, true],
    ["its time is over", NOT_FOUND, SIGNED_AT + 11 * MINUTE, WEEK_AGO, true],
    ["it may still come", NOT_FOUND, SIGNED_AT + 4 * MINUTE, WEEK_AGO, false],
    ["the server is an hour behind", NOT_FOUND, SIGNED_AT - 60 * MINUTE, WEEK_AGO, false],
    ["the server has forgotten that day", NOT_FOUND, SIGNED_AT + 99_999, SIGNED_AT + 9, false],
  ])("when %s", async (_, status, latest, oldest, never) => {
    answers(status, latest, oldest);
    expect(await neverOpened("h", SIGNED_AT * 1000)).toBe(never);
  });

  it("isn't decided by a server that doesn't answer", async () => {
    vi.spyOn(rpc.Server.prototype, "getTransaction").mockRejectedValue(new Error("offline"));
    await expect(neverOpened("h", SIGNED_AT * 1000)).rejects.toMatchObject({ problem: "network" });
  });
});

const channelAt = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const WALLET = Keypair.random().publicKey();

/** What a Stellar server answers when it is asked for the wallet's account. */
const accountEntry = () => ({
  latestLedger: 1,
  entries: [
    {
      key: xdr.LedgerKey.account(
        new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(WALLET).xdrAccountId() }),
      ),
      val: xdr.LedgerEntryData.account(
        new xdr.AccountEntry({
          accountId: Keypair.fromPublicKey(WALLET).xdrAccountId(),
          balance: 50_000_000n,
          seqNum: 41n,
          numSubEntries: 0,
          inflationDest: null,
          flags: 0,
          homeDomain: "",
          thresholds: new Uint8Array(4),
          signers: [],
          ext: xdr.AccountEntryExt.v0(),
        }),
      ),
    },
  ],
});

describe("adding the dollar to a wallet", () => {
  afterEach(() => vi.useRealTimers());
  const read = () => vi.spyOn(rpc.Server.prototype, "getLedgerEntries");
  const unsigned = async () => {
    read().mockResolvedValue(accountEntry());
    return (await prepareTrustline(WALLET)).xdr;
  };

  it("asks for nothing but our dollar", async () => {
    const tx = TransactionBuilder.fromXDR(await unsigned(), NETWORK.passphrase);
    expect(tx).toMatchObject({ source: WALLET, sequence: "42" });
    expect(tx.operations).toMatchObject([
      { type: "changeTrust", line: { code: NETWORK.assetCode, issuer: NETWORK.assetIssuer } },
    ]);
  });

  it("doesn't take a lost connection for a missing account", async () => {
    read().mockRejectedValue(new Error("Load failed"));
    await expect(prepareTrustline(WALLET)).rejects.toMatchObject({ problem: "network" });
  });

  it("waits for a server that hasn't heard of a new account yet", async () => {
    vi.useFakeTimers();
    read()
      .mockResolvedValueOnce({ entries: [], latestLedger: 1 })
      .mockResolvedValueOnce({ entries: [], latestLedger: 1 })
      .mockResolvedValue(accountEntry());
    const preparing = prepareTrustline(WALLET);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await preparing).hash).toMatch(/^[0-9a-f]{64}$/);
  });

  const PENDING = {
    status: "PENDING",
    hash: "",
    latestLedger: 1,
    latestLedgerCloseTime: 1,
  } as const;

  it("sends the same copy again when the first one never left the phone", async () => {
    const signed = await unsigned();
    vi.useFakeTimers();
    let arrived = false;
    const send = vi
      .spyOn(rpc.Server.prototype, "sendTransaction")
      .mockRejectedValueOnce(new Error("Load failed"))
      .mockImplementation(async () => {
        arrived = true;
        return PENDING;
      });
    vi.spyOn(rpc.Server.prototype, "getTransaction").mockImplementation(async () =>
      Object.assign(Object.create(null), { status: arrived ? SUCCESS : NOT_FOUND }),
    );
    const submitting = submit(signed);
    await vi.advanceTimersByTimeAsync(10_000);
    await submitting;
    expect(send).toHaveBeenCalledTimes(2);
    const [first, second] = send.mock.calls.map(([tx]) => tx.toXDR());
    expect(second).toBe(first);
  });

  it("doesn't take the refusal of a second copy for an answer about the first", async () => {
    const signed = await unsigned();
    vi.useFakeTimers();
    const send = vi
      .spyOn(rpc.Server.prototype, "sendTransaction")
      .mockRejectedValueOnce(new Error("Load failed"))
      .mockResolvedValue({ ...PENDING, status: "ERROR" });
    let asked = 0;
    vi.spyOn(rpc.Server.prototype, "getTransaction").mockImplementation(async () =>
      Object.assign(Object.create(null), { status: ++asked > 7 ? SUCCESS : NOT_FOUND }),
    );
    const submitting = submit(signed);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await submitting).toMatch(/^[0-9a-f]{64}$/);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("says that it doesn't know when no answer comes", async () => {
    const signed = await unsigned();
    vi.useFakeTimers();
    vi.spyOn(rpc.Server.prototype, "sendTransaction").mockResolvedValue(PENDING);
    vi.spyOn(rpc.Server.prototype, "getTransaction").mockRejectedValue(new Error("offline"));
    const submitting = expect(submit(signed)).rejects.toMatchObject({ problem: "unconfirmed" });
    await vi.advanceTimersByTimeAsync(60_000);
    await submitting;
  });
});

describe("taking back a budget Stellar has archived", () => {
  it.each([
    ["asking for it", askBack],
    ["taking it", takeBack],
  ])("keeps the list of what to restore when %s", async (_, call) => {
    const plain = new SorobanDataBuilder()
      .setReadWrite([new Contract(channelAt(7)).getFootprint()])
      .build();
    const archived = new xdr.SorobanTransactionData({
      ext: xdr.SorobanTransactionDataExt.resourceExt(
        new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [0] }),
      ),
      resources: plain.resources,
      resourceFee: 68_248n,
    });
    vi.spyOn(rpc.Server.prototype, "getLedgerEntries").mockResolvedValue(accountEntry());
    // What testnet answers for a contract whose time has run out. Read there on 27 December 2026.
    vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockResolvedValue({
      _parsed: true,
      id: "1",
      latestLedger: 1,
      events: [],
      minResourceFee: "68248",
      transactionData: new SorobanDataBuilder(archived),
      result: { auth: [], retval: xdr.ScVal.scvVoid() },
    });
    const { xdr: unsigned } = await prepareContract(WALLET, call(channelAt(7)));
    const envelope = TransactionBuilder.fromXDR(unsigned, NETWORK.passphrase).toEnvelope();
    expect(envelope.toXDR("hex")).toContain(archived.toXDR("hex"));
  });
});

describe("finding budgets with the wallet alone", () => {
  const horizon = (pages: object[][]) => {
    const asked = vi.fn(async () => {
      const records = pages.shift() ?? [];
      return Response.json({
        _links: { next: { href: "https://horizon.test/next" } },
        _embedded: { records },
      });
    });
    vi.stubGlobal("fetch", asked);
    return asked;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("only reads contracts this wallet paid", async () => {
    const paid = { asset_balance_changes: [{ from: WALLET, to: channelAt(7) }] };
    const others = [
      { asset_balance_changes: [{ from: channelAt(8), to: WALLET }] },
      { asset_balance_changes: [{ from: WALLET, to: Keypair.random().publicKey() }] },
      {},
    ];
    horizon([[paid, paid, ...others]]);
    const read = vi
      .spyOn(rpc.Server.prototype, "getLedgerEntries")
      .mockResolvedValue({ entries: [], latestLedger: 1 });
    expect(await budgetsOf(WALLET)).toEqual([]);
    // One budget is two entries: the contract and what it holds.
    expect(read.mock.calls.map((keys) => keys.length)).toEqual([2]);
  });

  it("goes on to older pages, and stops at some point", async () => {
    vi.spyOn(rpc.Server.prototype, "getLedgerEntries").mockResolvedValue({
      entries: [],
      latestLedger: 1,
    });
    const full = Array.from({ length: 200 }, () => ({}));
    const asked = horizon(Array.from({ length: 9 }, () => full));
    await budgetsOf(WALLET);
    expect(asked).toHaveBeenCalledTimes(5);
  });

  it("takes a wallet Stellar doesn't know for one that paid nothing", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    expect(await budgetsOf(WALLET)).toEqual([]);
  });

  it("says so when Horizon doesn't answer", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
    await expect(budgetsOf(WALLET)).rejects.toMatchObject({ problem: "network" });
  });
});

describe("finding budgets with a passkey alone", () => {
  const NEWEST = 200_000;
  const PASSKEY = channelAt(3);
  /** A public server that remembers from ledger 100,000 on and stumbles over its first answers. */
  const memory = (stumbles: number) => {
    vi.useFakeTimers();
    vi.spyOn(rpc.Server.prototype, "getHealth").mockResolvedValue({
      status: "healthy",
      latestLedger: NEWEST,
      oldestLedger: 100_000,
      ledgerRetentionWindow: 100_000,
    });
    const read = vi
      .spyOn(rpc.Server.prototype, "getLedgerEntries")
      .mockResolvedValue({ entries: [], latestLedger: NEWEST });
    let left = stumbles;
    const ranges: [number, number][] = [];
    vi.spyOn(rpc.Server.prototype, "getEvents").mockImplementation(async (request) => {
      if (left-- > 0) throw { code: -32603, message: "internal error" };
      const [from, to] = [request.startLedger ?? 0, request.endLedger ?? 0];
      ranges.push([from, to]);
      const topic = [
        xdr.ScVal.scvSymbol("transfer"),
        Address.fromString(PASSKEY).toScVal(),
        Address.fromString(from < 110_000 ? channelAt(7) : WALLET).toScVal(),
      ];
      // Only the fields the app reads are here.
      return Object.assign(Object.create(null), { events: [{ topic }] });
    });
    return { read, ranges };
  };

  afterEach(() => vi.useRealTimers());

  it("asks about every ledger the server remembers, and again when it stumbles", async () => {
    const { read, ranges } = memory(3);
    const search = budgetsOf(PASSKEY);
    await vi.runAllTimersAsync();
    expect(await search).toEqual([]);
    const sorted = ranges.sort(([a], [b]) => a - b);
    expect(sorted[0]?.[0]).toBe(100_100);
    expect(sorted.at(-1)?.[1]).toBe(NEWEST + 1);
    for (const [i, [from]] of sorted.entries()) if (i > 0) expect(from).toBe(sorted[i - 1]?.[1]);
    // Only the contract it paid is read, and not the wallet.
    expect(read.mock.calls.map((keys) => keys.length)).toEqual([2]);
  });

  it("says so when the server keeps failing", async () => {
    memory(1000);
    const search = expect(budgetsOf(PASSKEY)).rejects.toMatchObject({ problem: "network" });
    await vi.runAllTimersAsync();
    await search;
  });
});
