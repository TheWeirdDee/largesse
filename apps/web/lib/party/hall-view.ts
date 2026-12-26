import { useCallback, useMemo } from "react";
import type { HallGuest, HallSpray } from "@/components/hall-stage";
import type { DropSource } from "@/components/rain";
import { copy } from "@/content/copy";
import { ranked } from "./totals";
import type { Guest, Party, PartyRoom, Spray } from "./types";

/** The name the hall may show. The host can hide one. */
export const publicName = (guest: Guest | undefined) =>
  !guest || guest.hidden ? copy.console.hiddenGuest : guest.name;

export function sprayView(party: Party, spray: Spray): HallSpray {
  const guest = party.guests.find((one) => one.id === spray.guestId);
  return {
    id: spray.id,
    name: publicName(guest),
    place: guest && !guest.hidden ? guest.place : null,
    denomination: spray.denomination,
  };
}

export function useHallView(party: Party | null): { top: HallGuest[]; last: HallSpray | null } {
  return useMemo(() => {
    if (!party) return { top: [], last: null };
    const latest = party.recent[0];
    return {
      top: ranked(party.guests).map((guest) => ({
        id: guest.id,
        name: publicName(guest),
        sprayed: guest.sprayed,
      })),
      last: latest ? sprayView(party, latest) : null,
    };
  }, [party]);
}

/** Turns a room's live sprays into falling notes. */
export function useDrops(room: PartyRoom | null): DropSource {
  return useCallback(
    (listener) => {
      if (!room) return () => {};
      return room.onSpray((spray) => {
        const state = room.getState();
        if (state.kind !== "ready") return;
        const { denomination, name } = sprayView(state.party, spray);
        listener({ denomination, name });
      });
    },
    [room],
  );
}
