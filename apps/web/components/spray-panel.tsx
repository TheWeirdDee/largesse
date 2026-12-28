"use client";

import { dollars, formatDollars } from "@largesse/core/money";
import { Check, CloudOff, LoaderCircle, Pause, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { copy } from "@/content/copy";
import type { Release } from "@/lib/flick";
import { type Denomination, denominations, isDear } from "@/lib/notes";
import { NotePicker } from "./note-picker";
import { NoteStack } from "./note-stack";
import { RollingTotal } from "./rolling-total";
import styles from "./spray-panel.module.css";

export type SprayStatus =
  | "idle"
  | "sending"
  | "landed"
  /** Kept on the phone until there is a connection. */
  | "waiting"
  /** Kept on the phone until the host carries on. */
  | "held"
  | "refused"
  /** The server claims more than this phone ever signed. */
  | "disputed"
  | "offline";
/** Why nothing can be sprayed for now. */
export type Blocked = "paused" | "steadying" | "usedUp" | "disputed";

const lines = {
  idle: { text: copy.notes.hint, icon: null },
  sending: { text: copy.guest.spray.sending, icon: LoaderCircle },
  landed: { text: copy.guest.spray.landed, icon: Check },
  waiting: { text: copy.guest.spray.waiting, icon: CloudOff },
  held: { text: copy.guest.spray.held, icon: Pause },
  waitingUnsaved: { text: copy.guest.spray.waitingUnsaved, icon: TriangleAlert },
  heldUnsaved: { text: copy.guest.spray.heldUnsaved, icon: TriangleAlert },
  refused: { text: copy.guest.spray.refused, icon: TriangleAlert },
  offline: { text: copy.guest.spray.offline, icon: CloudOff },
  paused: { text: copy.guest.spray.paused, icon: Pause },
  steadying: { text: copy.guest.spray.steadying, icon: LoaderCircle },
  usedUp: { text: copy.guest.spray.usedUp, icon: Check },
  disputed: { text: copy.guest.spray.disputed, icon: TriangleAlert },
} as const;

const unsavedLines = { waiting: "waitingUnsaved", held: "heldUnsaved" } as const;

/** How long the second tap on a big note may take. */
const SECOND_TAP_MS = 4000;

const affordable = (denomination: Denomination, left: bigint) =>
  Number(left / dollars(BigInt(denomination)));

/** The biggest note the budget still covers, or the smallest one when nothing is left. */
const within = (wanted: Denomination, left: bigint): Denomination =>
  affordable(wanted, left) > 0
    ? wanted
    : (denominations.filter((one) => affordable(one, left) > 0).at(-1) ?? 1);

/**
 * Where a guest sprays. The big number is what's still in the hand. Notes that were thrown but not
 * yet accepted are counted as "on its way" and never as sprayed.
 */
export function SprayPanel({
  deposit,
  accepted,
  pending,
  status,
  blocked = null,
  carried = false,
  unsaved = false,
  page = false,
  header,
  footer,
  onFlick,
}: {
  deposit: bigint;
  accepted: bigint;
  pending: bigint;
  status: SprayStatus;
  blocked?: Blocked | null;
  carried?: boolean;
  /** True when the browser can't keep the notes that are waiting. */
  unsaved?: boolean;
  /** True when it fills a phone, which may then be held sideways. */
  page?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  onFlick: (denomination: Denomination, release: Release) => void;
}) {
  const [wanted, setWanted] = useState<Denomination>(5);
  const gone = accepted + pending;
  const left = deposit > gone ? deposit - gone : 0n;
  const denomination = within(wanted, left);
  /** Notes still on the phone. What became of them matters more than why no more can go. */
  const kept = pending > 0n && (status === "waiting" || status === "held");
  const shown = kept ? status : (blocked ?? status);
  const { text, icon: Icon } = lines[unsaved && kept ? unsavedLines[status] : shown];

  /** Set by the first tap on a big note. The hint asks for another. */
  const [tapped, setTapped] = useState<Denomination | null>(null);
  useEffect(() => {
    if (tapped === null) return;
    const timer = setTimeout(() => setTapped(null), SECOND_TAP_MS);
    return () => clearTimeout(timer);
  }, [tapped]);
  const asking = tapped === denomination && blocked === null;
  const canTap = () => {
    const sure = asking || !isDear(denomination);
    setTapped(sure ? null : denomination);
    return sure;
  };

  return (
    <div data-page={page || undefined} className={`${styles.panel} ground-olive`}>
      <div aria-hidden="true" className={`${styles.disc} worn`} />
      {header ? <div className={styles.header}>{header}</div> : null}
      <div className={styles.money}>
        <p className={styles.left}>
          <RollingTotal amount={left} className="figures" />
          <span className={styles.label}>{copy.guest.spray.left}</span>
        </p>
        <dl className={styles.sums}>
          <div>
            <dt>{copy.guest.spray.sprayed}</dt>
            <dd>{formatDollars(accepted)}</dd>
          </div>
          <div data-empty={pending === 0n} data-kept={kept}>
            <dt>{kept ? copy.guest.spray.unsent : copy.guest.spray.pending}</dt>
            <dd>{formatDollars(pending)}</dd>
          </div>
        </dl>
      </div>
      <div className={styles.hand}>
        <NoteStack
          denomination={denomination}
          affordable={affordable(denomination, left)}
          disabled={blocked !== null}
          carried={carried}
          canTap={canTap}
          onFlick={onFlick}
        />
      </div>
      <p aria-live="polite" data-status={shown} className={styles.status}>
        <span>
          {Icon && !asking ? <Icon aria-hidden="true" /> : null}
          {asking ? copy.notes.again(`$${denomination}`) : text}
        </span>
      </p>
      <NotePicker
        value={denomination}
        left={left}
        onChange={setWanted}
        className={styles.picker ?? ""}
      />
      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </div>
  );
}
