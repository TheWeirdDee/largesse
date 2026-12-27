import type { Budget, BudgetReading } from "@largesse/core";
import { BATCH_SIZE, type BudgetState } from "@largesse/core/wire";
import { type Chain, ChainError, type Outcome } from "./chain.js";
import { messageOf } from "./errors.js";
import { log } from "./log.js";
import type { Parties } from "./parties.js";
import type { BatchRow, GuestRow, Standing, Store } from "./store.js";

const ATTEMPTS = 5;
const POLL_MS = 700;
const RESEND_MS = 10_000;
/** While Stellar can't be reached, the waits between questions double up to this. */
const LONGEST_WAIT_MS = 30_000;
/** Unfinished parties are tried again after this long, then half as often each time. */
const FIRST_REST_MS = 5 * 60_000;
const LONGEST_REST_MS = 6 * 60 * 60_000;

/**
 * Closes the budgets of ended parties, one transaction at a time.
 *
 * What to do next is always read from the store, never from memory, so the relay can stop at any
 * line and carry on after a restart. A batch is stored before it is sent, and nobody in it is put
 * in another one until Stellar says it was applied or its time has run out.
 *
 * Where the money went is always read from the ledger afterwards. That way the books are right
 * when a refund bounced, and when somebody else settled or paid out first.
 */
export class Settler {
  readonly #attempts = new Map<string, number>();
  readonly #rests = new Map<string, { until: number; next: number }>();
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

  /**
   * Looks again at a party that couldn't be finished. A guest may have pulled their refund, anyone
   * may have paid the celebrant, or an account may be able to receive again. Only then, or when
   * something is still uncollected, is another transaction worth sending.
   */
  async recheck(code: string, now = Date.now()) {
    const party = this.store.party(code);
    if (party?.status !== "partial") return;
    const open = this.store.guests(code).filter(({ state }) => state !== "closed");
    const reading = await this.chain.budgets([
      ...open.map(({ channel }) => channel),
      party.contract,
    ]);
    // The host may have asked for another try while we were reading. And a node that's behind may
    // show the ledger from before the settlement, which would undo what is known since.
    const { status, readAt } = this.store.party(code) ?? party;
    if (status !== "partial" || reading.latestLedger < readAt) return;
    this.store.transaction(() => this.#book(code, open, reading, null));
    this.#finish(code);
    if (this.store.party(code)?.status !== "partial") return;
    const rest = this.#rests.get(code);
    if (rest && now < rest.until) return;
    if (!(await this.#worthTrying(code, reading))) return;
    const next = Math.min(LONGEST_REST_MS, rest?.next ?? FIRST_REST_MS);
    this.#rests.set(code, { until: now + next, next: next * 2 });
    this.parties().retry(code);
  }

  async #worthTrying(code: string, { budgets }: BudgetReading): Promise<boolean> {
    const party = this.store.party(code);
    const open = this.store.guests(code).filter(({ state }) => state !== "closed");
    if (open.some(({ state }) => state === "failed")) return true;
    const waiting = open.flatMap(({ channel }) => budgets.get(channel)?.funder ?? []);
    if (party && party.held > 0n) waiting.push(party.celebrant);
    for (const address of new Set(waiting)) {
      const { dollars } = await this.chain.holder(address);
      if (dollars !== null) return true;
    }
    return false;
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
    if (guests.length === 0 && party.held === 0n) {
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
    let failures = 0;
    while (!this.#stopped) {
      let outcome: Outcome = { state: "pending" };
      try {
        if (Date.now() - sentAt > RESEND_MS) {
          sentAt = Date.now();
          await this.chain.send(batch.envelope);
          mayBeOut = true;
        }
        outcome = await this.chain.outcome(batch);
        failures = 0;
      } catch (error) {
        failures++;
        log("settlement is waiting", { code: batch.code, failures, error: messageOf(error) });
        // Turned away on the very first try, so there is no copy out there that could still apply.
        if (error instanceof ChainError && error.final && !mayBeOut) outcome = { state: "dropped" };
        mayBeOut = true;
      }
      if (outcome.state === "pending") {
        await this.pause(waitAfter(failures));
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
    const { code, hash } = batch;
    const guests = batch.guests.flatMap((id) => this.store.guest(id) ?? []);
    const reading = await this.#readingAt(code, guests, outcome.ledger);
    if (!reading) return;
    this.store.transaction(() => {
      this.#book(code, guests, reading, { hash, closed: outcome.closed });
      this.store.finishBatch(hash, "confirmed", null);
    });
    this.#attempts.delete(code);
    log("batch settled", { code, guests: guests.length, hash, skipped: outcome.skipped.length });
    if (this.store.closingGuests(code, 1).length === 0) this.#finish(code);
    else this.parties().tellParty(code);
    this.#again = true;
  }

  /** Writes down where every deposit is now, and what the celebrant has had so far. */
  #book(
    code: string,
    guests: GuestRow[],
    { budgets, balances, latestLedger }: BudgetReading,
    settled: (Pick<Extract<Outcome, { state: "confirmed" }>, "closed"> & { hash: string }) | null,
  ) {
    for (const guest of guests) {
      const budget = budgets.get(guest.channel);
      const remaining = balances.get(guest.channel);
      // What the ledger doesn't show is unknown. It never counts as empty.
      if (!budget || remaining === undefined) {
        this.store.setState(guest.id, unfinished(guest));
        continue;
      }
      const move = settled?.closed.find(({ channel }) => channel === guest.channel);
      const standing = standingOf(guest, budget, remaining, move?.refunded ?? 0n, latestLedger);
      this.store.recordBudget(guest.id, standing, move && settled ? settled.hash : null);
      if (standing.state !== "closed") {
        log("budget isn't finished", { code, guest: guest.id, state: standing.state });
      }
    }
    this.#bookPayout(code, balances, latestLedger);
  }

  /**
   * Everything that leaves a budget goes through the party contract, and the contract pays nobody
   * but the celebrant. So what it no longer holds has reached them, whoever sent the transaction.
   */
  #bookPayout(code: string, balances: BudgetReading["balances"], readAt: number) {
    const party = this.store.party(code);
    if (!party) return;
    const collected = this.store.collected(code);
    const seen = balances.get(party.contract);
    // A party that never collected anything has no balance to show. Otherwise it's unknown, and the
    // last figures stand until the ledger shows it.
    const held = seen ?? (collected === 0n ? 0n : null);
    if (held === null) log("couldn't see what the party holds", { code });
    const received = held === null || held > collected ? party.received : collected - held;
    this.store.recordPayout(code, { received, held: held ?? party.held, readAt });
  }

  /** The ledger as it stands once the settlement has been applied. Null when stopping. */
  async #readingAt(
    code: string,
    guests: GuestRow[],
    ledger: number,
  ): Promise<BudgetReading | null> {
    const party = this.store.party(code);
    if (!party) return null;
    const asked = [...guests.map(({ channel }) => channel), party.contract];
    const from = Math.max(ledger, party.readAt);
    let failures = 0;
    while (!this.#stopped) {
      try {
        const reading = await this.chain.budgets(asked);
        if (reading.latestLedger >= from) return reading;
        failures = 0;
      } catch (error) {
        failures++;
        log("couldn't read settled budgets", { code, failures, error: messageOf(error) });
      }
      await this.pause(waitAfter(failures));
    }
    return null;
  }

  /** Backs off after a failure. After a few, leaves the rest for the next recheck or the host. */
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
    for (const guest of guests) this.store.setState(guest.id, unfinished(guest));
    if (this.store.closingGuests(code, 1).length === 0) this.#finish(code);
    else this.parties().tellParty(code);
  }

  /** A party is settled only when every budget is empty and the celebrant has all of it. */
  #finish(code: string) {
    const party = this.store.party(code);
    if (party?.status === "settling" || party?.status === "partial") {
      const waiting = this.store.guests(code).filter(({ state }) => state !== "closed").length;
      const arrived = party.held === 0n && party.received === this.store.collected(code);
      const status = waiting === 0 && arrived ? "settled" : "partial";
      if (status !== party.status) {
        this.store.setStatus(code, status);
        log("party finished", { code, status, waiting, arrived });
      }
      if (status === "settled") this.#rests.delete(code);
    }
    this.parties().tellParty(code);
  }
}

const waitAfter = (failures: number) => Math.min(LONGEST_WAIT_MS, POLL_MS * 2 ** failures);

/** A budget that was closed before only has its refund left to send. */
const unfinished = (guest: GuestRow): BudgetState =>
  guest.settlementHash === null ? "failed" : "refund_pending";

/** Accounts for a whole deposit: paid out, given back, and still in the budget. */
function standingOf(
  guest: GuestRow,
  budget: Budget,
  remaining: bigint,
  refunded: bigint,
  ledger: number,
): Standing {
  const paid = budget.withdrawn;
  // Its guest may have added money after joining. Then there is more to account for.
  const seen = paid + (guest.returned ?? 0n) + refunded + remaining;
  const deposit = seen > guest.deposit ? seen : guest.deposit;
  const isClosed = budget.closesAt !== null && budget.closesAt <= ledger;
  const state = () => {
    if (remaining === 0n) return "closed";
    return isClosed && paid >= guest.accepted ? "refund_pending" : "failed";
  };
  return { state: state(), deposit, paid, returned: deposit - paid - remaining, remaining };
}
