import type { PlaceBody } from "@largesse/core/wire";
import { RelayError, relay } from "./relay";
import type { Slip } from "./slips";

export type PlaceProblem =
  | "full"
  /** The party ended before anything was paid. */
  | "ended"
  /** It took too long, and the place may be somebody else's by now. */
  | "lapsed"
  /** The same account is paying for a budget at this party already. */
  | "pending"
  | "crowded"
  | "networkDown"
  | "serverDown";

const PROBLEMS: Partial<Record<RelayError["reason"], PlaceProblem>> = {
  full: "full",
  closed: "ended",
  place: "lapsed",
  pending: "pending",
  busy: "crowded",
  slow: "crowded",
  network: "networkDown",
  unreachable: "serverDown",
};

/** Said about a place, all of these mean that nothing was paid. */
export const placeProblemOf = (error: unknown): PlaceProblem | null =>
  error instanceof RelayError ? (PROBLEMS[error.reason] ?? null) : null;

export interface Place {
  /** Asked right before the payment goes out. Without a yes it doesn't. */
  send: () => Promise<void>;
  /** For when it's certain that no payment is coming. The server finds out by itself as well. */
  release: () => Promise<void>;
}

const release = async (code: string, channel: string, signature: string) => {
  try {
    await relay.placeNews(code, channel, { do: "release", signature });
  } catch (error) {
    console.warn("The place is given up in a few minutes", error);
  }
};

/** Takes a place at the party for a budget that nobody has approved yet. */
export async function takePlace(code: string, wish: PlaceBody): Promise<Place> {
  const { channel, signature } = wish;
  await relay.reserve(code, wish);
  return {
    send: async () => {
      await relay.placeNews(code, channel, { do: "send", signature });
    },
    release: () => release(code, channel, signature),
  };
}

/** Gives up the place of a budget that turned out never to have opened. */
export async function leavePlace({ code, channel, key }: Slip): Promise<void> {
  const { totalSigner } = await import("../stellar/budgets");
  await release(code, channel, totalSigner(key, channel)(0n));
}
