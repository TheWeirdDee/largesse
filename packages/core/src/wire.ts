/**
 * What the party server and the web app say to each other.
 * Every amount is a decimal string of units, because JSON numbers can't hold them safely.
 */

export const NOTES = [1, 5, 20, 100] as const;
export type NoteValue = (typeof NOTES)[number];

/** A guest deposits between these, in dollars. */
export const MIN_BUDGET = 1n;
export const MAX_BUDGET = 1000n;

/** More than this can't join one party. The app says so before anybody opens a budget for it. */
export const MAX_GUESTS = 240;

/** How long a budget waits before its guest can take it back alone. About 12 hours of ledgers. */
export const WAIT_LEDGERS = 8640;
export const SECONDS_PER_LEDGER = 5;

/** Budgets settled in one transaction. 13 fit and 14 don't, so this leaves some room. */
export const BATCH_SIZE = 12;

/** No 0, O, 1, I or L, so a code survives being shouted across a hall. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;

export type PartyStatus = "open" | "paused" | "settling" | "partial" | "settled";
export type BudgetState =
  | "open"
  | "closing"
  /** The celebrant's part was paid, but the guest's account couldn't take the rest back. */
  | "refund_pending"
  | "closed"
  | "failed";

export interface WireGuest {
  id: string;
  /** Null when the host has hidden it. The host still sees it. */
  name: string | null;
  place: string | null;
  hidden: boolean;
  channel: string;
  deposit: string;
  /** The latest total the server says it accepted and stored. */
  sprayed: string;
  state: BudgetState;
  /**
   * Where the deposit is, as last read from Stellar: paid out for the celebrant, given back to the
   * guest, and still in the budget. The three always add up to the deposit. Null until a
   * settlement has looked.
   */
  paid: string | null;
  returned: string | null;
  remaining: string | null;
  openHash: string | null;
  settlementHash: string | null;
}

export interface WireSpray {
  /** Rises by at least one with every note at a party. */
  seq: number;
  guest: string;
  note: NoteValue;
  /** The guest's total after this note. */
  total: string;
  at: number;
}

export interface WireSettlement {
  /** Confirmed transactions, oldest first. */
  hashes: string[];
  /** What is known to have reached the celebrant. It can be less than what left the budgets. */
  received: string;
  /** What the party contract still keeps because the celebrant's account couldn't take it. */
  held: string;
}

export interface WireParty {
  code: string;
  name: string;
  celebrantName: string;
  celebrantAddress: string;
  hostName: string;
  date: string | null;
  demo: boolean;
  status: PartyStatus;
  contract: string;
  createHash: string | null;
  guests: WireGuest[];
  /** Newest first. */
  recent: WireSpray[];
  settlement: WireSettlement | null;
}

/** Why a note wasn't accepted. Only `base` and `slow` are worth sending again. */
export type Refusal =
  | "base" /* the total doesn't follow the last accepted one */
  | "slow" /* too many at once */
  | "paused"
  | "over"
  | "budget"
  | "signature"
  | "unknown";

export type ClientMessage =
  | {
      t: "spray";
      channel: string;
      note: NoteValue;
      /** The guest's new cumulative total, which is what the signature covers. */
      total: string;
      signature: string;
    }
  /**
   * This browser sprays from the budget. The host's screen shows the phone as connected. Everybody
   * at the party can see the channel, so the signature, for a total of zero, says it's the guest.
   * A page opened before there were signatures sends none, and then it isn't counted.
   */
  | { t: "seat"; channel: string; signature?: string }
  | { t: "host"; token: string };

export type ServerMessage =
  /** Everything about the party. Sent on connecting, and again whenever the host view changes. */
  | { t: "party"; party: WireParty }
  | { t: "guest"; guest: WireGuest }
  | { t: "state"; status: PartyStatus; settlement: WireSettlement | null }
  | { t: "spray"; spray: WireSpray }
  /** The guests whose phones are connected right now. Only hosts get this. */
  | { t: "here"; guests: string[] }
  /** The note is on disk. `total` repeats the one that was sent. */
  | { t: "ack"; channel: string; total: string }
  | { t: "refused"; channel: string; total: string; reason: Refusal; accepted: string }
  /**
   * The answer to taking a seat: the guest's last accepted total, with their own signature on it.
   * A phone that forgot its last notes knows by it that it did sign them.
   */
  | { t: "seated"; channel: string; total: string; signature: string }
  /** Sent every few seconds, so a phone notices a dead connection. */
  | { t: "beat" };

export const BEAT_SECONDS = 15;

export type ApiError =
  | "input"
  | "origin"
  | "missing"
  | "host"
  | "closed"
  | "full"
  /** This budget has no place at the party: it was given up, or never asked for. */
  | "place"
  /** Another budget from the same account is on its way to the same party. */
  | "pending"
  | "slow"
  | "busy"
  | "address"
  | "receive"
  | "budget"
  | "signature"
  | "network";

export interface NewPartyBody {
  name: string;
  celebrantName: string;
  celebrantAddress: string;
  hostName: string;
  date: string | null;
  /** 32 random bytes in hex, made by the host's browser. The server keeps only a hash of it. */
  token: string;
}

/**
 * Every guest's latest signed total. Whoever holds this can have the celebrant paid without the
 * party server, and can't do anything else with it: the party contract knows no other address.
 */
export interface SignedTotals {
  /** The network's passphrase, which every signature covers. */
  network: string;
  /** The party contract. */
  party: string;
  token: string;
  totals: { channel: string; amount: string; signature: string }[];
}

/**
 * One guest's own latest total, kept by the guest. It says nothing about anybody else's. The
 * signature is the guest's and proves what they signed for. That the server accepted it is what
 * their browser was told, and this file is no proof of that.
 */
export interface GuestTotal extends SignedTotals {
  /** The same in words, for whoever opens the file. Files made before this was added lack it. */
  about?: string;
  /** The budget it is about, and what its funder needs to take back what is left without us. */
  guest: {
    channel: string;
    /** Null for a demo budget, which Largesse pays for. */
    funder: string | null;
    deposit: string;
    openHash: string | null;
    /** The page that takes a budget back, and works without the party server. */
    recover: string;
  };
}

export interface JoinBody {
  channel: string;
  name: string;
  place: string | null;
  openHash: string | null;
  /** Signs a total of zero, which proves the key and lets an unused budget be closed. */
  signature: string;
}

/**
 * Asks for a place at the party before anybody is asked to pay. It goes with one budget, whose
 * address the browser knows before it's open, and is kept for about eight minutes.
 */
export interface PlaceBody extends JoinBody {
  commitmentKey: string;
  funder: string;
  deposit: string;
}

/** Whether the payment for a place is about to go out, or certain not to. Signed like joining. */
export interface PlaceNews {
  do: "send" | "release";
  signature: string;
}

/** Lumens a wallet needs for the fees of a party, with plenty to spare. A budget costs 0.02. */
export const FEES = 1_000_000n;

/** Whether an account can take the dollar, and if not, what stands in the way. */
export type AccountState =
  /** Nobody has opened it on this network. */
  | "missing"
  /** It is the account the dollar comes from. */
  | "issuer"
  /** The issuer doesn't let it hold the dollar. */
  | "unauthorized"
  /** It hasn't added the dollar, and hasn't enough lumens to do that. */
  | "poor"
  | "noTrustline"
  | "ready";

export interface AccountReply {
  state: AccountState;
  exists: boolean;
  /** Null when the account hasn't added the dollar. */
  dollars: string | null;
  /** Lumens it can still spend, in the smallest unit. */
  lumens: string;
}

export interface BudgetReply {
  channel: string;
  deposit: string;
  hash: string | null;
}

/** Which of our accounts will open a passkey's account. Its address follows from this and the salt. */
/** What is left of something we pay for, over the last 24 hours. */
export interface Allowance {
  limit: number;
  left: number;
  /** When the next one comes free, if any are in use. */
  nextAt: number | null;
}

/** For whoever runs the server or is about to test on it. Nothing in it is about a visitor. */
export interface AllowancesReply {
  /** Test accounts opened and test dollars given. A new wallet or passkey takes two. */
  wallets: Allowance;
  passkeys: Allowance;
  demos: Allowance;
  demoBudgets: Allowance;
  parties: Allowance;
  passkeyBudgets: Allowance;
}

export interface SponsorReply {
  sponsor: string;
}

/** Opens an account that belongs to a passkey from the start. Repeating it changes nothing. */
export interface PasskeyBody {
  sponsor: string;
  /** 32 random bytes in hex. */
  salt: string;
  credentialId: string;
  publicKey: string;
  /** Whether to put test dollars in as well. A celebrant has no use for them. */
  dollars: boolean;
}

/**
 * Asks us to pay the fee for a budget the guest has approved with a passkey. The approval covers
 * every term, so we can send exactly this or nothing.
 */
export interface SponsoredBudgetBody {
  funder: string;
  commitmentKey: string;
  /** 32 random bytes in hex. The budget's address follows from it. */
  salt: string;
  deposit: string;
  /** The authorization entry with the passkey's approval, as base64 XDR. */
  approval: string;
}

/** What a browser needs to open a budget by itself. */
export interface NetworkReply {
  passphrase: string;
  rpcUrl: string;
  token: string;
  assetCode: string;
  assetIssuer: string;
  channelWasm: string;
  testCelebrant: string;
}
