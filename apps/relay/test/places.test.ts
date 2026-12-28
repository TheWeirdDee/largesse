import { type Budget, dollars } from "@largesse/core";
import { MAX_GUESTS } from "@largesse/core/wire";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { KEPT_LEDGERS, KEPT_MS } from "../src/places.js";
import { newContract } from "./fake-chain.js";
import { newGuest, newParty, open, Phone, type Relay } from "./setup.js";

const FIFTY = dollars(50n);

/** Somebody with a wallet who is about to fund a budget of $50. */
class Payer {
  readonly phone = new Phone();
  readonly budget: Budget;

  constructor(
    readonly relay: Relay,
    readonly code: string,
    /** Somebody else's wallet, for a second tab of theirs. */
    { funder }: { funder?: string } = {},
  ) {
    const party = relay.store.party(code)?.contract ?? "";
    this.budget = relay.chain.addBudget(party, this.phone.commitmentKey, FIFTY);
    if (funder) this.budget.funder = funder;
    // The address is known, and nothing is there yet.
    relay.chain.ledger.delete(this.budget.channel);
    relay.chain.holders.set(this.budget.funder, dollars(250n));
    this.phone.channel = this.budget.channel;
  }

  get dollars() {
    return this.relay.chain.holders.get(this.budget.funder);
  }
  get signature() {
    return this.phone.sign(0n);
  }
  get wish() {
    const { channel, funder, commitmentKey } = this.budget;
    const guest = { channel, name: "Ada", place: "Lagos", openHash: null };
    return { ...guest, signature: this.signature, funder, commitmentKey, deposit: FIFTY };
  }
  reserve(relay = this.relay) {
    return relay.places.reserve(this.code, this.wish);
  }
  send(relay = this.relay) {
    relay.places.send(this.code, this.budget.channel, this.signature);
  }
  release(relay = this.relay) {
    return relay.places.release(this.code, this.budget.channel, this.signature);
  }
  /** The transaction is applied, whoever hears of it. */
  pay() {
    const { chain } = this.relay;
    chain.holders.set(this.budget.funder, (this.dollars ?? 0n) - FIFTY);
    chain.ledger.set(this.budget.channel, this.budget);
  }
  join(relay = this.relay) {
    return relay.parties.join(this.code, this.wish);
  }
}

function fill(relay: Relay, code: string, free: number) {
  for (let i = relay.store.countGuests(code); i < MAX_GUESTS - free; i++) {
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
}

const clock = () => {
  const start = Date.now();
  let passed = 0;
  const now = vi.spyOn(Date, "now").mockImplementation(() => start + passed);
  onTestFinished(() => now.mockRestore());
  return (ms: number) => {
    passed += ms;
  };
};

async function start(free?: number) {
  const relay = open();
  const code = await newParty(relay);
  if (free !== undefined) fill(relay, code, free);
  return { relay, code, payer: new Payer(relay, code) };
}

describe("the last place at a party", () => {
  it("goes to one of those who ask at once, and nobody else is asked to pay", async () => {
    const { relay, code } = await start(1);
    const payers = Array.from({ length: 6 }, () => new Payer(relay, code));
    const answers = await Promise.allSettled(payers.map((payer) => payer.reserve()));
    expect(answers.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    for (const answer of answers) {
      if (answer.status === "rejected") expect(answer.reason).toMatchObject({ reason: "full" });
    }
    const winner = payers[answers.findIndex(({ status }) => status === "fulfilled")];
    winner?.send();
    winner?.pay();
    await expect(winner?.join()).resolves.toBeTruthy();
    expect(relay.store.countTaken(code)).toBe(MAX_GUESTS);
    expect(relay.store.places()).toEqual([]);
  });

  it("isn't lost to somebody who paid without asking for one", async () => {
    const { relay, code, payer } = await start(1);
    await payer.reserve();
    await expect(newGuest(relay, code)).rejects.toThrow("full");
    payer.send();
    payer.pay();
    await expect(payer.join()).resolves.toBeTruthy();
  });

  it("is free again when the guest declines", async () => {
    const { relay, code, payer } = await start(1);
    await payer.reserve();
    const next = new Payer(relay, code);
    await expect(next.reserve()).rejects.toThrow("full");
    await payer.release();
    await expect(next.reserve()).resolves.toBeUndefined();
    // Saying it twice, or for a place that is gone, does no harm.
    await payer.release();
    expect(relay.store.places()).toHaveLength(1);
  });
});

describe("a guest who takes long", () => {
  it("isn't let to pay once the place may be somebody else's", async () => {
    const wait = clock();
    const { relay, code, payer } = await start(1);
    await payer.reserve();
    wait(KEPT_MS + 1);
    expect(() => payer.send()).toThrow("place");
    await expect(payer.reserve()).rejects.toThrow("place");
    relay.chain.pass(KEPT_LEDGERS);
    await relay.places.sweep();
    await expect(new Payer(relay, code).reserve()).resolves.toBeUndefined();
  });

  it("can't make a place last longer by asking again", async () => {
    const wait = clock();
    const { payer } = await start();
    await payer.reserve();
    wait(KEPT_MS - 1000);
    await payer.reserve();
    wait(1001);
    expect(() => payer.send()).toThrow("place");
  });

  it("keeps the place while Stellar can't be read, or stands still", async () => {
    const wait = clock();
    const { relay, payer } = await start(1);
    await payer.reserve();
    payer.send();
    wait(2 * KEPT_MS);
    await relay.places.sweep();
    expect(relay.store.places()).toHaveLength(1);
    relay.chain.trouble.unreachable = true;
    await expect(relay.places.sweep()).rejects.toThrow();
    expect(relay.store.places()).toHaveLength(1);
    relay.chain.trouble = {};
    relay.chain.pass(KEPT_LEDGERS);
    await relay.places.sweep();
    expect(relay.store.places()).toHaveLength(0);
  });
});

describe("a payment whose answer got lost", () => {
  it("brings the guest in anyway, once", async () => {
    const { relay, code, payer } = await start(1);
    await payer.reserve();
    payer.send();
    // Not on the ledger yet, so it stays unknown.
    await relay.places.sweep();
    expect(relay.store.places()).toHaveLength(1);
    payer.pay();
    await relay.places.sweep();
    const [guest] = relay.store.guests(code).slice(-1);
    expect(guest).toMatchObject({ channel: payer.budget.channel, name: "Ada", place: "Lagos" });
    expect(guest?.deposit).toBe(FIFTY);
    // Their browser comes back and finds itself at the party.
    expect(await payer.join()).toBe(guest?.id);
    expect(payer.phone.spray(relay, 5).ok).toBe(true);
    expect(relay.store.countTaken(code)).toBe(MAX_GUESTS);
  });

  it("is still known after the server stopped", async () => {
    const { relay, code, payer } = await start(1);
    await payer.reserve();
    payer.send();
    payer.pay();
    // No shutdown: the second one opens the same file while the first still has it.
    const restarted = open(relay.path, relay.chain);
    await expect(new Payer(restarted, code).reserve()).rejects.toThrow("full");
    await restarted.places.sweep();
    expect(restarted.store.guestByChannel(payer.budget.channel)?.state).toBe("open");
    expect(restarted.store.places()).toEqual([]);
  });

  it("doesn't lose its place to a guest who calls it declined", async () => {
    const { relay, payer } = await start();
    await payer.reserve();
    payer.send();
    payer.pay();
    await payer.release();
    expect(relay.store.places()).toHaveLength(1);
  });

  it("isn't written off because the network was away for a moment", async () => {
    const { relay, payer } = await start();
    await payer.reserve();
    payer.pay();
    relay.chain.trouble.unreachable = true;
    await expect(payer.release()).rejects.toThrow("network");
    expect(relay.store.places()).toHaveLength(1);
  });
});

describe("a party that ends while a guest is paying", () => {
  it("stops the payment when it hasn't gone out", async () => {
    const { relay, code, payer } = await start();
    await payer.reserve();
    relay.parties.end(code);
    expect(() => payer.send()).toThrow("closed");
    await expect(new Payer(relay, code).reserve()).rejects.toThrow("closed");
    expect(payer.dollars).toBe(dollars(250n));
  });

  it("gives everything back at once when it had", async () => {
    const { relay, code, payer } = await start();
    const friend = await newGuest(relay, code);
    friend.spray(relay, 20);
    await payer.reserve();
    payer.send();
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.store.party(code)?.status).toBe("settled");

    payer.pay();
    expect(payer.dollars).toBe(dollars(200n));
    await relay.places.sweep();
    await relay.settler.idle();
    expect(payer.dollars).toBe(dollars(250n));
    expect(relay.store.guestByChannel(payer.budget.channel)).toMatchObject({
      state: "closed",
      accepted: 0n,
      paid: 0n,
      returned: FIFTY,
      remaining: 0n,
    });
    expect(relay.store.party(code)).toMatchObject({ status: "settled", received: dollars(20n) });
    // The guest's browser asks as well, and hears of the same seat. Nothing can be sprayed from it.
    await expect(payer.join()).resolves.toBeTruthy();
    expect(payer.phone.spray(relay, 5)).toMatchObject({ ok: false, reason: "over" });
  });

  it("does the same when nobody else had come", async () => {
    const { relay, code, payer } = await start();
    await payer.reserve();
    payer.send();
    relay.parties.end(code);
    expect(relay.store.party(code)?.status).toBe("settled");
    payer.pay();
    await payer.join();
    await relay.settler.idle();
    expect(payer.dollars).toBe(dollars(250n));
    expect(relay.store.party(code)?.status).toBe("settled");
  });

  it("does nothing for a budget that never had a place", async () => {
    const { relay, code, payer } = await start();
    relay.parties.end(code);
    payer.pay();
    await expect(payer.join()).rejects.toThrow("closed");
  });
});

describe("asking for a place", () => {
  it("twice makes one", async () => {
    const { relay, payer } = await start();
    await Promise.all([payer.reserve(), payer.reserve()]);
    await payer.reserve();
    expect(relay.store.places()).toHaveLength(1);
    payer.send();
    payer.pay();
    await payer.join();
    await payer.reserve();
    expect(relay.store.places()).toEqual([]);
  });

  it("in a second tab takes over from the first, until the first has paid", async () => {
    const { relay, code, payer } = await start();
    const { funder } = payer.budget;
    await payer.reserve();
    const second = new Payer(relay, code, { funder });
    await second.reserve();
    expect(relay.store.places()).toHaveLength(1);
    expect(() => payer.send()).toThrow("place");
    second.send();
    const third = new Payer(relay, code, { funder });
    await expect(third.reserve()).rejects.toThrow("pending");
    // Another party is another matter.
    const elsewhere = new Payer(relay, await newParty(relay), { funder });
    await expect(elsewhere.reserve()).resolves.toBeUndefined();
  });

  it("only works for whoever holds the budget's key", async () => {
    const { relay, code, payer } = await start();
    const stranger = new Payer(relay, code);
    stranger.phone.channel = payer.budget.channel;
    const forged = { ...payer.wish, signature: stranger.signature };
    await expect(relay.places.reserve(code, forged)).rejects.toThrow("signature");
    await payer.reserve();
    const taken = { ...forged, commitmentKey: stranger.phone.commitmentKey };
    await expect(relay.places.reserve(code, taken)).rejects.toThrow("signature");
    const { channel } = payer.budget;
    expect(() => relay.places.send(code, channel, stranger.signature)).toThrow("signature");
    await expect(relay.places.release(code, channel, stranger.signature)).rejects.toThrow(
      "signature",
    );
    expect(relay.store.places()).toMatchObject([{ state: "held" }]);
  });

  it("needs an account that could pay", async () => {
    const { relay, code, payer } = await start();
    relay.chain.holders.set(payer.budget.funder, FIFTY - 1n);
    await expect(payer.reserve()).rejects.toThrow("budget");
    relay.chain.states.set(payer.budget.funder, "noTrustline");
    await expect(payer.reserve()).rejects.toThrow("receive");
    const more = { ...payer.wish, deposit: dollars(1001n) };
    await expect(relay.places.reserve(code, more)).rejects.toThrow("budget");
    expect(relay.store.places()).toEqual([]);
  });

  it("doesn't let in a budget that isn't what a guest agreed to", async () => {
    const wait = clock();
    const { relay, code, payer } = await start();
    await payer.reserve();
    payer.send();
    payer.budget.waitLedgers = 1;
    payer.pay();
    await relay.places.sweep();
    expect(relay.store.countGuests(code)).toBe(0);
    wait(KEPT_MS + 1);
    relay.chain.pass(KEPT_LEDGERS);
    await relay.places.sweep();
    expect(relay.store.places()).toEqual([]);
  });
});
