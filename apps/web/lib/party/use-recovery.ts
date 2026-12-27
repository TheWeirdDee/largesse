"use client";

import type { Budget } from "@largesse/core";
import { useCallback, useRef, useState } from "react";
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

/** What the wallet is asked to sign. `accept` lets it hold the test dollar again. */
type Step = "ask" | "take" | "accept";

/**
 * The way out that needs nobody's permission. It talks to the wallet and to a public Stellar
 * server, and never to the party server.
 */
export function useRecovery() {
  const { wallets, broken, approve, sign, forgetApproval } = useWallets(true);
  const [found, setFound] = useState<Found | null>(null);
  const [wallet, setWallet] = useState<{ wallet: Wallet; address: string } | null>(null);
  /** What a wallet turned out to have paid for. Null until somebody asks. */
  const [mine, setMine] = useState<Budget[] | null>(null);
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
    const { readBudget, canReceive } = await loadStellar();
    const { budget, latestLedger } = await readBudget(channel);
    if (!budget) throw new Halt("notFound");
    const able = budget.balance === 0n || (await canReceive(budget.funder));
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
      const address = await chosen.connect();
      const { budgetsOf } = await loadStellar();
      const budgets = await budgetsOf(address);
      if (budgets.length === 0) throw new Halt("noneFound");
      setWallet({ wallet: chosen, address });
      setMine(budgets);
    });

  const connect = (chosen: Wallet) =>
    run("preparing", async () => {
      const address = await chosen.connect();
      if (address !== found?.budget.funder) throw new Halt("wrongWallet");
      setWallet({ wallet: chosen, address });
    });

  const send = (step: Step) =>
    run("preparing", async () => {
      if (!found || !wallet) return;
      const { channel, balance, funder } = found.budget;
      const stellar = await loadStellar();
      const prepare = {
        ask: () => stellar.prepareAsk(channel, funder),
        take: () => stellar.prepareTake(channel, funder),
        accept: () => stellar.prepareTrustline(funder),
      }[step];
      const signed = await sign(wallet.wallet, wallet.address, await prepare());
      setBusy("confirm");
      const hash = await stellar.submit(signed);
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
