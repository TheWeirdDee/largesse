import { DatabaseSync } from "node:sqlite";
import { BATCH_SIZE, dollars } from "@largesse/core";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { newGuest, newParty, open, type Phone, type Relay, temporaryDatabase } from "./setup.js";

const total = (phones: Phone[]) => phones.reduce((sum, phone) => sum + phone.total, 0n);

async function party(count: number, relay = open()) {
  const code = await newParty(relay);
  const phones: Phone[] = [];
  for (let i = 0; i < count; i++) {
    const phone = await newGuest(relay, code);
    // Every third guest never sprays.
    for (let n = 0; n < i % 3; n++) phone.spray(relay, n === 0 ? 20 : 5);
    phones.push(phone);
  }
  return { relay, code, phones, contract: relay.parties.view(code, false).contract };
}

const received = (relay: Relay, contract: string) => relay.chain.received.get(contract) ?? 0n;

/** Checks the relay's books against the ledger, dollar for dollar, whatever state they are in. */
function expectTrueBooks(relay: Relay, code: string) {
  const { guests, settlement, contract } = relay.parties.view(code, true);
  let left = 0n;
  for (const guest of guests) {
    const budget = relay.chain.ledger.get(guest.channel);
    expect(guest.paid).toBe(String(budget?.withdrawn));
    expect(guest.remaining).toBe(String(budget?.balance));
    const parts = [guest.paid, guest.returned, guest.remaining].map((part) => BigInt(part ?? -1));
    expect(parts.reduce((sum, part) => sum + part, 0n)).toBe(BigInt(guest.deposit));
    left += BigInt(guest.paid ?? 0);
  }
  expect(settlement?.received).toBe(String(received(relay, contract)));
  expect(BigInt(settlement?.received ?? 0) + BigInt(settlement?.held ?? 0)).toBe(left);
}

const statesOf = (relay: Relay, code: string) =>
  relay.parties.view(code, false).guests.map(({ state }) => state);
const channelAt = (relay: Relay, code: string, i: number) =>
  relay.parties.view(code, false).guests[i]?.channel ?? "";
const funderOf = (relay: Relay, phone: { channel: string } | undefined) => {
  const funder = relay.chain.ledger.get(phone?.channel ?? "")?.funder;
  if (!funder) throw new Error("No budget");
  return funder;
};

describe("ending a party", () => {
  it("pays every last total in batches and gives back the rest", async () => {
    const { relay, code, phones, contract } = await party(26);
    relay.parties.end(code);
    await relay.settler.idle();
    const view = relay.parties.view(code, false);
    expect(view.status).toBe("settled");
    expect(view.settlement?.hashes).toHaveLength(Math.ceil(26 / BATCH_SIZE));
    expect(received(relay, contract)).toBe(total(phones));
    for (const guest of view.guests) {
      expect(guest).toMatchObject({ state: "closed", paid: guest.sprayed, remaining: "0" });
    }
    expectTrueBooks(relay, code);
  });

  it("accepts nothing after the totals are frozen", async () => {
    const { relay, code, phones, contract } = await party(3);
    const late = phones[1];
    const before = total(phones);
    relay.parties.end(code);
    expect(late?.spray(relay, 5)).toMatchObject({ ok: false, reason: "over" });
    await relay.settler.idle();
    expect(received(relay, contract)).toBe(before);
  });

  it("finishes at once when nobody came", async () => {
    const { relay, code } = await party(0);
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("settled");
    expect(relay.chain.sent).toHaveLength(0);
  });

  it("settles once when it is ended twice", async () => {
    const { relay, code } = await party(3);
    relay.parties.end(code);
    relay.parties.end(code);
    await relay.settler.idle();
    relay.parties.end(code);
    relay.parties.retry(code);
    await relay.settler.recheck(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).settlement?.hashes).toHaveLength(1);
    expectTrueBooks(relay, code);
  });
});

describe("a guest whose account can't take the refund", () => {
  /** Three guests sprayed $0, $20 and $25. The last one's refund of $75 bounces. */
  const bounced = async (relay = open()) => {
    const made = await party(3, relay);
    const guest = made.phones[2];
    relay.chain.trouble = { cannotReceive: new Set([funderOf(relay, guest)]) };
    relay.parties.end(made.code);
    await relay.settler.idle();
    return { ...made, guest };
  };

  it("is never called settled while the money is still in the budget", async () => {
    const { relay, code, contract, phones } = await bounced();
    const view = relay.parties.view(code, false);
    expect(view.status).toBe("partial");
    expect(statesOf(relay, code)).toEqual(["closed", "closed", "refund_pending"]);
    expect(view.guests[2]).toMatchObject({
      paid: String(dollars(25n)),
      returned: "0",
      remaining: String(dollars(75n)),
    });
    // The celebrant isn't kept waiting for it.
    expect(received(relay, contract)).toBe(total(phones));
    expect(view.settlement).toMatchObject({ received: String(total(phones)), held: "0" });
    expectTrueBooks(relay, code);
  });

  it("gets it as soon as the account can receive again", async () => {
    const { relay, code } = await bounced();
    const [first] = relay.parties.view(code, false).settlement?.hashes ?? [];
    await relay.settler.recheck(code);
    await relay.settler.idle();
    // Nothing changed at the guest's end, so no transaction was wasted on it.
    expect(relay.parties.view(code, false).settlement?.hashes).toEqual([first]);

    relay.chain.holders.set(funderOf(relay, { channel: channelAt(relay, code, 2) }), 0n);
    relay.chain.trouble = {};
    await relay.settler.recheck(code);
    await relay.settler.idle();
    const view = relay.parties.view(code, false);
    expect(view.status).toBe("settled");
    expect(view.guests[2]).toMatchObject({
      state: "closed",
      returned: String(dollars(75n)),
      remaining: "0",
      // The transaction that paid the celebrant, not the one that brought the refund.
      settlementHash: first,
    });
    expect(view.settlement?.hashes).toHaveLength(2);
    expectTrueBooks(relay, code);
  });

  it("can pull it out alone, and the party settles without another transaction", async () => {
    const { relay, code, guest } = await bounced();
    relay.chain.pullRefund(guest?.channel ?? "");
    await relay.settler.recheck(code);
    const view = relay.parties.view(code, false);
    expect(view.status).toBe("settled");
    expect(view.guests[2]).toMatchObject({ state: "closed", returned: String(dollars(75n)) });
    expect(view.settlement?.hashes).toHaveLength(1);
    expectTrueBooks(relay, code);
  });

  it("stays pending when the host tries again too early", async () => {
    const { relay, code } = await bounced();
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("partial");
    expect(statesOf(relay, code)[2]).toBe("refund_pending");
    expectTrueBooks(relay, code);
  });

  it("stays pending, not failed, when the network goes away during another try", async () => {
    const { relay, code } = await bounced();
    relay.chain.trouble = { ...relay.chain.trouble, unreachable: true };
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(statesOf(relay, code)).toEqual(["closed", "closed", "refund_pending"]);
  });

  it("is still pending after the server restarts", async () => {
    const { relay, code } = await bounced();
    const restarted = open(relay.path, relay.chain);
    restarted.settler.kick();
    await restarted.settler.idle();
    expect(restarted.parties.view(code, false).status).toBe("partial");
    expectTrueBooks(restarted, code);
  });

  it("doesn't hide a payout that bounced at the same time", async () => {
    const relay = open();
    const { code, phones, contract } = await party(3, relay);
    relay.chain.trouble = {
      payoutHeld: true,
      cannotReceive: new Set([funderOf(relay, phones[1])]),
    };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).settlement).toMatchObject({
      received: "0",
      held: String(total(phones)),
    });
    expect(statesOf(relay, code)).toEqual(["closed", "refund_pending", "closed"]);
    expectTrueBooks(relay, code);
    // The celebrant's account is fixed first. That alone doesn't settle the party.
    relay.chain.trouble = { cannotReceive: new Set([funderOf(relay, phones[1])]) };
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(received(relay, contract)).toBe(total(phones));
    expect(relay.parties.view(code, false).status).toBe("partial");
    expectTrueBooks(relay, code);
  });
});

describe("somebody else settling", () => {
  it("counts what they collected, during the party and after it", async () => {
    const { relay, code, phones, contract } = await party(3);
    const [, second, third] = phones;
    relay.chain.settleFromOutside(second?.channel ?? "", dollars(20n));
    relay.chain.settleFromOutside(third?.channel ?? "", dollars(5n));
    expect(received(relay, contract)).toBe(dollars(25n));
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("settled");
    // The relay only moved the last $20 itself. The celebrant still got all $45.
    expect(received(relay, contract)).toBe(total(phones));
    expectTrueBooks(relay, code);
  });

  it("notices a payout that someone else pushed through", async () => {
    const { relay, code, phones, contract } = await party(3);
    relay.chain.trouble = { payoutHeld: true };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("partial");
    relay.chain.trouble = {};
    relay.chain.payOutFromOutside(contract);
    await relay.settler.recheck(code);
    expect(relay.parties.view(code, false)).toMatchObject({
      status: "settled",
      settlement: { received: String(total(phones)), held: "0" },
    });
    expect(relay.parties.view(code, false).settlement?.hashes).toHaveLength(1);
    expectTrueBooks(relay, code);
  });
});

describe("when the network misbehaves", () => {
  it("rebuilds a transaction that was never included", async () => {
    const { relay, code, phones, contract } = await party(5);
    relay.chain.trouble = { drop: 2 };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("settled");
    expect(received(relay, contract)).toBe(total(phones));
  });

  it("doesn't send a second settlement when only the reply was lost", async () => {
    const { relay, code, phones, contract } = await party(5);
    relay.chain.trouble = { loseReply: 1 };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).settlement?.hashes).toHaveLength(1);
    expect(new Set(relay.chain.sent).size).toBe(1);
    expect(received(relay, contract)).toBe(total(phones));
  });

  it("waits longer and longer for a sent batch while the network is gone", async () => {
    const waits: number[] = [];
    const relay = open(undefined, undefined, waits);
    const { code, phones, contract } = await party(4, relay);
    relay.parties.end(code);
    // It goes out once, and then nothing can be reached for a long time.
    relay.chain.trouble = { loseReply: 1, unreachableFor: 40 };
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("settled");
    expect(received(relay, contract)).toBe(total(phones));
    expect(new Set(relay.chain.sent).size).toBe(1);
    expect(Math.max(...waits)).toBe(30_000);
    expectTrueBooks(relay, code);
  });

  it.each([
    ["was applied before the network went away", { loseReply: 1, unreachableFor: 40 }],
    ["never got through", { drop: 1, unreachableFor: 40 }],
  ])("settles after a long outage when the batch %s", async (_, trouble) => {
    // Waiting really passes time here, so a batch is old enough to be sent again.
    const waits: number[] = [];
    const start = Date.now();
    const clock = vi
      .spyOn(Date, "now")
      .mockImplementation(() => start + waits.reduce((sum, ms) => sum + ms, 0));
    onTestFinished(() => clock.mockRestore());
    const relay = open(undefined, undefined, waits);
    const { code, phones, contract } = await party(4, relay);
    relay.chain.trouble = trouble;
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("settled");
    expect(received(relay, contract)).toBe(total(phones));
    expectTrueBooks(relay, code);
  });

  it("pays nobody twice when the network has forgotten the settlement it applied", async () => {
    const relay = open();
    const { code, phones, contract } = await party(4, relay);
    // Stellar's public servers keep a week of history. After a longer outage the first settlement
    // looks as if it was never included.
    const ask = relay.chain.outcome.bind(relay.chain);
    let forgotten: string | undefined;
    relay.chain.outcome = async (prepared) => {
      forgotten ??= prepared.hash;
      return prepared.hash === forgotten ? { state: "dropped" } : ask(prepared);
    };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(new Set(relay.chain.sent).size).toBe(2);
    expect(relay.parties.view(code, false).status).toBe("settled");
    expect(received(relay, contract)).toBe(total(phones));
    expectTrueBooks(relay, code);
  });

  it("doesn't take a balance it can't see for an empty budget", async () => {
    const { relay, code, phones } = await party(2);
    relay.chain.trouble = { unseen: new Set([phones[1]?.channel ?? ""]) };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("partial");
    expect(statesOf(relay, code)).toEqual(["closed", "failed"]);
    relay.chain.trouble = {};
    await relay.settler.recheck(code);
    expect(relay.parties.view(code, false).status).toBe("settled");
    expectTrueBooks(relay, code);
  });

  it("tries a budget that keeps failing less and less often", async () => {
    const { relay, code, phones } = await party(2);
    relay.chain.trouble = { refuse: new Set([phones[1]?.channel ?? ""]) };
    relay.parties.end(code);
    await relay.settler.idle();
    const minutes = (count: number) => Date.now() + count * 60_000;
    const tries = async (at: number) => {
      const before = relay.chain.sent.length;
      await relay.settler.recheck(code, at);
      await relay.settler.idle();
      return relay.chain.sent.length - before;
    };
    expect(await tries(minutes(0))).toBe(1);
    expect(await tries(minutes(4))).toBe(0);
    expect(await tries(minutes(6))).toBe(1);
    expect(await tries(minutes(12))).toBe(0);
    expect(await tries(minutes(17))).toBe(1);
    expectTrueBooks(relay, code);
  });

  it("gives up for now when the network is gone, and carries on when asked again", async () => {
    const { relay, code, phones, contract } = await party(4);
    relay.chain.trouble = { unreachable: true };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("partial");
    relay.chain.trouble = {};
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("settled");
    expect(received(relay, contract)).toBe(total(phones));
  });

  it("settles the others when the contract refuses one budget", async () => {
    const { relay, code, phones } = await party(3);
    const refused = phones[2];
    relay.chain.trouble = { refuse: new Set([refused?.channel ?? ""]) };
    relay.parties.end(code);
    await relay.settler.idle();
    const view = relay.parties.view(code, false);
    expect(view.status).toBe("partial");
    expect(view.guests.map(({ state }) => state)).toEqual(["closed", "closed", "failed"]);
    relay.chain.trouble = {};
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).status).toBe("settled");
  });

  it("says so when the celebrant's account can't take the money, and pays it later", async () => {
    const { relay, code, phones, contract } = await party(3);
    relay.chain.trouble = { payoutHeld: true };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false)).toMatchObject({
      status: "partial",
      settlement: { held: String(total(phones)), received: "0" },
    });
    relay.chain.trouble = {};
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false)).toMatchObject({
      status: "settled",
      settlement: { held: "0", received: String(total(phones)) },
    });
    expect(received(relay, contract)).toBe(total(phones));
  });
});

describe("restarting during a settlement", () => {
  /** Leaves a stored batch behind, as a process killed at that moment would. */
  const stranded = async (sent: boolean) => {
    const { relay, code, phones, contract } = await party(4);
    relay.store.transaction(() => {
      relay.store.setStatus(code, "settling");
      relay.store.closeAll(code);
    });
    const guests = relay.store.closingGuests(code, BATCH_SIZE);
    const prepared = await relay.chain.prepareClose(
      contract,
      guests.map(({ channel, accepted, signature }) => ({ channel, amount: accepted, signature })),
    );
    relay.store.addBatch({ ...prepared, code, guests: guests.map(({ id }) => id) });
    if (sent) await relay.chain.send(prepared.envelope);
    const restarted = open(relay.path, relay.chain);
    restarted.settler.kick();
    await restarted.settler.idle();
    return { restarted, code, phones, contract, hash: prepared.hash };
  };

  it.each([
    ["before the transaction was sent", false],
    ["after it was sent and before its result was stored", true],
  ])("picks up a batch stored %s", async (_, sent) => {
    const { restarted, code, phones, contract, hash } = await stranded(sent);
    const view = restarted.parties.view(code, false);
    expect(view.status).toBe("settled");
    expect(view.settlement?.hashes).toEqual([hash]);
    expect(received(restarted, contract)).toBe(total(phones));
    expectTrueBooks(restarted, code);
  });
});

describe("a copy of the database put back", () => {
  it("settles every total it holds, and knows nothing of the notes that came after", async () => {
    const { relay, code, phones, contract } = await party(4);
    const path = temporaryDatabase();
    const copier = new DatabaseSync(relay.path);
    copier.prepare("VACUUM INTO ?").run(path);
    copier.close();
    const inTheCopy = total(phones);
    expect(phones[1]?.spray(relay, 20).ok).toBe(true);
    relay.close();
    const restored = open(path, relay.chain);
    restored.parties.end(code);
    await restored.settler.idle();
    expect(restored.parties.view(code, false).status).toBe("settled");
    expect(received(restored, contract)).toBe(inTheCopy);
    expect(total(phones) - inTheCopy).toBe(dollars(20n));
    expectTrueBooks(restored, code);
  });
});

describe("a guest who takes their budget back early", () => {
  it("is settled right away while the party goes on", async () => {
    const { relay, code, phones, contract } = await party(3);
    const leaver = phones[1];
    const budget = relay.chain.ledger.get(leaver?.channel ?? "");
    if (!budget) throw new Error("No budget");
    budget.closesAt = 9000;
    await relay.parties.watchBudgets();
    await relay.settler.idle();
    const view = relay.parties.view(code, false);
    expect(view.status).toBe("open");
    expect(view.guests.map(({ state }) => state)).toEqual(["open", "closed", "open"]);
    expect(received(relay, contract)).toBe(leaver?.total);
    // Their receipt says whether the celebrant has it, although nobody else is settled yet.
    expect(view.settlement).toMatchObject({ received: String(leaver?.total), held: "0" });
    expect(leaver?.spray(relay, 1)).toMatchObject({ ok: false, reason: "over" });
    expect(phones[2]?.spray(relay, 1).ok).toBe(true);
  });

  it("keeps an amount someone had already collected in the books", async () => {
    const { relay, code, phones } = await party(2);
    const phone = phones[1];
    if (!phone) throw new Error("No guest");
    relay.chain.settleFromOutside(phone.channel, dollars(20n));
    phone.spray(relay, 5);
    relay.parties.end(code);
    await relay.settler.idle();
    const guest = relay.parties.view(code, false).guests[1];
    expect(guest?.paid).toBe(String(phone.total));
    expect(guest?.returned).toBe(String(dollars(100n) - phone.total));
  });

  it("is tried again when the first try failed and the party goes on", async () => {
    const { relay, code, phones, contract } = await party(3);
    const leaver = phones[2];
    const budget = relay.chain.ledger.get(leaver?.channel ?? "");
    if (!budget) throw new Error("No budget");
    budget.closesAt = 9000;
    relay.chain.trouble = { refuse: new Set([budget.channel]) };
    await relay.parties.watchBudgets();
    await relay.settler.idle();
    expect(statesOf(relay, code)).toEqual(["open", "open", "failed"]);
    relay.chain.trouble = {};
    await relay.parties.watchBudgets();
    await relay.settler.idle();
    expect(statesOf(relay, code)).toEqual(["open", "open", "closed"]);
    expect(received(relay, contract)).toBe(leaver?.total);
  });

  it("accounts for money the guest added to the budget later", async () => {
    const { relay, code, phones } = await party(2);
    const budget = relay.chain.ledger.get(phones[1]?.channel ?? "");
    if (!budget) throw new Error("No budget");
    budget.balance += dollars(50n);
    relay.parties.end(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false).guests[1]).toMatchObject({
      deposit: String(dollars(150n)),
      paid: String(dollars(20n)),
      returned: String(dollars(130n)),
    });
    expectTrueBooks(relay, code);
  });
});
