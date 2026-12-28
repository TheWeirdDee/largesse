"use client";

import { useEffect, useRef } from "react";
import { copy } from "@/content/copy";
import { attachFlick, flyAway, gentleThrow, type Release } from "@/lib/flick";
import { type Denomination, noteArt, relativeWidth } from "@/lib/notes";
import { Note } from "./note";
import styles from "./note-stack.module.css";

/** The notes in your hand. The top one can be thrown, tapped or sent with the keyboard. */
export function NoteStack({
  denomination,
  affordable,
  disabled = false,
  carried = false,
  large = false,
  canTap = () => true,
  onFlick,
}: {
  denomination: Denomination;
  /** How many of these the budget still covers. The stack thins out as it runs low. */
  affordable: number;
  disabled?: boolean;
  /** True when the parent draws the flight, for example into a hall beside the stack. */
  carried?: boolean;
  large?: boolean;
  /** Asked about every tap. False puts the note back. */
  canTap?: () => boolean;
  onFlick: (denomination: Denomination, release: Release) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const top = useRef<HTMLSpanElement>(null);
  const off = disabled || affordable < 1;
  const live = useRef({ off, denomination, onFlick, carried, canTap });
  live.current = { off, denomination, onFlick, carried, canTap };

  const send = (release: Release) => {
    const { denomination: value, carried: elsewhere, onFlick: report } = live.current;
    const note = top.current;
    if (!note) return;
    if (!elsewhere) flyAway(note, release);
    note.animate(
      [
        { transform: "translateY(9px) scale(.97)", opacity: 0.35 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 170, easing: "ease-out" },
    );
    if ("vibrate" in navigator) navigator.vibrate(9);
    report(value, release);
  };
  const sending = useRef(send);
  sending.current = send;

  useEffect(() => {
    if (!button.current || !top.current) return;
    return attachFlick(button.current, top.current, {
      canFlick: () => !live.current.off,
      canTap: () => live.current.canTap(),
      onFlick: (release) => sending.current(release),
    });
  }, []);

  const under = Math.min(4, Math.max(0, affordable - 1));
  const art = noteArt[denomination];
  const shape = { "--share": relativeWidth(denomination), "--ratio": art.width / art.height };

  return (
    <button
      ref={button}
      type="button"
      disabled={off}
      aria-label={copy.notes.flick(`$${denomination}`)}
      className={styles.stack}
      onClick={(event) => {
        // Keyboards and screen readers click without a pointer. Pointers are handled above.
        if (event.detail === 0 && top.current && !live.current.off) send(gentleThrow(top.current));
      }}
    >
      <span className={styles.notes} style={shape as React.CSSProperties}>
        {Array.from({ length: under }, (_, i) => under - i).map((depth) => (
          <span
            key={`${denomination}-${depth}`}
            className={styles.under}
            style={{ "--depth": depth } as React.CSSProperties}
          >
            <Note denomination={denomination} large={large} eager className="w-full" />
          </span>
        ))}
        <span ref={top} className={styles.top}>
          <Note denomination={denomination} large={large} eager className="w-full" />
        </span>
      </span>
    </button>
  );
}
