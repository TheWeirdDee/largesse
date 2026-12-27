"use client";

import type { AccountState } from "@largesse/core/wire";
import { useCallback, useEffect, useState } from "react";
import { hasOtherDollar } from "../stellar/lookalike";
import { relay } from "./relay";

export type AccountCheck = AccountState | "otherDollar" | "checking" | "checkFailed";

/** These can change while somebody looks, because the owner is setting the account up elsewhere. */
const MAY_CHANGE: AccountCheck[] = ["missing", "poor", "noTrustline", "otherDollar"];
const LOOK_AGAIN_MS = 5000;

/** What the ledger says about an account. It keeps looking while the account isn't ready. */
export function useAccountCheck(address: string | null) {
  const [result, setResult] = useState<{ address: string; check: AccountCheck } | null>(null);
  const [round, setRound] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new round means looking again
  useEffect(() => {
    if (address === null) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let other: boolean | null = null;
    const look = async (first: boolean) => {
      let check: AccountCheck;
      try {
        check = (await relay.account(address)).state;
        if (check === "noTrustline") {
          other ??= await hasOtherDollar(address);
          if (other) check = "otherDollar";
        }
      } catch (error) {
        console.warn("Couldn't check the account", error);
        // Once there is an answer, one missed look doesn't undo it.
        if (!first) {
          if (!gone) timer = setTimeout(look, LOOK_AGAIN_MS, false);
          return;
        }
        check = "checkFailed";
      }
      if (gone) return;
      setResult({ address, check });
      if (MAY_CHANGE.includes(check)) timer = setTimeout(look, LOOK_AGAIN_MS, false);
    };
    void look(true);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [address, round]);

  const again = useCallback(() => {
    setResult(null);
    setRound((before) => before + 1);
  }, []);
  const check = address === null ? null : result?.address === address ? result.check : "checking";
  return { check, again };
}
