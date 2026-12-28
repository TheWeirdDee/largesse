"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { Button } from "../button";
import { Note } from "../note";
import { Qr } from "../qr";
import styles from "./story.module.css";
import { useGsap } from "./use-gsap";

const { how, show } = copy.landing;
const HAND = [20, 5, 100, 5, 20] as const;
const LEDGER = [
  ["Ada", "$45", "$5"],
  ["Tunde", "$26", "$24"],
  ["Kemi", "$100", "$0"],
] as const;

type Tweener = { go: (step: number) => void };

/**
 * One piece of paper through a whole party: invitation, budget, notes in the hall, register. It fits
 * one screen. On a wide one it moves on as the section goes by, until somebody picks a step.
 */
export function Story() {
  const section = useRef<HTMLElement>(null);
  const tween = useRef<Tweener | null>(null);
  const [step, setStep] = useState(0);
  /** Whoever picks a step decides from then on, and scrolling no longer does. */
  const picked = useRef(false);
  const last = how.steps.length - 1;

  const turnTo = useCallback((next: number) => {
    setStep(next);
    tween.current?.go(next);
  }, []);
  const pick = useCallback(
    (next: number) => {
      picked.current = true;
      turnTo(next);
    },
    [turnTo],
  );

  useGsap(section, (gsap, scope, ScrollTrigger) => {
    const find = gsap.utils.selector(scope);
    const notes = find<HTMLElement>("[data-note]");
    gsap.set(find("[data-paper=screen]"), { autoAlpha: 0, scale: 0.55, yPercent: 20 });
    gsap.set(find("[data-paper=register]"), { autoAlpha: 0, yPercent: 60, rotate: 3 });
    gsap.set(notes, { autoAlpha: 0, yPercent: 30, scale: 0.8 });
    gsap.set(find("[data-paper=band]"), { autoAlpha: 0 });

    const story = gsap.timeline({ paused: true, defaults: { ease: "power2.inOut", duration: 1 } });
    // Invitation to budget: the card slips down behind a banded stack of notes.
    story
      .addLabel("s0")
      .to(find("[data-paper=card]"), { yPercent: -34, rotate: -7, scale: 0.72 }, 0)
      .to(notes, { autoAlpha: 1, yPercent: 0, scale: 1, stagger: 0.05, duration: 0.6 }, 0.1)
      .to(find("[data-paper=band]"), { autoAlpha: 1, duration: 0.35 }, 0.6)
      .addLabel("s1", 1)
      // Budget to hall: the band comes off, the notes fly up and the hall opens behind them.
      .to(find("[data-paper=band]"), { autoAlpha: 0, duration: 0.2 }, 1)
      .to(find("[data-paper=card]"), { autoAlpha: 0, scale: 0.5, duration: 0.5 }, 1)
      .to(find("[data-paper=screen]"), { autoAlpha: 1, scale: 1, yPercent: 0 }, 1)
      .to(
        notes,
        {
          xPercent: (i) => [-58, 54, 4, -30, 42][i] ?? 0,
          yPercent: (i) => [-150, -190, -84, 34, 60][i] ?? 0,
          rotate: (i) => [-24, 18, -6, 12, -15][i] ?? 0,
          scale: 0.58,
        },
        1,
      )
      .addLabel("s2", 2)
      // Hall to register: the notes fold away and a typed sheet slides over the screen.
      .to(notes, { yPercent: 190, autoAlpha: 0, stagger: 0.03, duration: 0.7 }, 2)
      .to(find("[data-paper=screen]"), { yPercent: -26, scale: 0.86 }, 2)
      .to(find("[data-paper=register]"), { autoAlpha: 1, yPercent: 0, rotate: -1.5 }, 2.1)
      .addLabel("s3", 3.1);

    tween.current = {
      go: (next) => {
        story.tweenTo(`s${next}`, { duration: 0.75, ease: "power2.out" });
      },
    };

    const media = gsap.matchMedia();
    media.add("(min-width: 1024px)", () => {
      let now = 0;
      const driver = ScrollTrigger.create({
        trigger: scope,
        start: "top 45%",
        end: "bottom 80%",
        onUpdate: ({ progress }) => {
          const next = Math.min(last, Math.floor(progress * how.steps.length));
          if (picked.current || next === now) return;
          now = next;
          turnTo(next);
        },
      });
      return () => driver.kill();
    });
    return () => {
      tween.current = null;
      media.revert();
    };
  });

  // With less motion there is no timeline: the stylesheet shows the right paper for each step.
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const current = how.steps[step] ?? how.steps[0];

  return (
    <section ref={section} className="ground-light">
      <div className={`shell ${styles.layout}`}>
        <h2 className={`display ${styles.title}`}>{how.title}</h2>
        <div className={styles.pin}>
          <div aria-hidden="true" className={styles.table} data-still={still ? step : undefined}>
            <div data-paper="screen" className={`${styles.screen} ground-deep`}>
              <span className={`${styles.sun} worn`} />
              <b className="poster">{show.party}</b>
              <i className="ground-paper">
                <span className="figures">$171</span>
              </i>
            </div>
            <div data-paper="card" className={`${styles.card} ground-olive`}>
              <span className={`${styles.sun} worn`} />
              <small>{copy.guest.invited("Kemi")}</small>
              <b className="poster">{show.party}</b>
              <span className={styles.code}>
                <Qr value="https://largesse.party" label="" className="w-16" />
                <em>BKT4WX</em>
              </span>
            </div>
            <div className={styles.notes}>
              {HAND.map((value, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed hand of notes
                  key={i}
                  data-note
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <Note denomination={value} large className="w-full" />
                </span>
              ))}
              <span data-paper="band" className={`${styles.band} ground-brick`}>
                $50
              </span>
            </div>
            <div data-paper="register" className={`${styles.register} ground-paper`}>
              <b className="typed">{copy.register.title}</b>
              <table className="typed">
                <tbody>
                  {LEDGER.map(([name, sprayed, back]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{sprayed}</td>
                      <td>{back}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Bisi</td>
                    <td>$171</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          <fieldset className={styles.picker}>
            <legend className="sr-only">{how.label}</legend>
            {how.steps.map((one, i) => (
              <button
                key={one.object}
                type="button"
                aria-pressed={step === i}
                onClick={() => pick(i)}
              >
                {one.object}
              </button>
            ))}
          </fieldset>
        </div>

        <ol className={styles.steps}>
          {how.steps.map((one, i) => (
            <li key={one.title} data-active={step === i}>
              <span aria-hidden="true" className="figures text-brick">
                {i + 1}
              </span>
              <div>
                <h3 className="headline">
                  <button type="button" aria-pressed={step === i} onClick={() => pick(i)}>
                    {one.title}
                  </button>
                </h3>
                <p>{one.text}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className={styles.stepper}>
          <div aria-live="polite">
            <p className="figures text-5xl text-brick">{step + 1}</p>
            <h3 className="headline mt-2 text-3xl">{current.title}</h3>
            <p className="mt-3 text-lg">{current.text}</p>
          </div>
          <div className="mt-6 flex justify-between gap-3">
            <Button tone="line" disabled={step === 0} onClick={() => pick(step - 1)}>
              <ArrowLeft aria-hidden="true" className="size-5" />
              {copy.guest.back}
            </Button>
            <Button disabled={step === last} onClick={() => pick(step + 1)}>
              {copy.guest.identity.next}
              <ArrowRight aria-hidden="true" className="size-5" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
