import type { ServerMessage } from "@largesse/core/wire";

export interface Listener {
  code: string;
  /** Hosts also see the names they have hidden. */
  host: boolean;
  send(message: ServerMessage): void;
}

/** Who is watching which party. */
export class Hub {
  readonly #rooms = new Map<string, Set<Listener>>();

  join(listener: Listener) {
    const room = this.#rooms.get(listener.code) ?? new Set();
    room.add(listener);
    this.#rooms.set(listener.code, room);
  }

  leave(listener: Listener) {
    const room = this.#rooms.get(listener.code);
    room?.delete(listener);
    if (room?.size === 0) this.#rooms.delete(listener.code);
  }

  /** Builds the message once for the host's screens and once for everyone else's. */
  tell(code: string, message: (host: boolean) => ServerMessage) {
    const room = this.#rooms.get(code);
    if (!room) return;
    const made = new Map<boolean, ServerMessage>();
    for (const listener of room) {
      let one = made.get(listener.host);
      if (!one) {
        one = message(listener.host);
        made.set(listener.host, one);
      }
      listener.send(one);
    }
  }

  get watching(): number {
    let count = 0;
    for (const room of this.#rooms.values()) count += room.size;
    return count;
  }
}
