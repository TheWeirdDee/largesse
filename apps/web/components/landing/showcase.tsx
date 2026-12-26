"use client";

import { dollars, formatDollars } from "@largesse/core/money";
import { useCallback, useId, useRef, useState } from "react";
import { copy } from "@/content/copy";
import type { RainArea } from "@/lib/rain-engine";
import { Button, ButtonLink } from "../button";
import { bandHeight, HallStage } from "../hall-stage";
import { Rain } from "../rain";
import { SprayPanel } from "../spray-panel";
import styles from "./showcase.module.css";
import { usePlay } from "./use-play";

const { show } = copy.landing;
const BUDGET = dollars(250n);

/** Both ends of the product at once: your phone, and the hall your notes land in. */
export function Showcase() {
  const id = useId();
  const [typed, setTyped] = useState("");
  const name = typed.trim() || copy.landing.show.namePlaceholder;
  const play = usePlay(name);
  const stage = useRef<HTMLDivElement>(null);
  const hall = useRef<HTMLDivElement>(null);
  const left = BUDGET - play.sprayed;

  /** Notes thrown from the phone land on the hall's own floor, wherever the layout puts it. */
  const area = useCallback((): RainArea => {
    const whole = stage.current?.getBoundingClientRect();
    const box = hall.current?.getBoundingClientRect();
    if (!whole || !box || whole.width === 0) return { left: 0, right: 1, floor: 1 };
    const band = bandHeight(box.width, box.height);
    const covered = window.innerWidth >= 1024 ? 0.72 : 0.98;
    return {
      left: (box.left - whole.left + box.width * 0.02) / whole.width,
      right: (box.left - whole.left + box.width * covered) / whole.width,
      floor: (box.bottom - whole.top - band) / whole.height,
    };
  }, []);

  return (
    <section className="ground-dark overflow-clip">
      <div className="shell pt-16 pb-10 lg:pt-24 lg:pb-14">
        <div className="grid items-end gap-x-10 gap-y-4 lg:grid-cols-[auto_minmax(0,20rem)] lg:justify-between">
          <h2 className="poster max-w-[5.6em] text-[clamp(3.6rem,17vw,11.5rem)] uppercase">
            {show.title}
          </h2>
          <p className="max-w-xs pb-2 text-lg lg:text-xl">{show.text}</p>
        </div>
      </div>
      <div ref={stage} className={styles.stage}>
        <div ref={hall} className={styles.hall}>
          <HallStage
            partyName={show.party}
            celebrant={show.celebrant}
            total={play.sprayed}
            top={[]}
            last={
              play.last
                ? { id: String(play.count), name, place: null, denomination: play.last }
                : null
            }
            source={null}
          />
        </div>
        <div className={styles.phone}>
          <SprayPanel
            deposit={BUDGET}
            accepted={play.sprayed}
            pending={0n}
            status={play.count > 0 && left > 0n ? "landed" : "idle"}
            blocked={left === 0n ? copy.guest.spray.usedUp : null}
            carried
            onFlick={play.flick}
          />
        </div>
        <Rain source={play.source} area={area} maxNote={190} className={styles.rain} />
      </div>
      <div className="shell">
        <div className="flex flex-wrap items-end gap-x-12 gap-y-6 pt-8 pb-16 lg:pr-[30rem] lg:pb-24">
          <div className="w-full max-w-sm">
            <label htmlFor={id} className="small-print font-[620]">
              {show.name}
            </label>
            <input
              id={id}
              value={typed}
              maxLength={24}
              placeholder={show.namePlaceholder}
              autoComplete="off"
              onChange={(event) => setTyped(event.target.value)}
              className="min-h-12 w-full border-b-2 border-current/60 bg-transparent text-2xl font-[680] tracking-[-0.02em] placeholder:text-current/45 focus-visible:border-current focus-visible:shadow-none focus-visible:outline-none"
            />
          </div>
          <p className="text-lg">
            {show.yours}{" "}
            <b className="tabular-nums">
              {formatDollars(play.sprayed)} / {formatDollars(BUDGET)}
            </b>
            {play.sprayed > 0n ? (
              <Button tone="bare" className="ml-1" onClick={play.reset}>
                {show.refill}
              </Button>
            ) : null}
            <span className="small-print block text-sage-light">{show.play}</span>
          </p>
          <ButtonLink href="/demo" tone="cream">
            {show.real}
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
