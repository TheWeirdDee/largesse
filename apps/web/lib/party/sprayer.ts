import { dollars } from "@largesse/core/money";
import type { ClientMessage, Refusal, ServerMessage } from "@largesse/core/wire";
import type { SprayStatus } from "@/components/spray-panel";
import type { Denomination } from "@/lib/notes";

/** A note that left the hand and hasn't been accepted yet. */
export interface Unsent {
  note: Denomination;
  total: string;
  signature: string;
}

export interface SprayerState {
  accepted: bigint;
  pending: bigint;
  status: SprayStatus;
}

/** What this browser itself knows about its totals, whatever the server says later. */
export interface Marks {
  /** The highest total it ever signed. */
  signed: bigint;
  /** The highest total it signed and the server said it accepted. */
  acknowledged: bigint;
}

export interface SprayerOptions {
  channel: string;
  deposit: bigint;
  accepted: bigint;
  unsent: Unsent[];
  marks?: Marks;
  sign: (total: bigint) => string;
  /** Returns false when there is no connection. */
  send: (message: ClientMessage) => boolean;
  /** Called whenever there is something new to remember across a refresh. */
  save: (accepted: bigint, unsent: Unsent[], marks: Marks) => void;
}

const RESEND_AFTER = 400;
/** More than this on the way at once only makes the server ask for patience. */
const ON_THE_WAY = 20;

/** What was thrown but never reached the party. Nobody was charged for it. */
export const undelivered = (unsent: Unsent[], accepted: bigint): bigint =>
  unsent
    .filter((one) => BigInt(one.total) > accepted)
    .reduce((sum, { note }) => sum + dollars(BigInt(note)), 0n);

/**
 * Turns flicks into signed totals and gets each one accepted exactly once.
 *
 * Every note signs the running total that includes the notes before it, so they must arrive in
 * order. When the server and this phone disagree, the server's accepted total wins and whatever is
 * still waiting is signed again on top of it. A total this phone never signed is the exception:
 * signing on top of that would be paying for notes nobody threw, so nothing more is signed.
 */
export class Sprayer {
  #accepted: bigint;
  #signed: bigint;
  #acknowledged: bigint;
  #unsent: Unsent[];
  #status: SprayStatus = "idle";
  #state: SprayerState;
  #resend: ReturnType<typeof setTimeout> | null = null;
  /** How many of the unsent notes are on the way, counted from the oldest. */
  #sent = 0;
  /** Whether the party was taking notes when the phone last heard. */
  #open = true;
  readonly #watchers = new Set<() => void>();

  constructor(private readonly options: SprayerOptions) {
    this.#accepted = options.accepted;
    this.#unsent = options.unsent;
    this.#acknowledged = options.marks?.acknowledged ?? options.accepted;
    this.#signed = options.marks?.signed ?? this.#promised();
    if (this.#unsent.length > 0) this.#status = "waiting";
    this.#state = this.#snapshot();
  }

  readonly getState = () => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#watchers.add(listener);
    return () => this.#watchers.delete(listener);
  };

  /** False when the budget doesn't cover the note. */
  flick(note: Denomination): boolean {
    const total = this.#promised() + dollars(BigInt(note));
    if (this.#status === "disputed" || total > this.options.deposit) return false;
    const one = { note, total: String(total), signature: this.#sign(total) };
    this.#unsent.push(one);
    this.#remember();
    // While a resend is due, this note goes out with the others, in order.
    if (this.#status === "held") this.#show("held");
    else this.#show(this.#resend || this.#send() ? "sending" : "waiting");
    return true;
  }

  /**
   * The connection came up and the server says what it has accepted from this budget. Unless the
   * party is open, what is still waiting goes on waiting.
   */
  resume(accepted: bigint, open = true) {
    this.#open = open;
    if (accepted > this.#signed) return this.#dispute();
    this.stop();
    if (this.#status === "disputed") this.#status = "waiting";
    const waited = this.#unsent.length > 0;
    const dropped = this.#rebase(accepted);
    if (this.#unsent.length === 0) {
      if (dropped || this.#status === "refused") this.#show("refused");
      else this.#show(waited ? "landed" : "idle");
    } else if (open) this.#show(this.#send() ? "sending" : "waiting");
    else this.#show("held");
  }

  /** The host has paused the party. Notes that were already thrown wait for it to go on. */
  hold() {
    this.stop();
    if (this.#unsent.length > 0) this.#show("held");
  }

  /** The host carries on, and so do the notes that waited. */
  release() {
    if (this.#status === "held") this.resume(this.#accepted);
  }

  offline() {
    this.stop();
    if (this.#unsent.length > 0) this.#show("waiting");
  }

  hear(message: ServerMessage) {
    if (message.t === "seated" && message.channel === this.options.channel) {
      this.#recall(BigInt(message.total), message.signature);
    }
    if (this.#status === "disputed") return;
    if (message.t === "ack" && message.channel === this.options.channel) {
      const total = BigInt(message.total);
      if (total > this.#signed) return this.#dispute();
      if (total > this.#accepted) this.#accept(total);
      const before = this.#unsent.length;
      this.#unsent = this.#unsent.filter((one) => BigInt(one.total) > total);
      this.#sent = Math.max(0, this.#sent - (before - this.#unsent.length));
      this.#remember();
      if (this.#status === "held") return this.#show("held");
      if (this.#unsent.length === 0) return this.#show("landed");
      this.#show(this.#resend || this.#send() ? "sending" : "waiting");
    } else if (message.t === "refused" && message.channel === this.options.channel) {
      this.#refused(message.reason, BigInt(message.accepted));
    }
  }

  stop() {
    if (this.#resend) clearTimeout(this.#resend);
    this.#resend = null;
    this.#sent = 0;
  }

  #refused(reason: Refusal, accepted: bigint) {
    // One refusal makes the notes behind it wrong too, so only the first one counts.
    if (this.#resend || this.#unsent.length === 0) return;
    if (reason === "base" || reason === "slow") {
      this.#resend = setTimeout(() => {
        this.#resend = null;
        this.resume(accepted > this.#accepted ? accepted : this.#accepted);
      }, RESEND_AFTER);
      return;
    }
    // Neither is the note's fault. After a pause it goes out again, and once the party is over the
    // receipt says what didn't make it.
    if (reason === "paused" || reason === "over") {
      this.hold();
      return;
    }
    if (accepted > this.#signed) return this.#dispute();
    this.#unsent = [];
    this.#accept(accepted);
    this.#remember();
    this.#show("refused");
  }

  /**
   * Forgets notes the server already has and signs the rest again on top of its total. Returns
   * true when the budget no longer covers all of them.
   */
  #rebase(accepted: bigint): boolean {
    this.#accept(accepted);
    let dropped = false;
    let total = accepted;
    this.#unsent = this.#unsent
      .filter((one) => BigInt(one.total) > accepted)
      .flatMap(({ note, ...before }) => {
        const next = total + dollars(BigInt(note));
        if (next > this.options.deposit) {
          dropped = true;
          return [];
        }
        total = next;
        const same = before.total === String(next);
        return [
          {
            note,
            total: String(next),
            signature: same ? before.signature : this.#sign(next),
          },
        ];
      });
    this.#remember();
    return dropped;
  }

  /** Sends what fits on the way, oldest first. False when there is no connection. */
  #send(): boolean {
    for (const one of this.#unsent.slice(this.#sent, ON_THE_WAY)) {
      if (!this.options.send({ t: "spray", channel: this.options.channel, ...one })) return false;
      this.#sent++;
    }
    return true;
  }

  #sign(total: bigint): string {
    if (total > this.#signed) this.#signed = total;
    return this.options.sign(total);
  }

  #accept(total: bigint) {
    this.#accepted = total;
    if (total > this.#acknowledged) this.#acknowledged = total;
  }

  /**
   * A phone that couldn't save its last notes doesn't know that it signed them. Its own signature
   * proves it, and nobody else can make one. Signing here only compares: nothing is sent.
   */
  #recall(total: bigint, signature: string) {
    if (total <= this.#signed || this.options.sign(total) !== signature) return;
    this.#signed = total;
    if (this.#status === "disputed") this.resume(total, this.#open);
  }

  #dispute() {
    this.stop();
    this.#show("disputed");
  }

  #promised(): bigint {
    return BigInt(this.#unsent.at(-1)?.total ?? this.#accepted);
  }

  #remember() {
    this.options.save(this.#accepted, this.#unsent, {
      signed: this.#signed,
      acknowledged: this.#acknowledged,
    });
  }

  #show(status: SprayStatus) {
    this.#status = status;
    this.#state = this.#snapshot();
    for (const listener of this.#watchers) listener();
  }

  #snapshot(): SprayerState {
    return {
      accepted: this.#accepted,
      pending: this.#promised() - this.#accepted,
      status: this.#status,
    };
  }
}
