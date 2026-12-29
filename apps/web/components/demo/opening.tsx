"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { type DemoStep, openDemo } from "@/lib/party/opening";
import { newToken, RelayError } from "@/lib/party/relay";
import { photos } from "@/lib/photos";
import { AppShell } from "../app-shell";
import { Button, ButtonLink } from "../button";
import controls from "../hall/controls.module.css";
import { type Sound, SoundControls } from "../hall/sound";
import { Photo } from "../photo";
import { TestnetMark } from "../testnet-mark";

const words = copy.demo;
const STEPS: DemoStep[] = ["party", "budgets", "checking"];
/** Alone it takes about five seconds. Together with others the budgets wait for their turn. */
const SLOW_MS = 8_000;

function sentenceFor(error: unknown): string {
  if (!(error instanceof RelayError)) return words.openFailed;
  const { reason, wait } = error;
  if (reason === "slow") return words.crowded(wait);
  return reason === "busy" || reason === "full" ? words.busy(wait) : words.openFailed;
}

/**
 * Says what the demo is, then really opens a party and two budgets while showing each step. The
 * music starts with the same tap, and can be stopped from the first moment.
 */
export function Opening({ sound, onOpen }: { sound: Sound; onOpen: (code: string) => void }) {
  const [step, setStep] = useState<DemoStep | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  /** Kept after a failure, so trying again carries on with the same party. */
  const token = useRef<string | null>(null);

  const working = step !== null;
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [working]);

  const open = async () => {
    setProblem(null);
    sound.start();
    token.current ??= newToken();
    try {
      onOpen(await openDemo(token.current, words.guests, setStep));
    } catch (error) {
      if (!(error instanceof RelayError)) console.error(error);
      setProblem(sentenceFor(error));
      setStep(null);
    }
  };

  return (
    <AppShell>
      <div className="ground-olive">
        <div className="shell grid items-center gap-x-14 gap-y-12 pt-10 pb-16 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:py-14">
          <div>
            <h1 className="display text-[clamp(3rem,min(12vw,11svh),5.5rem)] lg:text-[clamp(4.5rem,7.6vw,7.5rem)]">
              {words.title}
            </h1>
            <p className="mt-6 max-w-xl text-xl">{words.intro}</p>
            <div className="mt-7 min-h-56 max-w-xl">
              {step ? (
                <Steps at={step} slow={slow} />
              ) : (
                <>
                  {problem ? (
                    <p role="alert" className="mb-5 text-xl font-[650] text-bad-on-olive">
                      {problem}
                    </p>
                  ) : null}
                  <Button tone="cream" className="text-xl" onClick={open}>
                    {problem ? words.retry : words.start}
                  </Button>
                  {problem ? (
                    <ButtonLink href="/evidence" tone="bare" className="ml-2">
                      {words.recorded}
                    </ButtonLink>
                  ) : null}
                  <ul className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
                    {words.includes.map((line) => (
                      <li key={line} className="flex items-center gap-2 font-[620]">
                        <Check aria-hidden="true" strokeWidth={3} className="size-5" />
                        {line}
                      </li>
                    ))}
                    <li>
                      <TestnetMark />
                    </li>
                  </ul>
                  <ol className="mt-8 border-b border-paper/35">
                    {words.todo.map((line, i) => (
                      <li
                        key={line}
                        className="flex items-baseline gap-4 border-t border-paper/35 py-2.5 text-lg"
                      >
                        <span aria-hidden="true" className="figures w-5 text-2xl">
                          {i + 1}
                        </span>
                        {line}
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {step || sound.state === "on" ? (
                <div className={`${controls.controls} mt-5 w-fit`}>
                  <SoundControls sound={sound} slider={false} />
                </div>
              ) : null}
            </div>
          </div>
          <Photo
            photo={photos.dance}
            sizes="(min-width: 1024px) 36vw, 92vw"
            frame="aspect-[5/4] lg:aspect-[4/5]"
            className="[&_figcaption_span]:text-sage-light"
          />
        </div>
      </div>
    </AppShell>
  );
}

function Steps({ at, slow }: { at: DemoStep; slow: boolean }) {
  const now = STEPS.indexOf(at);
  return (
    <div role="status">
      <ol className="border-b border-paper/35">
        {STEPS.map((step, i) => (
          <li
            key={step}
            aria-current={i === now ? "step" : undefined}
            className={`flex items-center gap-3 border-t border-paper/35 py-3.5 text-xl font-[640] ${i > now ? "text-sage" : ""}`}
          >
            <span className="grid size-7 shrink-0 place-items-center">
              {i < now ? (
                <Check aria-hidden="true" strokeWidth={3} className="size-6 text-good-on-olive" />
              ) : i === now ? (
                <LoaderCircle aria-hidden="true" className="size-6 animate-spin" />
              ) : null}
            </span>
            {words.steps[step]}
          </li>
        ))}
      </ol>
      {slow ? <p className="mt-4 text-lg">{words.slow}</p> : null}
    </div>
  );
}
