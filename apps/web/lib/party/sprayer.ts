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

export interface SprayerOptions {
  channel: string;
  deposit: bigint;
  accepted: bigint;
  unsent: Unsent[];
  sign: (total: bigint) => string;
  /** Returns false when there is no connection. */
  send: (message: ClientMessage) => boolean;
  /** Called whenever there is something new to remember across a refresh. */
  save: (accepted: bigint, unsent: Unsent[]) => void;
}

const RESEND_AFTER = 400;

/**
 * Turns flicks into signed totals and gets each one accepted exactly once.
 *
 * Every note signs the running total that includes the notes before it, so they must arrive in
 * order. When the server and this phone disagree, the server's accepted total wins and whatever is
 * still waiting is signed again on top of it.
 */
export class Sprayer {
  #accepted: bigint;
  #unsent: Unsent[];
  #status: SprayStatus = "idle";
  #state: SprayerState;
  #resend: ReturnType<typeof setTimeout> | null = null;
  readonly #watchers = new Set<() => void>();

  constructor(private readonly options: SprayerOptions) {
    this.#accepted = options.accepted;
    this.#unsent = options.unsent;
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
    if (total > this.options.deposit) return false;
    const one = { note, total: String(total), signature: this.options.sign(total) };
    this.#unsent.push(one);
    this.#remember();
    // While a resend is due, this note goes out with the others, in order.
    this.#show(this.#resend || this.#sendOne(one) ? "sending" : "waiting");
    return true;
  }

  /** The connection came up and the server says what it has accepted from this budget. */
  resume(accepted: bigint) {
    this.stop();
    this.#rebase(accepted);
    if (this.#unsent.length > 0) this.#sendAll();
    else this.#show(this.#status === "refused" ? "refused" : "idle");
  }

  offline() {
    this.stop();
    if (this.#unsent.length > 0) this.#show("waiting");
  }

  hear(message: ServerMessage) {
    if (message.t === "ack" && message.channel === this.options.channel) {
      const total = BigInt(message.total);
      if (total > this.#accepted) this.#accepted = total;
      this.#unsent = this.#unsent.filter((one) => BigInt(one.total) > total);
      this.#remember();
      this.#show(this.#unsent.length > 0 ? "sending" : "landed");
    } else if (message.t === "refused" && message.channel === this.options.channel) {
      this.#refused(message.reason, BigInt(message.accepted));
    }
  }

  stop() {
    if (this.#resend) clearTimeout(this.#resend);
    this.#resend = null;
  }

  #refused(reason: Refusal, accepted: bigint) {
    // One refusal makes the notes behind it wrong too, so only the first one counts.
    if (this.#resend || this.#unsent.length === 0) return;
    if (reason === "base" || reason === "slow") {
      this.#resend = setTimeout(() => {
        this.#resend = null;
        this.#rebase(accepted > this.#accepted ? accepted : this.#accepted);
        this.#sendAll();
      }, RESEND_AFTER);
      return;
    }
    this.#unsent = [];
    this.#accepted = accepted;
    this.#remember();
    this.#show("refused");
  }

  /** Forgets notes the server already has and signs the rest again on top of its total. */
  #rebase(accepted: bigint) {
    this.#accepted = accepted;
    let total = accepted;
    this.#unsent = this.#unsent
      .filter((one) => BigInt(one.total) > accepted)
      .flatMap(({ note, ...before }) => {
        const next = total + dollars(BigInt(note));
        if (next > this.options.deposit) return [];
        total = next;
        const same = before.total === String(next);
        return [
          {
            note,
            total: String(next),
            signature: same ? before.signature : this.options.sign(next),
          },
        ];
      });
    this.#remember();
  }

  #sendAll() {
    if (this.#unsent.length === 0) this.#show("landed");
    else this.#show(this.#unsent.every((one) => this.#sendOne(one)) ? "sending" : "waiting");
  }

  #sendOne(one: Unsent): boolean {
    return this.options.send({ t: "spray", channel: this.options.channel, ...one });
  }

  #promised(): bigint {
    return BigInt(this.#unsent.at(-1)?.total ?? this.#accepted);
  }

  #remember() {
    this.options.save(this.#accepted, this.#unsent);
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
