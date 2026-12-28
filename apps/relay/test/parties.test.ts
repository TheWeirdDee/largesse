import { type Budget, dollars } from "@largesse/core";
import { MAX_GUESTS } from "@largesse/core/wire";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { PARTIES_PER_DAY } from "../src/parties.js";
import { newContract, TOKEN } from "./fake-chain.js";
import { DETAILS, newGuest, newParty, open, Phone, type Relay } from "./setup.js";

describe("creating a party", () => {
  it("gives back the same party when the request is repeated", async () => {
    const relay = open();
    const token = "f".repeat(64);
    const code = await relay.parties.create(DETAILS, token);
    expect(await relay.parties.create(DETAILS, token)).toBe(code);
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
  });

  it("refuses a celebrant whose account can't take dollars", async () => {
    const relay = open();
    const celebrant = Keypair.random().publicKey();
    const creating = relay.parties.create({ ...DETAILS, celebrant }, "e".repeat(64));
    await expect(creating).rejects.toThrow("receive");
  });

  it("stops at the day's limit, even when everyone asks at once", async () => {
    const relay = open();
    for (let i = 0; i < PARTIES_PER_DAY - 2; i++) {
      const deployed = { contract: newContract(), hash: null };
      relay.parties.add(DETAILS, `known-${i}`, deployed, false);
    }
    const asked = Array.from({ length: 5 }, () => newParty(relay));
    const answers = await Promise.allSettled(asked);
    expect(answers.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "fulfilled",
      "rejected",
      "rejected",
      "rejected",
    ]);
    await expect(newParty(relay)).rejects.toThrow("busy");
  });
});

describe("joining", () => {
  const joinWith = async (
    change: (budget: Budget) => void,
    sign = (phone: Phone) => phone.sign(0n),
  ) => {
    const relay = open();
    const code = await newParty(relay);
    const phone = new Phone();
    const budget = relay.chain.addBudget(
      relay.parties.view(code, false).contract,
      phone.commitmentKey,
    );
    change(budget);
    phone.channel = budget.channel;
    const guest = { channel: budget.channel, name: "Ada", place: null, openHash: null };
    return relay.parties.join(code, { ...guest, signature: sign(phone) });
  };

  it("accepts a budget that matches the party", async () => {
    await expect(joinWith(() => {})).resolves.toBeTruthy();
  });

  it.each<[string, (budget: Budget) => void]>([
    ["other code", (budget) => (budget.wasm = "cd".repeat(32))],
    ["code we can't pin down", (budget) => (budget.wasm = null)],
    ["another token", (budget) => (budget.token = newContract())],
    ["another recipient", (budget) => (budget.to = newContract())],
    ["a shorter wait", (budget) => (budget.waitLedgers = 100)],
    ["money already taken out", (budget) => (budget.withdrawn = 1n)],
    ["a refund already started", (budget) => (budget.closesAt = 1)],
    ["nothing in it", (budget) => (budget.balance = 0n)],
    ["more than the limit", (budget) => (budget.balance = dollars(1000n) + 1n)],
  ])("refuses a budget with %s", async (_, change) => {
    await expect(joinWith(change)).rejects.toThrow("budget");
  });

  it("refuses someone who doesn't hold the spray key", async () => {
    const stranger = new Phone();
    const forged = (phone: Phone) => {
      stranger.channel = phone.channel;
      return stranger.sign(0n);
    };
    await expect(joinWith(() => {}, forged)).rejects.toThrow("signature");
  });

  it("refuses the token contract itself", async () => {
    const relay = open();
    const code = await newParty(relay);
    const phone = new Phone();
    phone.channel = TOKEN;
    const guest = { channel: TOKEN, name: "Ada", place: null, openHash: null };
    const joining = relay.parties.join(code, { ...guest, signature: phone.sign(0n) });
    await expect(joining).rejects.toThrow("budget");
  });

  it("registers a budget once, however often it is sent", async () => {
    const relay = open();
    const code = await newParty(relay);
    const phone = await newGuest(relay, code);
    const guest = { channel: phone.channel, name: "Ada", place: null, openHash: null };
    const again = await relay.parties.join(code, { ...guest, signature: phone.sign(0n) });
    expect(again).toBe(phone.id);
    expect(relay.parties.view(code, false).guests).toHaveLength(1);
  });

  it("refuses a budget that belongs to another party", async () => {
    const relay = open();
    const [first, second] = [await newParty(relay), await newParty(relay)];
    const phone = await newGuest(relay, first);
    const guest = { channel: phone.channel, name: "Ada", place: null, openHash: null };
    const joining = relay.parties.join(second, { ...guest, signature: phone.sign(0n) });
    await expect(joining).rejects.toThrow("signature");
  });

  it("refuses everyone once the party has ended", async () => {
    const relay = open();
    const code = await newParty(relay);
    relay.parties.end(code);
    await expect(newGuest(relay, code)).rejects.toThrow("closed");
  });
});

describe("a full party", () => {
  const fill = (relay: Relay, code: string, count: number) => {
    for (let i = 0; i < count; i++) {
      relay.store.addGuest({
        id: `guest-${i}`,
        code,
        channel: newContract(),
        commitmentKey: "ab".repeat(32),
        name: "Ada",
        place: null,
        deposit: dollars(5n),
        signature: "cd".repeat(64),
        openHash: null,
      });
    }
  };

  it("gives its last places to nobody twice, however many ask at once", async () => {
    const relay = open();
    const code = await newParty(relay);
    fill(relay, code, MAX_GUESTS - 2);
    const answers = await Promise.allSettled(
      Array.from({ length: 6 }, () => newGuest(relay, code)),
    );
    expect(answers.filter(({ status }) => status === "fulfilled")).toHaveLength(2);
    expect(relay.parties.view(code, false).guests).toHaveLength(MAX_GUESTS);
  });
});

describe("spraying", () => {
  const start = async (deposit?: bigint) => {
    const relay = open();
    const code = await newParty(relay);
    return { relay, code, phone: await newGuest(relay, code, deposit) };
  };

  it("adds each note to the running total", async () => {
    const { relay, code, phone } = await start();
    for (const note of [5, 20, 1] as const) expect(phone.spray(relay, note).ok).toBe(true);
    const party = relay.parties.view(code, false);
    expect(party.guests[0]?.sprayed).toBe(String(dollars(26n)));
    expect(party.recent.map(({ note }) => note)).toEqual([1, 20, 5]);
  });

  it("counts a repeated note once", async () => {
    const { relay, code, phone } = await start();
    const flick = phone.note(5);
    expect(relay.parties.spray(flick).ok).toBe(true);
    expect(relay.parties.spray(flick).ok).toBe(true);
    const party = relay.parties.view(code, false);
    expect(party.guests[0]?.sprayed).toBe(String(dollars(5n)));
    expect(party.recent).toHaveLength(1);
  });

  it("tells a phone that is behind what the total really is", async () => {
    const { relay, phone } = await start();
    const old = phone.note(1);
    phone.spray(relay, 5);
    expect(relay.parties.spray(old)).toEqual({ ok: false, reason: "base", accepted: dollars(5n) });
  });

  it("refuses a total that skips ahead", async () => {
    const { relay, phone } = await start();
    const total = dollars(50n);
    const flick = { channel: phone.channel, note: 5 as const, total, signature: phone.sign(total) };
    expect(relay.parties.spray(flick)).toMatchObject({ ok: false, reason: "base" });
  });

  it("stops at the deposit", async () => {
    const { relay, phone } = await start(dollars(24n));
    expect(phone.spray(relay, 20).ok).toBe(true);
    expect(phone.spray(relay, 5)).toMatchObject({ ok: false, reason: "budget" });
    expect(phone.spray(relay, 1).ok).toBe(true);
  });

  it("refuses a signature made with another key, or for another budget", async () => {
    const { relay, code, phone } = await start();
    const other = await newGuest(relay, code);
    const flick = { ...phone.note(5), signature: other.note(5).signature };
    expect(relay.parties.spray(flick)).toMatchObject({ ok: false, reason: "signature" });
  });

  it("refuses a guest whose key makes signatures the network would turn down", async () => {
    const relay = open();
    const code = await newParty(relay);
    const { contract } = relay.parties.view(code, false);
    // The Stellar SDK accepts this signature. The contract never would, so nothing sprayed with
    // such a key could be collected.
    const key = "1101734cdc310af12b9e2171c056dfe577dd60acc3b60c3ad6ce063bbe84f674";
    const channel = "CC2XWISJD3UJLFCBARXKMZP6PTDMMAUNI2HV27GR2OU7OVDXG2K7UGQO";
    relay.chain.ledger.set(channel, { ...relay.chain.addBudget(contract, key), channel });
    const guest = { channel, name: "Eve", place: null, openHash: null };
    const signature =
      "35b98d2e079bc234faaa2859b0a35b97a1fedc40faad5ab04d722fab70bce39e" +
      "db84fa2ef8ff5ebfa34fd0ad023adf331b755165f0991ce9682eced26ab54209";
    await expect(relay.parties.join(code, { ...guest, signature })).rejects.toThrow("signature");
    expect(relay.parties.view(code, false).guests).toEqual([]);
  });

  it("holds notes back while the party is paused", async () => {
    const { relay, code, phone } = await start();
    relay.parties.setPaused(code, true);
    expect(phone.spray(relay, 5)).toMatchObject({ ok: false, reason: "paused" });
    relay.parties.setPaused(code, false);
    expect(phone.spray(relay, 5).ok).toBe(true);
  });

  it("still knows every accepted note after the process is killed", async () => {
    const { relay, code, phone } = await start();
    phone.spray(relay, 20);
    phone.spray(relay, 5);
    // No shutdown: the second relay opens the same file while the first still has it.
    const restarted = open(relay.path, relay.chain);
    const guest = restarted.store.guest(phone.id);
    expect(guest?.accepted).toBe(dollars(25n));
    expect(guest?.signature).toBe(phone.sign(dollars(25n)));
    expect(phone.spray(restarted, 1).ok).toBe(true);
    expect(restarted.parties.view(code, false).recent).toHaveLength(3);
  });
});

describe("hidden names", () => {
  it("are shown to the host and to nobody else", async () => {
    const relay = open();
    const code = await newParty(relay);
    const phone = await newGuest(relay, code);
    relay.parties.setHidden(code, phone.id, true);
    expect(relay.parties.view(code, false).guests[0]).toMatchObject({ name: null, hidden: true });
    expect(relay.parties.view(code, true).guests[0]).toMatchObject({ name: "Ada", hidden: true });
  });
});
