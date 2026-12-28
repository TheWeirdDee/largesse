import type { IncomingMessage } from "node:http";
import { isIPv4, isIPv6 } from "node:net";
import { Refused } from "./errors.js";

const TIDY_AFTER = 20_000;
const TIDY_EVERY_MS = 60_000;

/** Token buckets by key: `burst` at once, then `perSecond` on average. Kept in memory. */
export class Limiter {
  readonly #buckets = new Map<string, { left: number; at: number }>();
  #tidied = 0;

  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(key: string): boolean {
    const now = this.now();
    if (this.#buckets.size > TIDY_AFTER && now - this.#tidied > TIDY_EVERY_MS) this.#tidy(now);
    const bucket = this.#buckets.get(key) ?? { left: this.burst, at: now };
    bucket.left = this.#refilled(bucket, now);
    bucket.at = now;
    this.#buckets.set(key, bucket);
    if (bucket.left < 1) return false;
    bucket.left -= 1;
    return true;
  }

  /** Undoes a `take` that turned out to cost nothing. */
  giveBack(key: string) {
    const bucket = this.#buckets.get(key);
    if (bucket) bucket.left = Math.min(this.burst, bucket.left + 1);
  }

  /** Whole seconds until this key can take again. */
  wait(key: string): number {
    const bucket = this.#buckets.get(key);
    if (!bucket) return 0;
    return Math.max(0, Math.ceil((1 - this.#refilled(bucket, this.now())) / this.perSecond));
  }

  #refilled(bucket: { left: number; at: number }, now: number): number {
    return Math.min(this.burst, bucket.left + ((now - bucket.at) / 1000) * this.perSecond);
  }

  /** Forgets full buckets, which are the same as new ones. */
  #tidy(now: number) {
    this.#tidied = now;
    for (const [key, bucket] of this.#buckets) {
      if (this.#refilled(bucket, now) >= this.burst) this.#buckets.delete(key);
    }
  }
}

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

/**
 * What one visitor may use: this many at once, then this many a second. A visitor is an internet
 * address, and a whole venue can share one, so there is room for a hall full of guests.
 */
export const ALLOWED = {
  read: [240, 8],
  /** Thirty people opening the demo at once make 150 of these. */
  write: [240, 4],
  connection: [300, 5],
  /** Everything said over all of a visitor's live connections. */
  message: [3000, 600],
  /** Anything that puts a transaction on the network at our expense. A demo takes three. */
  spend: [90, 1 / 10],
  /** Shares of what everybody together gets in a day, so that one visitor can't use it all up. */
  party: [60, 40 / DAY],
  demo: [150, 100 / DAY],
  demoBudget: [400, 300 / DAY],
  /** A new wallet takes two. Sixty people from one address at once, and thirty more a day. */
  walletGrant: [120, 60 / DAY],
  /** Budgets opened with a passkey, where the fee is ours. */
  sponsored: [240, 200 / DAY],
  /** Questions we pass on to a public Stellar server. A join that works isn't counted. */
  account: [90, 2],
  join: [120, 1 / 5],
  /** Kept for eight minutes each, and given back once the guest has joined. */
  place: [120, 1 / 5],
  /** Counted per party, not per visitor: settling again after it couldn't be finished. */
  retry: [3, 1 / MINUTE],
} as const satisfies Record<string, readonly [atOnce: number, perSecond: number]>;

type Kind = keyof typeof ALLOWED;

export class Allowances {
  readonly #limiters = new Map<Kind, Limiter>();

  take(kind: Kind, visitor: string): boolean {
    return this.#limiter(kind).take(visitor);
  }

  /** Refuses, and says how long to wait, when there is nothing left. */
  spend(kind: Kind, visitor: string) {
    if (!this.take(kind, visitor)) throw new Refused("slow", this.wait(kind, visitor));
  }

  giveBack(kind: Kind, visitor: string) {
    this.#limiter(kind).giveBack(visitor);
  }

  wait(kind: Kind, visitor: string): number {
    return this.#limiter(kind).wait(visitor);
  }

  #limiter(kind: Kind): Limiter {
    const [atOnce, perSecond] = ALLOWED[kind];
    const limiter = this.#limiters.get(kind) ?? new Limiter(atOnce, perSecond);
    this.#limiters.set(kind, limiter);
    return limiter;
  }
}

/**
 * How much of the work that waits for Stellar goes on at once, for everybody together. Each of our
 * accounts sends one transaction at a time and each takes about six seconds, so a longer line
 * would only keep people waiting past the minute and a half their browser gives us.
 */
export const AT_ONCE = {
  party: 12,
  demo: 12,
  demoBudget: 48,
  wallet: 12,
  sponsored: 48,
  join: 120,
  account: 60,
};
const LINE_MOVES_IN = 20;

export class Doors {
  readonly #inside = new Map<keyof typeof AT_ONCE, number>();

  async through<T>(door: keyof typeof AT_ONCE, work: () => Promise<T>): Promise<T> {
    const inside = this.#inside.get(door) ?? 0;
    if (inside >= AT_ONCE[door]) throw new Refused("busy", LINE_MOVES_IN);
    this.#inside.set(door, inside + 1);
    try {
      return await work();
    } finally {
      this.#inside.set(door, (this.#inside.get(door) ?? 1) - 1);
    }
  }
}

/** Requests for the same thing at the same moment share one answer. */
export class Shared<T> {
  readonly #running = new Map<string, Promise<T>>();

  run(key: string, work: () => Promise<T>): Promise<T> {
    const running = this.#running.get(key) ?? work().finally(() => this.#running.delete(key));
    this.#running.set(key, running);
    return running;
  }
}

/**
 * Who a request counts against. A proxy's header is believed only when the relay was told which
 * one its host sets, because anybody can send any other.
 */
export function clientOf(request: IncomingMessage, header: string | null): string {
  const told = header === null ? undefined : request.headers[header];
  return networkOf((typeof told === "string" ? told : request.socket.remoteAddress) ?? "");
}

/** One home or phone gets a whole IPv6 network, so the last half of the address says nothing. */
export function networkOf(address: string): string {
  const plain = address.trim().replace(/^::ffff:/i, "");
  if (isIPv4(plain)) return plain;
  if (!isIPv6(plain)) return "unknown";
  const [front = [], back = []] = plain.split("::").map((side) => side.split(":").filter(Boolean));
  const gap = Array<string>(Math.max(0, 8 - front.length - back.length)).fill("0");
  return [...front, ...gap, ...back]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}
