import { dollars } from "@largesse/core/money";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { booksOf, checkOf, isBalanced, looseEnds, payoutWaits, shortfall } from "./books";
import type { Guest, Party } from "./types";
import { looseEndLines } from "./views";

const usd = (amount: number) => dollars(BigInt(amount));
const guest = (change: Partial<Guest>): Guest => ({
  id: "ada",
  name: "Ada",
  place: null,
  hidden: false,
  channel: "C",
  deposit: usd(100),
  sprayed: usd(20),
  state: "closed",
  paid: usd(20),
  returned: usd(80),
  remaining: 0n,
  openHash: null,
  settlementHash: "h",
  ...change,
});
const bounced = guest({ state: "refund_pending", returned: 0n, remaining: usd(80) });
const untouched = guest({ state: "failed", paid: null, returned: null, remaining: null });
const party = (guests: Guest[], received: number, held = 0): Party => ({
  code: "BKT4WX",
  name: "Mama turns 60",
  celebrantName: "Mama",
  celebrantAddress: "G",
  hostName: "Kemi",
  date: null,
  demo: false,
  status: "partial",
  contract: "C",
  createHash: null,
  guests,
  recent: [],
  settlement: { hashes: ["h"], received: usd(received), held: usd(held) },
  here: [],
});

describe("the books of a party", () => {
  it("balance when everything went where it should", () => {
    const books = booksOf(party([guest({}), guest({})], 40));
    expect(books).toMatchObject({ deposited: usd(200), paid: usd(40), returned: usd(160) });
    expect(isBalanced(books)).toBe(true);
  });

  it("count a bounced refund and an uncollected budget as still in the budgets", () => {
    const books = booksOf(party([guest({}), bounced, untouched], 40));
    expect(books.remaining).toBe(usd(180));
    expect(isBalanced(books)).toBe(true);
  });

  it("tell what left the budgets from what reached the celebrant", () => {
    const books = booksOf(party([guest({})], 0, 20));
    expect(books).toMatchObject({ paid: usd(20), received: 0n, held: usd(20) });
    expect(isBalanced(books)).toBe(true);
    expect(isBalanced({ ...books, held: 0n })).toBe(false);
  });
});

describe("the register's check", () => {
  it.each([
    ["everything went out", guest({}), "matches"],
    ["the celebrant was paid but the refund bounced", bounced, "refund"],
    ["the celebrant got less than was sprayed", guest({ sprayed: usd(25) }), "differs"],
    ["part of the deposit is unaccounted for", guest({ returned: usd(79) }), "differs"],
    ["something is still in the budget", guest({ remaining: usd(1) }), "differs"],
    ["it hasn't been collected", untouched, "pending"],
  ])("when %s", (_, one, check) => {
    expect(checkOf(one, false)).toBe(check);
  });

  it("isn't complete while the celebrant's part hasn't arrived", () => {
    expect(checkOf(guest({}), true)).toBe("payout");
    expect(checkOf(bounced, true)).toBe("refund");
    // Nothing of this budget is on its way to anybody.
    expect(checkOf(guest({ sprayed: 0n, paid: 0n, returned: usd(100) }), true)).toBe("matches");
  });
});

describe("a payout", () => {
  it("waits until the celebrant has everything that was collected", () => {
    expect(payoutWaits(party([guest({}), guest({})], 40))).toBe(false);
    expect(payoutWaits(party([guest({}), guest({})], 20, 20))).toBe(true);
    expect(payoutWaits(party([guest({})], 0))).toBe(true);
  });
});

describe("what can't be collected any more", () => {
  it("counts only budgets that are empty", () => {
    const emptied = guest({ paid: usd(5), returned: usd(95) });
    expect(shortfall(party([guest({}), emptied], 25))).toBe(usd(15));
    expect(shortfall(party([guest({}), bounced, untouched], 40))).toBe(0n);
    // Someone may have collected a note the server never saw. That isn't missing.
    expect(shortfall(party([guest({ paid: usd(21), returned: usd(79) })], 21))).toBe(0n);
  });
});

describe("what is left to do", () => {
  it("names every open end, and none when there are none", () => {
    const open = party([guest({}), bounced, untouched], 20, 20);
    expect(looseEnds(open)).toEqual({
      unsettled: 1,
      refunds: 1,
      refundAmount: usd(80),
      held: usd(20),
      unseen: 0n,
    });
    expect(looseEndLines(open)).toEqual([
      copy.console.partial(1),
      copy.console.held("Mama", "$20"),
      copy.console.refunds(1, "$80"),
    ]);
    expect(looseEndLines(party([guest({})], 20))).toEqual([]);
    expect(looseEndLines(party([guest({})], 0))).toEqual([copy.console.unseen("Mama", "$20")]);
  });
});
