import type { Denomination } from "@/lib/notes";

export type PartyStatus = "open" | "paused" | "settling" | "settled";
export type CloseState = "open" | "closing" | "closed" | "failed";

export interface Guest {
  id: string;
  name: string;
  place: string | null;
  hidden: boolean;
  deposit: bigint;
  sprayed: bigint;
  /** What came back, once this guest's budget has closed. */
  returned: bigint | null;
  close: CloseState;
  channelId: string | null;
  openHash: string | null;
  settlementHash: string | null;
  /** True when the party contract's own event agrees with this row. */
  verified: boolean;
}

export interface Spray {
  id: string;
  guestId: string;
  denomination: Denomination;
  at: number;
}

export interface Settlement {
  step: "closing" | "paying" | "partial" | "done";
  /** Transactions it really took. */
  transactions: number;
  hashes: string[];
}

export interface Party {
  code: string;
  name: string;
  celebrantName: string;
  celebrantAddress: string;
  hostName: string;
  date: string | null;
  isDemo: boolean;
  status: PartyStatus;
  guests: Guest[];
  /** Newest first. */
  recent: Spray[];
  settlement: Settlement | null;
}

export type RoomState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "unreachable" }
  | { kind: "ready"; party: Party; connected: boolean };

export interface NewParty {
  name: string;
  celebrantName: string;
  celebrantAddress: string;
  hostName: string;
  date: string | null;
}

export interface NewGuest {
  name: string;
  place: string | null;
  budget: bigint;
}

/** One party, seen live. */
export interface PartyRoom {
  getState(): RoomState;
  subscribe(listener: () => void): () => void;
  onSpray(listener: (spray: Spray) => void): () => void;
  /** True when this browser created the party. */
  isHost(): boolean;
  /** Opens a guest's budget and returns the guest's id. */
  join(guest: NewGuest): Promise<string>;
  /** Resolves when the flick has landed. Waits while the connection is down. */
  flick(guestId: string, denomination: Denomination): Promise<void>;
  setPaused(paused: boolean): Promise<void>;
  setHidden(guestId: string, hidden: boolean): Promise<void>;
  end(): Promise<void>;
  retry(): Promise<void>;
  leave(): void;
}

export type DemoStep = "opening" | "funding" | "ready";

export interface PartyClient {
  createParty(party: NewParty): Promise<string>;
  startDemo(onStep: (step: DemoStep) => void): Promise<string>;
  openRoom(code: string): PartyRoom;
}

export class PartyError extends Error {
  override readonly name = "PartyError";
}
