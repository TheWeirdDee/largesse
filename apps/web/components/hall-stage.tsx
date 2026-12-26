"use client";

import { formatDollars } from "@largesse/core/money";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import type { Denomination } from "@/lib/notes";
import type { RainArea } from "@/lib/rain-engine";
import styles from "./hall-stage.module.css";
import { Note } from "./note";
import { type DropSource, Rain } from "./rain";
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
  denomination: Denomination;
}

/** Must match the breakpoints in hall-stage.module.css. */
const isWide = (width: number) => width >= 560;

function rainArea(width: number, height: number): RainArea {
  const strip = Math.max(56, Math.min(height * 0.17, width * 0.2));
  return { left: 0, right: isWide(width) ? 0.7 : 1, floor: 1 - strip / height };
}

/** The hall screen. It sizes itself to its box, so it fills a projector or sits in a page. */
export function HallStage({
  partyName,
  total,
  top,
  last,
  source,
  notice,
  corner,
  aside,
  children,
}: {
  partyName: string;
  total: bigint;
  top: HallGuest[];
  last: HallSpray | null;
  source: DropSource;
  /** A short state such as "Spraying paused". */
  notice?: string | null;
  corner?: ReactNode;
  /** Sits under the top sprayers, for the join code. */
  aside?: ReactNode;
  /** Fills the middle of the stage: waiting, or the end of the party. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.stage}>
      <div aria-hidden="true" className={`woven ${styles.trim}`} />
      <Rain source={source} area={rainArea} className={styles.rain} />
      <div className={styles.frame} data-open={top.length === 0 && !aside}>
        <div className={styles.head}>
          <div className={styles.title}>
            <p className={styles.party}>{partyName}</p>
            {notice ? <p className={styles.notice}>{notice}</p> : null}
          </div>
          <RollingTotal amount={total} className={styles.total ?? ""} />
        </div>
        <div className={styles.middle}>{children}</div>
        <div className={styles.side}>
          {top.length > 0 ? (
            <ol className={styles.top} aria-label={copy.hall.topSprayers}>
              {top.slice(0, 5).map((guest) => (
                <li key={guest.id}>
                  <span className={styles.name}>{guest.name}</span>
                  <span>{formatDollars(guest.sprayed)}</span>
                </li>
              ))}
            </ol>
          ) : null}
          {aside ? <div className={styles.aside}>{aside}</div> : null}
        </div>
        <div className={styles.strip}>
          {last ? (
            <p key={last.id} className={styles.last}>
              <span className={styles.who}>
                <span className={styles.name}>{last.name}</span>
                {last.place ? <span className={styles.place}>{last.place}</span> : null}
              </span>
              <span className={styles.amount}>
                <Note denomination={last.denomination} className={styles.note ?? ""} />$
                {last.denomination}
              </span>
            </p>
          ) : (
            <p className={styles.quiet}>{copy.hall.waiting}</p>
          )}
        </div>
      </div>
      {corner ? <div className={styles.corner}>{corner}</div> : null}
    </div>
  );
}
