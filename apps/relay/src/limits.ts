import type { IncomingMessage } from "node:http";
import { isIPv4, isIPv6 } from "node:net";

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
