import { rpc } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { neverOpened } from "./budgets";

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
