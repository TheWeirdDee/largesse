import { randomBytes } from "node:crypto";
import { type Budget, dollars, hexToBytes, verifyCommitment, WAIT_LEDGERS } from "@largesse/core";
import { Networks, StrKey } from "@stellar/stellar-sdk";
import { type Chain, ChainError, type Item, type Outcome, type Prepared } from "../src/chain.js";

export const PASSPHRASE = Networks.TESTNET;
export const TOKEN = StrKey.encodeContract(Buffer.alloc(32, 1));
export const CHANNEL_WASM = "ab".repeat(32);
export const newContract = () => StrKey.encodeContract(randomBytes(32));
const newHash = () => randomBytes(32).toString("hex");

interface Pending {
  party: string;
  items: Item[];
  outcome: Outcome | null;
}

/**
 * A stand-in for Stellar, for tests only. It keeps the rules the real contracts keep: a budget is
 * closed by a valid signature, pays the party no more than it holds, and is empty afterwards.
 * Failures are switched on by the test that needs them, and nowhere else.
 */
export class FakeChain implements Chain {
  readonly ledger = new Map<string, Budget>();
  readonly transactions = new Map<string, Pending>();
  readonly holders = new Map<string, bigint>();
  /** Money that reached each party's celebrant. */
  readonly received = new Map<string, bigint>();
  readonly held = new Map<string, bigint>();
  /** Every envelope that arrived, repeats included. */
  readonly sent: string[] = [];

  trouble: {
    unreachable?: boolean;
    /** This many transactions are accepted and then never included. */
    drop?: number;
    /** This many apply on the network while the sender only sees an error. */
    loseReply?: number;
    /** The celebrant's account can't receive. */
    payoutHeld?: boolean;
    refuse?: Set<string>;
  } = {};
  #height = 1000;

  addBudget(to: string, commitmentKey: string, deposit = dollars(100n)): Budget {
    const budget: Budget = {
      channel: newContract(),
      wasm: CHANNEL_WASM,
      token: TOKEN,
      funder: StrKey.encodeEd25519PublicKey(randomBytes(32)),
      commitmentKey,
      to,
      waitLedgers: WAIT_LEDGERS,
      withdrawn: 0n,
      closesAt: null,
      balance: deposit,
    };
    this.ledger.set(budget.channel, budget);
    return budget;
  }

  async holder(address: string) {
    this.#reach();
    return { exists: true, dollars: this.holders.get(address) ?? null };
  }

  async budgets(channels: string[]) {
    this.#reach();
    const budgets = new Map<string, Budget>();
    for (const channel of channels) {
      const budget = this.ledger.get(channel);
      if (budget) budgets.set(channel, { ...budget });
    }
    return { budgets, latestLedger: this.#height };
  }

  async createdBy() {
    return null;
  }

  async createParty() {
    this.#reach();
    return { contract: newContract(), hash: newHash() };
  }

  async openDemoBudget(party: string, commitmentKey: string, _salt: Uint8Array, deposit: bigint) {
    this.#reach();
    return { contract: this.addBudget(party, commitmentKey, deposit).channel, hash: newHash() };
  }

  async createAccount() {
    this.#reach();
  }

  async giveDollars(address: string, amount: bigint) {
    this.holders.set(address, (this.holders.get(address) ?? 0n) + amount);
  }

  async prepareClose(party: string, items: Item[]): Promise<Prepared> {
    this.#reach();
    const hash = newHash();
    this.transactions.set(hash, { party, items, outcome: null });
    return { hash, envelope: hash };
  }

  async send(envelope: string) {
    this.sent.push(envelope);
    this.#reach();
    const tx = this.transactions.get(envelope);
    if (!tx || tx.outcome) return;
    if (this.trouble.drop) {
      this.trouble.drop--;
      tx.outcome = { state: "dropped" };
      return;
    }
    tx.outcome = this.#apply(tx);
    if (this.trouble.loseReply) {
      this.trouble.loseReply--;
      throw new ChainError("The connection went away");
    }
  }

  async outcome({ hash }: Prepared): Promise<Outcome> {
    this.#reach();
    return this.transactions.get(hash)?.outcome ?? { state: "pending" };
  }

  #apply({ party, items }: Pending): Outcome {
    this.#height++;
    const outcome: Extract<Outcome, { state: "confirmed" }> = {
      state: "confirmed",
      ledger: this.#height,
      closed: [],
      skipped: [],
      paid: 0n,
      held: false,
    };
    let holding = this.held.get(party) ?? 0n;
    for (const { channel, amount, signature } of items) {
      const budget = this.ledger.get(channel);
      if (!budget || budget.to !== party) {
        outcome.skipped.push({ channel, reason: 2 });
      } else if (budget.balance === 0n) {
        outcome.skipped.push({ channel, reason: 3 });
      } else if (
        this.trouble.refuse?.has(channel) ||
        amount - budget.withdrawn > budget.balance ||
        !verifyCommitment(budget.commitmentKey, PASSPHRASE, channel, amount, hexToBytes(signature))
      ) {
        outcome.skipped.push({ channel, reason: 4 });
      } else {
        const paid = amount > budget.withdrawn ? amount - budget.withdrawn : 0n;
        outcome.closed.push({ channel, paid, refunded: budget.balance - paid, held: 0n });
        budget.withdrawn += paid;
        budget.balance = 0n;
        budget.closesAt = this.#height;
        holding += paid;
      }
    }
    if (holding > 0n && this.trouble.payoutHeld) {
      outcome.held = true;
    } else {
      outcome.paid = holding;
      this.received.set(party, (this.received.get(party) ?? 0n) + holding);
      holding = 0n;
    }
    this.held.set(party, holding);
    return outcome;
  }

  #reach() {
    if (this.trouble.unreachable) throw new ChainError("Can't reach the network");
  }
}
