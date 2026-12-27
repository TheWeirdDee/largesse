"use client";

import { dollars } from "@largesse/core/money";
import type { AccountReply } from "@largesse/core/wire";
import { useCallback, useEffect, useRef, useState } from "react";
import { StellarError, WalletError } from "../stellar/errors";
import type { Wallet } from "../stellar/wallets";
import { prepareAccount, type SetupProblem, type SetupStage, setupProblemOf } from "./account";
import { blankSlip, fundDemoSeat, type Person, registerSlip } from "./opening";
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
  | "demoBusy"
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

const loadStellar = () => import("../stellar/budgets");

/**
 * Opens a guest's budget and gets it registered. The slip is written before anything is sent, so
 * a refresh, a crash or a lost reply never leaves money in a budget this browser can't find.
 */
export function useFunding(party: Party, person: Person, onReady: (slip: Slip) => void): Funding {
  const { wallets, broken, approve, sign, forgetApproval } = useWallets(!party.demo);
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
        if (error instanceof RelayError && error.reason !== "closed") {
          throw { problem: "unchecked" } satisfies Problem;
        }
        throw error;
      }
    },
    [onReady],
  );

  const connect = (wallet: Wallet) =>
    run(async () => {
      setBusy("connecting");
      const address = await wallet.connect();
      setConnected({ wallet, address, account: await relay.account(address) });
    }, setupProblemOf);

  /** Shows each step as soon as it is done, so what went well isn't forgotten when the next fails. */
  const setUp = () =>
    run(async () => {
      if (!connected) return;
      const { wallet, address } = connected;
      const show = (account: AccountReply) => setConnected({ wallet, address, account });
      const { account } = await prepareAccount(address, {
        onStage: setBusy,
        onAccount: show,
        sign: (unsigned) => sign(wallet, address, unsigned),
      });
      if (BigInt(account.dollars ?? 0) >= FREE_DOLLARS) return;
      setBusy("paying");
      show(await relay.setUpWallet(address));
    }, setupProblemOf);

  const fund = (amount: bigint) =>
    run(async () => {
      if (!connected) return;
      if (!slips.canKeep()) throw { problem: "forgetful" } satisfies Problem;
      const { wallet, address } = connected;
      setBusy("preparing");
      const stellar = await loadStellar();
      const key = stellar.newSprayKey();
      const deposit = dollars(amount);
      const unsigned = await stellar.prepareBudget({
        funder: address,
        commitmentKey: key.publicKey,
        party: party.contract,
        deposit,
      });
      setBusy("sign");
      const signed = await sign(wallet, address, unsigned);
      const slip: Slip = {
        ...blankSlip(party, "me", person, key.secret),
        channel: unsigned.channel,
        deposit: String(deposit),
        funder: address,
        demo: false,
        openHash: unsigned.hash,
      };
      // Without the slip the guest couldn't spray from this budget, so it isn't opened either.
      if (!slips.save(slip)) {
        slips.remove(slip);
        throw { problem: "forgetful" } satisfies Problem;
      }
      setBusy("confirm");
      try {
        await stellar.submit(signed);
      } catch (error) {
        if (error instanceof StellarError && error.problem === "failed") slips.remove(slip);
        else setUnfinished(slip);
        // Stellar may have refused because the wallet changed since it was looked at.
        await relay.account(address).then(
          (account) => setConnected({ wallet, address, account }),
          (failure: unknown) => console.warn("Couldn't check the wallet", failure),
        );
        throw error;
      }
      await register(slip);
    });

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
      const { channel, openHash, startedAt } = unfinished;
      const { budget } = await stellar.readBudget(channel);
      if (budget) {
        await register(unfinished);
      } else if (openHash !== null && (await stellar.neverOpened(openHash, startedAt))) {
        slips.remove(unfinished);
        setUnfinished(null);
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
