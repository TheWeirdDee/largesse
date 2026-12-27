import type { Guest, Party } from "./types";

/** Where every dollar of a party is, as last read from Stellar. */
export interface Books {
  deposited: bigint;
  /** Collected: left the budgets for the celebrant, but may not have reached them. */
  paid: bigint;
  /** Went back to the guests. */
  returned: bigint;
  /** Still in the budgets. Always the deposit less the two above. */
  remaining: bigint;
  /** Reached the celebrant's account. */
  received: bigint;
  /** Kept by the party contract because the celebrant's account couldn't take it. */
  held: bigint;
}

export function booksOf({ guests, settlement }: Party): Books {
  const sum = (amount: (guest: Guest) => bigint) =>
    guests.reduce((total, guest) => total + amount(guest), 0n);
  return {
    deposited: sum(({ deposit }) => deposit),
    paid: sum(({ paid }) => paid ?? 0n),
    returned: sum(({ returned }) => returned ?? 0n),
    // A budget nobody has looked at yet still holds all of its deposit.
    remaining: sum(({ remaining, deposit }) => remaining ?? deposit),
    received: settlement?.received ?? 0n,
    held: settlement?.held ?? 0n,
  };
}

/** True when nothing is missing and nothing is counted twice. */
export const isBalanced = ({ deposited, paid, returned, remaining, received, held }: Books) =>
  deposited === paid + returned + remaining && paid === received + held;

/**
 * True while money that was collected isn't known to have reached the celebrant. The party contract
 * pays out one sum for everybody, so then it can't be said of any one guest's money that it did.
 */
export function payoutWaits(party: Party): boolean {
  const { paid, received } = booksOf(party);
  return paid !== received;
}

/** What was sprayed from budgets that were emptied before it was collected. */
export const shortfall = ({ guests }: Party): bigint =>
  guests.reduce((sum, { state, sprayed, paid }) => {
    const missing = state === "closed" && paid !== null ? sprayed - paid : 0n;
    return missing > 0n ? sum + missing : sum;
  }, 0n);

export type Check = "matches" | "differs" | "payout" | "refund" | "pending";

/**
 * What the register may say about one budget. "Matches" needs the whole deposit accounted for, out
 * of the budget and arrived. A closed budget isn't enough, and neither is a paid celebrant.
 */
export function checkOf(guest: Guest, waits: boolean): Check {
  if (guest.state === "refund_pending") return "refund";
  if (guest.state !== "closed" || guest.paid === null || guest.returned === null) return "pending";
  const whole = guest.remaining === 0n && guest.paid + guest.returned === guest.deposit;
  if (!whole || guest.paid !== guest.sprayed) return "differs";
  return waits && guest.paid > 0n ? "payout" : "matches";
}

/** What still has to happen before a party that has ended is settled. */
export interface LooseEnds {
  /** Budgets that haven't been collected from. */
  unsettled: number;
  /** Guests whose accounts couldn't take their refund, and how much is waiting for them. */
  refunds: number;
  refundAmount: bigint;
  /** Waiting for the celebrant's account to take it. */
  held: bigint;
  /** Collected, and not yet seen with the celebrant or in the party contract. */
  unseen: bigint;
}

export function looseEnds(party: Party): LooseEnds {
  const { guests } = party;
  const { paid, received, held } = booksOf(party);
  const refunds = guests.filter(({ state }) => state === "refund_pending");
  return {
    unsettled: guests.length - refunds.length - guests.filter((g) => g.state === "closed").length,
    refunds: refunds.length,
    refundAmount: refunds.reduce((sum, { remaining }) => sum + (remaining ?? 0n), 0n),
    held,
    unseen: paid > received + held ? paid - received - held : 0n,
  };
}
