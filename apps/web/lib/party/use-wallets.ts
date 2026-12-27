"use client";

import { useCallback, useEffect, useState } from "react";
import type { Unsigned } from "../stellar/budgets";
import type { Wallet } from "../stellar/wallets";

/** Which passkeys to offer: any for paying and being paid, and only old ones for taking back. */
type Offer = "any" | "old";

/** The wallets and passkeys this browser can use, and a way to have one approve something. */
export function useWallets(wanted: boolean, offer: Offer = "any") {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [broken, setBroken] = useState(false);
  const [approve, setApprove] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    // The Stellar code is fetched now too, so a tap on a wallet never waits for a download.
    const load = async () => {
      const [{ popupWallets, warmUp, findFreighter }, passkeys] = await Promise.all([
        import("../stellar/wallets"),
        import("../stellar/passkeys"),
        import("../stellar/budgets"),
      ]);
      if (gone) return;
      const old = passkeys.hasPasskeys() ? [passkeys.foundPasskey] : [];
      const first = offer === "old" ? old : passkeys.passkeyChoices();
      setWallets([...first, ...popupWallets]);
      if (offer === "any") {
        // Only saves time later. Without it the server is asked when a passkey is made.
        passkeys.warmUpPasskeys().catch((error: unknown) => {
          console.warn("Couldn't ask who opens passkey accounts", error);
        });
      }
      const [freighter] = await Promise.all([findFreighter(), warmUp()]);
      if (!gone && freighter) setWallets([...first, freighter, ...popupWallets]);
    };
    load().catch((error: unknown) => {
      console.error("The wallets didn't load", error);
      if (!gone) setBroken(true);
    });
    return () => {
      gone = true;
    };
  }, [wanted, offer]);

  const afterTap = useCallback(
    <T>(work: () => Promise<T>) =>
      new Promise<T>((resolve, reject) => {
        setApprove(() => () => {
          setApprove(null);
          work().then(resolve, reject);
        });
      }),
    [],
  );

  /** Browsers block windows that don't follow a tap, so popup wallets wait for one. */
  const sign = useCallback(
    (wallet: Wallet, address: string, { xdr }: Unsigned) => {
      const work = () => wallet.sign(xdr, address);
      return wallet.popup ? afterTap(work) : work();
    },
    [afterTap],
  );

  /** Some browsers only ask for a passkey soon after a tap. When that has passed, it takes another. */
  const askPasskey = useCallback(
    <T>(work: () => Promise<T>) =>
      navigator.userActivation?.isActive === false ? afterTap(work) : work(),
    [afterTap],
  );

  const forgetApproval = useCallback(() => setApprove(null), []);
  return { wallets, broken, approve, sign, askPasskey, forgetApproval };
}
