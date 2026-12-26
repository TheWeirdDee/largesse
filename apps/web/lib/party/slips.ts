import type { Unsent } from "./sprayer";

export type Seat = "me" | "0" | "1";

/**
 * A guest's budget slip: what this browser needs to spray, and to find the budget again. The key
 * can only sign totals for this one budget. It can't move money anywhere but to the celebrant.
 */
export interface Slip {
  code: string;
  /** Tells apart the two guests one visitor plays in the demo. */
  seat: Seat;
  party: string;
  channel: string;
  key: string;
  deposit: string;
  funder: string | null;
  demo: boolean;
  name: string;
  place: string | null;
  openHash: string | null;
  startedAt: number;
  /** The guest's id at the party, once the server has checked the budget. */
  guest: string | null;
  accepted: string;
  unsent: Unsent[];
}

const PREFIX = "largesse.slip.";
const nameOf = (code: string, seat: Seat) => `${PREFIX}${code}.${seat}`;

/** Used when the browser refuses to store anything, as some private windows do. */
const unsaved = new Map<string, string>();

function read(name: string): Slip | null {
  const text = unsaved.get(name) ?? localStorage.getItem(name);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    console.warn("A budget slip on this device can't be read", name, error);
    return null;
  }
}

export const slips = {
  find: (code: string, seat: Seat = "me"): Slip | null => read(nameOf(code, seat)),

  save(slip: Slip) {
    const name = nameOf(slip.code, slip.seat);
    try {
      localStorage.setItem(name, JSON.stringify(slip));
    } catch (error) {
      console.warn("This browser won't keep the budget slip", error);
      unsaved.set(name, JSON.stringify(slip));
    }
  },

  remove(slip: Slip) {
    localStorage.removeItem(nameOf(slip.code, slip.seat));
    unsaved.delete(nameOf(slip.code, slip.seat));
  },

  all(): Slip[] {
    return Object.keys(localStorage)
      .filter((name) => name.startsWith(PREFIX))
      .flatMap((name) => read(name) ?? []);
  },
};

const HOST_PREFIX = "largesse.host.";

/** The host's tokens, one for each party started in this browser. */
export const hostTokens = {
  find: (code: string): string | null => localStorage.getItem(HOST_PREFIX + code),
  save: (code: string, token: string) => localStorage.setItem(HOST_PREFIX + code, token),
};
