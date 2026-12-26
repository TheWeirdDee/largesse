"use client";

import type { WireParty } from "@largesse/core/wire";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ShowerSource } from "@/components/rain";
import type { Denomination } from "@/lib/notes";
import { relay } from "./relay";
import { Room, type RoomState } from "./room";
import { type Slip, slips } from "./slips";
import { Sprayer, type SprayerState } from "./sprayer";
import { toParty } from "./types";
import { sprayView } from "./views";

const LOADING: RoomState = { kind: "loading" };
const never = () => () => {};

/**
 * Joins a party and keeps it current. Pass null while there is no party yet. `first` is what the
 * page already knew when it was sent, shown until the live connection has the latest.
 */
export function useRoom(
  code: string | null,
  hostToken: string | null = null,
  first: WireParty | null = null,
): { room: Room | null; state: RoomState } {
  const [room, setRoom] = useState<Room | null>(null);

  useEffect(() => {
    if (code === null) return;
    const opened = new Room(relay.liveUrl(code), hostToken);
    const onVisible = () => {
      if (document.visibilityState === "visible") opened.hurry();
    };
    window.addEventListener("online", opened.hurry);
    window.addEventListener("offline", opened.drop);
    document.addEventListener("visibilitychange", onVisible);
    setRoom(opened);
    return () => {
      window.removeEventListener("online", opened.hurry);
      window.removeEventListener("offline", opened.drop);
      document.removeEventListener("visibilitychange", onVisible);
      opened.leave();
      setRoom(null);
    };
  }, [code, hostToken]);

  const state = useSyncExternalStore(
    room?.subscribe ?? never,
    room?.getState ?? (() => LOADING),
    () => LOADING,
  );
  const opening = useMemo<RoomState>(
    () => (first ? { kind: "ready", party: toParty(first), connected: true } : LOADING),
    [first],
  );
  return { room, state: state.kind === "loading" ? opening : state };
}

/** An answer normally takes a fraction of a second. After this long the connection is suspect. */
const PATIENCE_MS = 5000;
const RESTING: SprayerState = { accepted: 0n, pending: 0n, status: "idle" };

/** Sprays from one budget. `flick` is null until the budget is registered and the key is loaded. */
export function useSprayer(
  room: Room | null,
  slip: Slip | null,
): SprayerState & { flick: ((note: Denomination) => boolean) | null } {
  const [sprayer, setSprayer] = useState<Sprayer | null>(null);
  const channel = slip?.guest ? slip.channel : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the saved slip changes with every note
  useEffect(() => {
    if (!room || !slip || !channel) return;
    // Another tab or another visit may have sprayed since this slip was handed in.
    const ready = slips.find(slip.code, slip.seat) ?? slip;
    let gone = false;
    let made: Sprayer | null = null;
    const stops: (() => void)[] = [];
    import("../stellar/budgets").then(({ totalSigner }) => {
      if (gone) return;
      const one = new Sprayer({
        channel: ready.channel,
        deposit: BigInt(ready.deposit),
        accepted: BigInt(ready.accepted),
        unsent: ready.unsent,
        sign: totalSigner(ready.key, ready.channel),
        send: (message) => room.send(message),
        save: (accepted, unsent) =>
          slips.save({ ...ready, accepted: String(accepted), unsent: [...unsent] }),
      });
      const catchUp = () => {
        const state = room.getState();
        if (state.kind !== "ready") return;
        const guest = state.party.guests.find((each) => each.channel === ready.channel);
        if (!state.connected) one.offline();
        else if (guest) one.resume(guest.sprayed);
      };
      stops.push(
        room.onMessage((message) => (message.t === "party" ? catchUp() : one.hear(message))),
        room.subscribe(() => {
          const state = room.getState();
          if (state.kind === "ready" && !state.connected) one.offline();
        }),
      );
      catchUp();
      made = one;
      setSprayer(one);
    });
    return () => {
      gone = true;
      for (const stop of stops) stop();
      made?.stop();
      setSprayer(null);
    };
  }, [room, channel]);

  const state = useSyncExternalStore(
    sprayer?.subscribe ?? never,
    sprayer?.getState ?? (() => RESTING),
    () => RESTING,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: every accepted note starts the wait anew
  useEffect(() => {
    if (!room || state.status !== "sending") return;
    const timer = setTimeout(room.drop, PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [room, state.status, state.accepted]);

  const flick = useMemo(
    () => (sprayer ? (note: Denomination) => sprayer.flick(note) : null),
    [sprayer],
  );
  return { ...state, flick };
}

/** Turns the party's notes into falling ones. */
export function useShower(room: Room | null, onNote?: () => void): ShowerSource {
  return useCallback(
    (listener) => {
      if (!room) return () => {};
      return room.onSpray((spray) => {
        const state = room.getState();
        if (state.kind !== "ready") return;
        listener({ denomination: spray.denomination, name: sprayView(state.party, spray).name });
        onNote?.();
      });
    },
    [room, onNote],
  );
}
