"use client";

import type { WireParty } from "@largesse/core/wire";
import { Maximize, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { HallSound } from "@/lib/hall-sound";
import { useRoom } from "@/lib/party/hooks";
import { ReloadButton } from "../reload-button";
import styles from "./hall-screen.module.css";
import { LiveHall } from "./live-hall";

const words = copy.hall;

const REST_AFTER = 4000;
const MUSIC_FILE = "/sound/wedding.mp3";

type Sound = "off" | "starting" | "on" | "failed";

const SOUND_WORDS: Record<Sound, string> = {
  off: words.soundOff,
  starting: words.soundStarting,
  on: words.soundOn,
  failed: words.soundFailed,
};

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
  const player = useRef<HallSound | null>(null);
  const [sound, setSound] = useState<Sound>("off");
  const onNote = useCallback(() => player.current?.note(), []);
  useEffect(
    () => () => {
      void player.current?.close();
      player.current = null;
    },
    [],
  );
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
    if (sound === "starting") return;
    player.current ??= new HallSound(MUSIC_FILE);
    const isOn = sound === "on";
    if (!isOn) setSound("starting");
    const change = isOn ? player.current.disable() : player.current.enable();
    change.then(
      () => setSound(isOn ? "off" : "on"),
      (error: unknown) => {
        console.warn("Sound isn't available", error);
        setSound("failed");
      },
    );
  };
  const goFullScreen = () =>
    document.documentElement
      .requestFullscreen()
      .catch((error: unknown) => console.warn("Full screen isn't available", error));
  const Speaker = sound === "on" ? Volume2 : VolumeX;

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
        <button type="button" aria-pressed={sound === "on"} onClick={toggleSound}>
          <Speaker aria-hidden="true" />
          {SOUND_WORDS[sound]}
        </button>
        <button type="button" onClick={goFullScreen}>
          <Maximize aria-hidden="true" />
          {words.fullScreen}
        </button>
      </div>
    </main>
  );
}
