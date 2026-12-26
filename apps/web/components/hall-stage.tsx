import { formatDollars } from "@largesse/core/money";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import type { RainArea } from "@/lib/rain-engine";
import styles from "./hall-stage.module.css";
import { Rain, type ShowerSource } from "./rain";
import { RollingTotal } from "./rolling-total";

export interface HallGuest {
  id: string;
  name: string;
  sprayed: bigint;
}

export interface HallSpray {
  id: string;
  name: string;
  place: string | null;
  denomination: number;
}

/** Splits a party's name into the lines that let it be set as large as possible. */
export function posterLines(name: string): string[] {
  const words = name.trim().split(/\s+/);
  const longest = (lines: string[]) => Math.max(...lines.map((line) => line.length));
  const wrap = (limit: number) =>
    words.reduce<string[]>((lines, word) => {
      const last = lines.at(-1);
      if (last !== undefined && last.length + 1 + word.length <= limit) {
        lines[lines.length - 1] = `${last} ${word}`;
      } else {
        lines.push(word);
      }
      return lines;
    }, []);
  let best = [name];
  let bestSize = 0;
  for (let limit = longest(words); limit <= name.length; limit++) {
    const lines = wrap(limit);
    if (lines.length > 4) continue;
    // A character is about 0.46 em wide in this cut. The backdrop is about 2.4 times wider than tall.
    const size = Math.min(2.4 / (longest(lines) * 0.46), 1 / (lines.length * 0.84));
    if (size > bestSize * 1.02) {
      best = lines;
      bestSize = size;
    }
  }
  return best;
}

/** How tall the paper band is in a hall of this size. Matches the stylesheet. */
export const bandHeight = (width: number, height: number): number =>
  width >= 340 && width > height
    ? Math.max(width >= 620 ? 96 : 84, height * 0.27)
    : Math.max(150, height * 0.36);

/** Keeps the pile on the top edge of the paper band. */
const landingArea = (width: number, height: number): RainArea => ({
  left: 0.02,
  right: 0.98,
  floor: (height - bandHeight(width, height)) / height,
});

/** The hall: the party's name as a backdrop, money falling in front of it, and a paper band. */
export function HallStage({
  partyName,
  celebrant,
  total,
  top,
  last,
  source,
  notice,
  invitation,
  finale,
  totalLabel = copy.hall.total,
}: {
  partyName: string;
  celebrant: string;
  total: bigint;
  top: HallGuest[];
  last: HallSpray | null;
  /** Null when something outside draws the notes. */
  source: ShowerSource | null;
  notice?: string | null;
  /** The code and QR, while people can still join. */
  invitation?: ReactNode;
  /** Replaces the backdrop when the party is over. */
  finale?: ReactNode;
  totalLabel?: string;
}) {
  const lines = posterLines(partyName);
  const longest = Math.max(...lines.map((line) => line.length));

  return (
    <div className={`${styles.stage} ground-deep`}>
      <div aria-hidden="true" className={`${styles.disc} worn`} />
      {finale ?? (
        <div
          className={styles.backdrop}
          style={{ "--lines": lines.length, "--longest": longest } as React.CSSProperties}
        >
          <h1 className={`poster ${styles.party}`}>
            {lines.map((line, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines of one fixed name
              <span key={i}>{line} </span>
            ))}
          </h1>
          <p className={styles.whom}>{copy.hall.forWhom(celebrant)}</p>
        </div>
      )}
      {source ? <Rain source={source} area={landingArea} className={styles.rain} /> : null}
      {notice ? (
        <p role="status" className={`${styles.notice} ground-light`}>
          {notice}
        </p>
      ) : null}
      <div className={`${styles.band} ground-paper`}>
        <div className={styles.total}>
          <RollingTotal amount={total} className="figures" />
          <span className={styles.label}>{totalLabel}</span>
        </div>
        <div className={styles.latest} aria-live="polite">
          {last ? (
            <p key={last.id} className={styles.call}>
              <span className={styles.caller}>{last.name}</span>
              <span className={styles.from}>
                {last.place ? `${last.place}, ` : ""}
                <b>${last.denomination}</b>
              </span>
            </p>
          ) : (
            <p className={styles.first}>{copy.hall.waiting}</p>
          )}
        </div>
        {top.length > 0 ? (
          <div className={styles.top}>
            <h2 className={styles.label}>{copy.hall.top}</h2>
            <ol>
              {top.slice(0, 3).map((guest) => (
                <li key={guest.id}>
                  <span>{guest.name}</span> <b>{formatDollars(guest.sprayed)}</b>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {invitation ? <div className={styles.invitation}>{invitation}</div> : null}
      </div>
    </div>
  );
}
