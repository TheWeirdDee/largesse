"use client";

import { useEffect, useState } from "react";
import { copy } from "@/content/copy";
import type { Denomination } from "@/lib/notes";
import { photos } from "@/lib/photos";
import type { RainArea } from "@/lib/rain-engine";
import { Button, ButtonLink } from "../button";
import { JoinForm } from "../join-form";
import { NotePicker } from "../note-picker";
import { NoteStack } from "../note-stack";
import { Rain } from "../rain";
import { RollingTotal } from "../rolling-total";
import styles from "./hero.module.css";
import { usePlay } from "./use-play";

const { hero } = copy.landing;
const OPENING: Denomination[] = [20, 5, 100, 1, 5, 20, 5, 100];
/** Any note can always be picked: this is play, so there is no budget. */
const PLENTY = 10n ** 12n;

const DRUMMER = { large: "/photos/drummer", small: "/photos/drummer-small" } as const;
const PHONE = "(max-width: 767px)";
const area = (width: number): RainArea =>
  width >= 1024 ? { left: 0.54, right: 1, floor: 0.99 } : { left: 0, right: 1, floor: 0.985 };

/** A poster you can spray. The drummer, the disc and the type hold still while notes fly past. */
export function Hero() {
  const play = usePlay("");
  const { show } = play;
  const [denomination, setDenomination] = useState<Denomination>(5);

  useEffect(() => {
    const timers = OPENING.map((value, i) =>
      setTimeout(() => show({ denomination: value, name: "" }), 350 + i * 260),
    );
    return () => timers.forEach(clearTimeout);
  }, [show]);

  return (
    <section className={`${styles.hero} ground-olive`}>
      {/* The biggest thing on the page, so it's asked for before the styles that place it. */}
      <link
        rel="preload"
        as="image"
        type="image/avif"
        href={`${DRUMMER.small}.avif`}
        media={PHONE}
        fetchPriority="high"
      />
      <link
        rel="preload"
        as="image"
        type="image/avif"
        href={`${DRUMMER.large}.avif`}
        media="(min-width: 768px)"
        fetchPriority="high"
      />
      <div aria-hidden="true" className={`${styles.disc} worn`} />
      <div className={styles.figure}>
        <picture>
          {/* Grain hides the difference on a phone, where the big one would hold up the page. */}
          <source media={PHONE} type="image/avif" srcSet={`${DRUMMER.small}.avif`} />
          <source media={PHONE} srcSet={`${DRUMMER.small}.webp`} />
          <source type="image/avif" srcSet={`${DRUMMER.large}.avif`} />
          <img
            src={photos.drummer.src}
            width={photos.drummer.width}
            height={photos.drummer.height}
            alt={photos.drummer.alt}
            fetchPriority="high"
          />
        </picture>
      </div>
      <h1 className={`display ${styles.title}`}>
        {hero.title.map((line) => (
          <span key={line} className={styles.line}>
            <span>{line} </span>
          </span>
        ))}
      </h1>
      <Rain source={play.source} area={area} maxNote={200} className={styles.rain} />
      <div className={styles.words}>
        <p className={styles.support}>{hero.support}</p>
        <p className={styles.explain}>
          {hero.explain} <b className="font-[700]">{hero.passkey}</b>
        </p>
        <div className={styles.actions}>
          <ButtonLink href="/app/demo" tone="cream">
            {hero.demo}
          </ButtonLink>
          <ButtonLink href="/app/host" tone="line">
            {hero.host}
          </ButtonLink>
        </div>
        <div id="join" className="mt-6 scroll-mt-28">
          <JoinForm />
        </div>
      </div>
      <section aria-label={hero.label} className={styles.hand}>
        <div className={styles.stack}>
          <NoteStack
            denomination={denomination}
            affordable={99}
            carried
            large
            onFlick={play.flick}
          />
        </div>
        <div className={styles.tray}>
          <NotePicker value={denomination} left={PLENTY} onChange={setDenomination} />
          <div className={styles.count}>
            <p>
              <span className="small-print block font-[620]">{hero.sprayed}</span>
              <RollingTotal amount={play.sprayed} className="figures text-[2.6rem]" />
            </p>
            {play.count > 0 ? (
              <Button tone="bare" className="-mr-3 text-base" onClick={play.reset}>
                {hero.reset}
              </Button>
            ) : (
              <p className="max-w-36 text-right font-[620] leading-tight">{copy.notes.hint}</p>
            )}
          </div>
          <p className="small-print text-sage-light">{hero.play}</p>
        </div>
      </section>
    </section>
  );
}
