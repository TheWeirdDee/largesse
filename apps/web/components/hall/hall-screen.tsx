"use client";

import type { WireParty } from "@largesse/core/wire";
import { Maximize, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { useRoom } from "@/lib/party/hooks";
import { Rustle } from "@/lib/rustle";
import { ReloadButton } from "../reload-button";
import styles from "./hall-screen.module.css";
import { LiveHall } from "./live-hall";

const words = copy.hall;

const REST_AFTER = 4000;

/** True for a few seconds after somebody touches the mouse, the screen or the keyboard. */
function useAwake(): boolean {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let timer = setTimeout(() => setAwake(false), REST_AFTER);
    const wake = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setAwake(false), REST_AFTER);
      setAwake(true);
    };
    const signs = ["pointermove", "pointerdown", "keydown"] as const;
    for (const sign of signs) window.addEventListener(sign, wake);
    return () => {
      clearTimeout(timer);
      for (const sign of signs) window.removeEventListener(sign, wake);
    };
  }, []);
  return awake;
}

/** The projector's page. */
export function HallScreen({ code, first }: { code: string; first: WireParty | null }) {
  const { room, state } = useRoom(code, null, first);
  const rustle = useRef<Rustle | null>(null);
  const [sound, setSound] = useState(false);
  const onNote = useCallback(() => rustle.current?.play(), []);
  const awake = useAwake();

  if (state.kind !== "ready") {
    const line = {
      loading: copy.site.loading,
      missing: words.notFound,
      unreachable: copy.site.unreachable,
    }[state.kind];
    return (
      <main className={`${styles.screen} ${styles.empty} ground-deep`}>
        <h1 className="poster uppercase">{line}</h1>
        {state.kind === "unreachable" ? <ReloadButton tone="cream" /> : null}
      </main>
    );
  }

  const toggleSound = () => {
    rustle.current ??= new Rustle();
    const change = sound ? rustle.current.disable() : rustle.current.enable();
    change.then(
      () => setSound(!sound),
      (error: unknown) => console.warn("Sound isn't available", error),
    );
  };
  const goFullScreen = () =>
    document.documentElement
      .requestFullscreen()
      .catch((error: unknown) => console.warn("Full screen isn't available", error));
  const Speaker = sound ? Volume2 : VolumeX;

  return (
    <main
      aria-label={words.screen(state.party.name)}
      data-awake={awake || undefined}
      className={styles.screen}
    >
      <LiveHall
        room={room}
        party={state.party}
        connected={state.connected}
        invite
        onNote={onNote}
      />
      <div className={styles.controls}>
        <button type="button" aria-pressed={sound} onClick={toggleSound}>
          <Speaker aria-hidden="true" />
          {sound ? words.soundOn : words.soundOff}
        </button>
        <button type="button" onClick={goFullScreen}>
          <Maximize aria-hidden="true" />
          {words.fullScreen}
        </button>
      </div>
    </main>
  );
}
