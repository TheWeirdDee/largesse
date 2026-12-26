import { dollars } from "@largesse/core";
import { describe, expect, it } from "vitest";
import { BATCH_SIZE } from "../src/settler.js";
import { newGuest, newParty, open, type Phone, type Relay } from "./setup.js";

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

describe("ending a party", () => {
  it("pays every last total in batches and gives back the rest", async () => {
    const { relay, code, phones, contract } = await party(26);
    relay.parties.end(code);
    await relay.settler.idle();
    const view = relay.parties.view(code, false);
    expect(view.status).toBe("settled");
    expect(view.settlement?.hashes).toHaveLength(Math.ceil(26 / BATCH_SIZE));
    expect(view.settlement?.paid).toBe(String(total(phones)));
    expect(received(relay, contract)).toBe(total(phones));
    for (const guest of view.guests) {
      expect(guest.state).toBe("closed");
      expect(guest.paid).toBe(guest.sprayed);
      expect(BigInt(guest.paid ?? 0) + BigInt(guest.returned ?? 0)).toBe(BigInt(guest.deposit));
    }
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
    await relay.settler.idle();
    expect(relay.parties.view(code, false).settlement?.hashes).toHaveLength(1);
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
      settlement: { held: true, paid: "0" },
    });
    relay.chain.trouble = {};
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(relay.parties.view(code, false)).toMatchObject({
      status: "settled",
      settlement: { held: false, paid: String(total(phones)) },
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
      relay.store.moveStates(code, "open", "closing");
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
    expect(leaver?.spray(relay, 1)).toMatchObject({ ok: false, reason: "over" });
    expect(phones[2]?.spray(relay, 1).ok).toBe(true);
  });

  it("keeps an amount someone had already collected in the books", async () => {
    const { relay, code, phones } = await party(2);
    const phone = phones[1];
    const budget = relay.chain.ledger.get(phone?.channel ?? "");
    if (!budget || !phone) throw new Error("No budget");
    budget.withdrawn = dollars(20n);
    budget.balance -= dollars(20n);
    phone.spray(relay, 5);
    relay.parties.end(code);
    await relay.settler.idle();
    const guest = relay.parties.view(code, false).guests[1];
    expect(guest?.paid).toBe(String(phone.total));
    expect(guest?.returned).toBe(String(dollars(100n) - phone.total));
  });
});
