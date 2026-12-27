import type { AccountReply, AccountState } from "@largesse/core/wire";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "../../content/copy";
import * as budgets from "../stellar/budgets";
import { StellarError, WalletError } from "../stellar/errors";
import { prepareAccount, setupProblemOf } from "./account";
import { RelayError, relay } from "./relay";

const ADDRESS = "GSOMEBODY";
const as = (state: AccountState, lumens = "40000000"): AccountReply => ({
  state,
  exists: state !== "missing",
  dollars: state === "ready" ? "0" : null,
  lumens: state === "missing" || state === "poor" ? "0" : lumens,
});

/** A ledger that changes only when somebody opens the account or adds the dollar. */
function ledger(state: AccountState, lumens?: string) {
  const now = { account: as(state, lumens) };
  vi.spyOn(relay, "account").mockImplementation(async () => now.account);
  const open = vi.spyOn(relay, "openAccount").mockImplementation(async () => {
    now.account = as(now.account.state === "ready" ? "ready" : "noTrustline");
    return now.account;
  });
  vi.spyOn(budgets, "prepareTrustline").mockResolvedValue({ xdr: "unsigned", hash: "h" });
  const submit = vi.spyOn(budgets, "submit").mockImplementation(async () => {
    now.account = as("ready");
    return "h";
  });
  const sign = vi.fn(async () => "signed");
  const seen: AccountState[] = [];
  const prepare = () =>
    prepareAccount(ADDRESS, {
      onStage: () => {},
      onAccount: ({ state: one }) => seen.push(one),
      sign,
    });
  return { now, open, submit, sign, seen, prepare };
}

afterEach(() => vi.restoreAllMocks());

describe("preparing an account", () => {
  it.each([
    ["missing", 1, 1],
    ["poor", 1, 1],
    ["noTrustline", 0, 1],
    ["ready", 0, 0],
  ] as const)("does only what a %s one needs", async (state, opened, signed) => {
    const { open, sign, prepare } = ledger(state);
    expect((await prepare()).account.state).toBe("ready");
    expect(open).toHaveBeenCalledTimes(opened);
    expect(sign).toHaveBeenCalledTimes(signed);
  });

  it.each(["issuer", "unauthorized"] as const)("asks nothing of an %s account", async (state) => {
    const { open, sign, prepare } = ledger(state);
    await expect(prepare()).rejects.toMatchObject({ problem: state });
    expect(open).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });

  it("gives lumens to a ready account that can't pay its fees", async () => {
    const { open, sign, prepare } = ledger("ready", "10");
    await prepare();
    expect(open).toHaveBeenCalledOnce();
    expect(sign).not.toHaveBeenCalled();
  });

  it("remembers what went well when the wallet declines, and carries on from there", async () => {
    const { open, sign, seen, prepare } = ledger("missing");
    sign.mockRejectedValueOnce(new WalletError("rejected"));
    await expect(prepare()).rejects.toMatchObject({ problem: "rejected" });
    expect(seen).toEqual(["missing", "noTrustline"]);
    expect((await prepare()).account.state).toBe("ready");
    expect(open).toHaveBeenCalledOnce();
  });

  it("isn't ready because a transaction succeeded, only when the ledger shows it", async () => {
    vi.useFakeTimers();
    const { submit, prepare } = ledger("noTrustline");
    submit.mockResolvedValue("h");
    const preparing = expect(prepare()).rejects.toMatchObject({ problem: "setupUnconfirmed" });
    await vi.runAllTimersAsync();
    await preparing;
    vi.useRealTimers();
  });
});

describe("what a guest or a celebrant is told", () => {
  it.each([
    [new WalletError("closed"), "noWallet"],
    [new WalletError("shut"), "shut"],
    [new WalletError("network"), "wrongNetwork"],
    [new StellarError("network"), "setupDown"],
    [new StellarError("failed"), "setupFailed"],
    [new StellarError("unconfirmed"), "setupUnconfirmed"],
    [new RelayError("unreachable"), "serverDown"],
    [new RelayError("network"), "setupDown"],
    [new RelayError("busy", 20), "crowded"],
    [new RelayError("busy", 3600), "noGrant"],
    [new RelayError("slow", 9), "crowded"],
  ] as const)("%s", (error, problem) => {
    expect(setupProblemOf(error)).toBe(problem);
  });

  it("never blames a budget for a wallet that isn't set up", () => {
    const told = Object.values(copy.account.problems).map((text) =>
      typeof text === "function" ? text(60) : text,
    );
    expect(told.filter((text) => /budget/i.test(text))).toEqual([]);
  });
});
