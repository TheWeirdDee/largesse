"use client";

import type { WireParty } from "@largesse/core/wire";
import { Maximize, Minimize } from "lucide-react";
import { useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { useRoom } from "@/lib/party/hooks";
import { ReloadButton } from "../reload-button";
import controls from "./controls.module.css";
import styles from "./hall-screen.module.css";
import { LiveHall } from "./live-hall";
import { SoundControls, useHallSound } from "./sound";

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

/** A projector showing a sleeping laptop is no hall screen. Not every browser can prevent it. */
function useNoSleep() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const ask = async () => {
      // The browser lets go by itself whenever the page is hidden.
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (gone) await lock.release();
      } catch (error) {
        console.warn("The screen may go to sleep", error);
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}

/** Null where a page can't fill the screen, as on an iPhone. */
function useFullScreen(): { isFull: boolean; toggle: () => void } | null {
  const [state, setState] = useState<boolean | null>(null);
  useEffect(() => {
    if (!document.fullscreenEnabled) return;
    const update = () => setState(document.fullscreenElement !== null);
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  if (state === null) return null;
  const toggle = () => {
    const change = state ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    change.catch((error: unknown) => console.warn("Full screen isn't available", error));
  };
  return { isFull: state, toggle };
}

/** The projector's page. */
export function HallScreen({ code, first }: { code: string; first: WireParty | null }) {
  const { room, state } = useRoom(code, null, first);
  const sound = useHallSound();
  const awake = useAwake();
  const fullScreen = useFullScreen();
  useNoSleep();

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
        onNote={sound.onNote}
      />
      <div className={`${controls.controls} ${styles.controls}`}>
        <SoundControls sound={sound} songs />
        {fullScreen ? (
          <button type="button" onClick={fullScreen.toggle}>
            {fullScreen.isFull ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
            {fullScreen.isFull ? words.leaveFullScreen : words.fullScreen}
          </button>
        ) : null}
      </div>
    </main>
  );
}
