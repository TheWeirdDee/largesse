import type { ApiError } from "@largesse/core/wire";

/** A request the relay turns down, with the reason the app shows for it. */
export class Refused extends Error {
  override readonly name = "Refused";
  constructor(
    readonly reason: ApiError,
    /** Seconds until it's worth asking again, when there's any telling. */
    readonly retryAfter?: number,
  ) {
    super(reason);
  }
}

/** The Stellar SDK throws a server's answer as it came, which is no Error but has a message. */
export function messageOf(error: unknown): string {
  if (typeof error !== "object" || error === null) return String(error);
  return "message" in error ? String(error.message) : JSON.stringify(error);
}
