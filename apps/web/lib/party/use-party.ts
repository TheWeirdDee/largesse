"use client";

import { dollars } from "@largesse/core/money";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Denomination } from "@/lib/notes";
import { loadClient } from "./client";
import type { PartyRoom, RoomState } from "./types";

const LOADING: RoomState = { kind: "loading" };
const UNREACHABLE: RoomState = { kind: "unreachable" };
const never = () => () => {};

/** Joins a party's room and keeps its state current. Pass null while there is no party yet. */
export function useRoom(code: string | null): { room: PartyRoom | null; state: RoomState } {
  const [room, setRoom] = useState<PartyRoom | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (code === null) return;
    let opened: PartyRoom | null = null;
    let left = false;
    setFailed(false);
    loadClient().then((client) => {
      if (left) return;
      if (!client) {
        setFailed(true);
        return;
      }
      opened = client.openRoom(code);
      setRoom(opened);
    });
    return () => {
      left = true;
      opened?.leave();
      setRoom(null);
    };
  }, [code]);

  const state = useSyncExternalStore(
    room?.subscribe ?? never,
    room?.getState ?? (() => LOADING),
    () => LOADING,
  );
  return { room, state: failed ? UNREACHABLE : state };
}

export interface Flicking {
  /** Flicked but not yet landed. */
  pending: bigint;
  /** Goes up by one each time a flick lands. */
  landed: number;
  flick: (denomination: Denomination) => void;
}

/** Sends one guest's flicks in order and keeps count of what hasn't landed yet. */
export function useFlicks(room: PartyRoom | null, guestId: string | null): Flicking {
  const [pending, setPending] = useState(0n);
  const [landed, setLanded] = useState(0);
  const queue = useRef(Promise.resolve());

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new guest starts a new count
  useEffect(() => {
    setPending(0n);
    setLanded(0);
    queue.current = Promise.resolve();
  }, [guestId]);

  const flick = useCallback(
    (denomination: Denomination) => {
      if (!room || guestId === null) return;
      const amount = dollars(BigInt(denomination));
      setPending((before) => before + amount);
      queue.current = queue.current
        .then(() => room.flick(guestId, denomination))
        .then(
          () => setLanded((before) => before + 1),
          // The server's total stays the truth: a refused flick just leaves the pending amount.
          (error: unknown) => console.warn("Flick refused", error),
        )
        .then(() => setPending((before) => (before > amount ? before - amount : 0n)));
    },
    [room, guestId],
  );

  return { pending, landed, flick };
}
