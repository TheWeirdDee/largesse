import { dollars, hexToBytes } from "@largesse/core";
import { verifyCommitment } from "@largesse/core/verify";
import { type JoinBody, MAX_BUDGET, MAX_GUESTS, MIN_BUDGET } from "@largesse/core/wire";
import { type Chain, ChainError } from "./chain.js";
import { messageOf, Refused } from "./errors.js";
import { log } from "./log.js";
import type { PlaceRow, Store } from "./store.js";

/**
 * How long a place is kept for somebody who is paying. What a wallet signs is worth nothing after
 * five minutes and a passkey's approval after three, and both were made before the place was asked
 * for. So once this has passed, by the clock and by Stellar's own ledgers, a budget that isn't
 * there won't come any more.
 */
export const KEPT_MS = 8 * 60_000;
export const KEPT_LEDGERS = 90;

export type Wish = JoinBody & { commitmentKey: string; funder: string; deposit: bigint };

/**
 * Places at a party for guests whose budget isn't open yet. Nobody is asked to approve a payment
 * before they have one. A place is on disk before the guest hears of it, belongs to one budget at
 * one party, and is given up only when it's certain that no money can arrive for it.
 *
 *     held ── about to be sent ──▶ sent ── seen on the ledger ──▶ a guest
 *      │                            │
 *      └── given back, or time up ──┴── turned down, or time up and not on the ledger ──▶ free
 */
export class Places {
  constructor(
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly passphrase: string,
    private readonly join: (code: string, guest: JoinBody) => Promise<string>,
  ) {}

  /** Asking again for the same budget finds the same place, and doesn't make it last longer. */
  async reserve(code: string, wish: Wish): Promise<void> {
    this.#open(code);
    if (this.store.guestByChannel(wish.channel)?.code === code) return;
    if (wish.deposit < dollars(MIN_BUDGET) || wish.deposit > dollars(MAX_BUDGET)) {
      throw new Refused("budget");
    }
    if (!this.#signed(wish, wish.signature)) throw new Refused("signature");
    if (this.#same(code, wish)) return;
    const { ledger, held } = await this.#look(wish);
    if (held === null) throw new Refused("receive");
    if (held < wish.deposit) throw new Refused("budget");
    this.store.transaction(() => {
      // Looking took time, and others were asking as well.
      this.#open(code);
      if (this.#same(code, wish)) return;
      const other = this.store.placeOf(code, wish.funder);
      // Two tabs with one wallet. The first may have paid, so the second must not.
      if (other?.state === "sent") throw new Refused("pending");
      if (other) this.store.removePlace(other.channel);
      if (this.store.countTaken(code) >= MAX_GUESTS) throw new Refused("full");
      this.store.addPlace({ ...wish, code, at: Date.now(), ledger });
    });
  }

  /** The last question before a payment goes out. From here on it may be on its way. */
  send(code: string, channel: string, signature: string) {
    this.#open(code);
    this.store.sendPlace(this.#mine(code, channel, signature).channel);
  }

  /** The guest declined, or Stellar turned the payment down. Doubt is no reason to come here. */
  async release(code: string, channel: string, signature: string) {
    if (!this.store.place(channel)) return;
    this.#mine(code, channel, signature);
    const { budgets } = await this.#ask(() => this.chain.budgets([channel]));
    if (!budgets.has(channel)) this.store.removePlace(channel);
  }

  /** A budget we pay the fee for goes the same way, and we are the ones who send it. */
  async paying<T>(
    code: string,
    wish: Pick<Wish, "channel" | "commitmentKey" | "funder" | "deposit">,
    pay: () => Promise<T & { hash: string | null }>,
  ): Promise<T> {
    this.#open(code);
    const place = this.store.place(wish.channel);
    if (
      place?.code !== code ||
      place.commitmentKey !== wish.commitmentKey ||
      place.funder !== wish.funder ||
      place.deposit !== wish.deposit ||
      isDue(place)
    ) {
      throw new Refused("place");
    }
    this.store.sendPlace(place.channel);
    try {
      const paid = await pay();
      if (paid.hash) this.store.setPlaceHash(place.channel, paid.hash);
      return paid;
    } catch (error) {
      // Either way nothing went out, or nothing that can still count.
      const isCertain = error instanceof Refused || (error instanceof ChainError && error.final);
      if (isCertain) this.store.removePlace(place.channel);
      throw error;
    }
  }

  /**
   * Finds out what became of every place that isn't a guest yet. A budget that did open brings its
   * guest in, even when their browser never heard back. At a party that has ended since, that
   * settles it with nothing sprayed, so all of the money goes straight back.
   */
  async sweep() {
    const places = this.store.places();
    if (places.length === 0) return;
    const { budgets, latestLedger } = await this.chain.budgets(places.map((one) => one.channel));
    for (const place of places) {
      const { code, channel } = place;
      const isOver = isDue(place) && latestLedger >= place.ledger + KEPT_LEDGERS;
      const budget = budgets.get(channel);
      if (budget && budget.balance > 0n) {
        try {
          await this.join(code, place);
          continue;
        } catch (error) {
          log("couldn't bring in a paid guest", { code, channel, error: messageOf(error) });
          if (error instanceof Refused && error.reason === "network") continue;
        }
      }
      if (!isOver) continue;
      this.store.removePlace(channel);
      log("place given up", { code, state: place.state });
    }
  }

  #open(code: string) {
    const party = this.store.party(code);
    if (!party) throw new Refused("missing");
    // Demo budgets are ours, and have a count of their own.
    if (party.demo) throw new Refused("budget");
    if (party.status !== "open" && party.status !== "paused") throw new Refused("closed");
  }

  /** Whether this very budget has its place already. Nobody else can take over its address. */
  #same(code: string, { channel, commitmentKey }: Wish): boolean {
    const place = this.store.place(channel);
    if (!place) return false;
    if (place.code !== code || place.commitmentKey !== commitmentKey) {
      throw new Refused("signature");
    }
    if (isDue(place)) throw new Refused("place");
    return true;
  }

  #mine(code: string, channel: string, signature: string): PlaceRow {
    const place = this.store.place(channel);
    if (place?.code !== code || isDue(place)) throw new Refused("place");
    if (!this.#signed(place, signature)) throw new Refused("signature");
    return place;
  }

  #signed({ commitmentKey, channel }: Pick<Wish, "commitmentKey" | "channel">, signature: string) {
    const proof = hexToBytes(signature);
    return verifyCommitment(commitmentKey, this.passphrase, channel, 0n, proof);
  }

  #look({ channel, funder }: Wish) {
    return this.#ask(async () => {
      const [reading, holder] = await Promise.all([
        this.chain.budgets([channel]),
        this.chain.holder(funder),
      ]);
      return { ledger: reading.latestLedger, held: holder.dollars };
    });
  }

  async #ask<T>(question: () => Promise<T>): Promise<T> {
    try {
      return await question();
    } catch (error) {
      log("couldn't check a place", { error: messageOf(error) });
      throw new Refused("network");
    }
  }
}

const isDue = ({ at }: PlaceRow) => Date.now() - at > KEPT_MS;
