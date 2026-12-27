import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import {
  BEAT_SECONDS,
  type ClientMessage,
  NOTES,
  type Refusal,
  type ServerMessage,
} from "@largesse/core/wire";
import type { WebSocket } from "ws";
import { messageOf, Refused } from "./errors.js";
import type { Hub, Listener } from "./hub.js";
import { type Allowances, Limiter } from "./limits.js";
import { log } from "./log.js";
import { type Parties, sha256 } from "./parties.js";
import type { Store } from "./store.js";

/** A screen this far behind is cut off. It gets everything again when it reconnects. */
export const MAX_UNSENT = 1_000_000;
const POLICY = 1008;
const BROKEN = 1011;
const TRY_LATER = 1013;
const NOT_FOUND = 4404;
/** A whole hall can sit behind one address. More than that from one place isn't a party. */
const SOCKETS_PER_ADDRESS = 400;
const SOCKETS = 4000;
/** The demo plays two guests in one browser. Nobody plays more. */
const SEATS = 2;
const GOODBYE_MS = 1000;
/**
 * News for a screen waits this long for more, and leaves in one go. In a full hall each note goes to
 * hundreds of screens, and handing each of them over one by one took most of the server's time.
 */
const GATHER_MS = 30;
/** No phone comes near this, even when it hands in a pile of notes after being offline. */
export const MESSAGES_AT_ONCE = 200;
const MESSAGES_PER_SECOND = 60;
/** Checking a signature is the slowest thing a message can ask for. Our own app never fails one. */
const FORGERIES = 10;

/** Keeps one browser connected to one party: notes in, news out. */
export class Live {
  readonly #sockets = new Map<WebSocket, boolean>();
  readonly #perAddress = new Map<string, number>();
  /** Lines holding back news. All of them are let go together. */
  readonly #gathering = new Set<Duplex>();
  readonly #beat: NodeJS.Timeout;

  constructor(
    private readonly store: Store,
    private readonly parties: Parties,
    private readonly hub: Hub,
    private readonly allowances: Allowances,
    private readonly most = { sockets: SOCKETS, perAddress: SOCKETS_PER_ADDRESS },
  ) {
    this.#beat = setInterval(() => this.#check(), BEAT_SECONDS * 1000);
  }

  /** `line` is the network connection under the socket. */
  connect(socket: WebSocket, line: Duplex, code: string, address: string) {
    socket.on("error", (error) => log("socket failed", { error: messageOf(error) }));
    if (!this.store.party(code)) {
      socket.close(NOT_FOUND, "missing");
      return;
    }
    const others = this.#perAddress.get(address) ?? 0;
    if (this.#sockets.size >= this.most.sockets || others >= this.most.perAddress) {
      log("too many connections", { open: this.#sockets.size, others });
      socket.close(TRY_LATER, "Too many connections");
      return;
    }
    const write = (text: string) => {
      if (socket.readyState !== socket.OPEN) return;
      if (socket.bufferedAmount > MAX_UNSENT) socket.terminate();
      else socket.send(text);
    };
    /** Answers don't wait. What was gathered before one goes out with it, in the same order. */
    const send = (message: ServerMessage) => {
      write(JSON.stringify(message));
      if (this.#gathering.delete(line)) line.uncork();
    };
    const gather = (text: string) => {
      this.#gather(line);
      write(text);
    };
    const listener: Listener = { code, host: false, seats: new Set(), send: gather };
    const messages = new Limiter(MESSAGES_AT_ONCE, MESSAGES_PER_SECOND);
    let forgeries = 0;
    const forged = () => {
      if (++forgeries >= FORGERIES) socket.close(POLICY, "Bad signatures");
    };
    this.#sockets.set(socket, true);
    this.#perAddress.set(address, others + 1);
    this.hub.join(listener);
    send({ t: "party", party: this.parties.view(code, false) });

    socket.on("pong", () => this.#sockets.set(socket, true));
    socket.on("close", () => {
      this.#sockets.delete(socket);
      this.#gathering.delete(line);
      const left = (this.#perAddress.get(address) ?? 1) - 1;
      if (left > 0) this.#perAddress.set(address, left);
      else this.#perAddress.delete(address);
      this.hub.leave(listener);
    });
    const take = (message: ClientMessage) => {
      if (message.t === "host") {
        // Once is enough. The answer is the whole party, which is a lot to ask for again and again.
        if (listener.host || !this.store.isHost(code, sha256(message.token))) return;
        listener.host = true;
        send({ t: "party", party: this.parties.view(code, true) });
        this.hub.tellWhoIsHere(code);
      } else if (message.t === "seat") {
        const { seats } = listener;
        if (seats.size >= SEATS || message.signature === undefined) return;
        const guest = this.parties.guestSigning(code, message.channel, message.signature);
        if (guest === null) return forged();
        if (seats.has(guest)) return;
        seats.add(guest);
        const known = this.store.guest(guest);
        if (known) {
          const { channel, accepted, signature } = known;
          send({ t: "seated", channel, total: String(accepted), signature });
        }
        this.hub.tellWhoIsHere(code);
      } else if (this.#spray(code, message, send) === "signature") {
        forged();
      }
    };
    socket.on("message", (raw) => {
      // Whatever else a visitor sent before the goodbye reached them is ignored.
      if (socket.readyState !== socket.OPEN) return;
      if (!messages.take("")) {
        socket.close(POLICY, "Too many messages");
        return;
      }
      if (!this.allowances.take("message", address)) {
        socket.close(TRY_LATER, "Too many messages");
        return;
      }
      const message = parse(String(raw));
      if (!message) {
        socket.close(POLICY, "Bad message");
        return;
      }
      try {
        take(message);
      } catch (error) {
        // A full disk, for example. The phone gets no answer, so it keeps the note and tries again.
        log("couldn't take a message", { code, error: messageOf(error) });
        socket.close(BROKEN, "Try again");
      }
    });
  }

  /** Says goodbye to every browser, and doesn't wait long for the ones that don't answer. */
  close() {
    clearInterval(this.#beat);
    for (const socket of this.#sockets.keys()) socket.close(1012, "Restarting");
    setTimeout(() => {
      for (const socket of this.#sockets.keys()) socket.terminate();
    }, GOODBYE_MS).unref();
  }

  #spray(
    code: string,
    { channel, note, total, signature }: Extract<ClientMessage, { t: "spray" }>,
    send: (message: ServerMessage) => void,
  ): Refusal | null {
    const guest = this.store.guestByChannel(channel);
    if (guest?.code !== code) {
      send({ t: "refused", channel, total, reason: "unknown", accepted: "0" });
      return "unknown";
    }
    const result = this.parties.spray({ channel, note, total: BigInt(total), signature });
    if (result.ok) {
      send({ t: "ack", channel, total });
      return null;
    }
    const accepted = String(result.accepted);
    send({ t: "refused", channel, total, reason: result.reason, accepted });
    return result.reason;
  }

  #gather(line: Duplex) {
    if (this.#gathering.has(line)) return;
    if (this.#gathering.size === 0) setTimeout(() => this.#letGo(), GATHER_MS);
    this.#gathering.add(line);
    line.cork();
  }

  #letGo() {
    const lines = [...this.#gathering];
    this.#gathering.clear();
    for (const line of lines) line.uncork();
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
  if (channel?.length !== 56) return null;
  if (fields.get("t") === "seat" && !fields.has("signature")) return { t: "seat", channel };
  if (signature?.length !== 128 || !HEX.test(signature)) return null;
  if (fields.get("t") === "seat") return { t: "seat", channel, signature };
  const note = NOTES.find((value) => value === fields.get("note"));
  if (fields.get("t") !== "spray" || note === undefined || !total || !UNITS.test(total)) {
    return null;
  }
  return { t: "spray", channel, note, total, signature };
}

/** Browsers always say where a page came from. Anything else isn't our app. */
export function checkOrigin(request: IncomingMessage, allowed: string[]): void {
  if (!allowed.includes(request.headers.origin ?? "")) throw new Refused("origin");
}
