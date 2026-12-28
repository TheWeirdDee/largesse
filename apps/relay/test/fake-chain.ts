import { randomBytes } from "node:crypto";
import {
  type Budget,
  type BudgetReading,
  contractAddress,
  dollars,
  type Holder,
  hexToBytes,
  WAIT_LEDGERS,
} from "@largesse/core";
import { verifyCommitment } from "@largesse/core/verify";
import type { AccountState } from "@largesse/core/wire";
import { Networks, StrKey } from "@stellar/stellar-sdk";
import {
  type Chain,
  ChainError,
  type Item,
  type Outcome,
  type Prepared,
  type Sponsored,
} from "../src/chain.js";

export const PASSPHRASE = Networks.TESTNET;
export const TOKEN = StrKey.encodeContract(Buffer.alloc(32, 1));
export const CHANNEL_WASM = "ab".repeat(32);
/** What the faucet gives a new account, less what the network makes it keep. */
const LUMENS = 40_000_000n;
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
  /** What stands in the way of an account taking dollars, where a test says so. */
  readonly states = new Map<string, AccountState>();
  readonly lumens = new Map<string, bigint>();
  /** Money that reached each party's celebrant. */
  readonly received = new Map<string, bigint>();
  readonly held = new Map<string, bigint>();
  /** Every envelope that arrived, repeats included. */
  readonly sent: string[] = [];

  trouble: {
    unreachable?: boolean;
    /** Nothing answers this many times in a row, and then it does. */
    unreachableFor?: number;
    /** Contracts whose balance the ledger doesn't show. */
    unseen?: Set<string>;
    /** Readings come from a node that has only got this far. */
    behind?: BudgetReading;
    /** This many transactions are accepted and then never included. */
    drop?: number;
    /** This many apply on the network while the sender only sees an error. */
    loseReply?: number;
    /** The celebrant's account can't receive. */
    payoutHeld?: boolean;
    refuse?: Set<string>;
    /** Funders whose accounts can't take a refund. */
    cannotReceive?: Set<string>;
    /** What the network says to an approval that doesn't fit. */
    refuseApprovals?: boolean;
    /** The next sponsored budget opens, and the server doesn't hear of it. */
    loseOpening?: boolean;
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
    this.holders.set(budget.funder, 0n);
    return budget;
  }

  async holder(address: string): Promise<Holder> {
    this.#reach();
    if (StrKey.isValidContract(address)) {
      const exists = this.passkeys.has(address);
      return {
        state: exists ? "ready" : "missing",
        exists,
        dollars: exists ? (this.holders.get(address) ?? 0n) : null,
        lumens: 0n,
      };
    }
    const state = this.trouble.cannotReceive?.has(address)
      ? "noTrustline"
      : (this.states.get(address) ?? (this.holders.has(address) ? "ready" : "noTrustline"));
    return {
      state,
      exists: state !== "missing",
      dollars: state === "ready" ? (this.holders.get(address) ?? 0n) : null,
      lumens: this.lumens.get(address) ?? (state === "missing" || state === "poor" ? 0n : LUMENS),
    };
  }

  async budgets(contracts: string[]): Promise<BudgetReading> {
    this.#reach();
    return this.trouble.behind ?? this.read(contracts);
  }

  /** The ledger as it is now. Kept and handed out later, it is what a node that's behind says. */
  read(contracts: string[]): BudgetReading {
    const budgets = new Map<string, Budget>();
    const balances = new Map<string, bigint>();
    for (const contract of contracts) {
      const budget = this.ledger.get(contract);
      if (budget) budgets.set(contract, { ...budget });
      const holds = budget?.balance ?? this.held.get(contract);
      if (holds !== undefined && !this.trouble.unseen?.has(contract)) balances.set(contract, holds);
    }
    return { budgets, balances, latestLedger: this.#height };
  }

  /** Time goes by on the network. */
  pass(ledgers: number) {
    this.#height += ledgers;
  }

  /** What anyone could do with a guest's signed total, without the relay hearing of it. */
  settleFromOutside(channel: string, amount: bigint) {
    const budget = this.ledger.get(channel);
    if (!budget) throw new Error("No budget");
    const paid = amount - budget.withdrawn;
    budget.withdrawn = amount;
    budget.balance -= paid;
    this.#payOut(budget.to, (this.held.get(budget.to) ?? 0n) + paid);
  }

  payOutFromOutside(party: string) {
    this.#payOut(party, this.held.get(party) ?? 0n);
  }

  /** The funder calls the channel's own `refund`. */
  pullRefund(channel: string) {
    const budget = this.ledger.get(channel);
    if (!budget) throw new Error("No budget");
    this.#height++;
    budget.balance = 0n;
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

  readonly sponsors = [StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 9))];
  /** Every passkey account that was opened, by address. */
  readonly passkeys = new Map<string, { credentialId: string; publicKey: string }>();
  /** Every sponsored budget that reached the network, repeats included. */
  readonly sponsored: Sponsored[] = [];

  passkeyAddress(sponsor: string, salt: Uint8Array) {
    return contractAddress(PASSPHRASE, sponsor, salt);
  }

  async openPasskeyAccount(
    sponsor: string,
    salt: Uint8Array,
    passkey: { credentialId: string; publicKey: string },
  ) {
    this.#reach();
    const contract = this.passkeyAddress(sponsor, salt);
    if (this.passkeys.has(contract)) return { contract, hash: null };
    this.passkeys.set(contract, passkey);
    return { contract, hash: newHash() };
  }

  budgetAddress({ funder, salt }: Sponsored) {
    return contractAddress(PASSPHRASE, funder, salt);
  }

  /** The approval is only looked at for what it says, as the real one covers every term. */
  async openSponsoredBudget(budget: Sponsored) {
    this.#reach();
    this.sponsored.push(budget);
    const { funder, party, commitmentKey, deposit } = budget;
    const contract = this.budgetAddress(budget);
    if (this.ledger.has(contract)) return { contract, hash: null };
    if (this.trouble.refuseApprovals) throw new ChainError("Error(Auth, InvalidAction)", true);
    const holds = this.holders.get(funder) ?? 0n;
    if (holds < deposit) throw new ChainError("Error(Contract, #10)", true);
    this.holders.set(funder, holds - deposit);
    this.ledger.set(contract, {
      channel: contract,
      wasm: CHANNEL_WASM,
      token: TOKEN,
      funder,
      commitmentKey,
      to: party,
      waitLedgers: WAIT_LEDGERS,
      withdrawn: 0n,
      closesAt: null,
      balance: deposit,
    });
    if (this.trouble.loseOpening) {
      this.trouble.loseOpening = false;
      throw new ChainError("The connection went away");
    }
    return { contract, hash: newHash() };
  }

  async createAccount(address: string) {
    this.#reach();
    this.states.set(address, "noTrustline");
    this.lumens.set(address, LUMENS);
  }

  async giveLumens(address: string) {
    this.#reach();
    if (this.states.get(address) === "poor") this.states.set(address, "noTrustline");
    this.lumens.set(address, (this.lumens.get(address) ?? 0n) + LUMENS);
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
    // What testnet says to a transaction it has applied already, or that ran out of time.
    if (!tx || tx.outcome) throw new ChainError("Not accepted: txTooLate", true);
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
        const rest = budget.balance - paid;
        const held = this.trouble.cannotReceive?.has(budget.funder) ? rest : 0n;
        outcome.closed.push({ channel, paid, refunded: rest - held, held });
        budget.withdrawn += paid;
        budget.balance = held;
        const had = this.holders.get(budget.funder);
        if (had !== undefined) this.holders.set(budget.funder, had + rest - held);
        budget.closesAt ??= this.#height;
        budget.closesAt = Math.min(budget.closesAt, this.#height);
        holding += paid;
      }
    }
    this.#payOut(party, holding);
    return outcome;
  }

  #payOut(party: string, holding: bigint) {
    if (this.trouble.payoutHeld) {
      this.held.set(party, holding);
      return;
    }
    this.received.set(party, (this.received.get(party) ?? 0n) + holding);
    this.held.set(party, 0n);
  }

  #reach() {
    if (this.trouble.unreachableFor && !this.trouble.loseReply && !this.trouble.drop) {
      this.trouble.unreachableFor--;
      throw new ChainError("Can't reach the network");
    }
    if (this.trouble.unreachable) throw new ChainError("Can't reach the network");
  }
}
