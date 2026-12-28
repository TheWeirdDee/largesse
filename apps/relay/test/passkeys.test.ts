import { randomBytes } from "node:crypto";
import { contractAddress, dollars } from "@largesse/core";
import { MAX_GUESTS } from "@largesse/core/wire";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { GRANTS_PER_DAY } from "../src/demo.js";
import { startRelay } from "../src/server.js";
import { SPONSORED_PER_ACCOUNT, SPONSORED_PER_DAY } from "../src/sponsor.js";
import { CHANNEL_WASM, FakeChain, newContract, PASSPHRASE, TOKEN } from "./fake-chain.js";
import { CELEBRANT, Phone, temporaryDatabase } from "./setup.js";

const hex = (bytes: number) => randomBytes(bytes).toString("hex");

interface Reply {
  code: string;
  id: string;
  channel: string;
  hash: string | null;
  sponsor: string;
  dollars: string | null;
  error?: string;
}

async function server() {
  const chain = new FakeChain();
  chain.holders.set(CELEBRANT, 0n);
  const running = await startRelay({
    port: 0,
    databasePath: temporaryDatabase(),
    allowedOrigins: ["https://app.test"],
    addressHeader: "x-real-ip",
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
  onTestFinished(() => running.stop());
  const ask = async (path: string, body?: object, token?: string) => {
    const response = await fetch(`http://127.0.0.1:${running.port}${path}`, {
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      // Everybody comes from somewhere else, so only the limits under test are met.
      headers: {
        "x-real-ip": `10.${[...randomBytes(3)].join(".")}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    const reply: { status: number; body: Reply } = {
      status: response.status,
      body: JSON.parse(await response.text()),
    };
    return reply;
  };
  /** Opens a passkey's account the way a browser does. */
  const arrive = async (more: object = {}) => {
    const { sponsor } = (await ask("/passkeys/sponsor")).body;
    const salt = hex(32);
    const wish = {
      sponsor,
      salt,
      credentialId: hex(20),
      publicKey: `04${hex(64)}`,
      dollars: true,
      ...more,
    };
    const address = chain.passkeyAddress(sponsor, Buffer.from(salt, "hex"));
    return { address, wish, reply: await ask("/passkeys", wish) };
  };
  const party = async (celebrantAddress: string = CELEBRANT, token = hex(32)) =>
    ask("/parties", {
      name: "Mama turns 60",
      celebrantName: "Mama",
      celebrantAddress,
      hostName: "Kemi",
      date: null,
      token,
    });
  return { ...running, chain, ask, arrive, party };
}

const wishFor = (funder: string, phone: Phone, deposit = dollars(50n)) => ({
  funder,
  commitmentKey: phone.commitmentKey,
  salt: hex(32),
  deposit: String(deposit),
  approval: "AAAA",
});

describe("an account for a passkey", () => {
  it("is opened with test dollars in it, once, however often it's asked for", async () => {
    const { chain, ask, arrive } = await server();
    const { address, wish, reply } = await arrive();
    expect(reply).toMatchObject({
      status: 200,
      body: { state: "ready", exists: true, dollars: String(dollars(250n)) },
    });
    expect(chain.passkeys.get(address)).toEqual({
      credentialId: wish.credentialId,
      publicKey: wish.publicKey,
    });
    const again = await Promise.all([ask("/passkeys", wish), ask("/passkeys", wish)]);
    for (const { status, body } of again) {
      expect({ status, dollars: body.dollars }).toEqual({
        status: 200,
        dollars: String(dollars(250n)),
      });
    }
    expect(chain.passkeys.size).toBe(1);
    expect(chain.holders.get(address)).toBe(dollars(250n));
  });

  it("can't be taken over by asking for the same address with another passkey", async () => {
    const { chain, ask, arrive } = await server();
    const { address, wish } = await arrive();
    await ask("/passkeys", { ...wish, publicKey: `04${hex(64)}` });
    expect(chain.passkeys.get(address)?.publicKey).toBe(wish.publicKey);
  });

  it("is opened for a celebrant without any dollars, and can then be paid", async () => {
    const { chain, arrive, party, store } = await server();
    const { address, reply } = await arrive({ dollars: false });
    expect(reply.body).toMatchObject({ state: "ready", dollars: "0" });
    expect(chain.holders.has(address)).toBe(false);
    const made = await party(address);
    expect(made.status).toBe(201);
    expect(store.party(made.body.code)?.celebrant).toBe(address);
  });

  it("picks up where it stopped when Stellar went quiet half way", async () => {
    const { chain, ask, arrive } = await server();
    const give = vi.spyOn(chain, "giveDollars").mockRejectedValueOnce(new Error("gone"));
    const { wish, address, reply } = await arrive();
    expect(reply).toMatchObject({ status: 502, body: { error: "network" } });
    expect((await ask("/passkeys", wish)).body).toMatchObject({ dollars: String(dollars(250n)) });
    expect(give).toHaveBeenCalledTimes(2);
    expect(chain.holders.get(address)).toBe(dollars(250n));
  });

  it("is not a contract somebody else wrote", async () => {
    const { ask, party } = await server();
    const stranger = newContract();
    expect((await ask(`/accounts/${stranger}`)).body).toMatchObject({ state: "missing" });
    expect(await party(stranger)).toMatchObject({ status: 400, body: { error: "receive" } });
    expect((await ask(`/accounts/${stranger}/dollars`, {})).body).toEqual({ error: "missing" });
    expect((await ask(`/accounts/${stranger}/open`, {})).body).toEqual({ error: "address" });
  });

  it.each([
    ["a sponsor that isn't ours", { sponsor: Keypair.random().publicKey() }],
    ["half a public key", { publicKey: `04${"11".repeat(32)}` }],
    ["a squeezed public key", { publicKey: `02${"11".repeat(64)}` }],
    ["no credential", { credentialId: "" }],
    ["an endless credential", { credentialId: "11".repeat(257) }],
    ["a short salt", { salt: "11" }],
    ["no word about dollars", { dollars: "yes" }],
  ])("is refused with %s", async (_, change) => {
    const { chain, arrive } = await server();
    expect((await arrive(change)).reply).toMatchObject({ status: 400, body: { error: "input" } });
    expect(chain.passkeys.size).toBe(0);
  });

  it("stops being free when the day's share is gone", async () => {
    const { chain, store, arrive } = await server();
    const { address: somebody } = await arrive({ dollars: false });
    chain.passkeys.clear();
    for (let i = 1; i < GRANTS_PER_DAY; i++) store.addGrant(somebody);
    expect((await arrive()).reply).toMatchObject({ status: 503, body: { error: "busy" } });
    expect(chain.passkeys.size).toBe(0);
  });
});

describe("a budget opened with a passkey", () => {
  async function ready() {
    const relay = await server();
    const { address } = await relay.arrive();
    const host = hex(32);
    const { code } = (await relay.party(CELEBRANT, host)).body;
    const phone = new Phone();
    const wish = wishFor(address, phone);
    const send = (body: object) => relay.ask(`/parties/${code}/budgets`, body);
    /** Asks for a place first, as the page does. */
    const reserve = (asked: typeof wish) => {
      phone.channel = contractAddress(PASSPHRASE, asked.funder, Buffer.from(asked.salt, "hex"));
      const { funder, commitmentKey, deposit } = asked;
      return relay.ask(`/parties/${code}/places`, {
        channel: phone.channel,
        name: "Ada",
        place: null,
        openHash: null,
        signature: phone.sign(0n),
        funder,
        commitmentKey,
        deposit,
      });
    };
    const open = async (body: typeof wish = wish) => {
      const place = await reserve(body);
      return place.status === 201 ? send(body) : place;
    };
    return { ...relay, address, code, host, phone, wish, reserve, send, open };
  }

  it("isn't opened for a party nobody else fits into", async () => {
    const { chain, address, store, send: sendAny, wish, open } = await ready();
    const send = () => sendAny(wish);
    vi.spyOn(store, "countGuests").mockReturnValue(MAX_GUESTS);
    expect(await send()).toMatchObject({ status: 409, body: { error: "place" } });
    expect(await open()).toMatchObject({ status: 409, body: { error: "full" } });
    expect(chain.sponsored).toHaveLength(0);
    expect(chain.holders.get(address)).toBe(dollars(250n));
  });

  it("takes the deposit once and joins the party like any other", async () => {
    const { chain, address, code, host, phone, wish, open, ask, store, settler } = await ready();
    const replies = await Promise.all([open(), open()]);
    const again = await open();
    const channels = new Set([...replies, again].map(({ body }) => body.channel));
    expect(channels.size).toBe(1);
    expect(chain.sponsored).toHaveLength(1);
    expect(chain.holders.get(address)).toBe(dollars(200n));

    phone.channel = replies[0]?.body.channel ?? "";
    const joined = await ask(`/parties/${code}/guests`, {
      channel: phone.channel,
      name: "Ada",
      place: null,
      openHash: null,
      signature: phone.sign(0n),
    });
    expect(joined.status).toBe(201);
    expect(store.guest(joined.body.id)?.deposit).toBe(BigInt(wish.deposit));

    const { signature } = phone.note(20);
    store.addSpray(store.guest(joined.body.id) ?? never(), 20, dollars(20n), signature);
    await ask(`/parties/${code}`, { do: "end" }, host);
    await settler.idle();
    expect(store.guest(joined.body.id)).toMatchObject({
      state: "closed",
      paid: dollars(20n),
      returned: dollars(30n),
      remaining: 0n,
    });
    expect(chain.holders.get(address)).toBe(dollars(230n));
  });

  it("is found again when the answer about it got lost", async () => {
    const { chain, address, open } = await ready();
    chain.trouble.loseOpening = true;
    expect(await open()).toMatchObject({ status: 502, body: { error: "network" } });
    expect(await open()).toMatchObject({ status: 201, body: { hash: null } });
    expect(chain.holders.get(address)).toBe(dollars(200n));
    expect(chain.sponsored).toHaveLength(1);
  });

  it("is refused when the approval doesn't fit, and nothing moves", async () => {
    const { chain, address, open } = await ready();
    chain.trouble.refuseApprovals = true;
    expect(await open()).toMatchObject({ status: 400, body: { error: "signature" } });
    expect(chain.holders.get(address)).toBe(dollars(250n));
    expect(chain.ledger.size).toBe(0);
  });

  it("goes to the party in the address, whatever else is asked", async () => {
    const { chain, store, code, wish, reserve, send } = await ready();
    await reserve(wish);
    await send({ ...wish, party: newContract(), to: newContract(), waitLedgers: 1 });
    expect(chain.sponsored[0]?.party).toBe(store.party(code)?.contract);
    expect([...chain.ledger.values()][0]?.waitLedgers).toBeGreaterThan(8000);
  });

  it("isn't paid for when we can't know what it would do", async () => {
    const { chain, send, wish } = await ready();
    const strange = await send({ ...wish, funder: newContract() });
    expect(strange).toMatchObject({ status: 400, body: { error: "receive" } });
    const account = await send({ ...wish, funder: Keypair.random().publicKey() });
    expect(account).toMatchObject({ status: 400, body: { error: "input" } });
    expect(chain.sponsored).toHaveLength(0);
  });

  it.each([
    ["more than the account holds", { deposit: String(dollars(251n)) }, "budget"],
    ["more than a budget may hold", { deposit: String(dollars(1001n)) }, "budget"],
    ["less than a budget may hold", { deposit: "9999999" }, "budget"],
    ["a deposit that isn't whole units", { deposit: "5.5" }, "input"],
    ["a deposit below zero", { deposit: "-50000000" }, "input"],
    ["an approval that isn't one", { approval: "<script>" }, "input"],
    ["an endless approval", { approval: "A".repeat(3601) }, "input"],
  ])("is refused with %s", async (_, change, error) => {
    const { chain, wish, open } = await ready();
    expect(await open({ ...wish, ...change })).toMatchObject({ status: 400, body: { error } });
    expect(chain.sponsored).toHaveLength(0);
  });

  it("is refused once the party is over, and at a demo party", async () => {
    const { ask, wish, code, open, store, chain } = await ready();
    store.setStatus(code, "settling");
    expect(await open()).toMatchObject({ status: 409, body: { error: "closed" } });
    const demo = (await ask("/demo", { token: hex(32) })).body.code;
    expect((await ask(`/parties/${demo}/budgets`, wish)).body).toEqual({ error: "budget" });
    expect((await ask("/parties/ZZZZZZ/budgets", wish)).status).toBe(404);
    expect(chain.sponsored).toHaveLength(0);
  });

  it("has a limit for each account and for the day, and repeats don't count", async () => {
    const { store, chain, address, wish, open, send } = await ready();
    expect((await open()).status).toBe(201);
    for (let i = 1; i < SPONSORED_PER_ACCOUNT; i++) store.addSponsored(newContract(), address);
    expect((await send(wish)).status).toBe(201);
    // The first budget has brought its guest in, so the account may ask for another place.
    store.removePlace(chain.budgetAddress(chain.sponsored[0] ?? never()));
    const next = { ...wish, salt: hex(32) };
    expect(await open(next)).toMatchObject({ status: 503, body: { error: "busy" } });

    const other = await ready();
    for (let i = 0; i < SPONSORED_PER_DAY; i++) other.store.addSponsored(newContract(), "x");
    expect(await other.open()).toMatchObject({ status: 503, body: { error: "busy" } });
    expect(chain.sponsored).toHaveLength(1);
    expect(other.chain.sponsored).toHaveLength(0);
  });
});

function never(): never {
  throw new Error("No such guest");
}
