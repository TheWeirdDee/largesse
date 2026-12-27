import { dollars } from "@largesse/core";
import { describe, expect, it } from "vitest";
import { FakeChain } from "./fake-chain.js";
import { newGuest, newParty, open, type Relay } from "./setup.js";

/**
 * Refunds that bounce, the way the channel contract does it: `close` pays the celebrant's part,
 * tries to send the rest back, ignores the answer and succeeds. The money stays in the budget.
 */
class BouncingChain extends FakeChain {
  override async send(envelope: string) {
    await super.send(envelope);
    const outcome = this.transactions.get(envelope)?.outcome;
    if (outcome?.state !== "confirmed") return;
    for (const move of outcome.closed) {
      const budget = this.ledger.get(move.channel);
      if (!budget || move.refunded === 0n) continue;
      budget.balance = move.refunded;
      move.held = move.refunded;
      move.refunded = 0n;
    }
  }
}

describe("the audited defect", () => {
  it("$20 in, $5 sprayed, and a $15 refund that fails isn't a settled party", async () => {
    const relay = open(undefined, new BouncingChain());
    const code = await newParty(relay);
    const phone = await newGuest(relay, code, dollars(20n));
    phone.spray(relay, 5);
    relay.parties.end(code);
    await relay.settler.idle();

    // The real transaction succeeded, the celebrant has $5 and $15 is still in the contract.
    const { contract, status, guests } = relay.parties.view(code, true);
    expect(relay.chain.received.get(contract)).toBe(dollars(5n));
    expect(relay.chain.ledger.get(phone.channel)?.balance).toBe(dollars(15n));

    expect({ status, state: guests[0]?.state }).not.toEqual({ status: "settled", state: "closed" });
    expect(status).toBe("partial");
    expect(guests[0]).toMatchObject({
      state: "refund_pending",
      deposit: String(dollars(20n)),
      sprayed: String(dollars(5n)),
      paid: String(dollars(5n)),
      returned: "0",
      remaining: String(dollars(15n)),
    });
  });
});

/** Two guests with $100 each. The first sprays $20 and the second $25. */
async function party(relay = open()) {
  const code = await newParty(relay);
  const phones = [await newGuest(relay, code), await newGuest(relay, code)];
  phones[0]?.spray(relay, 20);
  phones[1]?.spray(relay, 20);
  phones[1]?.spray(relay, 5);
  const contract = relay.store.party(code)?.contract ?? "";
  const channels = phones.map(({ channel }) => channel);
  const funders = channels.map((channel) => relay.chain.ledger.get(channel)?.funder ?? "");
  const end = async () => {
    relay.parties.end(code);
    await relay.settler.idle();
  };
  return { relay, code, phones, contract, channels, funders, end };
}
const payout = (relay: Relay, code: string) => {
  const { status, settlement } = relay.parties.view(code, true);
  return { status, received: settlement?.received, held: settlement?.held };
};

describe("a Stellar node that's behind", () => {
  it("can't turn a payout that's still waiting into one that arrived", async () => {
    const { relay, code, contract, channels, end } = await party();
    const before = relay.chain.read([...channels, contract]);
    relay.chain.trouble = { payoutHeld: true };
    await end();
    const waiting = { status: "partial", received: "0", held: String(dollars(45n)) };
    expect(payout(relay, code)).toEqual(waiting);

    // Before the settlement the party contract held nothing. That isn't news about the payout.
    relay.chain.trouble = { payoutHeld: true, behind: before };
    await relay.settler.recheck(code);
    expect(payout(relay, code)).toEqual(waiting);
  });

  it("can't undo what is known about a refund, after a restart either", async () => {
    const { relay, code, contract, channels, funders, end } = await party();
    const before = relay.chain.read([...channels, contract]);
    relay.chain.trouble = { cannotReceive: new Set(funders.slice(0, 1)) };
    await end();
    const known = relay.parties.view(code, true).guests;
    expect(known[0]).toMatchObject({ state: "refund_pending", remaining: String(dollars(80n)) });

    relay.chain.trouble = { ...relay.chain.trouble, behind: before };
    const restarted = open(relay.path, relay.chain);
    await restarted.settler.recheck(code);
    expect(restarted.parties.view(code, true).guests).toEqual(known);
  });
});

describe("a party balance the ledger doesn't show", () => {
  it("isn't taken for a payout that arrived", async () => {
    const { relay, code, contract, end } = await party();
    relay.chain.trouble = { payoutHeld: true, unseen: new Set([contract]) };
    await end();
    expect(payout(relay, code)).toMatchObject({ status: "partial", received: "0" });

    relay.chain.trouble = { payoutHeld: true };
    await relay.settler.recheck(code);
    await relay.settler.idle();
    expect(payout(relay, code)).toMatchObject({ status: "partial", held: String(dollars(45n)) });

    relay.chain.trouble = {};
    relay.parties.retry(code);
    await relay.settler.idle();
    const paid = { status: "settled", received: String(dollars(45n)), held: "0" };
    expect(payout(relay, code)).toEqual(paid);
    expect(relay.chain.received.get(contract)).toBe(dollars(45n));
  });

  it("isn't missed when nobody sprayed, because then there never was one", async () => {
    const relay = open();
    const code = await newParty(relay);
    await newGuest(relay, code);
    relay.parties.end(code);
    await relay.settler.idle();
    expect(payout(relay, code)).toEqual({ status: "settled", received: "0", held: "0" });
  });
});

describe("a budget its guest emptied before we collected from it", () => {
  it("never counts the sprayed money as paid", async () => {
    const { relay, code, contract, channels, end } = await party();
    const budget = relay.chain.ledger.get(channels[0] ?? "");
    if (!budget) throw new Error("No budget");
    // The guest waited out the 12 hours while the server was away, and took everything back.
    budget.closesAt = 900;
    budget.balance = 0n;
    await end();
    expect(payout(relay, code)).toEqual({
      status: "settled",
      received: String(dollars(25n)),
      held: "0",
    });
    expect(relay.chain.received.get(contract)).toBe(dollars(25n));
    expect(relay.parties.view(code, true).guests[0]).toMatchObject({
      state: "closed",
      sprayed: String(dollars(20n)),
      paid: "0",
      returned: String(dollars(100n)),
      remaining: "0",
    });
  });
});

describe("one party where everything happens at once", () => {
  it("follows every cent, and never pays anybody twice", async () => {
    const relay = open();
    const code = await newParty(relay);
    const deposits = [dollars(100n), dollars(7n), 123_456_789n, dollars(50n)];
    const phones = [];
    for (const deposit of deposits) phones.push(await newGuest(relay, code, deposit));
    for (const phone of phones) phone.spray(relay, 5);
    const { chain } = relay;
    const contract = relay.store.party(code)?.contract ?? "";
    const [, bounced, odd, refused] = phones.map(({ channel }) => channel);
    const funder = chain.ledger.get(bounced ?? "")?.funder ?? "";

    const states = () => relay.parties.view(code, true).guests.map(({ state }) => state);
    /** Every unit is in exactly one place, and the books say which. */
    const reconcile = () => {
      const { guests, settlement } = relay.parties.view(code, true);
      let collected = 0n;
      for (const [i, { channel, deposit, paid, returned, remaining }] of guests.entries()) {
        const budget = chain.ledger.get(channel);
        expect(BigInt(deposit)).toBe(deposits[i]);
        expect(BigInt(paid ?? 0) + BigInt(returned ?? 0) + BigInt(remaining ?? 0)).toBe(
          deposits[i],
        );
        expect([paid, remaining]).toEqual([String(budget?.withdrawn), String(budget?.balance)]);
        collected += BigInt(paid ?? 0);
      }
      expect(BigInt(settlement?.received ?? 0)).toBe(chain.received.get(contract) ?? 0n);
      expect(BigInt(settlement?.received ?? 0) + BigInt(settlement?.held ?? 0)).toBe(collected);
    };

    // One refund bounces, one budget is refused, and the celebrant's account can't take a dollar.
    chain.trouble = {
      cannotReceive: new Set([funder]),
      refuse: new Set([refused ?? ""]),
      payoutHeld: true,
    };
    relay.parties.end(code);
    await relay.settler.idle();
    expect(states()).toEqual(["closed", "refund_pending", "closed", "failed"]);
    expect(payout(relay, code)).toEqual({
      status: "partial",
      received: "0",
      held: String(dollars(15n)),
    });
    expect(chain.ledger.get(odd ?? "")).toMatchObject({ withdrawn: dollars(5n), balance: 0n });
    reconcile();

    // The celebrant is fixed first, then the refused budget, and the refund last.
    chain.trouble = { cannotReceive: new Set([funder]), refuse: new Set([refused ?? ""]) };
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(payout(relay, code)).toMatchObject({ status: "partial", held: "0" });
    reconcile();

    chain.trouble = { cannotReceive: new Set([funder]) };
    relay.parties.retry(code);
    await relay.settler.idle();
    expect(states()).toEqual(["closed", "refund_pending", "closed", "closed"]);
    expect(payout(relay, code).status).toBe("partial");
    reconcile();

    chain.trouble = {};
    for (let i = 0; i < 3; i++) {
      relay.parties.retry(code);
      await relay.settler.idle();
      expect(payout(relay, code)).toEqual({
        status: "settled",
        received: String(dollars(20n)),
        held: "0",
      });
      reconcile();
    }
    expect(chain.received.get(contract)).toBe(dollars(20n));
  });
});
