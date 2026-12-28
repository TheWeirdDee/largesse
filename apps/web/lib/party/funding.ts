"use client";

import { dollars } from "@largesse/core/money";
import { type AccountReply, MAX_GUESTS } from "@largesse/core/wire";
import { useCallback, useEffect, useRef, useState } from "react";
import { isContractAddress } from "../address";
import { StellarError, WalletError } from "../stellar/errors";
import type { Wallet } from "../stellar/wallets";
import { prepareAccount, type SetupProblem, type SetupStage, setupProblemOf } from "./account";
import { blankSlip, fundDemoSeat, type Person, registerSlip } from "./opening";
import { leavePlace, type Place, type PlaceProblem, placeProblemOf, takePlace } from "./places";
import { RelayError, relay } from "./relay";
import { type Slip, slips } from "./slips";
import type { Party } from "./types";
import { useWallets } from "./use-wallets";

export type FundingStep = "preparing" | "sign" | "confirm" | "verify";

export type FundingProblem =
  | SetupProblem
  | "networkDown"
  | "failed"
  | "unconfirmed"
  | "unchecked"
  | "tooLate"
  /** These are found out before any money moves, and "full" as well. */
  | PlaceProblem
  /** The same, found out when the budget was already open. */
  | "filled"
  | "demoBusy"
  | "feesBusy"
  | "forgetful";

export interface ConnectedWallet {
  wallet: Wallet;
  address: string;
  /** As last read from the ledger. */
  account: AccountReply;
}

export interface Funding {
  wallets: Wallet[];
  /** True when the wallet code couldn't be fetched. */
  broken: boolean;
  /** True when this browser can't keep a slip. Then nobody's own money goes into a budget here. */
  forgetful: boolean;
  connected: ConnectedWallet | null;
  /** What is happening right now, or null when it's the guest's turn. */
  busy: "connecting" | SetupStage | "paying" | FundingStep | null;
  problem: FundingProblem | null;
  /** Seconds until it's worth trying again, when the server said. */
  wait: number | null;
  /** Set while a wallet window has to be opened by a tap. */
  approve: (() => void) | null;
  /** A budget that was started here and isn't registered yet. */
  unfinished: Slip | null;
  connect: (wallet: Wallet) => void;
  disconnect: () => void;
  setUp: () => void;
  fund: (amount: bigint) => void;
  fundDemo: () => void;
  finish: () => void;
}

export type { Person } from "./opening";

type Problem = { problem: FundingProblem };
const isProblem = (error: unknown): error is Problem =>
  typeof error === "object" && error !== null && "problem" in error;

/** What a wallet is filled up to. The server decides, and this only words the page. */
export const FREE_DOLLARS = dollars(250n);

const REFUSALS: Partial<Record<RelayError["reason"], FundingProblem>> = {
  closed: "tooLate",
  busy: "demoBusy",
  full: "demoBusy",
  slow: "crowded",
  unreachable: "serverDown",
};

/** Puts every way this can go wrong into one of the sentences the guest can read. */
function problemOf(error: unknown): FundingProblem {
  if (error instanceof RelayError) {
    return REFUSALS[error.reason] ?? "networkDown";
  }
  if (error instanceof StellarError && error.problem === "network") return "networkDown";
  if (!isProblem(error)) {
    console.error(error);
    return "failed";
  }
  if (error instanceof WalletError) return setupProblemOf(error);
  return error.problem;
}

/** The same for a budget the server pays the fee for. It says no before it sends anything. */
function passkeyProblemOf(error: unknown): FundingProblem {
  if (!(error instanceof RelayError)) return problemOf(error);
  if (error.reason === "busy") return "feesBusy";
  return placeProblemOf(error) ?? "failed";
}

/** Known before anybody pays, so no budget is opened that can't join. Demos have their own limit. */
export const isFull = ({ demo, guests }: Party) => !demo && guests.length >= MAX_GUESTS;

const loadStellar = () => import("../stellar/budgets");

/** What the server says about a place is never about a budget that is open. */
async function aboutPlace<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (error) {
    const problem = placeProblemOf(error);
    if (problem === null) throw error;
    throw { problem } satisfies Problem;
  }
}

/** The server didn't say no, so the budget may be open or may still open. */
const mayHaveOpened = (error: unknown) =>
  !(error instanceof RelayError) || error.reason === "unreachable" || error.reason === "network";

/**
 * Opens a guest's budget and gets it registered. The slip is written before anything is sent, so
 * a refresh, a crash or a lost reply never leaves money in a budget this browser can't find.
 */
export function useFunding(party: Party, person: Person, onReady: (slip: Slip) => void): Funding {
  const { wallets, broken, approve, sign, askPasskey, forgetApproval } = useWallets(!party.demo);
  const [forgetful, setForgetful] = useState(false);
  const [connected, setConnected] = useState<ConnectedWallet | null>(null);
  const [busy, setBusy] = useState<Funding["busy"]>(null);
  const [problem, setProblem] = useState<FundingProblem | null>(null);
  const [wait, setWait] = useState<number | null>(null);
  const [unfinished, setUnfinished] = useState<Slip | null>(null);
  const working = useRef(false);

  useEffect(() => {
    const slip = slips.find(party.code);
    if (slip && !slip.guest) setUnfinished(slip);
    setForgetful(!slips.canKeep());
  }, [party.code]);

  /** Runs one thing at a time and turns whatever it throws into a sentence. */
  const run = useCallback(
    async (work: () => Promise<void>, explain: (error: unknown) => FundingProblem = problemOf) => {
      if (working.current) return;
      working.current = true;
      setProblem(null);
      try {
        await work();
      } catch (error) {
        setWait(error instanceof RelayError ? error.wait : null);
        setProblem(explain(error));
      } finally {
        working.current = false;
        setBusy(null);
        forgetApproval();
      }
    },
    [forgetApproval],
  );

  const register = useCallback(
    async (slip: Slip) => {
      setBusy("verify");
      try {
        const ready = await registerSlip(slip);
        setUnfinished(null);
        onReady(ready);
      } catch (error) {
        setUnfinished(slip);
        if (error instanceof RelayError && error.reason === "full") {
          throw { problem: "filled" } satisfies Problem;
        }
        if (error instanceof RelayError && error.reason !== "closed") {
          throw { problem: "unchecked" } satisfies Problem;
        }
        throw error;
      }
    },
    [onReady],
  );

  /**
   * The server looks for budgets whose answer got lost, and brings their guests in by itself. This
   * page sees it like everybody else at the party, and carries on without being asked.
   */
  const arrived = unfinished
    ? party.guests.some(({ channel }) => channel === unfinished.channel)
    : false;
  useEffect(() => {
    if (arrived && unfinished) void run(() => register(unfinished));
  }, [arrived, unfinished, run, register]);

  /** Shows each step as soon as it is done, so what went well isn't forgotten when the next fails. */
  const prepare = async (wallet: Wallet, address: string) => {
    const show = (account: AccountReply) => setConnected({ wallet, address, account });
    const { account } = await prepareAccount(address, {
      dollars: true,
      onStage: setBusy,
      onAccount: show,
      sign: (unsigned) => sign(wallet, address, unsigned),
    });
    if (BigInt(account.dollars ?? 0) >= FREE_DOLLARS) return;
    setBusy("paying");
    show(await relay.setUpWallet(address));
  };

  const connect = (wallet: Wallet) =>
    run(async () => {
      setBusy("connecting");
      const address = await wallet.connect();
      const account = await relay.account(address);
      setConnected({ wallet, address, account });
      // Nothing is left to approve for a new passkey, so its account needs no tap of its own.
      if (isContractAddress(address) && account.state === "missing") await prepare(wallet, address);
    }, setupProblemOf);

  const setUp = () =>
    run(async () => {
      if (connected) await prepare(connected.wallet, connected.address);
    }, setupProblemOf);

  /** Looks at the account again, because it isn't what it was when it was connected. */
  const lookAgain = ({ wallet, address }: ConnectedWallet) =>
    relay.account(address).then(
      (account) => setConnected({ wallet, address, account }),
      (failure: unknown) => console.warn("Couldn't check the wallet", failure),
    );

  /** Nobody is asked to approve anything before the party has kept a place for it. */
  const reserve = async (
    funder: string,
    deposit: bigint,
    key: { secret: string; publicKey: string },
    { channel, hash }: { channel: string; hash: string | null },
  ) => {
    const { totalSigner } = await loadStellar();
    const wish = {
      ...person,
      channel,
      funder,
      deposit: String(deposit),
      commitmentKey: key.publicKey,
      openHash: hash,
      signature: totalSigner(key.secret, channel)(0n),
    };
    return aboutPlace(() => takePlace(party.code, wish));
  };

  /** Runs a step that ends the whole thing when it fails, and then nobody needs the place. */
  const holding = async <T>(place: Place, step: () => Promise<T>): Promise<T> => {
    try {
      return await step();
    } catch (error) {
      await place.release();
      throw error;
    }
  };

  /** Without the slip the guest couldn't spray from this budget, so it isn't opened either. */
  const keep = (slip: Slip) => {
    if (slips.save(slip)) return;
    slips.remove(slip);
    throw { problem: "forgetful" } satisfies Problem;
  };

  /** The passkey approves the budget, and the server pays the fee without being able to change it. */
  const fundWithPasskey = async (from: ConnectedWallet, deposit: bigint) => {
    setBusy("preparing");
    const [{ newSprayKey }, { prepareBudget }] = await Promise.all([
      loadStellar(),
      import("../stellar/passkeys"),
    ]);
    const key = newSprayKey();
    const prepared = await prepareBudget({
      funder: from.address,
      commitmentKey: key.publicKey,
      party: party.contract,
      deposit,
    });
    const { channel } = prepared;
    const place = await reserve(from.address, deposit, key, { channel, hash: null });
    setBusy("sign");
    const budget = await holding(place, () => askPasskey(prepared.approve));
    const slip: Slip = {
      ...blankSlip(party, "me", person, key.secret),
      channel,
      deposit: String(deposit),
      funder: from.address,
      demo: false,
      openHash: null,
      approvedUntil: prepared.until,
    };
    await holding(place, async () => keep(slip));
    setBusy("confirm");
    const opened = await relay.openBudget(party.code, budget).catch(async (error: unknown) => {
      if (mayHaveOpened(error)) {
        setUnfinished(slip);
        throw { problem: "unconfirmed" } satisfies Problem;
      }
      slips.remove(slip);
      await Promise.all([place.release(), lookAgain(from)]);
      throw error;
    });
    await register({ ...slip, openHash: opened.hash });
  };

  const fundWithWallet = async (from: ConnectedWallet, deposit: bigint) => {
    const { wallet, address } = from;
    setBusy("preparing");
    const stellar = await loadStellar();
    const key = stellar.newSprayKey();
    const unsigned = await stellar.prepareBudget({
      funder: address,
      commitmentKey: key.publicKey,
      party: party.contract,
      deposit,
    });
    const place = await reserve(address, deposit, key, unsigned);
    setBusy("sign");
    const signed = await holding(place, () => sign(wallet, address, unsigned));
    const slip: Slip = {
      ...blankSlip(party, "me", person, key.secret),
      channel: unsigned.channel,
      deposit: String(deposit),
      funder: address,
      demo: false,
      openHash: unsigned.hash,
    };
    await holding(place, async () => keep(slip));
    setBusy("confirm");
    try {
      // The wallet may have taken minutes. The party may be over, or the place somebody else's.
      await holding(place, () => aboutPlace(place.send));
    } catch (error) {
      slips.remove(slip);
      throw error;
    }
    try {
      await stellar.submit(signed);
    } catch (error) {
      if (error instanceof StellarError && error.problem === "failed") {
        slips.remove(slip);
        await place.release();
      } else setUnfinished(slip);
      // Stellar may have refused because the wallet changed since it was looked at.
      await lookAgain(from);
      throw error;
    }
    await register(slip);
  };

  const fund = (amount: bigint) => {
    const passkey = connected !== null && isContractAddress(connected.address);
    return run(
      async () => {
        if (!connected) return;
        if (isFull(party)) throw { problem: "full" } satisfies Problem;
        if (!slips.canKeep()) throw { problem: "forgetful" } satisfies Problem;
        await (passkey ? fundWithPasskey : fundWithWallet)(connected, dollars(amount));
      },
      passkey ? passkeyProblemOf : problemOf,
    );
  };

  const fundDemo = () =>
    run(async () => {
      setBusy("confirm");
      await register(await fundDemoSeat(party, "me", person));
    });

  /** Picks up a budget whose opening was interrupted. */
  const finish = () =>
    run(async () => {
      if (!unfinished) return;
      setBusy("confirm");
      const stellar = await loadStellar();
      const { channel, openHash, startedAt, approvedUntil = Infinity } = unfinished;
      const { budget, latestLedger } = await stellar.readBudget(channel);
      if (budget) {
        await register(unfinished);
      } else if (
        latestLedger > approvedUntil ||
        (openHash !== null && (await stellar.neverOpened(openHash, startedAt)))
      ) {
        slips.remove(unfinished);
        setUnfinished(null);
        await leavePlace(unfinished);
        throw { problem: "failed" } satisfies Problem;
      } else {
        throw { problem: "unconfirmed" } satisfies Problem;
      }
    });

  return {
    wallets,
    broken,
    forgetful,
    connected,
    busy,
    problem,
    wait,
    approve,
    unfinished,
    connect,
    disconnect: () => setConnected(null),
    setUp,
    fund,
    fundDemo,
    finish,
  };
}
