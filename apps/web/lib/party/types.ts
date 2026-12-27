import type {
  BudgetState,
  PartyStatus,
  WireGuest,
  WireParty,
  WireSettlement,
  WireSpray,
} from "@largesse/core/wire";
import type { Denomination } from "@/lib/notes";

export type { BudgetState, PartyStatus };

export interface Guest
  extends Omit<WireGuest, "deposit" | "sprayed" | "paid" | "returned" | "remaining"> {
  deposit: bigint;
  /** Accepted at the party. */
  sprayed: bigint;
  /** Where the deposit is on Stellar. The three add up to it. Null until a settlement has looked. */
  paid: bigint | null;
  returned: bigint | null;
  remaining: bigint | null;
}

export interface Spray {
  seq: number;
  guest: string;
  denomination: Denomination;
  at: number;
}

export interface Settlement extends Omit<WireSettlement, "received" | "held"> {
  /** What reached the celebrant's account. */
  received: bigint;
  /** What the party contract keeps for them until their account can take it. */
  held: bigint;
}

export interface Party extends Omit<WireParty, "guests" | "recent" | "settlement"> {
  guests: Guest[];
  /** Newest first. */
  recent: Spray[];
  settlement: Settlement | null;
  /** Ids of the guests whose phones are connected. Only a host is told. */
  here: string[];
}

const units = (value: string | null) => (value === null ? null : BigInt(value));

export const toGuest = (wire: WireGuest): Guest => ({
  ...wire,
  deposit: BigInt(wire.deposit),
  sprayed: BigInt(wire.sprayed),
  paid: units(wire.paid),
  returned: units(wire.returned),
  remaining: units(wire.remaining),
});

export const toSpray = ({ seq, guest, note, at }: WireSpray): Spray => ({
  seq,
  guest,
  denomination: note,
  at,
});

export const toSettlement = (wire: WireSettlement | null): Settlement | null =>
  wire && { ...wire, received: BigInt(wire.received), held: BigInt(wire.held) };

export const toParty = (wire: WireParty): Party => ({
  ...wire,
  guests: wire.guests.map(toGuest),
  recent: wire.recent.map(toSpray),
  settlement: toSettlement(wire.settlement),
  here: [],
});

/** True until the host ends the party. */
export const isLive = (party: Party) => party.status === "open" || party.status === "paused";
