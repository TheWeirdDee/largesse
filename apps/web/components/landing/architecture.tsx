"use client";

import { ArrowLeft, ArrowRight, ArrowUpRight, Pause, Play, RotateCcw } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import {
  type Hop,
  type Kind,
  kinds,
  type PartId,
  parts,
  steps,
  architecture as words,
} from "@/content/architecture";
import { copy } from "@/content/copy";
import { HEIGHT, lines, PART_HEIGHT, places, WIDTH, zones } from "@/lib/architecture";
import { SOURCE_URL } from "@/lib/network";
import { Button } from "../button";
import styles from "./architecture.module.css";

const partIds = Object.keys(parts) as PartId[];
const kindIds = Object.keys(kinds) as Kind[];
const LAST = steps.length - 1;
const lineOf = ({ from, to }: Hop) => lines[`${from}-${to}`];
/** Long enough to read the step, and longer when more travels. */
const readingTime = (hops: number) => 4500 + hops * 900;
const order = (i: number) => ({ "--i": i }) as CSSProperties;

/** Every distinct line, for the quiet map behind the step that is shown. */
const map = [
  ...new Map(steps.flatMap(({ hops }) => hops.map((hop) => [lineOf(hop)?.d, hop.kind]))),
];

/**
 * How a party works, step by step. Wide screens get the drawing, narrow ones the same step as a
 * list of who sends what to whom. It moves only when somebody asks it to.
 */
export function Architecture() {
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [picked, setPicked] = useState<PartId | null>(null);
  const step = steps[now] ?? steps[0];
  const hops = step?.hops ?? [];

  const go = (next: number) => {
    setPicked(null);
    setNow(Math.min(LAST, Math.max(0, next)));
  };

  useEffect(() => {
    if (!playing) return;
    if (now === LAST) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setPicked(null);
      setNow(now + 1);
    }, readingTime(hops.length));
    return () => clearTimeout(timer);
  }, [playing, now, hops.length]);

  if (!step) return null;
  const busy = new Set<PartId>([step.at, ...hops.flatMap(({ from, to }) => [from, to])]);
  const shown = picked ?? step.at;
  const part = parts[shown];
  const pick = (id: PartId) => {
    setPlaying(false);
    setPicked(id);
  };
  const isOver = now === LAST && !playing;

  return (
    <section id="under-the-hood" className="ground-dark scroll-mt-4">
      <div className="shell py-16 lg:py-24">
        <div className="grid gap-x-16 gap-y-5 lg:grid-cols-12">
          <h2 className="display text-[clamp(3.2rem,13vw,7.4rem)] lg:col-span-7">{words.title}</h2>
          <div className="self-end lg:col-span-5">
            <p className="text-lg lg:text-xl">{words.intro}</p>
            <p className="mt-3 font-[640] text-brass">{words.example}</p>
          </div>
        </div>

        <figure aria-label={words.drawing} className={`${styles.kinds} mt-10 lg:mt-14`}>
          <div className={styles.drawing}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
              <defs>
                {kindIds.map((kind) => (
                  <marker
                    key={kind}
                    id={`arrow-${kind}`}
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="13"
                    markerHeight="13"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M0 0L10 5L0 10Z" className={styles.head} data-kind={kind} />
                  </marker>
                ))}
              </defs>
              {(["people", "server", "stellar"] as const).map((zone) => (
                <g key={zone}>
                  <rect {...zones[zone]} className={styles.zone} data-zone={zone} />
                  <text x={zones[zone].x + 16} y={zones[zone].y + 26} className={styles.zoneName}>
                    {words.zones[zone]}
                  </text>
                </g>
              ))}
              {map.map(([d]) => (
                <path key={d} d={d} className={styles.quiet} />
              ))}
              <g key={now}>
                {hops.map((hop, i) => {
                  const line = lineOf(hop);
                  return line ? (
                    <g key={line.d} style={order(i)} data-kind={hop.kind}>
                      <path
                        d={line.d}
                        className={styles.line}
                        markerEnd={`url(#arrow-${hop.kind})`}
                      />
                      <path d={line.d} pathLength={100} className={styles.signal} />
                      <text x={line.x} y={line.y} className={styles.label}>
                        {hop.label}
                      </text>
                    </g>
                  ) : null;
                })}
              </g>
            </svg>
            {partIds.map((id) => {
              const { x, y, w } = places[id];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={shown === id}
                  data-busy={busy.has(id)}
                  className={styles.part}
                  style={{
                    left: `${((x - w / 2) / WIDTH) * 100}%`,
                    top: `${((y - PART_HEIGHT / 2) / HEIGHT) * 100}%`,
                    width: `${(w / WIDTH) * 100}%`,
                    height: `${(PART_HEIGHT / HEIGHT) * 100}%`,
                  }}
                  onClick={() => pick(id)}
                >
                  <b>{parts[id].name}</b>
                  <span>{parts[id].short}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.panel}>
            <div className={styles.step} aria-live={playing ? "off" : "polite"}>
              <p className="small-print text-sage-light">{words.step(now + 1, steps.length)}</p>
              <h3 className="headline mt-1 text-[clamp(1.9rem,5vw,2.8rem)]">{step.title}</h3>
              <p className="mt-3 max-w-2xl text-lg">{step.text}</p>
            </div>

            <ol key={now} className={styles.hops}>
              {(hops.length > 0 ? hops : [null]).map((hop, i) => (
                <li
                  key={hop ? `${hop.from}-${hop.to}` : step.at}
                  style={order(i)}
                  data-kind={hop?.kind}
                >
                  <button
                    type="button"
                    aria-pressed={shown === (hop?.from ?? step.at)}
                    onClick={() => pick(hop?.from ?? step.at)}
                  >
                    {parts[hop?.from ?? step.at].name}
                  </button>
                  {hop ? (
                    <>
                      <span className={styles.arrow}>
                        <span>{hop.label}</span>
                        <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
                          <path d="M0 6H94" className={styles.line} />
                          <path d="M0 6H94" pathLength={100} className={styles.signal} />
                          <path
                            d="M90 1L99 6L90 11Z"
                            className={styles.head}
                            data-kind={hop.kind}
                          />
                        </svg>
                        <span className="sr-only">{words.to}</span>
                      </span>
                      <button
                        type="button"
                        aria-pressed={shown === hop.to}
                        onClick={() => pick(hop.to)}
                      >
                        {parts[hop.to].name}
                      </button>
                    </>
                  ) : null}
                </li>
              ))}
            </ol>

            <div className={styles.controls}>
              <div className="flex flex-wrap gap-3">
                <Button
                  tone="cream"
                  onClick={() => {
                    if (isOver) go(0);
                    setPlaying(!playing);
                  }}
                >
                  {playing ? (
                    <Pause aria-hidden="true" className="size-5" />
                  ) : isOver ? (
                    <RotateCcw aria-hidden="true" className="size-5" />
                  ) : (
                    <Play aria-hidden="true" className="size-5" />
                  )}
                  {playing ? words.pause : isOver ? words.replay : words.play}
                </Button>
                <Button
                  tone="line"
                  disabled={now === 0}
                  onClick={() => {
                    setPlaying(false);
                    go(now - 1);
                  }}
                >
                  <ArrowLeft aria-hidden="true" className="size-5" />
                  {words.back}
                </Button>
                <Button
                  tone="line"
                  disabled={now === LAST}
                  onClick={() => {
                    setPlaying(false);
                    go(now + 1);
                  }}
                >
                  {words.next}
                  <ArrowRight aria-hidden="true" className="size-5" />
                </Button>
              </div>
              <fieldset className={styles.dots}>
                <legend className="sr-only">{words.steps}</legend>
                {steps.map((one, i) => (
                  <button
                    key={one.title}
                    type="button"
                    aria-pressed={i === now}
                    aria-label={`${words.step(i + 1, steps.length)}: ${one.title}`}
                    onClick={() => {
                      setPlaying(false);
                      go(i);
                    }}
                  >
                    {i + 1}
                  </button>
                ))}
              </fieldset>
            </div>

            <div className={`ground-paper ${styles.about}`} aria-live={playing ? "off" : "polite"}>
              <h4 className="headline text-[1.7rem]">{part.name}</h4>
              <p className="mt-2">{part.text}</p>
              <a
                href={`${SOURCE_URL}/tree/main/${part.code}`}
                target="_blank"
                rel="noreferrer"
                className="link mt-2 inline-flex min-h-11 items-center gap-1 font-[640]"
              >
                {words.code}
                <span className="sr-only">
                  , {part.name}, {copy.site.opensNew}
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </a>
            </div>
          </div>

          <figcaption className={styles.legend}>
            <span className="sr-only">{words.legend}</span>
            {kindIds.map((kind) => (
              <span key={kind} data-kind={kind}>
                <svg viewBox="0 0 44 12" aria-hidden="true">
                  <path d="M0 6H44" className={styles.line} />
                </svg>
                {kinds[kind]}
              </span>
            ))}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
