import type { HallGuest, HallSpray } from "@/components/hall-stage";
import { copy } from "@/content/copy";
import type { Guest, Party, Spray } from "./types";

/** The name anyone may see. A hidden one never reaches this browser unless it is the host's. */
export const publicName = (guest: Guest | undefined): string =>
  !guest || guest.hidden || guest.name === null ? copy.console.hiddenGuest : guest.name;

export const totalSprayed = (party: Party): bigint =>
  party.guests.reduce((sum, guest) => sum + guest.sprayed, 0n);

/** Guests who sprayed something, biggest first. Ties keep the order they joined in. */
export const ranked = (guests: Guest[]): Guest[] =>
  guests
    .filter((guest) => guest.sprayed > 0n)
    .sort((a, b) => (a.sprayed === b.sprayed ? 0 : a.sprayed > b.sprayed ? -1 : 1));

export const topGuests = (party: Party): HallGuest[] =>
  ranked(party.guests).map((guest) => ({
    id: guest.id,
    name: publicName(guest),
    sprayed: guest.sprayed,
  }));

export function sprayView(party: Party, spray: Spray): HallSpray {
  const guest = party.guests.find(({ id }) => id === spray.guest);
  return {
    id: String(spray.seq),
    name: publicName(guest),
    place: guest && !guest.hidden ? guest.place : null,
    denomination: spray.denomination,
  };
}

export const lastMinute = (recent: Spray[], now: number): number =>
  recent.filter(({ at }) => now - at < 60_000).length;

/** How far the settlement has come, counted in budgets. */
export const settledCount = (party: Party): number =>
  party.guests.filter(({ state }) => state === "closed").length;
