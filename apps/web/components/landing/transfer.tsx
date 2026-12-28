"use client";

import { useRef } from "react";
import { transfer } from "@/content/landing";
import { Note } from "../note";
import styles from "./transfer.module.css";
import { useGsap } from "./use-gsap";

const { sent, sprayed } = transfer;
const FALLING = [20, 5, 20, 5] as const;

/** The same $50 twice. One side never moves, and that's the point of it. */
export function Transfer() {
  const section = useRef<HTMLElement>(null);

  useGsap(section, (gsap, scope) => {
    const find = gsap.utils.selector(scope);
    gsap.from(find("[data-fall]"), {
      yPercent: -240,
      rotate: "+=70",
      autoAlpha: 0,
      duration: 1.1,
      ease: "power2.out",
      stagger: 0.16,
      scrollTrigger: { trigger: find("[data-hall]"), start: "top 60%" },
    });
    return undefined;
  });

  return (
    <section ref={section} className="ground-olive">
      <div className="shell grid gap-x-16 gap-y-6 pt-16 pb-10 lg:grid-cols-12 lg:pt-28 lg:pb-16">
        <h2 className="display text-[clamp(2.9rem,11vw,7.4rem)] lg:col-span-7">{transfer.title}</h2>
        <p className="max-w-xl self-end text-lg lg:col-span-5 lg:text-xl">{transfer.text}</p>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className={`ground-light ${styles.side}`}>
          <h3 className="headline text-[clamp(1.9rem,6vw,3.2rem)]">{sent.title}</h3>
          <div className={styles.stage}>
            <div className={`typed ${styles.alert}`}>
              <b>{sent.bank}</b>
              {sent.lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </div>
          </div>
          <p className="max-w-sm text-lg lg:text-xl">{sent.after}</p>
        </div>
        <div className={`ground-deep ${styles.side}`} data-hall>
          <span aria-hidden="true" className={`${styles.disc} worn`} />
          <h3 className="headline relative text-[clamp(1.9rem,6vw,3.2rem)]">{sprayed.title}</h3>
          <div className={styles.stage}>
            <div aria-hidden="true" className={styles.notes}>
              {FALLING.map((value, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed handful of notes
                <span key={i} data-fall>
                  <Note denomination={value} large sizes="(min-width: 64rem) 18vw, 42vw" />
                </span>
              ))}
            </div>
            <p className={`ground-paper ${styles.name}`}>
              <span className="headline">{sprayed.name}</span>
              <span className="figures">$50</span>
            </p>
          </div>
          <p className="relative max-w-sm text-lg lg:text-xl">{sprayed.after}</p>
        </div>
      </div>
    </section>
  );
}
