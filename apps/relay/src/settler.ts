import type { Budget } from "@largesse/core";
import { type Chain, ChainError, type Outcome } from "./chain.js";
import { messageOf } from "./errors.js";
import { log } from "./log.js";
import type { Parties } from "./parties.js";
import type { BatchRow, GuestRow, Store } from "./store.js";

/** 13 fit in one transaction and 14 don't. This leaves some room. */
export const BATCH_SIZE = 12;
const ATTEMPTS = 5;
const POLL_MS = 700;
const RESEND_MS = 10_000;
/** The contract's reason for passing over a budget that holds nothing. */
const EMPTY = 3;

/**
 * Closes the budgets of ended parties, one transaction at a time.
 *
 * What to do next is always read from the store, never from memory, so the relay can stop at any
 * line and carry on after a restart. A batch is stored before it is sent, and nobody in it is put
 * in another one until Stellar says it was applied or its time has run out.
 */
export class Settler {
  readonly #attempts = new Map<string, number>();
  #running: Promise<void> | null = null;
  #again = false;
  #stopped = false;

  constructor(
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly parties: () => Parties,
    private readonly pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  kick() {
    this.#again = true;
    this.#running ??= this.#run().finally(() => {
      this.#running = null;
      if (this.#again && !this.#stopped) this.kick();
    });
  }

  /** Resolves when there is nothing left to settle. */
  async idle() {
    while (this.#running) await this.#running;
  }

  async stop() {
    this.#stopped = true;
    await this.idle();
  }

  async #run() {
    while (this.#again && !this.#stopped) {
      this.#again = false;
      for (const batch of this.store.sentBatches()) await this.#follow(batch);
      for (const code of this.store.partiesWithClosing()) {
        if (this.#stopped) return;
        await this.#settleSome(code);
      }
    }
  }

  /** Sends one batch for a party, then lets the next party have a turn. */
  async #settleSome(code: string) {
    const guests = this.store.closingGuests(code, BATCH_SIZE);
    const party = this.store.party(code);
    if (!party) return;
    if (guests.length === 0 && !party.held) {
      this.#finish(code);
      return;
    }
    try {
      // With no guests left, this only asks the party to pay the celebrant what it still holds.
      const prepared = await this.chain.prepareClose(
        party.contract,
        guests.map(({ channel, accepted, signature }) => ({
          channel,
          amount: accepted,
          signature,
        })),
      );
      const batch = { ...prepared, code, guests: guests.map(({ id }) => id) };
      this.store.addBatch(batch);
      await this.#follow(batch, true);
    } catch (error) {
      await this.#stumble(code, guests, messageOf(error));
    }
    this.#again = true;
  }

  /** Waits until Stellar has a final answer about a batch, then records it. */
  async #follow(batch: BatchRow, fresh = false) {
    let sentAt = 0;
    let mayBeOut = !fresh;
    while (!this.#stopped) {
      let outcome: Outcome = { state: "pending" };
      try {
        if (Date.now() - sentAt > RESEND_MS) {
          sentAt = Date.now();
          await this.chain.send(batch.envelope);
          mayBeOut = true;
        }
        outcome = await this.chain.outcome(batch);
      } catch (error) {
        log("settlement is waiting", { code: batch.code, error: messageOf(error) });
        // Turned away on the very first try, so there is no copy out there that could still apply.
        if (error instanceof ChainError && error.final && !mayBeOut) outcome = { state: "dropped" };
        mayBeOut = true;
      }
      if (outcome.state === "pending") {
        await this.pause(POLL_MS);
        continue;
      }
      if (outcome.state === "confirmed") {
        await this.#record(batch, outcome);
      } else {
        const reason = outcome.state === "failed" ? outcome.reason : "never included";
        this.store.finishBatch(batch.hash, outcome.state, reason);
        const guests = batch.guests.flatMap((id) => this.store.guest(id) ?? []);
        await this.#stumble(batch.code, guests, reason);
      }
      return;
    }
  }

  async #record(batch: BatchRow, outcome: Extract<Outcome, { state: "confirmed" }>) {
    const guests = batch.guests.flatMap((id) => this.store.guest(id) ?? []);
    const budgets = await this.#budgetsAfter(guests, outcome.ledger);
    if (!budgets) return;
    const skipped = new Map(outcome.skipped.map(({ channel, reason }) => [channel, reason]));
    const closed = new Map(outcome.closed.map((one) => [one.channel, one]));
    this.store.transaction(() => {
      for (const guest of guests) {
        const move = closed.get(guest.channel);
        // What was paid comes from the budget's own books, so an earlier partial payout counts too.
        const withdrawn = budgets.get(guest.channel)?.withdrawn;
        if (move) {
          this.store.closeGuest(guest.id, withdrawn ?? move.paid, move.refunded, batch.hash);
        } else if (skipped.get(guest.channel) === EMPTY && withdrawn !== undefined) {
          this.store.closeGuest(guest.id, withdrawn, guest.deposit - withdrawn, batch.hash);
        } else {
          this.store.setState(guest.id, "failed");
        }
      }
      this.store.addPayout(batch.code, outcome.paid, outcome.held);
      this.store.finishBatch(batch.hash, "confirmed", null);
    });
    this.#attempts.delete(batch.code);
    log("batch settled", { code: batch.code, guests: guests.length, hash: batch.hash });
    if (this.store.closingGuests(batch.code, 1).length === 0) this.#finish(batch.code);
    else this.parties().tellParty(batch.code);
    this.#again = true;
  }

  /** The budgets as they stand once the settlement has been applied. Null when stopping. */
  async #budgetsAfter(guests: GuestRow[], ledger: number): Promise<Map<string, Budget> | null> {
    const channels = guests.map(({ channel }) => channel);
    if (channels.length === 0) return new Map();
    while (!this.#stopped) {
      try {
        const { budgets, latestLedger } = await this.chain.budgets(channels);
        if (latestLedger >= ledger) return budgets;
      } catch (error) {
        log("couldn't read settled budgets", { error: messageOf(error) });
      }
      await this.pause(POLL_MS);
    }
    return null;
  }

  /** Backs off after a failure. After a few, leaves the rest for the host to retry. */
  async #stumble(code: string, guests: GuestRow[], reason: string) {
    const attempts = (this.#attempts.get(code) ?? 0) + 1;
    this.#attempts.set(code, attempts);
    log("settlement attempt failed", { code, attempts, reason });
    this.#again = true;
    if (attempts < ATTEMPTS) {
      await this.pause(1000 * 2 ** (attempts - 1));
      return;
    }
    this.#attempts.delete(code);
    for (const guest of guests) this.store.setState(guest.id, "failed");
    if (this.store.closingGuests(code, 1).length === 0) this.#finish(code);
    else this.parties().tellParty(code);
  }

  #finish(code: string) {
    const party = this.store.party(code);
    if (party?.status === "settling") {
      const unfinished = this.store.guests(code).some(({ state }) => state !== "closed");
      const status = unfinished || party.held ? "partial" : "settled";
      this.store.setStatus(code, status);
      log("party finished", { code, status });
    }
    this.parties().tellParty(code);
  }
}
