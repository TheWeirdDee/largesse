import { formatDollars } from "@largesse/core/money";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import type { RainArea } from "@/lib/rain-engine";
import styles from "./hall-stage.module.css";
import { Poster } from "./poster";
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
  /** Thrown by whoever is looking. */
  mine?: boolean;
}

const nameOf = ({ mine, name }: HallSpray) => (mine ? copy.hall.you : name);

/** How tall the paper band is in a hall of this size. Matches the stylesheet. */
export const bandHeight = (width: number, height: number): number =>
  width >= 300 && width > height
    ? Math.max(width >= 620 ? 96 : 84, height * 0.27)
    : Math.max(150, height * 0.36);

/** Keeps the pile on the top edge of the paper band. */
const landingArea = (width: number, height: number): RainArea => ({
  left: 0.02,
  right: 0.98,
  floor: (height - bandHeight(width, height)) / height,
});

/**
 * The hall: the party's name as a backdrop, money falling in front of it, and a paper band. The
 * celebrant's name and the title share the space above the band, so neither can push out the other.
 */
export function HallStage({
  partyName,
  celebrant,
  total,
  top,
  last,
  earlier = [],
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
  /** The notes before it, where there is room for them. */
  earlier?: HallSpray[];
  /** Null when something outside draws the notes. */
  source: ShowerSource | null;
  notice?: string | null;
  /** The code and QR, while people can still join. */
  invitation?: ReactNode;
  /** Replaces the backdrop when the party is over. */
  finale?: ReactNode;
  totalLabel?: string;
}) {
  return (
    <div className={`${styles.stage} ground-deep`}>
      <div aria-hidden="true" className={`${styles.disc} worn`} />
      {finale ?? (
        <div className={styles.backdrop}>
          {/* Above the name of the party, because the notes pile up along the lower edge. */}
          <p className={styles.whom}>{copy.hall.forWhom(celebrant)}</p>
          <Poster text={partyName} className={styles.party ?? ""} />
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
        <div className={styles.latest}>
          <div aria-live="polite">
            {last ? (
              <p key={last.id} data-mine={last.mine} className={styles.call}>
                <span className={styles.caller}>{nameOf(last)}</span>
                <span className={styles.from}>
                  {last.place ? `${last.place}, ` : ""}
                  <b>${last.denomination}</b>
                </span>
              </p>
            ) : finale ? null : (
              <p className={styles.first}>{copy.hall.waiting}</p>
            )}
          </div>
          {earlier.length > 0 ? (
            <ol aria-label={copy.hall.earlier} className={styles.earlier}>
              {earlier.map((spray) => (
                <li key={spray.id}>
                  <span>{nameOf(spray)}</span> <b>${spray.denomination}</b>
                </li>
              ))}
            </ol>
          ) : null}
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
