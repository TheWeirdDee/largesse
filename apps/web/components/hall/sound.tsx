"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { FIRST_VOLUME, HallSound } from "@/lib/hall-sound";

const words = copy.hall;
const MUSIC_FILE = "/sound/talking-drum.mp3";

type State = "off" | "starting" | "on" | "failed";

const LABELS: Record<State, string> = {
  off: words.soundOff,
  starting: words.soundStarting,
  on: words.soundOn,
  failed: words.soundFailed,
};

export interface Sound {
  state: State;
  volume: number;
  toggle: () => void;
  setVolume: (volume: number) => void;
  /** Rustles for a note, if somebody asked for sound. */
  onNote: () => void;
}

/** The hall's sound. There is none until somebody asks for it. */
export function useHallSound(): Sound {
  const player = useRef<HallSound | null>(null);
  const [state, setState] = useState<State>("off");
  const [volume, setVolume] = useState(FIRST_VOLUME);
  const onNote = useCallback(() => player.current?.note(), []);
  useEffect(
    () => () => {
      void player.current?.close();
      player.current = null;
    },
    [],
  );

  const toggle = () => {
    if (state === "starting") return;
    player.current ??= new HallSound(MUSIC_FILE, (isPlaying) =>
      setState(isPlaying ? "on" : "failed"),
    );
    player.current.setVolume(volume);
    const isOn = state === "on";
    if (!isOn) setState("starting");
    const change = isOn ? player.current.disable() : player.current.enable();
    change.then(
      () => setState(isOn ? "off" : "on"),
      (error: unknown) => {
        console.warn("Sound isn't available", error);
        setState("failed");
      },
    );
  };
  return {
    state,
    volume,
    toggle,
    setVolume: (next) => {
      setVolume(next);
      player.current?.setVolume(next);
    },
    onNote,
  };
}

export function SoundControls({ sound, slider = true }: { sound: Sound; slider?: boolean }) {
  const isOn = sound.state === "on";
  const Speaker = isOn ? Volume2 : VolumeX;
  return (
    <>
      <button type="button" aria-pressed={isOn} onClick={sound.toggle}>
        <Speaker aria-hidden="true" />
        {LABELS[sound.state]}
      </button>
      {isOn && slider ? (
        <input
          type="range"
          aria-label={words.volume}
          min={0}
          max={100}
          step={5}
          value={Math.round(sound.volume * 100)}
          onChange={(event) => sound.setVolume(Number(event.target.value) / 100)}
        />
      ) : null}
    </>
  );
}
