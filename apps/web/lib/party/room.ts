import {
  BEAT_SECONDS,
  type ClientMessage,
  type ServerMessage,
  type WireParty,
} from "@largesse/core/wire";
import { type Party, type Spray, toGuest, toParty, toSettlement, toSpray } from "./types";

export type RoomState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "unreachable" }
  | { kind: "ready"; party: Party; connected: boolean };

const MISSING = 4404;
const RECENT = 20;
const FIRST_WAIT = 400;
const LONGEST_WAIT = 8000;
/** Two missed beats and a bit. A phone that slept or changed networks often gets no close event. */
const SILENCE = BEAT_SECONDS * 2.5 * 1000;
/** Long enough for a slow phone to connect. A line that never opens is dropped and tried again. */
const OPENING = 8000;
const FAILURES_BEFORE_GIVING_UP = 3;

export type SocketLike = Pick<
  WebSocket,
  "send" | "close" | "readyState" | "onopen" | "onmessage" | "onclose"
>;
const OPEN = 1;

/** One party, seen live. Reconnects by itself and starts from a full picture each time. */
export class Room {
  #state: RoomState = { kind: "loading" };
  #socket: SocketLike | null = null;
  #failures = 0;
  #lastSeq = 0;
  #retry: ReturnType<typeof setTimeout> | null = null;
  #silence: ReturnType<typeof setTimeout> | null = null;
  #left = false;
  readonly #watchers = new Set<() => void>();
  readonly #sprays = new Set<(spray: Spray) => void>();
  readonly #messages = new Set<(message: ServerMessage) => void>();

  constructor(
    private readonly url: string,
    private readonly hostToken: string | null,
    private readonly open: (url: string) => SocketLike = (address) => new WebSocket(address),
  ) {
    this.#connect();
  }

  readonly getState = (): RoomState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#watchers.add(listener);
    return () => this.#watchers.delete(listener);
  };

  /** Every note once, including the ones that landed while this device was away. */
  readonly onSpray = (listener: (spray: Spray) => void): (() => void) => {
    this.#sprays.add(listener);
    return () => this.#sprays.delete(listener);
  };

  readonly onMessage = (listener: (message: ServerMessage) => void): (() => void) => {
    this.#messages.add(listener);
    return () => this.#messages.delete(listener);
  };

  /** False when there is no connection. Nothing is queued here. */
  send(message: ClientMessage): boolean {
    if (this.#socket?.readyState !== OPEN) return false;
    this.#socket.send(JSON.stringify(message));
    return true;
  }

  /** Skips the wait, for when the browser says it is back online. */
  readonly hurry = () => {
    if (this.#left || this.#socket) return;
    if (this.#retry) clearTimeout(this.#retry);
    this.#connect();
  };

  /** Gives up on a connection that looks dead and opens another. */
  readonly drop = () => {
    const socket = this.#socket;
    if (this.#left || !socket) return;
    this.#lost(false);
    socket.close();
  };

  leave() {
    this.#left = true;
    if (this.#retry) clearTimeout(this.#retry);
    if (this.#silence) clearTimeout(this.#silence);
    this.#socket?.close();
    this.#socket = null;
  }

  #connect() {
    this.#retry = null;
    const socket = this.open(this.url);
    this.#socket = socket;
    this.#listenForSilence(OPENING);
    socket.onopen = () => {
      if (this.hostToken) this.send({ t: "host", token: this.hostToken });
    };
    socket.onmessage = ({ data }) => {
      if (socket !== this.#socket) return;
      this.#listenForSilence(SILENCE);
      const message: ServerMessage = JSON.parse(String(data));
      this.#take(message);
      for (const listener of this.#messages) listener(message);
    };
    socket.onclose = ({ code }) => {
      if (socket === this.#socket) this.#lost(code === MISSING);
    };
  }

  #listenForSilence(patience: number) {
    if (this.#silence) clearTimeout(this.#silence);
    this.#silence = setTimeout(this.drop, patience);
  }

  #lost(missing: boolean) {
    this.#socket = null;
    if (this.#silence) clearTimeout(this.#silence);
    if (this.#left) return;
    if (missing) {
      this.#set({ kind: "missing" });
      return;
    }
    this.#failures++;
    if (this.#state.kind === "ready") {
      if (this.#state.connected) this.#set({ ...this.#state, connected: false });
    } else if (this.#failures >= FAILURES_BEFORE_GIVING_UP) {
      this.#set({ kind: "unreachable" });
    }
    const wait = Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** (this.#failures - 1));
    this.#retry = setTimeout(() => this.#connect(), wait * (0.75 + Math.random() * 0.5));
  }

  #take(message: ServerMessage) {
    if (message.t === "party") {
      this.#arrive(message.party);
      return;
    }
    if (this.#state.kind !== "ready") return;
    const { party } = this.#state;
    if (message.t === "guest") {
      const guest = toGuest(message.guest);
      const known = party.guests.some(({ id }) => id === guest.id);
      const guests = known
        ? party.guests.map((one) => (one.id === guest.id ? guest : one))
        : [...party.guests, guest];
      this.#update({ ...party, guests });
    } else if (message.t === "state") {
      const { status, settlement } = message;
      this.#update({ ...party, status, settlement: toSettlement(settlement) });
    } else if (message.t === "here") {
      this.#update({ ...party, here: message.guests });
    } else if (message.t === "spray") {
      const spray = toSpray(message.spray);
      const sprayed = BigInt(message.spray.total);
      const guests = party.guests.map((one) =>
        one.id === spray.guest ? { ...one, sprayed } : one,
      );
      this.#update({ ...party, guests, recent: [spray, ...party.recent].slice(0, RECENT) });
      this.#announce(spray);
    }
  }

  #arrive(wire: WireParty) {
    const first = this.#state.kind !== "ready";
    const here = this.#state.kind === "ready" ? this.#state.party.here : [];
    const party = { ...toParty(wire), here };
    this.#failures = 0;
    this.#update(party);
    if (first) {
      this.#lastSeq = party.recent[0]?.seq ?? 0;
      return;
    }
    for (const spray of party.recent.toReversed()) this.#announce(spray);
  }

  #announce(spray: Spray) {
    if (spray.seq <= this.#lastSeq) return;
    this.#lastSeq = spray.seq;
    for (const listener of this.#sprays) listener(spray);
  }

  #update(party: Party) {
    this.#set({ kind: "ready", party, connected: true });
  }

  #set(state: RoomState) {
    this.#state = state;
    for (const listener of this.#watchers) listener();
  }
}
