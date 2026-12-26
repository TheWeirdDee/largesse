import type { BudgetReading, Holder } from "@largesse/core";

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
      skipped: { channel: string; reason: number }[];
      /** What reached the celebrant in this transaction. */
      paid: bigint;
      /** True when the celebrant's account couldn't take it. */
      held: boolean;
    };

/** Everything the relay asks of Stellar. */
export interface Chain {
  holder(address: string): Promise<Holder>;
  budgets(channels: string[]): Promise<BudgetReading>;
  /** The contract a confirmed transaction created, or null. */
  createdBy(hash: string): Promise<string | null>;
  createParty(celebrant: string, salt: Uint8Array): Promise<Deployed>;
  openDemoBudget(
    party: string,
    commitmentKey: string,
    salt: Uint8Array,
    deposit: bigint,
  ): Promise<Deployed>;
  createAccount(address: string): Promise<void>;
  giveDollars(address: string, amount: bigint): Promise<void>;
  prepareClose(party: string, items: Item[]): Promise<Prepared>;
  /** Safe to repeat with the same envelope. */
  send(envelope: string): Promise<void>;
  outcome(prepared: Prepared): Promise<Outcome>;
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
