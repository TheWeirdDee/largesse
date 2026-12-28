import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { auditParty, type Evidence, type Movement } from "../src/audit.js";
import { signCommitment } from "../src/commitment.js";
import { bytesToHex } from "../src/hex.js";
import { dollars } from "../src/money.js";
import type { GuestTotal, WireParty } from "../src/wire.js";

const contractAt = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const NETWORK = Networks.TESTNET;
const [PARTY, TOKEN, ELSEWHERE] = [contractAt(1), contractAt(2), contractAt(3)];
const CELEBRANT = Keypair.random().publicKey();
const EXPECTED = { network: NETWORK, token: TOKEN, partyWasm: "aa", channelWasm: "bb" };

interface Seat {
  signed: bigint;
  collected: bigint;
  /** Dollars that are still in the budget. */
  left?: bigint;
}

/** A made-up party of $100 budgets, with every record in order. Tests then spoil one thing. */
function party(seats: Seat[], held = 0n) {
  const guests = seats.map(({ signed, collected, left = 0n }, i) => {
    const [key, funder, channel] = [
      Keypair.random(),
      Keypair.random().publicKey(),
      contractAt(10 + i),
    ];
    const total = (amount: bigint) => ({
      channel,
      amount: String(dollars(amount)),
      signature: bytesToHex(signCommitment(key, NETWORK, channel, dollars(amount))),
    });
    return { key, funder, channel, signed, collected, left, total };
  });
  const move = (from: string, to: string, amount: bigint): Movement[] =>
    amount > 0n ? [{ from, to, amount: dollars(amount), hash: `${from}-${to}` }] : [];
  const all = guests.reduce((sum, { collected }) => sum + collected, 0n);
  const evidence: Evidence = {
    expected: EXPECTED,
    party: PARTY,
    contract: {
      wasm: "aa",
      celebrant: CELEBRANT,
      token: TOKEN,
      settler: Keypair.random().publicKey(),
      channelWasm: "bb",
    },
    totals: [
      {
        network: NETWORK,
        party: PARTY,
        token: TOKEN,
        totals: guests
          .filter(({ signed }) => signed > 0n)
          .map(({ total, signed }) => total(signed)),
      },
    ],
    roster: guests.map(({ channel }) => channel),
    budgets: new Map(
      guests.map(({ key, funder, channel, collected, left }) => [
        channel,
        {
          channel,
          wasm: "bb",
          token: TOKEN,
          funder,
          commitmentKey: bytesToHex(key.rawPublicKey()),
          to: PARTY,
          waitLedgers: 8640,
          withdrawn: dollars(collected),
          closesAt: null,
          balance: dollars(left),
        },
      ]),
    ),
    held: dollars(held),
    movements: [
      ...guests.flatMap(({ funder, channel, collected, left }) => [
        ...move(funder, channel, 100n),
        ...move(channel, PARTY, collected),
        ...move(channel, funder, 100n - collected - left),
      ]),
      ...move(PARTY, CELEBRANT, all - held),
    ],
    register: null,
  };
  return { evidence, guests };
}

/** What an honest server shows for a party made above. */
function registerOf({ guests }: ReturnType<typeof party>): WireParty {
  return {
    code: "222222",
    name: "Made up",
    celebrantName: "Mama",
    celebrantAddress: CELEBRANT,
    hostName: "Kemi",
    date: null,
    demo: false,
    status: "settled",
    contract: PARTY,
    createHash: null,
    recent: [],
    guests: guests.map(({ channel, signed, collected, left }, i) => ({
      id: String(i),
      name: "Ada",
      place: null,
      hidden: false,
      channel,
      deposit: String(dollars(100n)),
      sprayed: String(dollars(signed)),
      state: "closed",
      paid: String(dollars(collected)),
      returned: String(dollars(100n - collected - left)),
      remaining: String(dollars(left)),
      openHash: null,
      settlementHash: null,
    })),
    settlement: {
      hashes: [],
      received: String(dollars(guests.reduce((sum, { collected }) => sum + collected, 0n))),
      held: "0",
    },
  };
}

const at = <T>(items: T[], i: number): T => {
  const item = items[i];
  if (item === undefined) throw new Error("Nothing there");
  return item;
};
const kinds = (evidence: Evidence) => {
  const { outcome, findings } = auditParty(evidence);
  return [outcome, ...findings.map(({ kind }) => kind)];
};
const settled = (): Seat[] => [
  { signed: 37n, collected: 37n },
  { signed: 90n, collected: 90n },
];

describe("a party with every record in order", () => {
  it("is verified, with every amount from the ledger", () => {
    const { evidence } = party(settled());
    const verdict = auditParty(evidence);
    expect(verdict).toMatchObject({
      outcome: "verified",
      collected: dollars(127n),
      received: dollars(127n),
      findings: [],
    });
    expect(verdict.budgets[0]).toMatchObject({
      signed: dollars(37n),
      collected: dollars(37n),
      returned: dollars(63n),
      deposited: dollars(100n),
      remaining: 0n,
    });
  });

  it("agrees with an honest register", () => {
    const made = party(settled());
    expect(kinds({ ...made.evidence, register: registerOf(made) })).toEqual(["verified"]);
  });
});

describe("signed totals", () => {
  it("notices a settlement with an older total than the newest one handed over", () => {
    const made = party([{ signed: 37n, collected: 25n }]);
    const old = { ...at(made.evidence.totals, 0), totals: [at(made.guests, 0).total(25n)] };
    const evidence = { ...made.evidence, totals: [old, ...made.evidence.totals] };
    const { outcome, findings } = auditParty(evidence);
    // The guest may have signed the newer one afterwards, or never sent it.
    expect(outcome).toBe("disputed");
    expect(findings).toMatchObject([{ kind: "uncollected", text: expect.stringContaining("$12") }]);
  });

  it("blames the server only for what its own register says it accepted", () => {
    const made = party([{ signed: 37n, collected: 25n }]);
    const register = registerOf(made);
    expect(kinds({ ...made.evidence, register })).toEqual(["wrong", "underpaid"]);

    const seat = at(register.guests, 0);
    const guests = [{ ...seat, sprayed: String(dollars(30n)) }];
    const { outcome, findings } = auditParty({
      ...made.evidence,
      register: { ...register, guests },
    });
    expect(outcome).toBe("wrong");
    expect(findings.map(({ kind, text }) => [kind, text])).toEqual([
      ["underpaid", expect.stringContaining("$5 is out of reach")],
      ["uncollected", expect.stringContaining("$7 is out of reach")],
      ["register", "The register says $30 was accepted. The guest signed $37."],
    ]);
  });

  it("can't notice it when only the old total is handed over", () => {
    const made = party([{ signed: 25n, collected: 25n }]);
    expect(kinds(made.evidence)).toEqual(["verified"]);
  });

  it("says when the evidence is older than the settlement", () => {
    const made = party([{ signed: 25n, collected: 37n }]);
    expect(kinds(made.evidence)).toEqual(["incomplete", "older"]);
  });

  it("says when the register shows more than the evidence covers", () => {
    const made = party([{ signed: 25n, collected: 25n }]);
    const register = registerOf(made);
    at(register.guests, 0).sprayed = String(dollars(37n));
    expect(kinds({ ...made.evidence, register })).toEqual(["incomplete", "older"]);
  });

  it.each([
    ["a changed amount", (one: { amount: string }) => ({ ...one, amount: String(dollars(38n)) })],
    [
      "a changed signature",
      (one: { signature: string }) => ({ ...one, signature: `00${one.signature.slice(2)}` }),
    ],
    ["a signature that isn't one", (one: object) => ({ ...one, signature: "hello" })],
    ["an amount that isn't one", (one: object) => ({ ...one, amount: "-1" })],
  ])("turns down %s", (_, spoil) => {
    const made = party(settled());
    const file = at(made.evidence.totals, 0);
    const totals = [{ ...file, totals: [spoil(at(file.totals, 0)), at(file.totals, 1)] }];
    expect(kinds({ ...made.evidence, totals: totals as Evidence["totals"] })).toEqual([
      "wrong",
      "signature",
      "missing",
    ]);
  });

  it("turns down a total one guest signed when it's put on another's budget", () => {
    const made = party(settled());
    const file = at(made.evidence.totals, 0);
    const moved = { ...at(file.totals, 0), channel: at(made.guests, 1).channel };
    const evidence = { ...made.evidence, totals: [{ ...file, totals: [...file.totals, moved] }] };
    expect(kinds(evidence)).toEqual(["wrong", "signature"]);
  });

  it("turns down a signed total above everything that was paid in", () => {
    const made = party([{ signed: 101n, collected: 0n, left: 100n }]);
    expect(kinds(made.evidence)).toEqual(["wrong", "beyond", "unsigned", "refund"]);
  });

  it("turns down totals for another network or another party", () => {
    const made = party(settled());
    const file = at(made.evidence.totals, 0);
    const spoiled = [
      { ...file, network: "Public Global Stellar Network ; September 2015" },
      { ...file, party: ELSEWHERE },
    ];
    expect(kinds({ ...made.evidence, totals: [...spoiled, file] })).toEqual([
      "wrong",
      "network",
      "party",
    ]);
  });
});

describe("guests who are left out", () => {
  const without = (made: ReturnType<typeof party>, i: number): Evidence => {
    const file = at(made.evidence.totals, 0);
    const { channel } = at(made.guests, i);
    return {
      ...made.evidence,
      totals: [{ ...file, totals: file.totals.filter((one) => one.channel !== channel) }],
    };
  };

  it("names a guest of the roster whose money moved and whose total isn't there", () => {
    expect(kinds(without(party(settled()), 1))).toEqual(["wrong", "missing"]);
  });

  it("names a guest the register says sprayed, although nothing was collected", () => {
    const made = party([
      { signed: 5n, collected: 0n },
      { signed: 90n, collected: 90n },
    ]);
    expect(kinds({ ...without(made, 0), register: registerOf(made) })).toEqual([
      "wrong",
      "missing",
    ]);
  });

  it("can't tell a guest who never sprayed from one left out, and says so", () => {
    const made = party([
      { signed: 0n, collected: 0n },
      { signed: 90n, collected: 90n },
    ]);
    expect(kinds(made.evidence)).toEqual(["incomplete", "unsigned"]);
  });

  it("takes the register's word for a guest who never sprayed, and says that it does", () => {
    const made = party([
      { signed: 0n, collected: 0n },
      { signed: 90n, collected: 90n },
    ]);
    expect(kinds({ ...made.evidence, register: registerOf(made) })).toEqual(["verified", "silent"]);
  });

  it("proves no total at all when none was handed over, but still follows the money", () => {
    const made = party(settled());
    const { outcome, received, findings } = auditParty({ ...made.evidence, totals: [] });
    expect([outcome, received]).toEqual(["incomplete", dollars(127n)]);
    expect(findings).toMatchObject([{ kind: "unsigned", channel: null }]);
  });

  it("can't miss somebody no list mentions, and only the party's own money shows it", () => {
    const made = party(settled());
    const evidence = { ...without(made, 1), roster: [at(made.guests, 0).channel] };
    // Another guest's $90 reached the party, so the listed budgets don't explain what arrived.
    const { collected, received } = auditParty(evidence);
    expect([collected, received]).toEqual([dollars(37n), dollars(127n)]);
    expect(kinds(evidence)).toEqual(["incomplete", "unlisted"]);
  });

  it("points out a budget for the party that the register doesn't have", () => {
    const made = party([...settled(), { signed: 0n, collected: 0n, left: 100n }]);
    const register = registerOf(made);
    register.guests.pop();
    expect(kinds({ ...made.evidence, register })).toEqual([
      "incomplete",
      "unsigned",
      "refund",
      "stranger",
    ]);
  });
});

describe("contracts", () => {
  const spoiled = (change: (made: ReturnType<typeof party>) => void) => {
    const made = party(settled());
    change(made);
    return kinds(made.evidence);
  };
  const contractOf = ({ evidence }: ReturnType<typeof party>) => {
    if (!evidence.contract) throw new Error("No contract");
    return evidence.contract;
  };
  const budgetOf = (made: ReturnType<typeof party>) => {
    const budget = made.evidence.budgets.get(at(made.guests, 0).channel);
    if (!budget) throw new Error("No budget");
    return budget;
  };

  it("have to exist, run our code and be set up our way", () => {
    expect(spoiled((made) => Object.assign(made.evidence, { contract: null }))).toContain("party");
    for (const field of ["wasm", "token", "channelWasm"] as const) {
      expect(spoiled((made) => Object.assign(contractOf(made), { [field]: ELSEWHERE }))).toEqual([
        "wrong",
        "party",
      ]);
    }
  });

  it("don't count as budgets when they run other code, or belong to someone else", () => {
    for (const field of ["wasm", "to", "token"] as const) {
      const found = spoiled((made) => Object.assign(budgetOf(made), { [field]: ELSEWHERE }));
      expect(found.slice(0, 2)).toEqual(["wrong", "budget"]);
    }
    const gone = spoiled((made) => made.evidence.budgets.delete(at(made.guests, 0).channel));
    expect(gone.slice(0, 2)).toEqual(["wrong", "budget"]);
  });

  it("have to pay the celebrant the register names", () => {
    const made = party(settled());
    const register = { ...registerOf(made), celebrantAddress: Keypair.random().publicKey() };
    expect(kinds({ ...made.evidence, register })).toEqual(["wrong", "register"]);
  });
});

describe("where the money is", () => {
  it("says what can still be collected and what can still be taken back", () => {
    const { evidence } = party([{ signed: 37n, collected: 5n, left: 95n }]);
    const { outcome, findings } = auditParty(evidence);
    expect(outcome).toBe("outstanding");
    expect(findings).toMatchObject([
      { kind: "owed", amount: dollars(32n) },
      { kind: "refund", amount: dollars(63n) },
    ]);
  });

  it("splits what was signed into what is reachable and what is lost", () => {
    // The guest took money back that was signed for, and $10 came in again later.
    const { evidence } = party([{ signed: 60n, collected: 20n, left: 10n }]);
    expect(kinds(evidence)).toEqual(["disputed", "owed", "uncollected"]);
  });

  it("says when the party contract still holds the payout", () => {
    const { evidence } = party(settled(), 90n);
    const { outcome, received, findings } = auditParty(evidence);
    expect([outcome, received]).toEqual(["outstanding", dollars(37n)]);
    expect(findings).toMatchObject([{ kind: "payout", amount: dollars(90n) }]);
  });

  it("raises the alarm when money leaves for anybody else", () => {
    const made = party(settled());
    for (const from of [PARTY, at(made.guests, 0).channel]) {
      const movements = made.evidence.movements.map((one) =>
        one.from === from ? { ...one, to: ELSEWHERE } : one,
      );
      expect(kinds({ ...made.evidence, movements })).toContain("astray");
    }
  });

  it("doesn't call a refund proven when its transfers weren't found", () => {
    const made = party(settled());
    const { channel, funder } = at(made.guests, 0);
    const movements = made.evidence.movements.filter(
      ({ from, to }) => from !== channel || to !== funder,
    );
    const { outcome, budgets, findings } = auditParty({ ...made.evidence, movements });
    expect(outcome).toBe("incomplete");
    expect(findings).toMatchObject([{ kind: "history", channel }]);
    expect(at(budgets, 0)).toMatchObject({ returned: null, collected: dollars(37n) });
  });

  it("says when a balance can't be seen, and never takes it for nothing", () => {
    const made = party(settled());
    expect(kinds({ ...made.evidence, held: null })).toEqual(["incomplete", "history"]);
  });
});

describe("a register that isn't true", () => {
  it.each([
    ["sprayed", 5n],
    ["paid", 90n],
    ["returned", 64n],
    ["deposit", 50n],
    ["remaining", 1n],
  ] as const)("is caught when %s is off", (field, amount) => {
    const made = party(settled());
    const register = registerOf(made);
    Object.assign(at(register.guests, 0), { [field]: String(dollars(amount)) });
    expect(kinds({ ...made.evidence, register })).toEqual(["wrong", "register"]);
  });

  it("is caught when it says more arrived", () => {
    const made = party(settled());
    const register = registerOf(made);
    if (register.settlement) register.settlement.received = String(dollars(128n));
    expect(kinds({ ...made.evidence, register })).toEqual(["wrong", "register"]);
  });
});

describe("one guest's own total", () => {
  /** What a guest downloads: their total, and nothing about anybody else. */
  const own = (made: ReturnType<typeof party>, at: number, amount: bigint): GuestTotal => {
    const guest = made.guests[at];
    if (!guest) throw new Error("No such guest");
    const { channel, funder, total } = guest;
    const about = { channel, funder, deposit: String(dollars(100n)), openHash: null, recover: "" };
    return { network: NETWORK, party: PARTY, token: TOKEN, totals: [total(amount)], guest: about };
  };
  const two = () =>
    party([
      { signed: 37n, collected: 37n },
      { signed: 20n, collected: 20n },
    ]);

  it("proves that guest's part, and accuses nobody of leaving the others out", () => {
    const made = two();
    const { outcome, findings, budgets } = auditParty({
      ...made.evidence,
      totals: [own(made, 0, 37n)],
      register: registerOf(made),
    });
    expect(outcome).toBe("incomplete");
    expect(findings).toEqual([
      expect.objectContaining({ kind: "unsigned", channel: made.guests[1]?.channel }),
    ]);
    expect(budgets[0]).toMatchObject({ signed: dollars(37n), collected: dollars(37n) });
  });

  it("is enough for the whole party when every guest hands theirs in", () => {
    const made = two();
    const totals = [own(made, 0, 37n), own(made, 1, 20n)];
    expect(auditParty({ ...made.evidence, totals, register: registerOf(made) }).outcome).toBe(
      "verified",
    );
  });

  it("disagrees with the host's file, the register and the settlement, and proves neither side", () => {
    const made = party([{ signed: 25n, collected: 25n }]);
    const { outcome, findings } = auditParty({
      ...made.evidence,
      totals: [...made.evidence.totals, own(made, 0, 37n)],
      register: registerOf(made),
    });
    expect(outcome).toBe("disputed");
    expect(findings.map(({ kind }) => kind)).toEqual(["uncollected", "register"]);
    expect(findings[1]?.text).toBe("The register says $25 was accepted. The guest signed $37.");
  });

  it("can't be made up", () => {
    const made = two();
    const file = own(made, 0, 37n);
    const totals = [
      { ...file, totals: file.totals.map((one) => ({ ...one, amount: "900000000" })) },
    ];
    const { outcome, findings } = auditParty({ ...made.evidence, totals });
    expect(outcome).toBe("wrong");
    expect(findings).toContainEqual(expect.objectContaining({ kind: "signature" }));
  });
});
