import { dollars } from "@largesse/core/money";
import type { Guest, Party, Spray } from "./types";

export const totalSprayed = (party: Party) =>
  party.guests.reduce((sum, guest) => sum + guest.sprayed, 0n);

/** Guests who sprayed something, biggest first. Ties keep the order they joined in. */
export const ranked = (guests: Guest[]) =>
  guests
    .filter((guest) => guest.sprayed > 0n)
    .sort((a, b) => (a.sprayed === b.sprayed ? 0 : a.sprayed > b.sprayed ? -1 : 1));

export const sprayAmount = (spray: Spray) => dollars(BigInt(spray.denomination));

export const lastMinute = (recent: Spray[], now: number) =>
  recent.filter((spray) => now - spray.at < 60_000).length;
