/** Token buckets by key: `burst` at once, then `perSecond` on average. Kept in memory. */
export class Limiter {
  readonly #buckets = new Map<string, { left: number; at: number }>();

  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(key: string): boolean {
    const now = this.now();
    if (this.#buckets.size > 20_000) this.#forgetFull(now);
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

  #forgetFull(now: number) {
    for (const [key, bucket] of this.#buckets) {
      if (this.#refilled(bucket, now) >= this.burst) this.#buckets.delete(key);
    }
  }
}
