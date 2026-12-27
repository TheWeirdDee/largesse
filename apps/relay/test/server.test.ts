import { once } from "node:events";
import { connect } from "node:net";
import { dollars, hexToBytes, verifyCommitment } from "@largesse/core";
import type { ClientMessage, ServerMessage, SignedTotals } from "@largesse/core/wire";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { WebSocket } from "ws";
import { BUDGETS_PER_DEMO } from "../src/demo.js";
import { COSTLY_AT_ONCE } from "../src/http.js";
import { MESSAGES_AT_ONCE } from "../src/live.js";
import { startRelay } from "../src/server.js";
import { CHANNEL_WASM, FakeChain, PASSPHRASE, TOKEN } from "./fake-chain.js";
import { CELEBRANT, Phone, temporaryDatabase } from "./setup.js";

const ORIGIN = "https://app.test";
const TOKEN_A = "a".repeat(64);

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
    const reply: { status: number; body: Reply } = {
      status: response.status,
      body: JSON.parse(await response.text()),
    };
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

  it("limits how much of our money one address can spend", async () => {
    const server = await relay();
    const statuses: number[] = [];
    for (let i = 0; i < COSTLY_AT_ONCE + 2; i++) {
      statuses.push((await server.post("/demo", { token: String(i).padStart(64, "0") })).status);
    }
    expect(statuses.filter((status) => status === 201)).toHaveLength(COSTLY_AT_ONCE);
    expect(statuses.at(-1)).toBe(429);
  });

  const spendFrom = async (header: string | null) => {
    const server = await relay(header);
    const statuses: number[] = [];
    for (let i = 0; i < COSTLY_AT_ONCE + 2; i++) {
      const token = String(i).padStart(64, "0");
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
