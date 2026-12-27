import {
  Account,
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
import { budgetsOf, neverOpened, prepareAsk, prepareTake } from "./budgets";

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

describe("taking back a budget Stellar has archived", () => {
  it.each([
    ["asking for it", prepareAsk],
    ["taking it", prepareTake],
  ])("keeps the list of what to restore when %s", async (_, prepare) => {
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
    vi.spyOn(rpc.Server.prototype, "getAccount").mockResolvedValue(new Account(WALLET, "1"));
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
    const { xdr: unsigned } = await prepare(channelAt(7), WALLET);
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
