import { type AccountReply, FEES } from "@largesse/core/wire";
import { isContractAddress } from "../address";
import { StellarError, WalletError } from "../stellar/errors";
import { RelayError, relay } from "./relay";

/** What is going on while an account is made ready. */
export type SetupStage = "opening" | "approving" | "adding" | "checking";

export type SetupProblem =
  | "noWallet"
  | "rejected"
  | "shut"
  | "noPasskey"
  | "noAccount"
  | "notYours"
  | "unproven"
  | "forgotten"
  | "wrongNetwork"
  | "walletFailed"
  | "issuer"
  | "unauthorized"
  | "setupDown"
  | "setupFailed"
  | "setupUnconfirmed"
  | "noGrant"
  | "crowded"
  | "serverDown";

/** The server says an hour when a limit is used up, and less when it is only busy. */
const USED_UP = 3600;
const CHECKS = 10;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class SetupError extends Error {
  override readonly name = "SetupError";
  constructor(readonly problem: SetupProblem) {
    super(problem);
  }
}

/** Every way connecting a wallet or preparing it can go wrong, as one of the app's sentences. */
export function setupProblemOf(error: unknown): SetupProblem {
  if (error instanceof SetupError) return error.problem;
  if (error instanceof WalletError) {
    const words = { closed: "noWallet", network: "wrongNetwork" } as const;
    return error.problem === "closed" || error.problem === "network"
      ? words[error.problem]
      : error.problem;
  }
  if (error instanceof StellarError) {
    return (
      { network: "setupDown", failed: "setupFailed", unconfirmed: "setupUnconfirmed" } as const
    )[error.problem];
  }
  if (error instanceof RelayError) {
    if (error.reason === "unreachable") return "serverDown";
    if (error.reason === "slow") return "crowded";
    if (error.reason === "busy") return (error.wait ?? 0) >= USED_UP ? "noGrant" : "crowded";
    return "setupDown";
  }
  console.error(error);
  return "setupFailed";
}

/** Nobody pays fees from a passkey's account, so it needs no lumens. */
export const canPayFees = (address: string, { lumens }: AccountReply) =>
  isContractAddress(address) || BigInt(lumens) >= FEES;

/** The passkey was made before this, and nothing has to be approved to open its account. */
async function openForPasskey(address: string, dollars: boolean): Promise<AccountReply> {
  const { storedAccount } = await import("../stellar/passkeys");
  const stored = storedAccount();
  if (stored?.address !== address || !stored.opening) throw new SetupError("noAccount");
  const { credentialId, publicKey, opening } = stored;
  return relay.openPasskey({ ...opening, credentialId, publicKey, dollars });
}

/**
 * Makes an account able to hold the test dollar, from wherever it is now: opens it, has its owner
 * approve the dollar, and looks at the ledger again. Every step starts from what the ledger says,
 * so stopping anywhere and trying again carries on and does nothing twice.
 */
export async function prepareAccount(
  address: string,
  {
    dollars = false,
    onStage,
    onAccount,
    sign,
  }: {
    /** Whether a passkey's new account gets test dollars while it opens. */
    dollars?: boolean;
    onStage: (stage: SetupStage) => void;
    onAccount: (account: AccountReply) => void;
    sign: (unsigned: { xdr: string; hash: string }) => Promise<string>;
  },
): Promise<{ account: AccountReply; hash: string | null }> {
  const look = async () => {
    const account = await relay.account(address);
    onAccount(account);
    return account;
  };
  onStage("checking");
  let account = await look();
  if (isContractAddress(address)) {
    if (account.state === "missing") {
      onStage("opening");
      account = await openForPasskey(address, dollars);
      onAccount(account);
    }
    if (account.state !== "ready") throw new SetupError("setupFailed");
    onStage("checking");
    const { proveOwned } = await import("../stellar/passkeys");
    await proveOwned(address);
    return { account, hash: null };
  }
  if (account.state === "issuer" || account.state === "unauthorized") {
    throw new SetupError(account.state);
  }
  if (account.state === "missing" || account.state === "poor" || !canPayFees(address, account)) {
    onStage("opening");
    account = await relay.openAccount(address);
    onAccount(account);
  }
  if (account.state === "ready") return { account, hash: null };
  if (account.state !== "noTrustline") throw new SetupError("setupFailed");

  onStage("approving");
  const stellar = await import("../stellar/budgets");
  const signed = await sign(await stellar.prepareTrustline(address));
  onStage("adding");
  const hash = await stellar.submit(signed);
  onStage("checking");
  // The transaction succeeding isn't enough. The account is ready when the ledger shows it.
  for (let check = 0; check < CHECKS; check++) {
    if (check > 0) await sleep(1000);
    account = await look();
    if (account.state === "ready") return { account, hash };
  }
  throw new SetupError("setupUnconfirmed");
}
