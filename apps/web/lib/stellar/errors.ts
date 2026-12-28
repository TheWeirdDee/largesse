/** What can go wrong, apart from the big libraries, so any page can tell the failures apart. */

export type WalletProblem =
  /** The person said no, or closed the wallet. */
  | "rejected"
  /** The wallet didn't open. */
  | "closed"
  /** Its window was gone before there was an answer. */
  | "shut"
  /** It broke off without saying why. */
  | "walletFailed"
  /** It's set to another network. */
  | "network"
  /** Nobody used the passkey, or this device has none. Browsers don't tell which. */
  | "noPasskey"
  /** The passkey has no account at Largesse. */
  | "noAccount"
  /** The account at its address wasn't opened for the passkey alone. */
  | "notYours"
  /** Stellar doesn't show how the account was opened, so nobody can tell whose it is. */
  | "unproven";

export class WalletError extends Error {
  override readonly name = "WalletError";
  constructor(
    readonly problem: WalletProblem,
    message: string = problem,
  ) {
    super(message);
  }
}

export type StellarProblem =
  /** Nothing was sent. */
  | "network"
  /** Stellar turned it down, so nothing changed. */
  | "failed"
  /** Sent, but there is no answer yet. */
  | "unconfirmed";

export class StellarError extends Error {
  override readonly name = "StellarError";
  constructor(
    readonly problem: StellarProblem,
    message: string = problem,
  ) {
    super(message);
  }
}
