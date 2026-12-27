import { formatDollars } from "@largesse/core/money";
import type { HallGuest, HallSpray } from "@/components/hall-stage";
import { copy } from "@/content/copy";
import { looseEnds, shortfall } from "./books";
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

/** What still has to happen before a party that has ended is settled, one sentence for each. */
export function looseEndLines(party: Party): string[] {
  const words = copy.console;
  const { unsettled, held, unseen, refunds, refundAmount } = looseEnds(party);
  const back = formatDollars(refundAmount);
  return [
    ...(unsettled > 0 ? [words.partial(unsettled)] : []),
    ...(held > 0n ? [words.held(party.celebrantName, formatDollars(held))] : []),
    ...(unseen > 0n ? [words.unseen(party.celebrantName, formatDollars(unseen))] : []),
    ...(refunds > 0 ? [party.demo ? words.demoRefunds(back) : words.refunds(refunds, back)] : []),
  ];
}

/** Says what was sprayed and will never be paid, or null when there is no such thing. */
export function shortfallLine(party: Party): string | null {
  const missing = shortfall(party);
  return missing > 0n ? copy.console.short(formatDollars(missing)) : null;
}

/** How far the settlement has come, counted in budgets with nothing left in them. */
export const settledCount = (party: Party): number =>
  party.guests.filter(({ state }) => state === "closed").length;
