"use client";

import { useState } from "react";
import { original } from "@/content/landing";
import styles from "./original.module.css";
import trust from "./trust.module.css";

const MOST = 100;

/** Moves the same number of notes through both ways of paying. The wait is measured, not guessed. */
export function Original({ secondsEach }: { secondsEach: number }) {
  const [notes, setNotes] = useState(50);
  const { rows } = original;
  const compared = [
    { what: rows.approvals, link: String(notes), ours: "1" },
    { what: rows.payments, link: String(notes), ours: "1" },
    {
      what: rows.wait,
      link: original.seconds(Math.round(notes * secondsEach)),
      ours: original.seconds(Math.round(secondsEach)),
    },
  ];

  return (
    <section id="notes" className="ground-paper scroll-mt-4">
      <div className="shell py-16 lg:py-28">
        <div className="grid gap-x-16 gap-y-6 lg:grid-cols-12">
          <h2 className="display text-[clamp(3rem,12vw,7.4rem)] lg:col-span-7">{original.title}</h2>
          <p className="max-w-xl self-end text-lg lg:col-span-5 lg:text-xl">{original.text}</p>
        </div>

        <label className={`${trust.slider} ${styles.slider}`}>
          <span className="flex items-baseline justify-between gap-4">
            {original.slider}
            {/* Not an <output>: the label would name that and leave the slider without one. */}
            <span className="figures text-[2.4rem]">{original.notes(notes)}</span>
          </span>
          <input
            type="range"
            min={1}
            max={MOST}
            value={notes}
            aria-valuetext={original.notes(notes)}
            onChange={(event) => setNotes(Number(event.target.value))}
          />
        </label>

        <div aria-hidden="true" className={styles.piles}>
          <div className={styles.pile}>
            {Array.from({ length: notes }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: identical marks
              <i key={i} />
            ))}
          </div>
          <div className={styles.pile} data-ours>
            <i />
          </div>
        </div>

        <table className={styles.table}>
          <thead>
            <tr>
              <td />
              <th scope="col">{original.link}</th>
              <th scope="col">{original.ours}</th>
            </tr>
          </thead>
          <tbody>
            {compared.map(({ what, link, ours }) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                <td className="figures">{link}</td>
                <td className="figures">{ours}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small-print mt-4 max-w-2xl text-ink-soft">
          {original.basis(secondsEach.toFixed(1))}
        </p>

        <ul className="mt-14 grid gap-x-12 gap-y-9 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
          {original.points.map((point) => (
            <li key={point.title} className="border-t-2 border-ink pt-4">
              <h3 className="headline text-[1.6rem]">{point.title}</h3>
              <p className="mt-3">{point.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
