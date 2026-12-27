"use client";

import type { Budget } from "@largesse/core";
import type { xdr } from "@stellar/stellar-sdk";
import { useCallback, useRef, useState } from "react";
import { isAccountAddress, isContractAddress } from "../address";
import type { Unsigned } from "../stellar/budgets";
import { StellarError, WalletError } from "../stellar/errors";
import type { Wallet } from "../stellar/wallets";
import { useWallets } from "./use-wallets";

export type RecoveryProblem =
  | "notFound"
  | "noneFound"
  | "networkDown"
  | "noWallet"
  | "wrongWallet"
  | "wrongNetwork"
  | "declined"
  | "noPasskey"
  | "noAccount"
  | "noTaker"
  | "failed"
  | "unconfirmed";

const loadStellar = () => import("../stellar/budgets");

/** Stops what is going on, with one of this page's sentences. */
class Halt extends Error {
  override readonly name = "Halt";
  constructor(readonly problem: RecoveryProblem) {
    super(problem);
  }
}

/** Every failure of the Stellar and wallet code, as one of this page's sentences. */
function problemOf(error: unknown): RecoveryProblem {
  if (error instanceof Halt) return error.problem;
  if (error instanceof WalletError) {
    if (error.problem === "network") return "wrongNetwork";
    if (error.problem === "noPasskey" || error.problem === "noAccount") return error.problem;
    return error.problem === "closed" ? "noWallet" : "declined";
  }
  if (error instanceof StellarError) {
    return error.problem === "network" ? "networkDown" : error.problem;
  }
  console.error(error);
  return "failed";
}

interface Found {
  budget: Budget;
  latestLedger: number;
  /** False when the funder's account can't take the dollar back, so a refund would bounce. */
  canReceive: boolean;
}

/** Money in a passkey's account. Only this site can use the passkey, so there's a way out. */
export interface Purse {
  address: string;
  dollars: bigint;
}

/** What the wallet is asked to sign. `accept` lets it hold the test dollar again. */
type Step = "ask" | "take" | "accept";

/**
 * The way out that needs nobody's permission. It talks to the wallet and to a public Stellar
 * server, and never to the party server.
 */
export function useRecovery() {
  const { wallets, broken, approve, sign, askPasskey, forgetApproval } = useWallets(true, "old");
  const [found, setFound] = useState<Found | null>(null);
  const [wallet, setWallet] = useState<{ wallet: Wallet; address: string } | null>(null);
  /** What a wallet turned out to have paid for. Null until somebody asks. */
  const [mine, setMine] = useState<Budget[] | null>(null);
  /** What a passkey's own account holds, once its owner has shown it. */
  const [purse, setPurse] = useState<Purse | null>(null);
  const [moved, setMoved] = useState<{ hash: string; amount: bigint; to: string } | null>(null);
  const [busy, setBusy] = useState<"looking" | "preparing" | "confirm" | null>(null);
  const [problem, setProblem] = useState<RecoveryProblem | null>(null);
  const [result, setResult] = useState<{ step: Step; hash: string; taken: bigint } | null>(null);
  const working = useRef(false);

  const run = useCallback(
    async (kind: "looking" | "preparing", work: () => Promise<void>) => {
      if (working.current) return;
      working.current = true;
      setBusy(kind);
      setProblem(null);
      try {
        await work();
      } catch (error) {
        setProblem(problemOf(error));
      } finally {
        working.current = false;
        setBusy(null);
        forgetApproval();
      }
    },
    [forgetApproval],
  );

  const read = useCallback(async (channel: string) => {
    const { readBudget, dollarsOf } = await loadStellar();
    const { budget, latestLedger } = await readBudget(channel);
    if (!budget) throw new Halt("notFound");
    const able = budget.balance === 0n || (await dollarsOf(budget.funder)) !== null;
    setFound({ budget, latestLedger, canReceive: able });
    // A wallet that was only searched may not be the one that paid for this budget.
    setWallet((known) => (known?.address === budget.funder ? known : null));
  }, []);

  const look = useCallback(
    (channel: string) =>
      run("looking", async () => {
        setResult(null);
        await read(channel);
      }),
    [run, read],
  );

  /** For a guest who has the wallet and nothing else. */
  const search = (chosen: Wallet) =>
    run("looking", async () => {
      setMine(null);
      setMoved(null);
      const address = await chosen.connect();
      const { budgetsOf, dollarsOf } = await loadStellar();
      const [budgets, dollars] = await Promise.all([
        budgetsOf(address),
        isContractAddress(address) ? dollarsOf(address) : null,
      ]);
      if (budgets.length === 0 && !dollars) throw new Halt("noneFound");
      setWallet({ wallet: chosen, address });
      setPurse(dollars ? { address, dollars } : null);
      setMine(budgets);
    });

  const connect = (chosen: Wallet) =>
    run("preparing", async () => {
      const address = await chosen.connect();
      if (address !== found?.budget.funder) throw new Halt("wrongWallet");
      setWallet({ wallet: chosen, address });
    });

  const signAndSend = async (from: { wallet: Wallet; address: string }, unsigned: Unsigned) => {
    const signed = await sign(from.wallet, from.address, unsigned);
    setBusy("confirm");
    return (await loadStellar()).submit(signed);
  };

  /** A passkey approves the call itself, and an account made for the moment pays the fee. */
  const approveAndSend = async (address: string, call: xdr.Operation) => {
    const { prepareCall, sendCall } = await import("../stellar/passkeys");
    const { approve: ask } = await prepareCall(address, call);
    const approval = await askPasskey(ask);
    setBusy("confirm");
    return sendCall(call, approval);
  };

  /** Everything in a passkey's account, to a wallet that works on other sites too. */
  const move = (to: string) =>
    run("preparing", async () => {
      if (!purse) return;
      const { dollarsOf, moveDollars } = await loadStellar();
      const known = isAccountAddress(to) || isContractAddress(to);
      if (!known || to === purse.address || (await dollarsOf(to)) === null) {
        throw new Halt("noTaker");
      }
      const { address, dollars: amount } = purse;
      const hash = await approveAndSend(address, moveDollars(address, to, amount));
      setMoved({ hash, amount, to });
      const left = await dollarsOf(address);
      setPurse(left ? { address, dollars: left } : null);
    });

  const send = (step: Step) =>
    run("preparing", async () => {
      if (!found || !wallet) return;
      const { channel, balance, funder } = found.budget;
      const stellar = await loadStellar();
      let hash: string;
      if (step === "accept") {
        hash = await signAndSend(wallet, await stellar.prepareTrustline(funder));
      } else {
        const call = (step === "ask" ? stellar.askBack : stellar.takeBack)(channel);
        hash = isContractAddress(funder)
          ? await approveAndSend(funder, call)
          : await signAndSend(wallet, await stellar.prepareContract(funder, call));
      }
      setResult({ step, hash, taken: balance });
      await read(channel);
    });

  return {
    wallets,
    broken,
    wallet,
    found,
    busy,
    problem,
    approve,
    result,
    look,
    mine,
    purse,
    moved,
    move,
    search,
    connect,
    ask: () => send("ask"),
    take: () => send("take"),
    accept: () => send("accept"),
    forget: () => {
      setFound(null);
      setWallet(null);
      setResult(null);
      setProblem(null);
    },
  };
}

export type Recovery = ReturnType<typeof useRecovery>;
