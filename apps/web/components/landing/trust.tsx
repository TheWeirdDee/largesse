"use client";

import { useId, useState } from "react";
import { copy } from "@/content/copy";
import { ButtonLink } from "../button";
import styles from "./trust.module.css";

const { trust } = copy.landing;
const BUDGET = 100;
const WIDEST = 150;

type Ending = "ends" | "vanishes";

/** A ribbon of money from the budget to one of its two ends. As thick as the amount. */
function ribbon(thickness: number, from: number, to: number) {
  const [a, b] = [from - thickness / 2, from + thickness / 2];
  const [c, d] = [to - thickness / 2, to + thickness / 2];
  return `M0 ${a}C190 ${a} 210 ${c} 400 ${c}V${d}C210 ${d} 190 ${b} 0 ${b}Z`;
}

export function Trust() {
  const id = useId();
  const [sprayed, setSprayed] = useState(65);
  const [ending, setEnding] = useState<Ending>("ends");
  const paid = ending === "ends" ? sprayed : 0;
  const back = BUDGET - paid;
  const { flow } = trust;
  const thick = (amount: number) => (amount / BUDGET) * WIDEST;
  const top = 85;

  return (
    <section className="ground-deep">
      <div className="shell grid gap-x-14 gap-y-9 py-12 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-5">
          <h2 className="display text-[clamp(2.9rem,11.6vw,5.6rem)]">{trust.title}</h2>
          <p className="mt-5 max-w-lg text-lg lg:text-xl">{trust.text}</p>
          <ButtonLink href="/how" tone="line" className="mt-6 max-lg:hidden">
            {trust.more}
          </ButtonLink>
        </div>

        <figure aria-label={flow.label} className="lg:col-span-7">
          <div className={styles.flow}>
            <div className={styles.source}>
              <span className={styles.name}>{flow.budget}</span>
              <span className="figures">${BUDGET}</span>
            </div>
            <svg viewBox="0 0 400 330" preserveAspectRatio="none" aria-hidden="true">
              <path
                className={styles.ribbon}
                style={{
                  d: `path("${ribbon(thick(paid), top + thick(paid) / 2, thick(paid) / 2 + 6)}")`,
                }}
                d={ribbon(thick(paid), top + thick(paid) / 2, thick(paid) / 2 + 6)}
                fill="var(--color-brick)"
              />
              <path
                className={styles.ribbon}
                style={{
                  d: `path("${ribbon(thick(back), top + thick(paid) + thick(back) / 2, 324 - thick(back) / 2)}")`,
                }}
                d={ribbon(thick(back), top + thick(paid) + thick(back) / 2, 324 - thick(back) / 2)}
                fill="var(--color-sage)"
              />
            </svg>
            <div className={styles.ends}>
              <p data-nothing={paid === 0}>
                <span className={styles.name}>{flow.celebrant}</span>
                <span className="figures">${paid}</span>
              </p>
              <p data-nothing={back === 0}>
                <span className={styles.name}>{flow.back}</span>
                <span className="figures">${back}</span>
              </p>
            </div>
          </div>
          <div className={styles.controls}>
            <fieldset className={styles.endings}>
              <legend className="sr-only">{flow.label}</legend>
              {(["ends", "vanishes"] as const).map((one) => (
                <label key={one}>
                  <input
                    type="radio"
                    name={id}
                    checked={ending === one}
                    onChange={() => setEnding(one)}
                    className="sr-only"
                  />
                  {flow[one]}
                </label>
              ))}
            </fieldset>
            <label className={styles.slider} data-off={ending === "vanishes"}>
              <span>{flow.slider}</span>
              <input
                type="range"
                min={0}
                max={BUDGET}
                step={5}
                value={sprayed}
                disabled={ending === "vanishes"}
                aria-valuetext={`$${sprayed}`}
                onChange={(event) => setSprayed(Number(event.target.value))}
              />
            </label>
            <p aria-live="polite" className="max-w-xl text-lg">
              {ending === "ends" ? flow.endsText : flow.vanishesText}
            </p>
            <p className="small-print text-sage-light">{flow.example}</p>
          </div>
        </figure>

        <dl className="grid gap-x-12 gap-y-6 lg:col-span-12 lg:grid-cols-[1fr_1fr_1.35fr]">
          {trust.facts.map((fact) => (
            <div key={fact.title} className="border-t-2 border-paper/45 pt-3">
              <dt className="headline text-[1.5rem] lg:text-[1.75rem]">{fact.title}</dt>
              <dd className="mt-1.5 text-lg text-paper/90">{fact.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
