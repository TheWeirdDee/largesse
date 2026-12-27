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
  /** For a budget a passkey approved: the last ledger it could still have opened in. */
  approvedUntil?: number;
  /** The guest's id at the party, once the server has checked the budget. */
  guest: string | null;
  accepted: string;
  unsent: Unsent[];
  /** What this browser knows for itself. Slips from before it was kept don't have it. */
  marks?: { signed: string; acknowledged: string };
}

const PREFIX = "largesse.slip.";
const HOST_PREFIX = "largesse.host.";
const PROBE = "largesse.probe";
/** Room for a slip and a long evening of notes that couldn't be sent. */
const PROBE_TEXT = "1".repeat(32_000);
const nameOf = (code: string, seat: Seat) => `${PREFIX}${code}.${seat}`;

/** Holds what the browser refuses to store, as some private windows do. It goes with the page. */
const unsaved = new Map<string, string>();

function recall(name: string): string | null {
  const held = unsaved.get(name);
  if (held !== undefined) return held;
  try {
    return localStorage.getItem(name);
  } catch (error) {
    console.warn("This browser won't let the page read what it kept", error);
    return null;
  }
}

/** False when the text will be gone as soon as this page closes. */
function keep(name: string, text: string): boolean {
  try {
    localStorage.setItem(name, text);
    unsaved.delete(name);
    return true;
  } catch (error) {
    console.warn("This browser won't keep things for the next visit", error);
    unsaved.set(name, text);
    return false;
  }
}

function read(name: string): Slip | null {
  const text = recall(name);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    console.warn("A budget slip on this device can't be read", name, error);
    return null;
  }
}

export const slips = {
  /** Asked before any money moves: would a slip still be here after a refresh? */
  canKeep(): boolean {
    const kept = keep(PROBE, PROBE_TEXT) && recall(PROBE) === PROBE_TEXT;
    slips.forget(PROBE);
    return kept;
  },

  find: (code: string, seat: Seat = "me"): Slip | null => read(nameOf(code, seat)),

  save: (slip: Slip): boolean => keep(nameOf(slip.code, slip.seat), JSON.stringify(slip)),

  /** True while the slip only lives in this page. */
  isUnsaved: (slip: Slip): boolean => unsaved.has(nameOf(slip.code, slip.seat)),

  remove: (slip: Slip) => slips.forget(nameOf(slip.code, slip.seat)),

  forget(name: string) {
    unsaved.delete(name);
    try {
      localStorage.removeItem(name);
    } catch (error) {
      console.warn("This browser won't let the page clear what it kept", error);
    }
  },

  all(): Slip[] {
    let stored: string[] = [];
    try {
      stored = Object.keys(localStorage);
    } catch (error) {
      console.warn("This browser won't let the page read what it kept", error);
    }
    return [...new Set([...stored, ...unsaved.keys()])]
      .filter((name) => name.startsWith(PREFIX))
      .flatMap((name) => read(name) ?? []);
  },
};

/** The host's tokens, one for each party started in this browser. */
export const hostTokens = {
  find: (code: string): string | null => recall(HOST_PREFIX + code),
  save: (code: string, token: string): boolean => keep(HOST_PREFIX + code, token),
  isUnsaved: (code: string): boolean => unsaved.has(HOST_PREFIX + code),
};
