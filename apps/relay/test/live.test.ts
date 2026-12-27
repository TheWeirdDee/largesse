import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { dollars } from "@largesse/core";
import type { ServerMessage } from "@largesse/core/wire";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { WebSocket } from "ws";
import { Allowances } from "../src/limits.js";
import { Live, MAX_UNSENT, MESSAGES_AT_ONCE } from "../src/live.js";
import { newGuest, newParty, open } from "./setup.js";

/** The server's end of a connection, with a network under it that can be made to stop. */
class Screen extends EventEmitter {
  readonly OPEN = WebSocket.OPEN;
  readyState: number = WebSocket.OPEN;
  bufferedAmount = 0;
  stuck = false;
  closed: [code: number, reason: string] | null = null;
  terminated = false;
  readonly heard: ServerMessage[] = [];
  readonly line = new PassThrough();

  send(text: string) {
    if (this.stuck) this.bufferedAmount += text.length;
    this.heard.push(JSON.parse(text));
  }
  ping() {
    if (!this.stuck) this.emit("pong");
  }
  close(code: number, reason: string) {
    this.closed ??= [code, reason];
    this.readyState = WebSocket.CLOSING;
  }
  terminate() {
    this.terminated = true;
    this.readyState = WebSocket.CLOSED;
    this.emit("close");
  }
  count(t: ServerMessage["t"]) {
    return this.heard.filter((message) => message.t === t).length;
  }
}

async function hall(most?: { sockets: number; perAddress: number }) {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const relay = open();
  const code = await newParty(relay);
  const live = new Live(relay.store, relay.parties, relay.hub, new Allowances(), most);
  onTestFinished(() => live.close());
  const enter = (address = "a") => {
    const screen = new Screen();
    // Only what the server uses of a socket is here.
    live.connect(screen as unknown as WebSocket, screen.line, code, address);
    return screen;
  };
  return { relay, code, live, enter };
}

describe("a screen that stops reading", () => {
  it("is cut off when too much is waiting for it, and nobody else notices", async () => {
    const { relay, code, enter } = await hall();
    const ada = await newGuest(relay, code);
    const [slow, fine] = [enter(), enter()];
    slow.stuck = true;
    // Every step of a settlement sends the whole party again.
    let sent = 0;
    while (!slow.terminated && sent < 10_000) {
      relay.parties.tellParty(code);
      sent++;
    }
    expect(slow.terminated).toBe(true);
    const longest = JSON.stringify(slow.heard.at(-1)).length;
    expect(slow.bufferedAmount).toBeLessThanOrEqual(MAX_UNSENT + longest);
    ada.spray(relay, 5);
    expect(fine.count("party")).toBe(sent + 1);
    expect(fine.count("spray")).toBe(1);
    expect(slow.count("spray")).toBe(0);
    expect(relay.hub.watching).toBe(1);
  });

  it("is cut off after two beats without an answer", async () => {
    const { enter } = await hall();
    const [gone, here] = [enter(), enter()];
    gone.stuck = true;
    vi.advanceTimersByTime(15_000);
    expect(gone.terminated).toBe(false);
    vi.advanceTimersByTime(15_000);
    expect([gone.terminated, here.terminated]).toEqual([true, false]);
  });
});

describe("the number of connections", () => {
  it("has an end for one address and for everybody, and places come free again", async () => {
    const { enter, relay } = await hall({ sockets: 3, perAddress: 2 });
    const [first, second, third] = [enter("a"), enter("a"), enter("a")];
    expect([first.closed, second.closed]).toEqual([null, null]);
    expect(third.closed).toEqual([1013, "Too many connections"]);
    expect(enter("b").closed).toBeNull();
    expect(enter("c").closed).toEqual([1013, "Too many connections"]);
    expect(relay.hub.watching).toBe(3);
    first.terminate();
    expect(enter("a").closed).toBeNull();
  });
});

describe("messages", () => {
  it("have an end for one address too, however many connections it spreads them over", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
    onTestFinished(() => clock.mockRestore());
    const { enter } = await hall();
    const say = JSON.stringify({ t: "host", token: "b".repeat(64) });
    const screens = Array.from({ length: 20 }, () => enter("stranger"));
    for (const screen of screens) {
      for (let i = 0; i < MESSAGES_AT_ONCE; i++) screen.emit("message", say);
    }
    const cut = screens.filter(({ closed }) => closed !== null);
    expect(cut).toHaveLength(5);
    expect(cut[0]?.closed).toEqual([1013, "Too many messages"]);
    const guest = enter("somebody else");
    guest.emit("message", say);
    expect(guest.closed).toBeNull();
  });

  it("are ignored once the goodbye is on its way", async () => {
    const { relay, code, enter } = await hall();
    const ada = await newGuest(relay, code);
    const screen = enter();
    screen.emit("message", "nonsense");
    expect(screen.closed).toEqual([1008, "Bad message"]);
    const flick = ada.note(5);
    screen.emit("message", JSON.stringify({ t: "spray", ...flick, total: String(flick.total) }));
    expect(relay.store.guest(ada.id)?.accepted).toBe(0n);
  });

  it("leave together, and an answer never waits or overtakes", async () => {
    const { relay, code, enter } = await hall();
    const ada = await newGuest(relay, code);
    const [phone, screen] = [enter(), enter()];
    const flick = ada.note(5);
    phone.emit("message", JSON.stringify({ t: "spray", ...flick, total: String(flick.total) }));
    expect(phone.heard.map(({ t }) => t)).toEqual(["party", "spray", "ack"]);
    expect(phone.heard.at(-1)).toMatchObject({ total: String(dollars(5n)) });
    expect([phone.line.writableCorked, screen.line.writableCorked]).toEqual([0, 1]);
    await vi.waitFor(() => expect(screen.line.writableCorked).toBe(0));
  });
});
