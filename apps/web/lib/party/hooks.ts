"use client";

import type { ClientMessage, WireParty } from "@largesse/core/wire";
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
const isCutOff = (state: RoomState) =>
  state.kind === "unreachable" || (state.kind === "ready" && !state.connected);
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
  const known = useMemo(() => first && toParty(first), [first]);
  // A phone that can't get through still knows the party, so it carries on and keeps its notes.
  const waiting = state.kind === "loading" || state.kind === "unreachable";
  if (!known || !waiting) return { room, state };
  return { room, state: { kind: "ready", party: known, connected: state.kind === "loading" } };
}

/** An answer normally takes a fraction of a second. After this long the connection is suspect. */
const PATIENCE_MS = 5000;
const RESTING: SprayerState = { accepted: 0n, pending: 0n, status: "idle" };

/** Sprays from one budget. `flick` is null until the budget is registered and the key is loaded. */
export function useSprayer(
  room: Room | null,
  slip: Slip | null,
): SprayerState & {
  flick: ((note: Denomination) => boolean) | null;
  /** True when the signing code couldn't be fetched, which a bad line can cause. */
  broken: boolean;
} {
  const [sprayer, setSprayer] = useState<Sprayer | null>(null);
  const [broken, setBroken] = useState(false);
  const channel = slip?.guest ? slip.channel : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the saved slip changes with every note
  useEffect(() => {
    if (!room || !slip || !channel) return;
    // Another tab or another visit may have sprayed since this slip was handed in.
    const ready = slips.find(slip.code, slip.seat) ?? slip;
    let gone = false;
    let made: Sprayer | null = null;
    const stops: (() => void)[] = [];
    const start = ({ totalSigner }: typeof import("../stellar/budgets")) => {
      if (gone) return;
      const sign = totalSigner(ready.key, ready.channel);
      const seat: ClientMessage = { t: "seat", channel: ready.channel, signature: sign(0n) };
      const one = new Sprayer({
        channel: ready.channel,
        deposit: BigInt(ready.deposit),
        accepted: BigInt(ready.accepted),
        unsent: ready.unsent,
        ...(ready.marks
          ? {
              marks: {
                signed: BigInt(ready.marks.signed),
                acknowledged: BigInt(ready.marks.acknowledged),
              },
            }
          : {}),
        sign,
        send: (message) => room.send(message),
        save: (accepted, unsent, marks) =>
          slips.save({
            ...ready,
            accepted: String(accepted),
            unsent: [...unsent],
            marks: { signed: String(marks.signed), acknowledged: String(marks.acknowledged) },
          }),
      });
      let seated = false;
      const catchUp = () => {
        seated = false;
        const state = room.getState();
        if (isCutOff(state)) one.offline();
        if (state.kind !== "ready" || !state.connected) return;
        const guest = state.party.guests.find((each) => each.channel === ready.channel);
        if (!guest) return;
        seated = room.send(seat);
        one.resume(guest.sprayed, state.party.status === "open");
      };
      stops.push(
        room.onMessage((message) => {
          // The answer to joining can arrive before the news of it, so the first news counts too.
          if (message.t === "party" || (message.t === "guest" && !seated)) catchUp();
          else if (message.t !== "state") one.hear(message);
          else if (message.status === "open") one.release();
          else one.hold();
        }),
        room.subscribe(() => {
          if (isCutOff(room.getState())) one.offline();
        }),
      );
      catchUp();
      made = one;
      setSprayer(one);
    };
    import("../stellar/budgets").then(start).catch((error: unknown) => {
      console.error("The signing code didn't load", error);
      if (!gone) setBroken(true);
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
  return { ...state, flick, broken };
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
