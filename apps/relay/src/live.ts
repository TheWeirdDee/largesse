import type { IncomingMessage } from "node:http";
import { BEAT_SECONDS, type ClientMessage, NOTES, type ServerMessage } from "@largesse/core/wire";
import type { WebSocket } from "ws";
import { messageOf, Refused } from "./errors.js";
import type { Hub, Listener } from "./hub.js";
import { Limiter } from "./limits.js";
import { log } from "./log.js";
import { type Parties, sha256 } from "./parties.js";
import type { Store } from "./store.js";

/** A screen this far behind is cut off. It gets everything again when it reconnects. */
const MAX_UNSENT = 1_000_000;
const POLICY = 1008;
const NOT_FOUND = 4404;

/** Keeps one browser connected to one party: notes in, news out. */
export class Live {
  /** Faster than any thumb, so only a script ever meets it. */
  readonly #notes = new Limiter(30, 15);
  readonly #sockets = new Map<WebSocket, boolean>();
  readonly #beat: NodeJS.Timeout;

  constructor(
    private readonly store: Store,
    private readonly parties: Parties,
    private readonly hub: Hub,
  ) {
    this.#beat = setInterval(() => this.#check(), BEAT_SECONDS * 1000);
  }

  connect(socket: WebSocket, code: string) {
    if (!this.store.party(code)) {
      socket.close(NOT_FOUND, "missing");
      return;
    }
    const send = (message: ServerMessage) => {
      if (socket.readyState !== socket.OPEN) return;
      if (socket.bufferedAmount > MAX_UNSENT) socket.terminate();
      else socket.send(JSON.stringify(message));
    };
    const listener: Listener = { code, host: false, send };
    this.#sockets.set(socket, true);
    this.hub.join(listener);
    send({ t: "party", party: this.parties.view(code, false) });

    socket.on("pong", () => this.#sockets.set(socket, true));
    socket.on("close", () => {
      this.#sockets.delete(socket);
      this.hub.leave(listener);
    });
    socket.on("error", (error) => log("socket failed", { error: messageOf(error) }));
    socket.on("message", (raw) => {
      const message = parse(String(raw));
      if (!message) {
        socket.close(POLICY, "Bad message");
      } else if (message.t === "host") {
        if (!this.store.isHost(code, sha256(message.token))) return;
        listener.host = true;
        send({ t: "party", party: this.parties.view(code, true) });
      } else {
        this.#spray(message, send);
      }
    });
  }

  close() {
    clearInterval(this.#beat);
    for (const socket of this.#sockets.keys()) socket.close(1012, "Restarting");
  }

  #spray(
    { channel, note, total, signature }: Extract<ClientMessage, { t: "spray" }>,
    send: (message: ServerMessage) => void,
  ) {
    if (!this.#notes.take(channel)) {
      const accepted = String(this.store.guestByChannel(channel)?.accepted ?? 0n);
      send({ t: "refused", channel, total, reason: "slow", accepted });
      return;
    }
    const result = this.parties.spray({ channel, note, total: BigInt(total), signature });
    if (result.ok) send({ t: "ack", channel, total });
    else {
      const accepted = String(result.accepted);
      send({ t: "refused", channel, total, reason: result.reason, accepted });
    }
  }

  #check() {
    for (const [socket, answered] of this.#sockets) {
      if (!answered) {
        socket.terminate();
        continue;
      }
      this.#sockets.set(socket, false);
      socket.ping();
      socket.send(JSON.stringify({ t: "beat" } satisfies ServerMessage));
    }
  }
}

const UNITS = /^\d{1,19}$/;
const HEX = /^[0-9a-f]+$/;

function parse(raw: string): ClientMessage | null {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null) return null;
  const fields = new Map<string, unknown>(Object.entries(body));
  const [token, channel, total, signature] = ["token", "channel", "total", "signature"].map(
    (name) => String(fields.get(name)),
  );
  if (fields.get("t") === "host" && token && token.length === 64 && HEX.test(token)) {
    return { t: "host", token };
  }
  const note = NOTES.find((value) => value === fields.get("note"));
  if (
    fields.get("t") !== "spray" ||
    note === undefined ||
    !channel ||
    channel.length !== 56 ||
    !total ||
    !UNITS.test(total) ||
    !signature ||
    signature.length !== 128 ||
    !HEX.test(signature)
  ) {
    return null;
  }
  return { t: "spray", channel, note, total, signature };
}

/** Browsers always say where a page came from. Anything else isn't our app. */
export function checkOrigin(request: IncomingMessage, allowed: string[]): void {
  if (!allowed.includes(request.headers.origin ?? "")) throw new Refused("origin");
}
