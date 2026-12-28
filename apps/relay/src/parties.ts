import { createHash, randomInt, randomUUID } from "node:crypto";
import { dollars, hexToBytes } from "@largesse/core";
import { verifyCommitment } from "@largesse/core/verify";
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  type JoinBody,
  MAX_BUDGET,
  MAX_GUESTS,
  MIN_BUDGET,
  type NoteValue,
  type Refusal,
  type SignedTotals,
  WAIT_LEDGERS,
  type WireGuest,
  type WireParty,
  type WireSettlement,
} from "@largesse/core/wire";
import type { Chain, Deployed } from "./chain.js";
import { messageOf, Refused } from "./errors.js";
import type { Hub } from "./hub.js";
import { Limiter } from "./limits.js";
import { log } from "./log.js";
import type { GuestRow, PartyRow, Store } from "./store.js";

/** Each one costs us a contract. Far above what a testnet launch sees in a day. */
export const PARTIES_PER_DAY = 300;
const DAY = 24 * 60 * 60 * 1000;
/** Said when a day's total is used up. It frees up a little at a time. */
const AN_HOUR = 3600;
const RECENT = 20;
/** An RPC node can be a ledger or two behind the one that confirmed the budget. */
const READ_ATTEMPTS = 8;

export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

export interface PartyDetails {
  name: string;
  celebrantName: string;
  celebrant: string;
  hostName: string;
  date: string | null;
}

export interface Flick {
  channel: string;
  note: NoteValue;
  total: bigint;
  signature: string;
}

export type FlickResult = { ok: true } | { ok: false; reason: Refusal; accepted: bigint };

/** The rules of a party: who may do what, and when. */
export class Parties {
  /** Notes a second from one budget. Faster than any thumb, so only a script ever meets it. */
  readonly #pace = new Limiter(30, 15);
  /** Contracts being deployed right now, which the day's count can't see yet. */
  #creating = 0;

  constructor(
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly hub: Hub,
    private readonly network: { passphrase: string; token: string; channelWasm: string },
    private readonly settle: () => void,
    private readonly pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  /** Repeating this with the same token gives back the same party. */
  async create(details: PartyDetails, token: string): Promise<string> {
    const tokenHash = sha256(token);
    const known = this.store.partyByToken(tokenHash);
    if (known) return known.code;
    const today = this.store.recentParties(false, Date.now() - DAY).count + this.#creating;
    if (today >= PARTIES_PER_DAY || this.store.isNearlyFull()) throw new Refused("busy", AN_HOUR);
    this.#creating++;
    try {
      const holder = await this.#network(() => this.chain.holder(details.celebrant));
      if (holder.dollars === null) throw new Refused("receive");
      // The salt comes from the token, so a retry finds a contract that was already deployed.
      const salt = hexToBytes(sha256(`party:${tokenHash}`));
      const deployed = await this.#network(() => this.chain.createParty(details.celebrant, salt));
      return this.add(details, tokenHash, deployed, false);
    } finally {
      this.#creating--;
    }
  }

  add(details: PartyDetails, tokenHash: string, deployed: Deployed, demo: boolean): string {
    const known = this.store.partyByToken(tokenHash);
    if (known) return known.code;
    let code = newCode();
    while (this.store.party(code)) code = newCode();
    const { contract, hash } = deployed;
    this.store.addParty({ ...details, code, demo, contract, createHash: hash }, tokenHash);
    log("party created", { code, demo });
    return code;
  }

  /** Checks a guest's budget against the ledger, then lets them spray from it. */
  async join(code: string, guest: JoinBody): Promise<string> {
    const party = this.#party(code);
    const known = this.store.guestByChannel(guest.channel);
    if (known) {
      if (known.code !== code || !this.#signed(known, 0n, guest.signature)) {
        throw new Refused("signature");
      }
      return known.id;
    }
    this.#admits(code, guest.channel);

    const budget = await this.#budget(guest.channel);
    if (
      budget.wasm !== this.network.channelWasm ||
      budget.token !== this.network.token ||
      budget.to !== party.contract ||
      budget.waitLedgers < WAIT_LEDGERS ||
      budget.withdrawn !== 0n ||
      budget.closesAt !== null ||
      budget.balance < dollars(MIN_BUDGET) ||
      budget.balance > dollars(MAX_BUDGET)
    ) {
      throw new Refused("budget");
    }
    if (!this.#signed({ ...budget, channel: guest.channel }, 0n, guest.signature)) {
      throw new Refused("signature");
    }
    const openHash = await this.#openedBy(guest);

    // Everything above took time. The request may be a repeat, the party may have ended, or others
    // may have taken the last places.
    const raced = this.store.guestByChannel(guest.channel);
    if (raced) return raced.id;
    const isLate = this.#admits(code, guest.channel);
    const id = randomUUID();
    this.store.transaction(() => {
      this.store.removePlace(guest.channel);
      this.store.addGuest({
        id,
        code,
        channel: guest.channel,
        commitmentKey: budget.commitmentKey,
        name: guest.name,
        place: guest.place,
        deposit: budget.balance,
        signature: guest.signature,
        openHash,
      });
      if (!isLate) return;
      this.store.setState(id, "closing");
      if (this.#party(code).status === "settled") this.store.setStatus(code, "settling");
    });
    if (isLate) {
      this.tellParty(code);
      this.settle();
    } else this.tellGuest(id);
    log(isLate ? "guest paid after the end" : "guest joined", { code, guest: id });
    return id;
  }

  /**
   * Whether there is room for a guest with this budget. True means the party ended while they were
   * paying for the place they had. They can't spray any more, but they are let in to be settled:
   * they signed for nothing, so all of their money goes back without the 12 hours' wait.
   */
  #admits(code: string, channel: string): boolean {
    const { status } = this.#party(code);
    const hasPlace = this.store.place(channel)?.code === code;
    if (status !== "open" && status !== "paused") {
      if (!hasPlace) throw new Refused("closed");
      return true;
    }
    if (!hasPlace && this.store.countTaken(code) >= MAX_GUESTS) throw new Refused("full");
    return false;
  }

  /** Accepts one note. By the time this returns, it is on disk. */
  spray({ channel, note, total, signature }: Flick): FlickResult {
    const guest = this.store.guestByChannel(channel);
    if (!guest) return { ok: false, reason: "unknown", accepted: 0n };
    const refuse = (reason: Refusal): FlickResult => ({
      ok: false,
      reason,
      accepted: guest.accepted,
    });
    // The same note sent again after a lost reply counts once.
    if (total <= guest.accepted && this.store.hasSpray(guest.id, total)) return { ok: true };
    const status = this.store.party(guest.code)?.status;
    if (status === "paused") return refuse("paused");
    if (status !== "open" || guest.state !== "open") return refuse("over");
    if (total !== guest.accepted + dollars(BigInt(note))) return refuse("base");
    if (total > guest.deposit) return refuse("budget");
    if (!this.#signed(guest, total, signature)) return refuse("signature");
    // Counted only now, because everybody at the party can see the channel and try notes for it.
    if (!this.#pace.take(guest.id)) return refuse("slow");
    const spray = this.store.addSpray(guest, note, total, signature);
    this.hub.tell(guest.code, () => ({ t: "spray", spray }));
    return { ok: true };
  }

  /** The guest whose budget this is, when the signature shows that it's them. */
  guestSigning(code: string, channel: string, signature: string): string | null {
    const guest = this.store.guestByChannel(channel);
    return guest?.code === code && this.#signed(guest, 0n, signature) ? guest.id : null;
  }

  setPaused(code: string, paused: boolean) {
    const { status } = this.#party(code);
    const [from, to] = paused ? (["open", "paused"] as const) : (["paused", "open"] as const);
    if (status === to) return;
    if (status !== from) throw new Refused("closed");
    this.store.setStatus(code, to);
    this.#tellState(code);
  }

  setHidden(code: string, id: string, hidden: boolean) {
    if (this.store.guest(id)?.code !== code) throw new Refused("missing");
    this.store.setHidden(id, hidden);
    this.tellGuest(id);
  }

  /** Freezes every total at once. From here on no note is accepted. */
  end(code: string) {
    const { status } = this.#party(code);
    if (status !== "open" && status !== "paused") return;
    this.store.transaction(() => {
      this.store.setStatus(code, this.store.countGuests(code) > 0 ? "settling" : "settled");
      this.store.setEnded(code);
      this.store.closeAll(code);
    });
    log("party ended", { code });
    this.tellParty(code);
    this.settle();
  }

  /** Tries again whatever is left: budgets, refunds that bounced, and a payout that did. */
  retry(code: string) {
    if (this.#party(code).status !== "partial") return;
    this.store.transaction(() => {
      this.store.setStatus(code, "settling");
      this.store.closeAll(code);
    });
    this.tellParty(code);
    this.settle();
  }

  /**
   * A guest who starts taking a budget back early gets settled right away, and again if that
   * failed. Waiting would let the celebrant lose what was already sprayed.
   */
  async watchBudgets() {
    const channels = this.store.openChannels();
    if (channels.length === 0) return;
    const { budgets } = await this.chain.budgets(channels);
    for (const budget of budgets.values()) {
      if (budget.closesAt === null) continue;
      const guest = this.store.guestByChannel(budget.channel);
      if (guest?.state !== "open" && guest?.state !== "failed") continue;
      this.store.setState(guest.id, "closing");
      this.tellGuest(guest.id);
      log("guest is leaving early", { code: guest.code, guest: guest.id });
    }
    this.settle();
  }

  /** What the server itself would settle with. See `SignedTotals` for why a host may have it. */
  signedTotals(code: string): SignedTotals {
    const { contract } = this.#party(code);
    return {
      network: this.network.passphrase,
      party: contract,
      token: this.network.token,
      totals: this.store
        .guests(code)
        .filter(({ accepted }) => accepted > 0n)
        .map(({ channel, accepted, signature }) => ({
          channel,
          amount: String(accepted),
          signature,
        })),
    };
  }

  view(code: string, host: boolean): WireParty {
    const party = this.#party(code);
    return {
      code,
      name: party.name,
      celebrantName: party.celebrantName,
      celebrantAddress: party.celebrant,
      hostName: party.hostName,
      date: party.date,
      demo: party.demo,
      status: party.status,
      contract: party.contract,
      createHash: party.createHash,
      guests: this.store.guests(code).map((guest) => guestView(guest, host)),
      recent: this.store.recentSprays(code, RECENT),
      settlement: this.#settlement(party),
    };
  }

  tellParty(code: string) {
    this.hub.tell(code, (host) => ({ t: "party", party: this.view(code, host) }));
  }

  tellGuest(id: string) {
    const guest = this.store.guest(id);
    if (guest) this.hub.tell(guest.code, (host) => ({ t: "guest", guest: guestView(guest, host) }));
  }

  #tellState(code: string) {
    const party = this.#party(code);
    const settlement = this.#settlement(party);
    this.hub.tell(code, () => ({ t: "state", status: party.status, settlement }));
  }

  #settlement(party: PartyRow): WireSettlement | null {
    const hashes = this.store.confirmedBatches(party.code);
    // A guest who left early is settled while the party goes on, and their receipt needs this.
    if ((party.status === "open" || party.status === "paused") && hashes.length === 0) return null;
    return {
      hashes,
      received: String(party.received),
      held: String(party.held),
    };
  }

  #party(code: string): PartyRow {
    const party = this.store.party(code);
    if (!party) throw new Refused("missing");
    return party;
  }

  #signed(
    guest: { commitmentKey: string; channel: string },
    total: bigint,
    signature: string,
  ): boolean {
    return verifyCommitment(
      guest.commitmentKey,
      this.network.passphrase,
      guest.channel,
      total,
      hexToBytes(signature),
    );
  }

  async #budget(channel: string) {
    for (let attempt = 1; ; attempt++) {
      const { budgets } = await this.#network(() => this.chain.budgets([channel]));
      const budget = budgets.get(channel);
      if (budget && budget.balance > 0n) return budget;
      if (attempt === READ_ATTEMPTS) throw new Refused("budget");
      await this.pause(1000);
    }
  }

  /** Kept only when it checks out. It's a link for the register, and nothing depends on it. */
  async #openedBy({ openHash, channel }: JoinBody): Promise<string | null> {
    if (openHash === null) return null;
    try {
      return (await this.chain.createdBy(openHash)) === channel ? openHash : null;
    } catch (error) {
      log("couldn't check an opening transaction", { error: messageOf(error) });
      return null;
    }
  }

  async #network<T>(ask: () => Promise<T>): Promise<T> {
    try {
      return await ask();
    } catch (error) {
      log("stellar request failed", { error: messageOf(error) });
      throw new Refused("network");
    }
  }
}

function newCode(): string {
  return Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join("");
}

function guestView(guest: GuestRow, host: boolean): WireGuest {
  const shown = host || !guest.hidden;
  return {
    id: guest.id,
    name: shown ? guest.name : null,
    place: shown ? guest.place : null,
    hidden: guest.hidden,
    channel: guest.channel,
    deposit: String(guest.deposit),
    sprayed: String(guest.accepted),
    state: guest.state,
    paid: guest.paid === null ? null : String(guest.paid),
    returned: guest.returned === null ? null : String(guest.returned),
    remaining: guest.remaining === null ? null : String(guest.remaining),
    openHash: guest.openHash,
    settlementHash: guest.settlementHash,
  };
}
