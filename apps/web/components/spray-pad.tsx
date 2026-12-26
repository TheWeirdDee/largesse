"use client";

import { dollars, formatDollars } from "@largesse/core/money";
import { useEffect, useRef } from "react";
import { copy } from "@/content/copy";
import { type Denomination, noteArt } from "@/lib/notes";
import { Note } from "./note";
import styles from "./spray-pad.module.css";

const FLICK_DISTANCE = 26;
const CANCEL_DISTANCE = 34;
const HOLD_DELAY = 380;
/** Six flicks a second while a note is held. */
const REPEAT_EVERY = 167;

export type PadStatus = "idle" | "sending" | "landed" | "waiting";

export function SprayPad({
  name,
  deposit,
  sprayed,
  pending,
  status,
  denominations,
  blocked = null,
  onFlick,
}: {
  name: string;
  deposit: bigint;
  sprayed: bigint;
  pending: bigint;
  status: PadStatus;
  denominations: readonly Denomination[];
  /** Why flicking is stopped for now, such as a paused party. */
  blocked?: string | null;
  onFlick: (denomination: Denomination) => void;
}) {
  const gone = sprayed + pending;
  const left = deposit > gone ? deposit - gone : 0n;
  const share = deposit > 0n ? Number((left * 1000n) / deposit) / 10 : 0;
  const line = {
    idle: copy.guest.padHint,
    sending: copy.guest.sending,
    landed: copy.guest.landed,
    waiting: copy.guest.waiting,
  }[status];

  return (
    <div className={styles.pad}>
      <div className={styles.budget}>
        <p className={styles.name}>{name}</p>
        <p className={styles.left}>
          {formatDollars(left)} <span>{copy.guest.left}</span>
        </p>
        <div className={styles.bar} aria-hidden="true">
          <div style={{ width: `${share}%` }} />
        </div>
      </div>
      <div className={styles.targets} data-count={denominations.length}>
        {denominations.map((denomination) => (
          <FlickTarget
            key={denomination}
            denomination={denomination}
            disabled={blocked !== null || dollars(BigInt(denomination)) > left}
            onFlick={onFlick}
          />
        ))}
      </div>
      <div className={styles.foot}>
        <p aria-live="polite" data-status={blocked ? "blocked" : status} className={styles.status}>
          {blocked ?? line}
        </p>
        <p className={styles.sum}>{copy.guest.sprayed(formatDollars(gone), formatDollars(left))}</p>
      </div>
    </div>
  );
}

function FlickTarget({
  denomination,
  disabled,
  onFlick,
}: {
  denomination: Denomination;
  disabled: boolean;
  onFlick: (denomination: Denomination) => void;
}) {
  const layer = useRef<HTMLSpanElement>(null);
  const press = useRef<{ y: number; done: boolean } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ disabled, onFlick });
  live.current = { disabled, onFlick };

  const stopHold = () => {
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = null;
  };

  useEffect(
    () => () => {
      if (hold.current !== null) clearTimeout(hold.current);
    },
    [],
  );

  const fire = () => {
    if (live.current.disabled) {
      stopHold();
      return;
    }
    live.current.onFlick(denomination);
    if (layer.current) throwNote(layer.current, denomination);
    if ("vibrate" in navigator) navigator.vibrate(8);
  };

  const repeat = () => {
    if (press.current) press.current.done = true;
    fire();
    if (!live.current.disabled) hold.current = setTimeout(repeat, REPEAT_EVERY);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={copy.guest.flick(`$${denomination}`)}
      className={styles.target}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        press.current = { y: event.clientY, done: false };
        stopHold();
        hold.current = setTimeout(repeat, HOLD_DELAY);
      }}
      onPointerMove={(event) => {
        if (!press.current || press.current.done) return;
        const up = press.current.y - event.clientY;
        if (up > FLICK_DISTANCE) {
          press.current.done = true;
          stopHold();
          fire();
        } else if (up < -CANCEL_DISTANCE) {
          press.current.done = true;
          stopHold();
        }
      }}
      onPointerUp={() => {
        const tapped = press.current && !press.current.done;
        press.current = null;
        stopHold();
        if (tapped) fire();
      }}
      onPointerCancel={() => {
        press.current = null;
        stopHold();
      }}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        // Keyboards and screen readers click without a pointer. Pointers were handled above.
        if (event.detail === 0) fire();
      }}
    >
      <span ref={layer} aria-hidden="true" className={styles.flying} />
      <Note denomination={denomination} className={styles.face ?? ""} />
    </button>
  );
}

/** Sends a copy of the note up off the phone. */
function throwNote(layer: HTMLElement, denomination: Denomination): void {
  if (layer.childElementCount > 6) return;
  const note = document.createElement("img");
  note.src = noteArt[denomination].src;
  note.alt = "";
  layer.append(note);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lean = (Math.random() - 0.5) * 26;
  const flight = note.animate(
    calm
      ? [{ opacity: 0.8 }, { opacity: 0 }]
      : [
          { transform: "none", opacity: 1 },
          { transform: `translate(${lean}px, -170%) rotate(${lean}deg) scale(.82)`, opacity: 0 },
        ],
    { duration: calm ? 200 : 460, easing: "cubic-bezier(.2,.7,.3,1)" },
  );
  flight.onfinish = () => note.remove();
  flight.oncancel = () => note.remove();
}
