import type { ServerMessage, WireGuest, WireParty } from "@largesse/core/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Room, type SocketLike } from "./room";

const guest: WireGuest = {
  id: "ada",
  name: "Ada",
  place: null,
  hidden: false,
  channel: "C",
  deposit: "1000000000",
  sprayed: "0",
  state: "open",
  paid: null,
  returned: null,
  remaining: null,
  openHash: null,
  settlementHash: null,
};
const note = (seq: number, total: string) =>
  ({ seq, guest: "ada", note: 5, total, at: seq }) as const;
const party = (change: Partial<WireParty> = {}): WireParty => ({
  code: "BKT4WX",
  name: "Mama turns 60",
  celebrantName: "Mama",
  celebrantAddress: "G",
  hostName: "Kemi",
  date: null,
  demo: false,
  status: "open",
  contract: "C",
  createHash: null,
  guests: [guest],
  recent: [],
  settlement: null,
  ...change,
});

class FakeSocket implements SocketLike {
  readyState: SocketLike["readyState"] = 0;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  sent: string[] = [];
  send(text: string) {
    this.sent.push(text);
  }
  close() {
    this.readyState = 3;
  }
  rise() {
    this.readyState = 1;
    this.onopen?.call(this as unknown as WebSocket, new Event("open"));
  }
  say(message: ServerMessage) {
    const event = new MessageEvent("message", { data: JSON.stringify(message) });
    this.onmessage?.call(this as unknown as WebSocket, event);
  }
  drop(code = 1006) {
    this.readyState = 3;
    const event = Object.assign(new Event("close"), { code, reason: "", wasClean: false });
    this.onclose?.call(this as unknown as WebSocket, event);
  }
}

function setup(token: string | null = null) {
  const sockets: FakeSocket[] = [];
  const room = new Room("ws://relay", token, () => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket;
  });
  const last = () => {
    const socket = sockets.at(-1);
    if (!socket) throw new Error("No socket");
    return socket;
  };
  const arrive = (change?: Partial<WireParty>) => {
    last().rise();
    last().say({ t: "party", party: party(change) });
  };
  return { room, sockets, last, arrive };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("a room", () => {
  it("keeps the last picture while it reconnects", () => {
    const { room, sockets, last, arrive } = setup();
    arrive();
    last().drop();
    expect(room.getState()).toMatchObject({ kind: "ready", connected: false });
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    arrive();
    expect(room.getState()).toMatchObject({ kind: "ready", connected: true });
  });

  it("remembers whose phones are connected when the party is sent again", () => {
    const { room, last, arrive } = setup("a".repeat(64));
    arrive();
    last().say({ t: "here", guests: ["ada"] });
    last().say({ t: "party", party: party({ status: "paused" }) });
    expect(room.getState()).toMatchObject({ party: { status: "paused", here: ["ada"] } });
  });

  it("notices a connection that went quiet without closing", () => {
    const { room, sockets, last, arrive } = setup();
    arrive();
    vi.advanceTimersByTime(30_000);
    last().say({ t: "beat" });
    vi.advanceTimersByTime(30_000);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(10_000);
    expect(sockets).toHaveLength(2);
    expect(room.getState()).toMatchObject({ connected: false });
  });

  it("replays the notes it missed, once and in order", () => {
    const { room, last, arrive } = setup();
    const seen: number[] = [];
    room.onSpray(({ seq }) => seen.push(seq));
    arrive({ recent: [note(3, "15")] });
    expect(seen).toEqual([]);
    last().say({ t: "spray", spray: note(4, "20") });
    last().drop();
    vi.advanceTimersByTime(1000);
    arrive({ recent: [note(6, "30"), note(5, "25"), note(4, "20"), note(3, "15")] });
    expect(seen).toEqual([4, 5, 6]);
  });

  it("adds a note to its guest's total", () => {
    const { room, last, arrive } = setup();
    arrive();
    last().say({ t: "spray", spray: note(1, "50000000") });
    const state = room.getState();
    if (state.kind !== "ready") throw new Error("Not ready");
    expect(state.party.guests[0]?.sprayed).toBe(50_000_000n);
  });

  it("says a party doesn't exist, and stops asking", () => {
    const { room, sockets, last } = setup();
    last().rise();
    last().drop(4404);
    vi.advanceTimersByTime(60_000);
    expect(room.getState()).toEqual({ kind: "missing" });
    expect(sockets).toHaveLength(1);
  });

  it("gives up on a line that never opens, and tries another", () => {
    const { room, sockets, arrive } = setup();
    vi.advanceTimersByTime(8000);
    expect(sockets[0]?.readyState).toBe(3);
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    arrive();
    expect(room.getState()).toMatchObject({ kind: "ready", connected: true });
  });

  it("says the server can't be reached, and keeps trying", () => {
    const { room, last, arrive } = setup();
    last().drop();
    vi.advanceTimersByTime(1000);
    last().drop();
    expect(room.getState()).toEqual({ kind: "loading" });
    vi.advanceTimersByTime(2000);
    last().drop();
    expect(room.getState()).toEqual({ kind: "unreachable" });
    vi.advanceTimersByTime(5000);
    arrive();
    expect(room.getState()).toMatchObject({ kind: "ready" });
  });

  it("proves it is the host on every connection", () => {
    const { last } = setup("secret");
    last().rise();
    last().drop();
    vi.advanceTimersByTime(1000);
    last().rise();
    expect(last().sent).toEqual([JSON.stringify({ t: "host", token: "secret" })]);
  });
});
