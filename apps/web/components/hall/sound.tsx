"use client";

import { Music, Undo2, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { FIRST_VOLUME, HallSound } from "@/lib/hall-sound";

const words = copy.hall;
const MUSIC_FILE = "/sound/love-song.mp3";

type Song = "ours" | "own" | "unplayable";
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
  /** Whose song it is, or that the chosen file isn't one. */
  song: Song;
  toggle: () => void;
  /** Turns it on, for a tap that starts something else as well. */
  start: () => void;
  /** Plays a file from this device instead of our song, or ours again. */
  choose: (file: File | null) => void;
  setVolume: (volume: number) => void;
  /** Rustles for a note, if somebody asked for sound. */
  onNote: () => void;
}

/** The hall's sound. There is none before a tap, because browsers don't allow it. */
export function useHallSound(): Sound {
  const player = useRef<HallSound | null>(null);
  const [state, setState] = useState<State>("off");
  const [song, setSong] = useState<Song>("ours");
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
  const choose = (file: File | null) => {
    player.current?.choose(file).then(
      () => setSong(file ? "own" : "ours"),
      (error: unknown) => {
        console.warn("That song can't be played", error);
        setSong("unplayable");
      },
    );
  };
  return {
    state,
    volume,
    song,
    toggle,
    start: () => {
      if (state !== "on") toggle();
    },
    choose,
    setVolume: (next) => {
      setVolume(next);
      player.current?.setVolume(next);
    },
    onNote,
  };
}

export function SoundControls({
  sound,
  slider = true,
  songs = false,
}: {
  sound: Sound;
  slider?: boolean;
  /** Offers to play a song from this device, for whoever runs the music in the room. */
  songs?: boolean;
}) {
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
      {isOn && songs ? <SongChoice sound={sound} /> : null}
    </>
  );
}

function SongChoice({ sound }: { sound: Sound }) {
  const picker = useRef<HTMLInputElement>(null);
  if (sound.song === "own") {
    return (
      <button type="button" onClick={() => sound.choose(null)}>
        <Undo2 aria-hidden="true" />
        {words.ourSong}
      </button>
    );
  }
  return (
    <>
      <button type="button" onClick={() => picker.current?.click()}>
        <Music aria-hidden="true" />
        {sound.song === "unplayable" ? words.songFailed : words.ownSong}
      </button>
      <input
        ref={picker}
        type="file"
        accept="audio/*"
        hidden
        aria-label={words.ownSong}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // The same file can then be chosen again.
          event.target.value = "";
          if (file) sound.choose(file);
        }}
      />
    </>
  );
}
