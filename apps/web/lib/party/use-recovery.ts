"use client";

import type { Budget } from "@largesse/core";
import { useCallback, useRef, useState } from "react";
import type { Wallet } from "../stellar/wallets";
import { useWallets } from "./use-wallets";

export type RecoveryProblem =
  | "notFound"
  | "networkDown"
  | "wrongWallet"
  | "wrongNetwork"
  | "declined"
  | "failed"
  | "unconfirmed";

const loadStellar = () => import("../stellar/budgets");
const loadWallets = () => import("../stellar/wallets");

/** Every failure of the Stellar and wallet code, as one of this page's sentences. */
async function problemOf(error: unknown): Promise<RecoveryProblem> {
  const [{ StellarError }, { WalletError }] = await Promise.all([loadStellar(), loadWallets()]);
  if (error instanceof WalletError)
    return error.problem === "network" ? "wrongNetwork" : "declined";
  if (error instanceof StellarError) {
    return error.problem === "network" ? "networkDown" : error.problem;
  }
  console.error(error);
  return "failed";
}

/**
 * The way out that needs nobody's permission. It talks to the wallet and to a public Stellar
 * server, and never to the party server.
 */
export function useRecovery() {
  const { wallets, approve, sign, forgetApproval } = useWallets(true);
  const [found, setFound] = useState<{ budget: Budget; latestLedger: number } | null>(null);
  const [wallet, setWallet] = useState<{ wallet: Wallet; address: string } | null>(null);
  const [busy, setBusy] = useState<"looking" | "preparing" | "confirm" | null>(null);
  const [problem, setProblem] = useState<RecoveryProblem | null>(null);
  const [result, setResult] = useState<{ hash: string; taken: bigint | null } | null>(null);
  const working = useRef(false);

  const run = useCallback(
    async (kind: "looking" | "preparing", work: () => Promise<RecoveryProblem | null>) => {
      if (working.current) return;
      working.current = true;
      setBusy(kind);
      setProblem(null);
      try {
        setProblem(await work());
      } catch (error) {
        setProblem(await problemOf(error));
      } finally {
        working.current = false;
        setBusy(null);
        forgetApproval();
      }
    },
    [forgetApproval],
  );

  const read = useCallback(async (channel: string) => {
    const { readBudget } = await loadStellar();
    const { budget, latestLedger } = await readBudget(channel);
    setFound(budget && { budget, latestLedger });
    return budget;
  }, []);

  const look = useCallback(
    (channel: string) =>
      run("looking", async () => {
        setResult(null);
        return (await read(channel)) ? null : "notFound";
      }),
    [run, read],
  );

  const connect = (chosen: Wallet) =>
    run("preparing", async () => {
      const address = await chosen.connect();
      if (address !== found?.budget.funder) return "wrongWallet";
      setWallet({ wallet: chosen, address });
      return null;
    });

  const send = (what: "ask" | "take") =>
    run("preparing", async () => {
      if (!found || !wallet) return null;
      const { channel, balance, funder } = found.budget;
      const { prepareAsk, prepareTake, submit } = await loadStellar();
      const unsigned = await (what === "ask" ? prepareAsk : prepareTake)(channel, funder);
      const signed = await sign(wallet.wallet, wallet.address, unsigned);
      setBusy("confirm");
      const hash = await submit(signed);
      setResult({ hash, taken: what === "take" ? balance : null });
      await read(channel);
      return null;
    });

  return {
    wallets,
    wallet,
    found,
    busy,
    problem,
    approve,
    result,
    look,
    connect,
    ask: () => send("ask"),
    take: () => send("take"),
    forget: () => {
      setFound(null);
      setWallet(null);
      setResult(null);
      setProblem(null);
    },
  };
}

export type Recovery = ReturnType<typeof useRecovery>;
