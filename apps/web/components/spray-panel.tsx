"use client";

import { dollars, formatDollars } from "@largesse/core/money";
import { Check, CloudOff, LoaderCircle, Pause, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { copy } from "@/content/copy";
import type { Release } from "@/lib/flick";
import { type Denomination, denominations } from "@/lib/notes";
import { NotePicker } from "./note-picker";
import { NoteStack } from "./note-stack";
import { RollingTotal } from "./rolling-total";
import styles from "./spray-panel.module.css";

export type SprayStatus = "idle" | "sending" | "landed" | "waiting" | "refused" | "offline";

const lines = {
  idle: { text: copy.notes.hint, icon: null },
  sending: { text: copy.guest.spray.sending, icon: LoaderCircle },
  landed: { text: copy.guest.spray.landed, icon: Check },
  waiting: { text: copy.guest.spray.waiting, icon: CloudOff },
  refused: { text: copy.guest.spray.refused, icon: TriangleAlert },
  offline: { text: copy.guest.spray.offline, icon: CloudOff },
} as const;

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
  page = false,
  header,
  footer,
  onFlick,
}: {
  deposit: bigint;
  accepted: bigint;
  pending: bigint;
  status: SprayStatus;
  /** Why spraying is stopped for now, such as a pause. */
  blocked?: string | null;
  carried?: boolean;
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
  const line = lines[status];
  const Icon = blocked ? Pause : line.icon;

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
          <div data-empty={pending === 0n}>
            <dt>{copy.guest.spray.pending}</dt>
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
          onFlick={onFlick}
        />
      </div>
      <p aria-live="polite" data-status={blocked ? "blocked" : status} className={styles.status}>
        {Icon ? <Icon aria-hidden="true" /> : null}
        {blocked ?? line.text}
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
