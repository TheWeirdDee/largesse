import type { BudgetReading, Holder, Passkey } from "@largesse/core";

/** One guest's final total, as it is handed to the party contract. */
export interface Item {
  channel: string;
  amount: bigint;
  signature: string;
}

export interface Deployed {
  contract: string;
  /** Null when an earlier attempt had already put it there. */
  hash: string | null;
}

/** A signed settlement. It is stored before it is sent, so a restart can pick it up again. */
export interface Prepared {
  hash: string;
  envelope: string;
}

/** A budget a guest approved with a passkey, and we pay the network's fee for. */
export interface Sponsored {
  party: string;
  /** The passkey's account. The deposit comes from there and the rest goes back there. */
  funder: string;
  commitmentKey: string;
  salt: Uint8Array;
  deposit: bigint;
  /** Base64 XDR. It covers all of the above, so none of it can be changed on the way. */
  approval: string;
}

export interface Closed {
  channel: string;
  paid: bigint;
  refunded: bigint;
  /** Left in the budget because the guest's account couldn't take it back. */
  held: bigint;
}

export type Outcome =
  | { state: "pending" }
  /** Its time ran out without being included, so it never will be. */
  | { state: "dropped" }
  | { state: "failed"; reason: string }
  | {
      state: "confirmed";
      ledger: number;
      closed: Closed[];
      /** Budgets the contract passed over, with its reason. */
      skipped: { channel: string; reason: number }[];
    };

/** Everything the relay asks of Stellar. */
export interface Chain {
  holder(address: string): Promise<Holder>;
  /** Reads budgets, and what any other contract holds, such as the party's own. */
  budgets(contracts: string[]): Promise<BudgetReading>;
  /** The contract a confirmed transaction created, or null. */
  createdBy(hash: string): Promise<string | null>;
  createParty(celebrant: string, salt: Uint8Array): Promise<Deployed>;
  openDemoBudget(
    party: string,
    commitmentKey: string,
    salt: Uint8Array,
    deposit: bigint,
  ): Promise<Deployed>;
  /** Our accounts that can open an account for a passkey. */
  readonly sponsors: readonly string[];
  /** Where a passkey's account will be, before it's there. */
  passkeyAddress(sponsor: string, salt: Uint8Array): string;
  openPasskeyAccount(sponsor: string, salt: Uint8Array, passkey: Passkey): Promise<Deployed>;
  budgetAddress(budget: Sponsored): string;
  openSponsoredBudget(budget: Sponsored): Promise<Deployed>;
  createAccount(address: string): Promise<void>;
  /** For an account that is there but can't pay its fees. */
  giveLumens(address: string): Promise<void>;
  giveDollars(address: string, amount: bigint): Promise<void>;
  prepareClose(party: string, items: Item[]): Promise<Prepared>;
  /** Safe to repeat with the same envelope. */
  send(envelope: string): Promise<void>;
  outcome(prepared: Prepared): Promise<Outcome>;
}

const POLL_MS = 700;
const RESEND_MS = 10_000;
/** A transaction is only valid for a minute. After two, the node we're asking has stopped. */
const STALLED_AFTER_MS = 2 * 60_000;
const STALLED_POLL_MS = 10_000;
/** While Stellar can't be reached, the waits between questions double up to this. */
const LONGEST_WAIT_MS = 30_000;

export const waitAfter = (failures: number) => Math.min(LONGEST_WAIT_MS, POLL_MS * 2 ** failures);

const ASKS = 3;
/** A server that takes this long isn't stumbling, it's down. Asking on would only hold others up. */
const PATIENCE_MS = 5000;

/** Asks something that changes nothing, and asks again when Stellar's public server stumbles. */
export async function patiently<T>(
  ask: () => Promise<T>,
  pause: (ms: number) => Promise<unknown>,
): Promise<T> {
  const startedAt = Date.now();
  for (let failures = 0; ; ) {
    try {
      return await ask();
    } catch (error) {
      failures++;
      const isAnswer = error instanceof ChainError && error.final;
      if (isAnswer || failures === ASKS || Date.now() - startedAt > PATIENCE_MS) throw error;
      await pause(waitAfter(failures - 1));
    }
  }
}

interface Following {
  /** True when no copy of it has ever been sent. */
  fresh: boolean;
  pause: (ms: number) => Promise<unknown>;
  goOn: () => boolean;
  onTrouble: (error: unknown, failures: number) => void;
}

/**
 * Sends a signed transaction and waits for Stellar's final answer. Null when told to stop first.
 *
 * It asks for the answer before it sends another copy. The network turns away a copy of something
 * it has already applied, so an error from sending says nothing about whether the money moved.
 */
export async function follow(
  chain: Pick<Chain, "send" | "outcome">,
  prepared: Prepared,
  { fresh, pause, goOn, onTrouble }: Following,
): Promise<Exclude<Outcome, { state: "pending" }> | null> {
  const startedAt = Date.now();
  let sentAt = 0;
  let failures = 0;
  if (fresh) {
    sentAt = startedAt;
    try {
      await chain.send(prepared.envelope);
    } catch (error) {
      onTrouble(error, failures);
      // Turned away on the very first try, so there is no copy out there that could still apply.
      if (error instanceof ChainError && error.final) return { state: "dropped" };
    }
  }
  while (goOn()) {
    try {
      const outcome = await chain.outcome(prepared);
      if (outcome.state !== "pending") return outcome;
      failures = 0;
    } catch (error) {
      failures++;
      onTrouble(error, failures);
    }
    if (failures === 0 && Date.now() - sentAt > RESEND_MS) {
      sentAt = Date.now();
      try {
        await chain.send(prepared.envelope);
      } catch (error) {
        onTrouble(error, failures);
      }
    }
    const isStalled = failures === 0 && Date.now() - startedAt > STALLED_AFTER_MS;
    await pause(isStalled ? STALLED_POLL_MS : waitAfter(failures));
  }
  return null;
}

export class ChainError extends Error {
  override readonly name = "ChainError";
  constructor(
    message: string,
    /** True when the network turned the transaction away, so it can't apply later. */
    readonly final = false,
  ) {
    super(message);
  }
}
