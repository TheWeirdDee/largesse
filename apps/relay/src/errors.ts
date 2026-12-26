import type { ApiError } from "@largesse/core/wire";

/** A request the relay turns down, with the reason the app shows for it. */
export class Refused extends Error {
  override readonly name = "Refused";
  constructor(readonly reason: ApiError) {
    super(reason);
  }
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
