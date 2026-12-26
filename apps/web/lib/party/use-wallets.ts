"use client";

import { useCallback, useEffect, useState } from "react";
import type { Unsigned } from "../stellar/budgets";
import type { Wallet } from "../stellar/wallets";

/** The wallets this browser can use, and a way to have one sign. */
export function useWallets(wanted: boolean) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [approve, setApprove] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    // The Stellar code is fetched now too, so a tap on a wallet never waits for a download.
    Promise.all([import("../stellar/wallets"), import("../stellar/budgets")]).then(
      async ([{ popupWallets, warmUp, findFreighter }]) => {
        if (gone) return;
        setWallets(popupWallets);
        const [freighter] = await Promise.all([findFreighter(), warmUp()]);
        if (!gone && freighter) setWallets([freighter, ...popupWallets]);
      },
    );
    return () => {
      gone = true;
    };
  }, [wanted]);

  /** Browsers block windows that don't follow a tap, so popup wallets wait for one. */
  const sign = useCallback((wallet: Wallet, address: string, { xdr }: Unsigned) => {
    if (!wallet.popup) return wallet.sign(xdr, address);
    return new Promise<string>((resolve, reject) => {
      setApprove(() => () => {
        setApprove(null);
        wallet.sign(xdr, address).then(resolve, reject);
      });
    });
  }, []);

  const forgetApproval = useCallback(() => setApprove(null), []);
  return { wallets, approve, sign, forgetApproval };
}
