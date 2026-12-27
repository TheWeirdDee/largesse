import { dollars } from "@largesse/core/money";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { booksOf, checkOf, isBalanced, looseEnds } from "./books";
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
    expect(checkOf(one)).toBe(check);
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
    });
    expect(looseEndLines(open)).toEqual([
      copy.console.partial(1),
      copy.console.held("Mama", "$20"),
      copy.console.refunds(1, "$80"),
    ]);
    expect(looseEndLines(party([guest({})], 20))).toEqual([]);
  });
});
