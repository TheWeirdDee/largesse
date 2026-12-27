"use client";

import type { AccountReply } from "@largesse/core/wire";
import { useCallback, useRef, useState } from "react";
import type { Wallet } from "../stellar/wallets";
import { prepareAccount, type SetupProblem, type SetupStage, setupProblemOf } from "./account";
import { RelayError } from "./relay";
import { useWallets } from "./use-wallets";

interface Chosen {
  wallet: Wallet;
  address: string;
}

/**
 * Lets the owner of a wallet make it ready to be paid. When the account to prepare is already
 * settled, a wallet with another address is never swapped in without asking.
 */
export function useReceiver(
  expected: string | null,
  onReady: (address: string, hash: string | null) => void,
) {
  const { wallets, broken, approve, sign, forgetApproval } = useWallets(true);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [stranger, setStranger] = useState<Chosen | null>(null);
  const [account, setAccount] = useState<AccountReply | null>(null);
  const [busy, setBusy] = useState<"connecting" | SetupStage | null>(null);
  const [problem, setProblem] = useState<SetupProblem | null>(null);
  const [wait, setWait] = useState<number | null>(null);
  const working = useRef(false);

  const run = useCallback(
    async (work: () => Promise<void>) => {
      if (working.current) return;
      working.current = true;
      setProblem(null);
      try {
        await work();
      } catch (error) {
        setWait(error instanceof RelayError ? error.wait : null);
        setProblem(setupProblemOf(error));
      } finally {
        working.current = false;
        setBusy(null);
        forgetApproval();
      }
    },
    [forgetApproval],
  );

  const prepare = async ({ wallet, address }: Chosen) => {
    setStranger(null);
    setChosen({ wallet, address });
    const done = await prepareAccount(address, {
      onStage: setBusy,
      onAccount: setAccount,
      sign: (unsigned) => sign(wallet, address, unsigned),
    });
    onReady(address, done.hash);
  };

  return {
    wallets,
    broken,
    approve,
    chosen,
    stranger,
    account,
    busy,
    problem,
    wait,
    connect: (wallet: Wallet) =>
      run(async () => {
        setStranger(null);
        setBusy("connecting");
        const address = await wallet.connect();
        if (expected !== null && address !== expected) setStranger({ wallet, address });
        else await prepare({ wallet, address });
      }),
    /** Goes on with a wallet other than the one that was asked for. */
    accept: () => run(async () => (stranger ? prepare(stranger) : undefined)),
    again: () => run(async () => (chosen ? prepare(chosen) : undefined)),
    forget: () => {
      setChosen(null);
      setStranger(null);
      setAccount(null);
      setProblem(null);
    },
  };
}
