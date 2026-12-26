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

export interface Guest extends Omit<WireGuest, "deposit" | "sprayed" | "paid" | "returned"> {
  deposit: bigint;
  /** Accepted at the party. */
  sprayed: bigint;
  /** Confirmed on Stellar, once the budget has closed. */
  paid: bigint | null;
  returned: bigint | null;
}

export interface Spray {
  seq: number;
  guest: string;
  denomination: Denomination;
  at: number;
}

export interface Settlement extends Omit<WireSettlement, "paid"> {
  paid: bigint;
}

export interface Party extends Omit<WireParty, "guests" | "recent" | "settlement"> {
  guests: Guest[];
  /** Newest first. */
  recent: Spray[];
  settlement: Settlement | null;
}

const units = (value: string | null) => (value === null ? null : BigInt(value));

export const toGuest = (wire: WireGuest): Guest => ({
  ...wire,
  deposit: BigInt(wire.deposit),
  sprayed: BigInt(wire.sprayed),
  paid: units(wire.paid),
  returned: units(wire.returned),
});

export const toSpray = ({ seq, guest, note, at }: WireSpray): Spray => ({
  seq,
  guest,
  denomination: note,
  at,
});

export const toSettlement = (wire: WireSettlement | null): Settlement | null =>
  wire && { ...wire, paid: BigInt(wire.paid) };

export const toParty = (wire: WireParty): Party => ({
  ...wire,
  guests: wire.guests.map(toGuest),
  recent: wire.recent.map(toSpray),
  settlement: toSettlement(wire.settlement),
});

/** True until the host ends the party. */
export const isLive = (party: Party) => party.status === "open" || party.status === "paused";
