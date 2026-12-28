/**
 * Judges a party from evidence alone: totals its guests signed, and what the ledger says. It trusts
 * neither the party server nor whoever handed over the evidence, and says what it couldn't tell.
 *
 * A signature proves what its guest signed, and nothing else. A guest can sign any total, at any
 * time, and show it to nobody. The server signs nothing when it accepts a note, so that it did is
 * only as sure as whoever says so. The one witness against the server is its own register.
 * Runs in Node only, like the signature check it uses.
 */
import { hexToBytes } from "./hex.js";
import type { Budget } from "./ledger.js";
import { formatAmount } from "./money.js";
import { verifyCommitment } from "./verify.js";
import type { GuestTotal, SignedTotals, WireParty } from "./wire.js";

/** What a party has to be made of. Taken from this repository, not from the party. */
export interface Expected {
  network: string;
  token: string;
  partyWasm: string;
  channelWasm: string;
}

/** The party contract as the ledger has it. */
export interface PartyContract {
  wasm: string | null;
  celebrant: string;
  token: string;
  settler: string;
  channelWasm: string;
}

/** One transfer of the dollar. */
export interface Movement {
  from: string;
  to: string;
  amount: bigint;
  hash: string;
}

export interface Evidence {
  expected: Expected;
  party: string;
  contract: PartyContract | null;
  /**
   * Any number of files of signed totals. For each budget the highest valid one counts. A guest's
   * own file says nothing about the others, so nobody is missing from it.
   */
  totals: (SignedTotals | GuestTotal)[];
  /** Budgets that are known to belong to this party, wherever that is known from. */
  roster: string[];
  budgets: Map<string, Budget>;
  /** What the party contract holds. Null when it can't be seen. */
  held: bigint | null;
  movements: Movement[];
  /** What the party server shows, when there is one to compare with. */
  register: WireParty | null;
}

export type Problem =
  | "network" /* totals for another network */
  | "party" /* the party contract isn't ours, or was set up differently */
  | "budget" /* no budget of ours, or one for another party */
  | "signature" /* a total the guest didn't sign */
  | "beyond" /* a signed total above everything that was paid in */
  | "underpaid" /* settled with less than the server itself says it accepted, and out of reach now */
  | "missing" /* a guest who sprayed, and nobody handed over a total */
  | "astray" /* money that went somewhere it never should */
  | "register" /* the register says something else */;
/** Two sides say different things, and nothing here shows which of them is right. */
export type Dispute =
  | "uncollected" /* signed for and out of reach. Nobody but its bearer says it was accepted */
  | "register" /* the register shows less than the guest signed */;
export type Outstanding =
  | "owed" /* signed for, and can still be collected */
  | "refund" /* the guest can still take it back */
  | "payout" /* the party contract still holds it for the celebrant */;
export type Unknown =
  | "older" /* the evidence is older than the settlement */
  | "unsigned" /* no total, and nothing that shows there should be one */
  | "history" /* transfers we couldn't find */
  | "stranger" /* a budget for this party that the register doesn't list */
  | "unlisted" /* money reached the party from somewhere no list mentions */;

/** Only the party server says so, and no signature could show otherwise. Changes no outcome. */
export type Claim = "silent" /* a guest who is said to have sprayed nothing */;

export type Finding = { channel: string | null; text: string } & (
  | { level: "wrong"; kind: Problem }
  | { level: "disputed"; kind: Dispute }
  | { level: "outstanding"; kind: Outstanding; amount: bigint }
  | { level: "unknown"; kind: Unknown }
  | { level: "claimed"; kind: Claim }
);

export interface AuditedBudget {
  channel: string;
  funder: string | null;
  /** The highest total with a good signature. Null when there is none. */
  signed: bigint | null;
  collected: bigint;
  remaining: bigint;
  /** Null when some of the transfers couldn't be found. */
  deposited: bigint | null;
  returned: bigint | null;
}

export interface Verdict {
  /** `verified` needs every dollar at rest and nothing unknown. It allows what is `claimed`. */
  outcome: "verified" | "outstanding" | "incomplete" | "disputed" | "wrong";
  budgets: AuditedBudget[];
  collected: bigint;
  received: bigint;
  held: bigint | null;
  findings: Finding[];
}

const sum = (movements: Movement[]) => movements.reduce((all, { amount }) => all + amount, 0n);
const least = (a: bigint, b: bigint) => (a < b ? a : b);
/** Exact, unlike the rounded amounts on the screens. */
const inUnits = (amount: bigint) => {
  const [whole, cents = ""] = formatAmount(amount).split(".");
  return /^0*$/.test(cents) ? `$${whole}` : `$${whole}.${cents}`;
};

export function auditParty(evidence: Evidence): Verdict {
  const { party, movements, budgets, register } = evidence;
  const findings: Finding[] = [];
  const wrong = (kind: Problem, channel: string | null, text: string) =>
    findings.push({ level: "wrong", kind, channel, text });
  const disputed = (kind: Dispute, channel: string | null, text: string) =>
    findings.push({ level: "disputed", kind, channel, text });
  const outstanding = (kind: Outstanding, channel: string | null, amount: bigint, text: string) =>
    findings.push({ level: "outstanding", kind, channel, amount, text });
  const unknown = (kind: Unknown, channel: string | null, text: string) =>
    findings.push({ level: "unknown", kind, channel, text });

  checkContract(evidence, wrong);
  if (evidence.totals.length === 0) {
    unknown(
      "unsigned",
      null,
      "No signed totals were handed over, so what guests signed is unproven.",
    );
  }
  const signed = readTotals(evidence, wrong);
  const isWholeParty = evidence.totals.some((file) => !("guest" in file));

  const roster = new Set([
    ...evidence.roster,
    ...signed.keys(),
    ...(register?.guests.map(({ channel }) => channel) ?? []),
  ]);
  const audited: AuditedBudget[] = [];
  for (const channel of roster) {
    const budget = budgets.get(channel);
    if (!budget) {
      wrong("budget", channel, "The ledger has no budget at this address.");
      continue;
    }
    if (budget.wasm !== evidence.expected.channelWasm) {
      wrong("budget", channel, "It runs other code than our budgets do.");
      continue;
    }
    if (budget.to !== party || budget.token !== evidence.expected.token) {
      wrong("budget", channel, "It belongs to another party or holds another token.");
      continue;
    }
    const seat = register?.guests.find((guest) => guest.channel === channel);
    const shown = seat ? BigInt(seat.sprayed) : null;
    const { withdrawn, balance, funder } = budget;

    const [into, out] = [
      movements.filter(({ to }) => to === channel),
      movements.filter(({ from }) => from === channel),
    ];
    const returned = sum(out.filter(({ to }) => to === funder));
    const isWhole =
      sum(out.filter(({ to }) => to === party)) === withdrawn &&
      sum(into) === withdrawn + returned + balance;
    const deposited = isWhole ? sum(into) : null;
    for (const { to, amount, hash } of out) {
      if (to !== funder && to !== party) {
        wrong("astray", channel, `${inUnits(amount)} went to ${to} in ${hash}.`);
      }
    }
    if (!isWhole) {
      unknown(
        "history",
        channel,
        "Not all of its transfers were found, so its refund is unproven.",
      );
    }

    let best = signed.get(channel) ?? null;
    if (best !== null && deposited !== null && best > deposited) {
      wrong(
        "beyond",
        channel,
        `${inUnits(best)} is signed, but only ${inUnits(deposited)} paid in.`,
      );
      best = null;
    }
    if (best === null && evidence.totals.length > 0 && !isWholeParty) {
      unknown("unsigned", channel, "No total for this guest was handed over.");
    } else if (best === null && evidence.totals.length > 0) {
      if (withdrawn > 0n || (shown ?? 0n) > 0n) {
        const amount = inUnits(shown !== null && shown > withdrawn ? shown : withdrawn);
        wrong(
          "missing",
          channel,
          `This guest sprayed at least ${amount}, and no valid total is here.`,
        );
      } else if (shown === null) {
        unknown(
          "unsigned",
          channel,
          "No total for this guest. Either they never sprayed or it was left out.",
        );
      } else {
        findings.push({
          level: "claimed",
          kind: "silent",
          channel,
          text: "No total for this guest. The register says they sprayed nothing, and only it does.",
        });
      }
    } else if (best === null) {
      // Said once for the whole party.
    } else if (best > withdrawn) {
      const reachable = least(best - withdrawn, balance);
      const lost = best - withdrawn - reachable;
      if (reachable > 0n) {
        outstanding(
          "owed",
          channel,
          reachable,
          `${inUnits(reachable)} is signed and not collected.`,
        );
      }
      const told = shown === null ? 0n : least(shown, best) - withdrawn - reachable;
      const admitted = told > 0n ? told : 0n;
      if (shown !== null && admitted > 0n) {
        wrong(
          "underpaid",
          channel,
          `The register says ${inUnits(shown)} was accepted, and ${inUnits(withdrawn)} was collected. ${inUnits(admitted)} is out of reach.`,
        );
      }
      if (lost > admitted) {
        disputed(
          "uncollected",
          channel,
          `${inUnits(best)} was signed and ${inUnits(withdrawn)} collected. ${inUnits(lost - admitted)} is out of reach. The signature is the guest's. It doesn't show that the server accepted it.`,
        );
      }
    } else if (best < withdrawn) {
      unknown(
        "older",
        channel,
        `${inUnits(withdrawn)} was collected, more than the ${inUnits(best)} here. A newer total exists.`,
      );
    }
    if (best !== null && best >= withdrawn && shown !== null && shown > best) {
      unknown(
        "older",
        channel,
        `The register shows ${inUnits(shown)}, and the total here covers only ${inUnits(best)}.`,
      );
    }
    const free =
      balance - (best !== null && best > withdrawn ? least(best - withdrawn, balance) : 0n);
    if (free > 0n) {
      outstanding(
        "refund",
        channel,
        free,
        `${inUnits(free)} is still in the budget for its guest.`,
      );
    }
    if (register && !seat) {
      unknown(
        "stranger",
        channel,
        "The register doesn't list this budget. It may never have joined.",
      );
    }
    // A register that shows more than the evidence covers was dealt with above, as evidence that is
    // too old.
    if (seat?.paid && shown !== null && shown < withdrawn) {
      wrong(
        "register",
        channel,
        `The register says ${inUnits(shown)} was accepted. ${inUnits(withdrawn)} was collected.`,
      );
    } else if (best !== null && shown !== null && shown < best) {
      disputed(
        "register",
        channel,
        `The register says ${inUnits(shown)} was accepted. The guest signed ${inUnits(best)}.`,
      );
    }
    if (seat) compareSeat(seat, { withdrawn, returned, balance, deposited }, channel, wrong);
    audited.push({
      channel,
      funder,
      signed: best,
      collected: withdrawn,
      remaining: balance,
      deposited,
      returned: isWhole ? returned : null,
    });
  }

  const collected = audited.reduce((all, one) => all + one.collected, 0n);
  const money = checkPayout(evidence, new Set(audited.map(({ channel }) => channel)), {
    wrong,
    outstanding,
    unknown,
  });
  const has = (level: Finding["level"]) => findings.some((one) => one.level === level);
  return {
    outcome: has("wrong")
      ? "wrong"
      : has("disputed")
        ? "disputed"
        : has("unknown")
          ? "incomplete"
          : has("outstanding")
            ? "outstanding"
            : "verified",
    budgets: audited,
    collected,
    received: money,
    held: evidence.held,
    findings,
  };
}

type Report<K> = (kind: K, channel: string | null, text: string) => void;

function checkContract({ contract, expected, register }: Evidence, wrong: Report<Problem>) {
  if (!contract) {
    wrong("party", null, "The ledger has no party contract at this address.");
    return;
  }
  if (contract.wasm !== expected.partyWasm) {
    wrong("party", null, "The party contract runs other code than ours.");
  }
  if (contract.token !== expected.token || contract.channelWasm !== expected.channelWasm) {
    wrong("party", null, "The party contract was set up for another token or other budgets.");
  }
  if (register && register.celebrantAddress !== contract.celebrant) {
    wrong("register", null, "The register names another celebrant than the party contract.");
  }
}

/** The highest total of each budget that its guest really signed. */
function readTotals(evidence: Evidence, wrong: Report<Problem>): Map<string, bigint> {
  const { expected, party, budgets } = evidence;
  const best = new Map<string, bigint>();
  for (const file of evidence.totals) {
    if (file.network !== expected.network || file.token !== expected.token) {
      wrong("network", null, "A file of totals is for another network or token.");
      continue;
    }
    if (file.party !== party) {
      wrong("party", null, `A file of totals is for another party, ${file.party}.`);
      continue;
    }
    for (const { channel, amount, signature } of file.totals) {
      const budget = budgets.get(channel);
      if (!budget) {
        wrong("budget", channel, "A total names a budget the ledger doesn't have.");
        continue;
      }
      const isGood =
        /^\d+$/.test(amount) &&
        /^[0-9a-f]{128}$/.test(signature) &&
        verifyCommitment(
          budget.commitmentKey,
          expected.network,
          channel,
          BigInt(amount),
          hexToBytes(signature),
        );
      if (!isGood) {
        wrong(
          "signature",
          channel,
          /^\d+$/.test(amount)
            ? `A total of ${inUnits(BigInt(amount))} isn't signed by this guest.`
            : "A total isn't an amount of money.",
        );
        continue;
      }
      const total = BigInt(amount);
      if (total > (best.get(channel) ?? -1n)) best.set(channel, total);
    }
  }
  return best;
}

function compareSeat(
  seat: WireParty["guests"][number],
  ledger: {
    withdrawn: bigint;
    returned: bigint;
    balance: bigint;
    deposited: bigint | null;
  },
  channel: string,
  wrong: Report<Problem>,
) {
  const differs = (what: string, shown: string | bigint, really: bigint) => {
    if (BigInt(shown) === really) return;
    wrong(
      "register",
      channel,
      `The register says ${what} ${inUnits(BigInt(shown))}. It is ${inUnits(really)}.`,
    );
  };
  // Until a budget is settled the register shows none of these.
  if (seat.paid !== null) differs("the celebrant got", seat.paid, ledger.withdrawn);
  if (ledger.deposited === null) return;
  differs("the guest paid in", seat.deposit, ledger.deposited);
  if (seat.returned !== null) differs("the guest got back", seat.returned, ledger.returned);
  if (seat.paid !== null && seat.remaining !== null) {
    differs("the budget still has", seat.remaining, ledger.balance);
  }
}

/** Follows the money from the party contract to the celebrant. Returns what arrived. */
function checkPayout(
  { party, contract, movements, held, register }: Evidence,
  channels: Set<string>,
  report: {
    wrong: Report<Problem>;
    outstanding: (kind: Outstanding, channel: null, amount: bigint, text: string) => void;
    unknown: Report<Unknown>;
  },
): bigint {
  const out = movements.filter(({ from }) => from === party);
  const received = sum(out.filter(({ to }) => to === contract?.celebrant));
  for (const { to, amount, hash } of out) {
    if (to !== contract?.celebrant) {
      report.wrong("astray", null, `${inUnits(amount)} left the party for ${to} in ${hash}.`);
    }
  }
  if (held === null) {
    report.unknown("history", null, "What the party contract holds couldn't be seen.");
  }
  if (held !== null && held > 0n) {
    report.outstanding("payout", null, held, `The party contract holds ${inUnits(held)}.`);
  }
  const into = movements.filter(({ to }) => to === party);
  if (held !== null && sum(into) !== received + held) {
    report.unknown("history", null, "Not all of the party's own transfers were found.");
  }
  const known = sum(into.filter(({ from }) => channels.has(from)));
  if (sum(into) > known) {
    report.unknown(
      "unlisted",
      null,
      `${inUnits(sum(into) - known)} came from an address no list mentions: a guest left out, or a gift.`,
    );
  }
  const { settlement, status } = register ?? {};
  // The register leaves out what somebody sent straight to the party contract.
  if (settlement && status === "settled" && BigInt(settlement.received) !== known - (held ?? 0n)) {
    report.wrong(
      "register",
      null,
      `The register says ${inUnits(BigInt(settlement.received))} of what was sprayed arrived. It was ${inUnits(known - (held ?? 0n))}.`,
    );
  }
  return received;
}
