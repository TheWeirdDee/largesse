import { once } from "node:events";
import { connect } from "node:net";
import { dollars, hexToBytes } from "@largesse/core";
import { verifyCommitment } from "@largesse/core/verify";
import {
  type AllowancesReply,
  type ClientMessage,
  MAX_GUESTS,
  type ServerMessage,
  type SignedTotals,
  type WireParty,
} from "@largesse/core/wire";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { WebSocket } from "ws";
import { BUDGETS_PER_DEMO } from "../src/demo.js";
import { ALLOWED } from "../src/limits.js";
import { MESSAGES_AT_ONCE } from "../src/live.js";
import { startRelay } from "../src/server.js";
import { CHANNEL_WASM, FakeChain, newContract, PASSPHRASE, TOKEN } from "./fake-chain.js";
import { CELEBRANT, Phone, temporaryDatabase } from "./setup.js";

const ORIGIN = "https://app.test";
const TOKEN_A = "a".repeat(64);
const [SPENDS_AT_ONCE] = ALLOWED.spend;
const tokenOf = (i: number) => String(i).padStart(64, "0");

interface Reply {
  code: string;
  id: string;
  channel: string;
  error?: string;
}

async function relay(addressHeader: string | null = null) {
  const chain = new FakeChain();
  chain.holders.set(CELEBRANT, 0n);
  const running = await startRelay({
    port: 0,
    databasePath: temporaryDatabase(),
    allowedOrigins: [ORIGIN],
    addressHeader,
    chain,
    network: {
      passphrase: PASSPHRASE,
      rpcUrl: "https://rpc.test",
      token: TOKEN,
      assetCode: "USD",
      assetIssuer: Keypair.random().publicKey(),
      channelWasm: CHANNEL_WASM,
      testCelebrant: CELEBRANT,
    },
  });
  let stopped = false;
  const stop = async () => {
    if (!stopped) await running.stop();
    stopped = true;
  };
  onTestFinished(stop);
  const base = `http://127.0.0.1:${running.port}`;
  const post = async (path: string, body: unknown, token?: string, from?: string) => {
    const response = await fetch(base + path, {
      method: "POST",
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(from ? { "x-real-ip": from } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    const reply: { status: number; body: Reply; retryAfter?: number } = {
      status: response.status,
      body: JSON.parse(await response.text()),
    };
    const wait = response.headers.get("retry-after");
    if (wait !== null) reply.retryAfter = Number(wait);
    return reply;
  };
  return { ...running, stop, chain, base, post };
}

const PARTY = {
  name: "Mama turns 60",
  celebrantName: "Mama",
  celebrantAddress: CELEBRANT,
  hostName: "Kemi",
  date: null,
  token: TOKEN_A,
};

/** A browser tab connected to one party. */
async function tab(base: string, code: string, origin = ORIGIN) {
  const socket = new WebSocket(`${base.replace("http", "ws")}/parties/${code}/live`, { origin });
  const messages: ServerMessage[] = [];
  const waiting: (() => void)[] = [];
  socket.on("message", (raw) => {
    messages.push(JSON.parse(String(raw)));
    for (const check of [...waiting]) check();
  });
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  onTestFinished(() => socket.terminate());
  return {
    messages,
    say: (message: ClientMessage) => socket.send(JSON.stringify(message)),
    sayRaw: (text: string) => socket.send(text),
    leave: () => socket.close(),
    /** The phone is in a tunnel: nothing it is sent gets an answer. */
    freeze: () => socket.pause(),
    drop: () => socket.terminate(),
    closed: () => new Promise<number>((resolve) => socket.once("close", resolve)),
    hear: <T extends ServerMessage["t"]>(t: T, where: (m: ServerMessage) => boolean = () => true) =>
      new Promise<Extract<ServerMessage, { t: T }>>((resolve) => {
        const check = () => {
          const found = messages.find(
            (message): message is Extract<ServerMessage, { t: T }> =>
              message.t === t && where(message),
          );
          if (!found) return;
          waiting.splice(waiting.indexOf(check), 1);
          resolve(found);
        };
        waiting.push(check);
        check();
      }),
  };
}

const flickOf = (phone: Phone, note: 1 | 5 | 20 | 100): ClientMessage => {
  const flick = phone.note(note);
  return { ...flick, t: "spray", total: String(flick.total) };
};

async function joined(server: Awaited<ReturnType<typeof relay>>, code: string) {
  const phone = new Phone();
  const budget = await server.post(`/parties/${code}/demo-budget`, {
    commitmentKey: phone.commitmentKey,
  });
  phone.channel = budget.body.channel;
  const guest = { channel: phone.channel, name: "Ada", place: "Houston", openHash: null };
  const reply = await server.post(`/parties/${code}/guests`, {
    ...guest,
    signature: phone.sign(0n),
  });
  phone.id = reply.body.id;
  return phone;
}

describe("a whole demo party over the network", () => {
  it("carries a note from one device to another and settles", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    const [hall, guest] = [await tab(server.base, code), await tab(server.base, code)];
    guest.say(flickOf(phone, 20));
    await guest.hear("ack", (m) => m.t === "ack" && m.total === String(dollars(20n)));
    const { spray } = await hall.hear("spray");
    expect(spray).toMatchObject({ guest: phone.id, note: 20, total: String(dollars(20n)) });

    expect((await server.post(`/parties/${code}`, { do: "end" })).status).toBe(403);
    expect((await server.post(`/parties/${code}`, { do: "end" }, TOKEN_A)).status).toBe(200);
    const done = await hall.hear("party", (m) => m.t === "party" && m.party.status === "settled");
    expect(done.party.guests[0]).toMatchObject({
      paid: String(dollars(20n)),
      returned: String(dollars(180n)),
    });
  });

  it("won't put our money into anyone else's party", async () => {
    const server = await relay();
    const { code } = (await server.post("/parties", PARTY)).body;
    const reply = await server.post(`/parties/${code}/demo-budget`, {
      commitmentKey: "a".repeat(64),
    });
    expect(reply).toEqual({ status: 400, body: { error: "budget" } });
  });
});

describe("signed totals", () => {
  const ask = async (base: string, code: string, token?: string) => {
    const response = await fetch(`${base}/parties/${code}/totals`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    return { status: response.status, body: JSON.parse(await response.text()) };
  };

  it("give the host every guest's last signature, and nobody else", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    await joined(server, code);
    const page = await tab(server.base, code);
    page.say(flickOf(phone, 20));
    phone.total = dollars(20n);
    page.say(flickOf(phone, 5));
    const total = dollars(25n);
    await page.hear("ack", (m) => m.t === "ack" && m.total === String(total));

    expect((await ask(server.base, code)).status).toBe(403);
    expect((await ask(server.base, code, "b".repeat(64))).status).toBe(403);
    const { status, body }: { status: number; body: SignedTotals } = await ask(
      server.base,
      code,
      TOKEN_A,
    );
    expect(status).toBe(200);
    expect(body).toMatchObject({ network: PASSPHRASE, token: TOKEN });
    // The second guest hasn't sprayed, so there is nothing to collect from them.
    expect(body.totals.map(({ channel, amount }) => [channel, amount])).toEqual([
      [phone.channel, String(total)],
    ]);
    const signature = hexToBytes(body.totals[0]?.signature ?? "");
    const signed = (amount: bigint) =>
      verifyCommitment(phone.commitmentKey, PASSPHRASE, phone.channel, amount, signature);
    expect(signed(total)).toBe(true);
    expect(signed(total + 1n)).toBe(false);
  });
});

describe("what only a host may do", () => {
  const TOKEN_B = "b".repeat(64);
  const orders = ["pause", "resume", "end", "retry"].map((order) => ["", { do: order }] as const);

  it.each<[string, (code: string) => string | null]>([
    ["nothing", () => null],
    ["a token nobody has", () => "c".repeat(64)],
    ["the host's token of another party", () => TOKEN_B],
    ["the party's own code", (code) => code],
    ["a token that is cut short", () => TOKEN_A.slice(1)],
  ])("can't be done with %s", async (_, credential) => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    await server.post("/demo", { token: TOKEN_B });
    const ada = await joined(server, code);
    const before = server.store.party(code);
    const shown = credential(code) ?? undefined;
    const hide = [`/guests/${ada.id}`, { hidden: true }] as const;
    for (const [path, body] of [...orders, hide]) {
      const reply = await server.post(`/parties/${code}${path}`, body, shown);
      expect(reply).toEqual({ status: 403, body: { error: "host" } });
    }
    const totals = await fetch(`${server.base}/parties/${code}/totals`, {
      headers: shown ? { authorization: `Bearer ${shown}` } : {},
    });
    expect(totals.status).toBe(403);
    expect(server.store.party(code)).toEqual(before);
    expect(server.store.guest(ada.id)?.hidden).toBe(false);
  });

  it("reaches no further than their own party", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const other = (await server.post("/demo", { token: TOKEN_B })).body.code;
    const ada = await joined(server, code);
    const hide = { hidden: true };
    expect((await server.post(`/parties/${other}/guests/${ada.id}`, hide, TOKEN_B)).status).toBe(
      404,
    );
    expect(server.store.guest(ada.id)?.hidden).toBe(false);
  });

  it("doesn't include changing who gets the money", async () => {
    const server = await relay();
    const { code } = (await server.post("/parties", PARTY)).body;
    const elsewhere = Keypair.random().publicKey();
    server.chain.holders.set(elsewhere, 0n);
    const again = await server.post("/parties", { ...PARTY, celebrantAddress: elsewhere });
    expect(again.body.code).toBe(code);
    expect(server.store.party(code)?.celebrant).toBe(CELEBRANT);
    const change = { do: "celebrant", celebrantAddress: elsewhere };
    expect((await server.post(`/parties/${code}`, change, TOKEN_A)).status).toBe(400);
    expect(server.store.party(code)?.celebrant).toBe(CELEBRANT);
  });
});

describe("demo budgets", () => {
  it("count from the moment they're asked for, whether or not a guest joins", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const ask = (key: number) =>
      server.post(`/parties/${code}/demo-budget`, {
        commitmentKey: key.toString(16).padStart(64, "0"),
      });
    for (let i = 0; i < BUDGETS_PER_DEMO; i++) expect((await ask(i)).status).toBe(201);
    expect(await ask(99)).toEqual({ status: 409, body: { error: "full" } });
    // The same phone asking again after a lost reply isn't a new budget.
    expect((await ask(0)).status).toBe(201);
  });
});

const totalOf = async (server: Awaited<ReturnType<typeof relay>>, code: string, id: string) => {
  const party: WireParty = JSON.parse(await (await fetch(`${server.base}/parties/${code}`)).text());
  return party.guests.find((guest) => guest.id === id)?.sprayed;
};
const acked = (total: bigint) => (message: ServerMessage) =>
  message.t === "ack" && message.total === String(total);

describe("a line that comes and goes", () => {
  it("counts one note when two tabs of the same guest throw at once", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const ada = await joined(server, code);
    const [one, two] = [await tab(server.base, code), await tab(server.base, code)];
    one.say(flickOf(ada, 5));
    await one.hear("ack", acked(dollars(5n)));
    // This tab hasn't heard of the first note, so its total doesn't follow.
    two.say(flickOf(ada, 20));
    const refused = await two.hear("refused");
    expect(refused).toMatchObject({ reason: "base", accepted: String(dollars(5n)) });
    ada.total = dollars(5n);
    two.say(flickOf(ada, 20));
    await two.hear("ack", acked(dollars(25n)));
    expect(await totalOf(server, code, ada.id)).toBe(String(dollars(25n)));
  });

  it("counts a note once when the answer to it never arrived", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const ada = await joined(server, code);
    const [hall, phone] = [await tab(server.base, code), await tab(server.base, code)];
    const flick = flickOf(ada, 20);
    phone.freeze();
    phone.say(flick);
    await hall.hear("spray");
    phone.drop();
    const again = await tab(server.base, code);
    // It is in the total the phone sees on coming back, and handing it in again changes nothing.
    expect(again.messages[0]).toMatchObject({
      party: { guests: [{ sprayed: String(dollars(20n)) }] },
    });
    again.say(flick);
    await again.hear("ack", acked(dollars(20n)));
    expect(hall.messages.filter(({ t }) => t === "spray")).toHaveLength(1);
    expect(await totalOf(server, code, ada.id)).toBe(String(dollars(20n)));
  });

  it("never takes a note after the end, and settles what was accepted before", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const ada = await joined(server, code);
    const [hall, phone] = [await tab(server.base, code), await tab(server.base, code)];
    phone.say(flickOf(ada, 20));
    await phone.hear("ack");
    phone.drop();
    // Signed while the phone was offline. The host ends the party in the meantime.
    ada.total = dollars(20n);
    const late = flickOf(ada, 100);
    await server.post(`/parties/${code}`, { do: "end" }, TOKEN_A);
    const back = await tab(server.base, code);
    back.say(late);
    expect(await back.hear("refused")).toMatchObject({
      reason: "over",
      accepted: String(dollars(20n)),
    });
    const settled = (m: ServerMessage) => m.t === "party" && m.party.status === "settled";
    const { party } = await hall.hear("party", settled);
    expect(party.guests[0]).toMatchObject({
      paid: String(dollars(20n)),
      returned: String(dollars(180n)),
    });
    expect(hall.messages.filter(({ t }) => t === "spray")).toHaveLength(1);
  });

  it("settles once, however often the host asks, and pays nobody twice", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const ada = await joined(server, code);
    const page = await tab(server.base, code);
    page.say(flickOf(ada, 20));
    await page.hear("ack");
    const ask = (order: "end" | "retry") => server.post(`/parties/${code}`, { do: order }, TOKEN_A);
    await Promise.all([ask("end"), ask("end"), ask("retry")]);
    const settled = (m: ServerMessage) => m.t === "party" && m.party.status === "settled";
    const { party } = await page.hear("party", settled);
    const funder = server.chain.ledger.get(ada.channel)?.funder ?? "";
    const books = () => ({
      sent: server.chain.sent.length,
      received: server.chain.received.get(party.contract),
      budget: server.chain.ledger.get(ada.channel),
      funder: server.chain.holders.get(funder),
    });
    const before = structuredClone(books());
    expect(before).toMatchObject({ sent: 1, received: dollars(20n) });
    expect((await ask("end")).status).toBe(200);
    expect((await ask("retry")).status).toBe(200);
    await server.settler.idle();
    await server.sweep();
    await server.settler.idle();
    expect(books()).toEqual(before);
  });
});

/** Limits refill with time, so on a slow machine a script could go on without ever meeting one. */
function stopTheClock() {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  onTestFinished(() => clock.mockRestore());
}

describe("the live connection", () => {
  it("only opens for pages of ours", async () => {
    const server = await relay();
    const { code } = (await server.post("/parties", PARTY)).body;
    await expect(tab(server.base, code, "https://elsewhere.test")).rejects.toThrow("403");
  });

  it("outlives a visitor who is turned away and hangs up rudely", async () => {
    const server = await relay();
    await Promise.all(
      Array.from({ length: 20 }, async () => {
        const visitor = connect(server.port, "127.0.0.1");
        visitor.on("error", () => {});
        visitor.write(
          [
            "GET /parties/ABCDEF/live HTTP/1.1",
            "Host: relay.test",
            "Connection: Upgrade",
            "Upgrade: websocket",
            "Sec-WebSocket-Version: 13",
            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
            "Origin: https://elsewhere.test\r\n\r\n",
          ].join("\r\n"),
        );
        await once(visitor, "data");
        visitor.resetAndDestroy();
        await once(visitor, "close");
      }),
    );
    expect((await fetch(`${server.base}/health`)).status).toBe(200);
  });

  it.each(["hello", "[]", '{"t":"spray"}', '{"t":"spray","note":3}', "null"])(
    "hangs up on %s",
    async (text) => {
      const server = await relay();
      const { code } = (await server.post("/parties", PARTY)).body;
      const page = await tab(server.base, code);
      const closed = page.closed();
      page.sayRaw(text);
      expect(await closed).toBe(1008);
    },
  );

  it("hangs up on a script that floods it", async () => {
    stopTheClock();
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const page = await tab(server.base, code);
    const closed = page.closed();
    for (let i = 0; i < MESSAGES_AT_ONCE + 1; i++) page.say({ t: "host", token: "b".repeat(64) });
    expect(await closed).toBe(1008);
  });

  it("takes notes only for budgets of the party it is connected to", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const other = (await server.post("/demo", { token: "b".repeat(64) })).body.code;
    const phone = await joined(server, code);
    const page = await tab(server.base, other);
    page.say(flickOf(phone, 5));
    expect(await page.hear("refused")).toMatchObject({ reason: "unknown", accepted: "0" });
  });

  it("shows hidden names only to a screen that proves it is the host's", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    const [host, hall] = [await tab(server.base, code), await tab(server.base, code)];
    host.say({ t: "host", token: TOKEN_A });
    hall.say({ t: "host", token: "b".repeat(64) });
    await host.hear("party", () => host.messages.length > 1);
    await server.post(`/parties/${code}/guests/${phone.id}`, { hidden: true }, TOKEN_A);
    expect((await host.hear("guest")).guest).toMatchObject({ name: "Ada", hidden: true });
    expect((await hall.hear("guest")).guest).toMatchObject({ name: null, place: null });
  });

  it("tells the host, and only the host, whose phones are connected", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    const [host, hall] = [await tab(server.base, code), await tab(server.base, code)];
    host.say({ t: "host", token: TOKEN_A });
    expect(await host.hear("here")).toEqual({ t: "here", guests: [] });
    const page = await tab(server.base, code);
    const stranger = await tab(server.base, code);
    stranger.say({ t: "seat", channel: phone.channel });
    const pretender = Object.assign(new Phone(), { channel: phone.channel });
    stranger.say({ t: "seat", channel: phone.channel, signature: pretender.sign(0n) });
    stranger.say({ t: "seat", channel: phone.channel, signature: phone.sign(dollars(5n)) });
    page.say({ t: "seat", channel: phone.channel, signature: phone.sign(0n) });
    const seen = await host.hear("here", (m) => m.t === "here" && m.guests.length > 0);
    expect(seen.guests).toEqual([phone.id]);
    host.messages.length = 0;
    // Only the real one was counted, so nobody is left when it goes.
    page.leave();
    expect(await host.hear("here")).toEqual({ t: "here", guests: [] });
    expect(hall.messages.some(({ t }) => t === "here")).toBe(false);
  });

  it("shows a phone its own signature on the last total, and shows it to nobody else", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    const [page, stranger] = [await tab(server.base, code), await tab(server.base, code)];
    const signature = phone.sign(dollars(5n));
    page.say({
      t: "spray",
      channel: phone.channel,
      note: 5,
      total: String(dollars(5n)),
      signature,
    });
    await page.hear("ack");
    page.say({ t: "seat", channel: phone.channel, signature: phone.sign(0n) });
    expect(await page.hear("seated")).toEqual({
      t: "seated",
      channel: phone.channel,
      total: String(dollars(5n)),
      signature,
    });
    const pretender = Object.assign(new Phone(), { channel: phone.channel });
    stranger.say({ t: "seat", channel: phone.channel, signature: pretender.sign(0n) });
    stranger.say({ t: "host", token: TOKEN_A });
    await stranger.hear("here");
    expect(stranger.messages.some(({ t }) => t === "seated")).toBe(false);
  });

  it("stops even while a phone that lost its connection never says goodbye", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const page = await tab(server.base, code);
    page.freeze();
    await expect(server.stop()).resolves.toBeUndefined();
  });

  it("doesn't let forged notes use up a guest's allowance", async () => {
    stopTheClock();
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const ada = await joined(server, code);
    const [stranger, page] = [await tab(server.base, code), await tab(server.base, code)];
    // Anybody with the party's code can see her budget. Only she has its key.
    const forged = { ...flickOf(ada, 1), signature: "ab".repeat(64) };
    for (let i = 0; i < 40; i++) stranger.say(forged);
    await stranger.closed();
    page.say(flickOf(ada, 1));
    const answer = await Promise.race([page.hear("ack"), page.hear("refused")]);
    expect(answer).toMatchObject({ t: "ack", total: String(dollars(1n)) });
  });

  it("says nothing about a note it couldn't write down, and goes on", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const ada = await joined(server, code);
    const [hall, page] = [await tab(server.base, code), await tab(server.base, code)];
    const disk = vi.spyOn(server.store, "addSpray").mockImplementationOnce(() => {
      throw new Error("database or disk is full");
    });
    const closed = page.closed();
    page.say(flickOf(ada, 5));
    expect(await closed).toBe(1011);
    expect(disk).toHaveBeenCalledOnce();
    expect(page.messages.map(({ t }) => t)).toEqual(["party"]);

    // The phone still has the note, connects again and hands it in.
    const again = await tab(server.base, code);
    again.say(flickOf(ada, 5));
    await again.hear("ack");
    expect((await hall.hear("spray")).spray).toMatchObject({ note: 5, total: String(dollars(5n)) });
    expect(hall.messages.filter(({ t }) => t === "spray")).toHaveLength(1);
  });

  it("slows a script down without losing its place", async () => {
    stopTheClock();
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    const page = await tab(server.base, code);
    for (let i = 0; i < 31; i++) {
      page.say(flickOf(phone, 1));
      phone.total += dollars(1n);
    }
    const refused = await page.hear("refused", (m) => m.t === "refused" && m.reason === "slow");
    expect(refused.total).toBe(String(dollars(31n)));
    expect(refused.accepted).toBe(String(dollars(30n)));
  });
});

describe("bad requests", () => {
  it.each([
    ["an empty name", { name: "  " }, "input"],
    ["a very long name", { name: "x".repeat(41) }, "input"],
    ["a number for a name", { name: 5 }, "input"],
    ["a bad address", { celebrantAddress: "GABC" }, "address"],
    ["a bad date", { date: "tomorrow" }, "input"],
    ["a short token", { token: "abc" }, "input"],
  ])("refuses a party with %s", async (_, change, error) => {
    const server = await relay();
    const reply = await server.post("/parties", { ...PARTY, ...change });
    expect(reply).toEqual({ status: 400, body: { error } });
  });

  it("are turned away before Stellar is asked anything", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const read = vi.spyOn(server.chain, "budgets");
    const good = {
      channel: newContract(),
      name: "Ada",
      place: null,
      openHash: null,
      signature: "a".repeat(128),
    };
    for (const change of [
      { channel: "C123" },
      { channel: CELEBRANT },
      { channel: null },
      { name: "" },
      { place: "x".repeat(31) },
      { openHash: "a".repeat(63) },
      { signature: "a".repeat(126) },
      { signature: "A".repeat(128) },
      { signature: 5 },
    ]) {
      const reply = await server.post(`/parties/${code}/guests`, { ...good, ...change });
      expect(reply, JSON.stringify(change)).toEqual({ status: 400, body: { error: "input" } });
    }
    for (const where of ["ZZZZZZ", "abc", "..%2f..", "a".repeat(500), "%00"]) {
      const reply = await server.post(`/parties/${where}/guests`, good);
      expect(reply, where).toEqual({ status: 404, body: { error: "missing" } });
    }
    const key = { commitmentKey: "a".repeat(62) };
    expect((await server.post(`/parties/${code}/demo-budget`, key)).status).toBe(400);
    expect((await server.post("/accounts/GABC/dollars", {})).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ["isn't JSON", () => "{"],
    ["is a list", () => "[]"],
    ["is nothing", () => "null"],
    ["is of an unknown kind", () => ({ t: "refund" })],
    ["throws a note we don't have", (note: object) => ({ ...note, note: 50 })],
    ["throws a note backwards", (note: object) => ({ ...note, note: -5 })],
    ["has a negative total", (note: object) => ({ ...note, total: "-50000000" })],
    ["has a total with a fraction", (note: object) => ({ ...note, total: "5.5" })],
    ["has a total no budget could hold", (note: object) => ({ ...note, total: "9".repeat(20) })],
    ["has a short signature", (note: object) => ({ ...note, signature: "ab" })],
    ["names no budget", (note: object) => ({ ...note, channel: "" })],
  ])("end the line when a message %s, and change nothing", async (_, change) => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    const [bad, good] = [await tab(server.base, code), await tab(server.base, code)];
    const closed = bad.closed();
    const message = change(flickOf(phone, 5));
    bad.sayRaw(typeof message === "string" ? message : JSON.stringify(message));
    expect(await closed).toBe(1008);
    expect(bad.messages.map(({ t }) => t)).toEqual(["party"]);
    good.say(flickOf(phone, 5));
    expect(await good.hear("ack")).toMatchObject({ total: "50000000" });
  });

  it("strips characters that could disguise a name", async () => {
    const server = await relay();
    const name = "Ma\u202Ema\u200B\n60";
    const { code } = (await server.post("/parties", { ...PARTY, name })).body;
    const party = JSON.parse(await (await fetch(`${server.base}/parties/${code}`)).text());
    expect(party.name).toBe("Ma ma 60");
  });

  it("refuses bodies that aren't JSON or are too large", async () => {
    const server = await relay();
    expect((await server.post("/parties", "{")).status).toBe(400);
    expect(
      (await fetch(`${server.base}/parties`, { method: "POST", body: "x".repeat(5000) })).status,
    ).toBe(413);
  });

  it("never sends the host's token or a guest's key back", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const phone = await joined(server, code);
    const text = await (await fetch(`${server.base}/parties/${code}`)).text();
    expect(text).not.toContain(TOKEN_A);
    expect(text).not.toContain(phone.commitmentKey);
    expect(text).not.toContain(phone.sign(0n));
  });
});

describe("a place for somebody who is about to pay", () => {
  it("is asked for, paid into and joined, and a stranger can't touch it", async () => {
    const server = await relay();
    const { code } = (await server.post("/parties", PARTY)).body;
    const phone = new Phone();
    const contract = server.store.party(code)?.contract ?? "";
    const budget = server.chain.addBudget(contract, phone.commitmentKey, dollars(50n));
    phone.channel = budget.channel;
    server.chain.ledger.delete(budget.channel);
    server.chain.holders.set(budget.funder, dollars(250n));
    const guest = { channel: budget.channel, name: "Ada", place: "Houston", openHash: null };
    const signature = phone.sign(0n);
    const wish = {
      ...guest,
      signature,
      commitmentKey: phone.commitmentKey,
      funder: budget.funder,
      deposit: String(dollars(50n)),
    };
    const places = `/parties/${code}/places`;
    const forged = new Phone();
    forged.channel = budget.channel;

    expect(await server.post(places, { ...wish, signature: forged.sign(0n) })).toMatchObject({
      status: 400,
      body: { error: "signature" },
    });
    expect((await server.post(places, wish)).status).toBe(201);
    expect(server.store.countTaken(code)).toBe(1);

    const its = `${places}/${budget.channel}`;
    for (const what of ["send", "release"]) {
      const reply = await server.post(its, { do: what, signature: forged.sign(0n) });
      expect(reply.body.error).toBe("signature");
    }
    expect((await server.post(its, { do: "take", signature })).status).toBe(400);
    expect((await server.post(its, { do: "send", signature })).status).toBe(200);

    // Another tab with the same wallet, while the first payment may be on its way.
    const second = new Phone();
    second.channel = newContract();
    const again = { ...wish, channel: second.channel, commitmentKey: second.commitmentKey };
    expect(await server.post(places, { ...again, signature: second.sign(0n) })).toMatchObject({
      status: 409,
      body: { error: "pending" },
    });

    server.chain.ledger.set(budget.channel, budget);
    expect((await server.post(`/parties/${code}/guests`, { ...guest, signature })).status).toBe(
      201,
    );
    expect(server.store.places()).toEqual([]);
    expect(server.store.countTaken(code)).toBe(1);
  });
});

describe("limits", () => {
  it("leave room for thirty people behind one address who open the demo together", async () => {
    stopTheClock();
    const server = await relay();
    const rooms = await Promise.all(
      Array.from({ length: SPENDS_AT_ONCE / 3 }, async (_, i) => {
        const { status, body } = await server.post("/demo", { token: tokenOf(i) });
        const phones = [await joined(server, body.code), await joined(server, body.code)];
        return { status, guests: phones.map(({ id }) => typeof id) };
      }),
    );
    for (const room of rooms) expect(room).toEqual({ status: 201, guests: ["string", "string"] });
    // The next one is told when to come back.
    expect(await server.post("/demo", { token: tokenOf(99) })).toEqual({
      status: 429,
      body: { error: "slow" },
      retryAfter: 10,
    });
  });

  it("give one party to a visitor who asks for the same one twice at once", async () => {
    const server = await relay();
    await vi.waitFor(() => expect(server.store.countSpares(0)).toBe(12));
    const taken = vi.spyOn(server.store, "takeSpare");
    const replies = await Promise.all(
      [1, 2, 3].map(() => server.post("/demo", { token: TOKEN_A })),
    );
    expect(new Set(replies.map(({ body }) => body.code)).size).toBe(1);
    expect(taken).toHaveBeenCalledOnce();
  });

  it("set up a wallet once, however often it asks, and again when Stellar failed", async () => {
    const server = await relay();
    const wallet = Keypair.random().publicKey();
    const ask = () => server.post(`/accounts/${wallet}/dollars`, {});
    server.chain.holders.set(wallet, 0n);
    const give = server.chain.giveDollars.bind(server.chain);
    let failures = 2;
    const gave = vi.spyOn(server.chain, "giveDollars").mockImplementation(async (...args) => {
      if (failures-- > 0) throw new Error("no answer");
      await give(...args);
    });
    expect((await ask()).status).toBe(502);
    expect((await ask()).status).toBe(502);
    const together = await Promise.all([ask(), ask(), ask()]);
    expect(together.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(gave).toHaveBeenCalledTimes(3);
    expect(server.chain.holders.get(wallet)).toBe(dollars(250n));
  });

  it("open an account once, top up one that ran dry, and never give a celebrant dollars", async () => {
    const server = await relay();
    const { chain } = server;
    const wallet = Keypair.random().publicKey();
    const ask = () => server.post(`/accounts/${wallet}/open`, {});
    const [created, topped, gave] = [
      vi.spyOn(chain, "createAccount"),
      vi.spyOn(chain, "giveLumens"),
      vi.spyOn(chain, "giveDollars"),
    ];
    chain.states.set(wallet, "missing");
    const together = await Promise.all([ask(), ask(), ask()]);
    for (const { body } of together) expect(body).toMatchObject({ state: "noTrustline" });
    expect((await ask()).body).toMatchObject({ state: "noTrustline", exists: true });
    expect(created).toHaveBeenCalledOnce();
    expect(topped).not.toHaveBeenCalled();

    chain.states.set(wallet, "poor");
    chain.lumens.set(wallet, 0n);
    expect((await ask()).body).toMatchObject({ state: "noTrustline", lumens: "40000000" });
    expect(topped).toHaveBeenCalledOnce();
    expect(gave).not.toHaveBeenCalled();
  });

  it("not say an account is ready before the ledger shows it", async () => {
    const server = await relay();
    const wallet = Keypair.random().publicKey();
    server.chain.holders.set(wallet, 0n);
    // A node that is a ledger behind the one that confirmed the payment.
    const now = server.chain.holder.bind(server.chain);
    const old = await now(wallet);
    let readings = 0;
    vi.spyOn(server.chain, "holder").mockImplementation(async (address) =>
      ++readings < 4 ? old : now(address),
    );
    const reply = await server.post(`/accounts/${wallet}/dollars`, {});
    expect(reply.body).toMatchObject({ dollars: String(dollars(250n)) });
    expect(readings).toBe(4);
  });

  it("not help the issuer's own account, or let it be the celebrant", async () => {
    const server = await relay();
    const issuer = Keypair.random().publicKey();
    server.chain.states.set(issuer, "issuer");
    const paid = vi.spyOn(server.store, "addGrant");
    for (const what of ["open", "dollars"]) {
      const { body } = await server.post(`/accounts/${issuer}/${what}`, {});
      expect(body).toMatchObject({ state: "issuer", dollars: null });
    }
    expect(paid).not.toHaveBeenCalled();
    const party = { ...PARTY, celebrantAddress: issuer, token: tokenOf(3) };
    expect(await server.post("/parties", party)).toMatchObject({
      status: 400,
      body: { error: "receive" },
    });
  });

  it("keep a way in for wallets when passkeys used up their share, and the other way round", async () => {
    const server = await relay();
    const wallet = Keypair.random().publicKey();
    const passkey = newContract();
    const left = async () => {
      const reply: AllowancesReply = JSON.parse(
        await (await fetch(`${server.base}/allowances`)).text(),
      );
      return reply;
    };
    expect(await left()).toMatchObject({
      wallets: { limit: 480, left: 480, nextAt: null },
      passkeys: { limit: 480, left: 480 },
      demos: { limit: 500, left: 500 },
    });
    // Strangers from many addresses take everything one kind may have.
    for (let i = 0; i < 480; i++) server.store.addGrant(passkey);
    const { wallets, passkeys } = await left();
    expect([wallets.left, passkeys.left]).toEqual([120, 0]);
    expect(passkeys.nextAt).toBeGreaterThan(Date.now());

    server.chain.holders.set(wallet, 0n);
    expect((await server.post(`/accounts/${wallet}/dollars`, {})).status).toBe(200);
    expect((await left()).wallets.left).toBe(119);
    expect((await server.post("/demo", { token: TOKEN_A })).status).toBe(201);

    for (let i = 0; i < 119; i++) server.store.addGrant(wallet);
    const late = Keypair.random().publicKey();
    server.chain.holders.set(late, 0n);
    expect(await server.post(`/accounts/${late}/dollars`, {})).toMatchObject({
      status: 503,
      body: { error: "busy" },
      retryAfter: 3600,
    });
    expect(server.chain.holders.get(late)).toBe(0n);
  });

  it("stop helping one wallet after a few times", async () => {
    const server = await relay();
    const wallet = Keypair.random().publicKey();
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      server.chain.states.set(wallet, "poor");
      server.chain.lumens.set(wallet, 0n);
      statuses.push((await server.post(`/accounts/${wallet}/open`, {})).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 503]);
  });

  it("stop somebody who keeps bringing budgets that don't exist, but not a hall joining", async () => {
    stopTheClock();
    const server = await relay("x-real-ip");
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const [most] = ALLOWED.join;
    // The party is full, so every answer comes at once. What counts is that none of them worked.
    vi.spyOn(server.store, "countGuests").mockReturnValue(MAX_GUESTS);
    const knock = (from: string) => {
      const phone = Object.assign(new Phone(), { channel: newContract() });
      const guest = { channel: phone.channel, name: "X", place: null, openHash: null };
      const body = { ...guest, signature: phone.sign(0n) };
      return server.post(`/parties/${code}/guests`, body, undefined, from);
    };
    for (let i = 0; i < most; i++) expect((await knock("10.0.0.1")).body.error).toBe("full");
    expect(await knock("10.0.0.1")).toMatchObject({ status: 429, retryAfter: 5 });
    expect((await knock("10.0.0.2")).body.error).toBe("full");

    vi.mocked(server.store.countGuests).mockRestore();
    const ada = await joined(server, code);
    const body = { channel: ada.channel, name: "Ada", place: null, openHash: null };
    const again = () =>
      server.post(`/parties/${code}/guests`, { ...body, signature: ada.sign(0n) }, undefined, "a");
    for (let i = 0; i < most + 1; i++) expect((await again()).status).toBe(201);
  });

  it("let a host ask for another settlement only now and then", async () => {
    stopTheClock();
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const retry = () => server.post(`/parties/${code}`, { do: "retry" }, TOKEN_A);
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await retry()).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect((await server.post(`/parties/${code}`, { do: "end" }, TOKEN_A)).status).toBe(200);
  });

  it("turn new parties away before the disk is full, and let the others go on", async () => {
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    expect(server.store.isNearlyFull(10_000_000)).toBe(false);
    expect(server.store.isNearlyFull(10_000)).toBe(true);
    vi.spyOn(server.store, "isNearlyFull").mockReturnValue(true);
    const refused = { status: 503, body: { error: "busy" }, retryAfter: 3600 };
    expect(await server.post("/demo", { token: tokenOf(1) })).toEqual(refused);
    expect(await server.post("/parties", { ...PARTY, token: tokenOf(2) })).toEqual(refused);
    const ada = await joined(server, code);
    const page = await tab(server.base, code);
    page.say(flickOf(ada, 5));
    await page.hear("ack");
  });

  it("answer a browser that connects again and again with when to come back", async () => {
    stopTheClock();
    const server = await relay();
    const { code } = (await server.post("/demo", { token: TOKEN_A })).body;
    const [most] = ALLOWED.connection;
    const knock = () =>
      new Promise<number | string>((resolve) => {
        const socket = new WebSocket(`${server.base.replace("http", "ws")}/parties/${code}/live`, {
          origin: ORIGIN,
        });
        socket.once("open", () => {
          socket.terminate();
          resolve("open");
        });
        socket.once("unexpected-response", (_, response) => {
          resolve(`${response.statusCode}, wait ${response.headers["retry-after"]}`);
        });
      });
    for (let done = 0; done < most; done += 50) {
      const answers = await Promise.all(Array.from({ length: 50 }, knock));
      expect(new Set(answers)).toEqual(new Set(["open"]));
    }
    expect(await knock()).toBe("429, wait 1");
  });

  const spendFrom = async (header: string | null) => {
    const server = await relay(header);
    const statuses: number[] = [];
    for (let i = 0; i < SPENDS_AT_ONCE + 2; i++) {
      const token = tokenOf(i);
      statuses.push((await server.post("/demo", { token }, undefined, `10.0.0.${i}`)).status);
    }
    return statuses.filter((status) => status === 429).length;
  };

  it("doesn't believe an address the visitor made up", async () => {
    expect(await spendFrom(null)).toBe(2);
  });

  it("tells visitors apart by the header our host is known to set", async () => {
    expect(await spendFrom("x-real-ip")).toBe(0);
  });
});

describe("a party its host never ends", () => {
  it("ends by itself after three quiet days, and everybody's money moves on", async () => {
    const { chain, post, base, sweep, settler } = await relay();
    const { body } = await post("/parties", PARTY, TOKEN_A);
    const look = async (): Promise<WireParty> =>
      JSON.parse(await (await fetch(`${base}/parties/${body.code}`)).text());
    const party = await look();
    const phone = new Phone();
    phone.channel = chain.addBudget(party.contract, phone.commitmentKey, dollars(100n)).channel;
    await post(`/parties/${body.code}/guests`, {
      channel: phone.channel,
      name: "Ada",
      place: null,
      openHash: null,
      signature: phone.sign(0n),
    });
    const statusAfter = async (hours: number) => {
      const later = Date.now() + hours * 3_600_000;
      const clock = vi.spyOn(Date, "now").mockReturnValue(later);
      try {
        await sweep();
        await settler.idle();
      } finally {
        clock.mockRestore();
      }
      return (await look()).status;
    };
    expect(await statusAfter(71)).toBe("open");
    expect(await statusAfter(73)).toBe("settled");
    expect(chain.ledger.get(phone.channel)?.balance).toBe(0n);
  });
});
