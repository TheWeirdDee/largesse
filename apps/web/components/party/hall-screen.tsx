"use client";

import { formatDollars } from "@largesse/core/money";
import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { explorerTransaction } from "@/lib/network";
import { useDrops, useHallView } from "@/lib/party/hall-view";
import { ranked, totalSprayed } from "@/lib/party/totals";
import type { Party, PartyRoom } from "@/lib/party/types";
import { useRoom } from "@/lib/party/use-party";
import { Rustle } from "@/lib/rustle";
import { useOrigin } from "@/lib/use-origin";
import { HallStage } from "../hall-stage";
import { Qr } from "../qr";
import { ReloadButton } from "../reload-button";
import styles from "./hall-screen.module.css";

const words = copy.hall;

export function HallScreen({ code }: { code: string }) {
  const { room, state } = useRoom(code);
  if (state.kind !== "ready") {
    const line = {
      loading: copy.site.loading,
      missing: words.notFound,
      unreachable: copy.site.unreachable,
    }[state.kind];
    return (
      <main className={`${styles.screen} ${styles.empty}`}>
        <h1>{line}</h1>
        {state.kind === "unreachable" ? <ReloadButton /> : null}
      </main>
    );
  }
  return <Live party={state.party} connected={state.connected} room={room} />;
}

function Live({
  party,
  connected,
  room,
}: {
  party: Party;
  connected: boolean;
  room: PartyRoom | null;
}) {
  const origin = useOrigin();
  const { top, last } = useHallView(party);
  const source = useDrops(room);
  const total = totalSprayed(party);
  const [sound, toggleSound] = useRustle(room);
  const link = `${origin}/p/${party.code}`;
  const place = origin.replace(/^https?:\/\//, "");
  const settled = party.status === "settled";
  const notice = !connected
    ? words.reconnecting
    : party.status === "paused"
      ? words.paused
      : party.status === "settling"
        ? words.settling
        : null;
  const waiting = party.recent.length === 0 && !settled && party.status !== "settling";

  return (
    <main className={styles.screen}>
      <h1 className="sr-only">{words.screen(party.name)}</h1>
      <HallStage
        partyName={party.name}
        total={total}
        top={top}
        last={last}
        source={source}
        notice={notice}
        aside={
          waiting || settled || !origin ? null : (
            <div className={styles.join}>
              <Qr value={link} label={copy.console.qrLabel(party.code)} />
              <p>
                {words.scan}
                <strong>{party.code}</strong>
              </p>
            </div>
          )
        }
        corner={
          <div className={styles.controls}>
            <button type="button" aria-pressed={sound} onClick={toggleSound}>
              {sound ? words.soundOn : words.sound}
            </button>
            <button type="button" onClick={() => document.documentElement.requestFullscreen()}>
              {words.fullScreen}
            </button>
          </div>
        }
      >
        {waiting && origin ? (
          <div className={styles.waiting}>
            <Qr value={link} label={copy.console.qrLabel(party.code)} />
            <div>
              <p className={styles.scan}>{words.scan}</p>
              <p>{words.or}</p>
              <p className={styles.code}>{party.code}</p>
              <p>{place}</p>
            </div>
          </div>
        ) : null}
        {settled ? <Ended party={party} total={total} /> : null}
      </HallStage>
    </main>
  );
}

function Ended({ party, total }: { party: Party; total: bigint }) {
  const settlement = party.settlement;
  const hash = settlement?.hashes[0];
  return (
    <div className={styles.ended}>
      <p role="status">
        {total === 0n
          ? words.endedEmpty
          : words.ended(
              formatDollars(total),
              ranked(party.guests).length,
              party.celebrantName,
              settlement?.transactions ?? 0,
            )}
      </p>
      {hash ? (
        <a href={explorerTransaction(hash)} target="_blank" rel="noreferrer">
          {hash}
        </a>
      ) : null}
    </div>
  );
}

/** The paper sound. Off until somebody asks for it. */
function useRustle(room: PartyRoom | null): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const rustle = useRef<Rustle | null>(null);

  useEffect(() => {
    if (!on || !room) return;
    return room.onSpray(() => rustle.current?.play());
  }, [on, room]);

  const toggle = () => {
    rustle.current ??= new Rustle();
    const change = on ? rustle.current.disable() : rustle.current.enable();
    change.then(
      () => setOn(!on),
      (error: unknown) => console.warn("Sound is not available", error),
    );
  };
  return [on, toggle];
}
